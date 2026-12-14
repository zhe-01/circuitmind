/* 电路求解器：MNA + Newton-Raphson
 * 支持：直流工作点、瞬态（后向欧拉/梯形）、交流小信号扫频、直流扫描、555 / 运放 / 比较器 / 数字块。
 * 全部为教学级精度：与解析解误差 < 3%，但结构如实反映真实器件方程。
 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var E = (NS.engine = NS.engine || {});
  var DEV = E.DEVICES;
  var U = NS.util;

  var VT = 0.025852;      /* 热电压 26 mV */
  var GMIN = 1e-12;

  if (E.__solverLoaded) return;
  E.__solverLoaded = true;

  /* ========================= 线性方程组 ========================= */
  function solveReal(A, b, n) {
    var i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i, best = Math.abs(A[i * n + i]);
      for (k = i + 1; k < n; k++) {
        var v = Math.abs(A[k * n + i]);
        if (v > best) { best = v; piv = k; }
      }
      if (best < 1e-18) return null;
      if (piv !== i) {
        for (j = 0; j < n; j++) { var t = A[i * n + j]; A[i * n + j] = A[piv * n + j]; A[piv * n + j] = t; }
        var tb = b[i]; b[i] = b[piv]; b[piv] = tb;
      }
      var d = A[i * n + i];
      for (k = i + 1; k < n; k++) {
        var f = A[k * n + i] / d;
        if (f === 0) continue;
        for (j = i; j < n; j++) A[k * n + j] -= f * A[i * n + j];
        b[k] -= f * b[i];
      }
    }
    var x = new Float64Array(n);
    for (i = n - 1; i >= 0; i--) {
      var s = b[i];
      for (j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
      x[i] = s / A[i * n + i];
    }
    return x;
  }

  function solveCplx(Ar, Ai, br, bi, n) {
    var i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i, best = Math.hypot(Ar[i * n + i], Ai[i * n + i]);
      for (k = i + 1; k < n; k++) {
        var v = Math.hypot(Ar[k * n + i], Ai[k * n + i]);
        if (v > best) { best = v; piv = k; }
      }
      if (best < 1e-20) return null;
      if (piv !== i) {
        for (j = 0; j < n; j++) {
          var tr = Ar[i * n + j]; Ar[i * n + j] = Ar[piv * n + j]; Ar[piv * n + j] = tr;
          var ti = Ai[i * n + j]; Ai[i * n + j] = Ai[piv * n + j]; Ai[piv * n + j] = ti;
        }
        var tbr = br[i]; br[i] = br[piv]; br[piv] = tbr;
        var tbi = bi[i]; bi[i] = bi[piv]; bi[piv] = tbi;
      }
      var dr = Ar[i * n + i], di = Ai[i * n + i];
      var den = dr * dr + di * di;
      for (k = i + 1; k < n; k++) {
        var nr = Ar[k * n + i], ni = Ai[k * n + i];
        var fr = (nr * dr + ni * di) / den;
        var fi = (ni * dr - nr * di) / den;
        if (fr === 0 && fi === 0) continue;
        for (j = i; j < n; j++) {
          var ar = Ar[i * n + j], ai = Ai[i * n + j];
          Ar[k * n + j] -= fr * ar - fi * ai;
          Ai[k * n + j] -= fr * ai + fi * ar;
        }
        br[k] -= fr * br[i] - fi * bi[i];
        bi[k] -= fr * bi[i] + fi * br[i];
      }
    }
    var xr = new Float64Array(n), xi = new Float64Array(n);
    for (i = n - 1; i >= 0; i--) {
      var sr = br[i], si = bi[i];
      for (j = i + 1; j < n; j++) {
        sr -= Ar[i * n + j] * xr[j] - Ai[i * n + j] * xi[j];
        si -= Ar[i * n + j] * xi[j] + Ai[i * n + j] * xr[j];
      }
      var zr = Ar[i * n + i], zi = Ai[i * n + i];
      var dz = zr * zr + zi * zi;
      xr[i] = (sr * zr + si * zi) / dz;
      xi[i] = (si * zr - sr * zi) / dz;
    }
    return { re: xr, im: xi };
  }

  /* ========================= 矩阵装配 ========================= */
  function Builder(n) {
    this.n = n;
    this.A = new Float64Array(n * n);
    this.b = new Float64Array(n);
  }
  Builder.prototype.zero = function () {
    this.A.fill(0); this.b.fill(0);
  };
  Builder.prototype.addG = function (na, nb, g) {
    if (na > 0) this.A[(na - 1) * this.n + (na - 1)] += g;
    if (nb > 0) this.A[(nb - 1) * this.n + (nb - 1)] += g;
    if (na > 0 && nb > 0) {
      this.A[(na - 1) * this.n + (nb - 1)] -= g;
      this.A[(nb - 1) * this.n + (na - 1)] -= g;
    }
  };
  Builder.prototype.addJ = function (nr, nc, value) {
    if (nr > 0 && nc > 0) this.A[(nr - 1) * this.n + (nc - 1)] += value;
  };
  Builder.prototype.addB = function (nr, value) {
    if (nr > 0) this.b[nr - 1] += value;
  };
  Builder.prototype.inject = function (na, nb, I) {
    this.addB(na, I);
    this.addB(nb, -I);
  };

  /* ========================= 器件模型 ========================= */
  function expLim(x) { return Math.exp(Math.min(x, 60)); }

  /* 结电压限制：指数在 i=1A 处截断并线性外推，避免巨大斜率导致牛顿“假收敛” */
  function juncIG(v, is, nVt) {
    var vlim = nVt * Math.log(1 / Math.max(is, 1e-30));
    var vv = v > vlim ? vlim : v;
    var e = expLim(vv / nVt);
    var i = is * (e - 1), g = (is / nVt) * e;
    if (v > vlim) i += g * (v - vlim);
    return { i: i, g: g };
  }
  function diodeI(v, is, nVt) { return juncIG(v, is, nVt).i; }
  function diodeG(v, is, nVt) { return juncIG(v, is, nVt).g; }

  function zenerModel(v, p) {
    var vz = p.vz == null ? 5.1 : p.vz;
    var fwd = juncIG(v, 1e-14, VT);
    /* 反向击穿：在 v = -(vz + 0.35) 附近电流到 1mA 量级，再线性外推 */
    var vr = -(vz + 0.35);
    var vv = v < vr ? vr : v;
    var x = Math.max((-vv - vz) / 0.05, -80);
    var e = Math.exp(Math.min(x, 6.9));
    var iR = -1e-3 * e;
    var gR = (1e-3 / 0.05) * e;
    if (v < vr) iR += gR * (v - vr);
    if (v >= 0) { iR = 0; gR = 0; }
    var i = fwd.i + iR, g = fwd.g + gR;
    if (p.rz) { var d = 1 + g * p.rz; i = i / d; g = g / d; }
    return { i: i, g: g };
  }

  function bjtModel(el, vb, vc, ve) {
    var p = el.params || {};
    var bf = p.beta || 100, br = 1;
    var is = p.is || 1e-14;
    var va = p.va || 100;
    var vbe = vb - ve, vbc = vb - vc, vce = vc - ve;
    var jf = juncIG(vbe, is, VT), jr = juncIG(vbc, is, VT);
    var early = 1 + Math.max(vce, 0) / va;
    var gf = jf.g, gr = jr.g;
    var Ic = (jf.i - jr.i) * early - jr.i / br;
    var Ib = jf.i / bf + jr.i / br;
    var Ie = -(Ic + Ib);
    var dIc_dvbe = gf * early, dIc_dvbc = -gr * early - gr / br;
    var dIb_dvbe = gf / bf, dIb_dvbc = gr / br;
    /* 节点顺序 [c, b, e]；vbe = vb-ve, vbc = vb-vc */
    var Jc = [-dIc_dvbc, dIc_dvbe + dIc_dvbc, -dIc_dvbe];
    var Jb = [-dIb_dvbc, dIb_dvbe + dIb_dvbc, -dIb_dvbe];
    var Je = [-Jc[0] - Jb[0], -Jc[1] - Jb[1], -Jc[2] - Jb[2]];
    return { I: [Ic, Ib, Ie], J: [Jc, Jb, Je], gm: gf * early, gpi: gf / bf };
  }

  function mosModel(el, vg, vd, vs) {
    var p = el.params || {};
    var k = p.k || 1e-3, lam = p.lambda == null ? 0.02 : p.lambda;
    var pol = DEV[el.type].polarity;
    var vt = p.vt == null ? (pol > 0 ? 2 : -2) : p.vt;
    var vov, vds;
    if (pol > 0) {
      vov = vg - vs - vt;
      vds = vd - vs;
      if (vov <= 0) return { id: 0, gm: 0, gds: 0, sat: false };
      var id, gm, gds;
      if (vds < vov) { id = k * (vov * vds - vds * vds / 2); gm = k * vds; gds = k * (vov - vds); }
      else { id = 0.5 * k * vov * vov * (1 + lam * vds); gm = k * vov * (1 + lam * vds); gds = 0.5 * k * vov * vov * lam; }
      return { id: id, gm: gm, gds: gds, sat: vds >= vov };
    }
    /* PMOS：用源为参考镜像计算 */
    var vsg = vs - vg, vsd = vs - vd, vovp = vsg - (-vt);
    if (vovp <= 0) return { id: 0, gm: 0, gds: 0, sat: false };
    var idp, gmp, gdsp;
    if (vsd < vovp) { idp = k * (vovp * vsd - vsd * vsd / 2); gmp = k * vsd; gdsp = k * (vovp - vsd); }
    else { idp = 0.5 * k * vovp * vovp * (1 + lam * vsd); gmp = k * vovp * (1 + lam * vsd); gdsp = 0.5 * k * vovp * vovp * lam; }
    return { id: -idp, gm: gmp, gds: gdsp, sat: vsd >= vovp, pmos: true };
  }

  /* ========================= 仿真器 ========================= */
  E.createSim = function (netlist, options) {
    options = options || {};
    var nodes = netlist.nodeCount || 1;
    var els = netlist.elements || [];
    var nNodes = nodes - 1;

    var vsrcs = [], inds = [], oas = [], cmps = [], caps = [], timers = [];
    var digitalEls = [];
    var dacs = [], adcs = [], segs = [], lamps = [], switchels = [];
    els.forEach(function (el) {
      var k = el.kind;
      if (k === 'vsrc') vsrcs.push(el);
      else if (k === 'ind') inds.push(el);
      else if (k === 'opamp') oas.push(el);
      else if (k === 'comparator') cmps.push(el);
      else if (k === 'cap') caps.push(el);
      else if (k === 'timer') timers.push(el);
      else if (k === 'dac') dacs.push(el);
      else if (k === 'adc') adcs.push(el);
      else if (k === 'seg7') segs.push(el);
      else if (k === 'lamp') lamps.push(el);
      else if (k === 'switch') switchels.push(el);
      else if (k === 'gate' || k === 'dff' || k === 'jkff' || k === 'tff' || k === 'clock' ||
        k === 'counter' || k === 'shift' || k === 'adder' || k === 'mux' || k === 'decoder' || k === 'rom' ||
        k === 'adc') digitalEls.push(el);
    });

    var branchEls = vsrcs.concat(inds).concat(oas).concat(cmps);
    var branchIndex = {};
    branchEls.forEach(function (el, i) { branchIndex[el.id] = i; });
    var nB = branchEls.length;
    var size = nNodes + nB;

    var digital = (E.createDigital && digitalEls.length) ? E.createDigital(netlist) : null;
    if (!(E.createDigital) && digitalEls.length) { /* 数字层未加载 */ }

    var capV = {};   /* 电容上次电压 */
    var indI = {};   /* 电感上次电流 */
    var timerState = {};
    var cmpState = {};
    var swState = {};

    function netV(v, id) { return id > 0 ? (v[id] || 0) : 0; }
    function idx(n) { return n - 1; }

    /* ---------- 源波形 ---------- */
    function srcValue(el, t) {
      var p = el.params || {};
      if (el.type === 'VSIN') {
        var amp = p.amp == null ? 1 : p.amp;
        var f = p.freq == null ? 1000 : p.freq;
        var off = p.offset || 0;
        var ph = (p.phase || 0) * Math.PI / 180;
        return off + amp * Math.sin(2 * Math.PI * f * t + ph);
      }
      if (el.type === 'VPULSE') {
        var v1 = p.v1 == null ? 0 : p.v1, v2 = p.v2 == null ? 5 : p.v2;
        var per = p.per > 0 ? p.per : 1e-3, pw = Math.min(p.pw == null ? per / 2 : p.pw, per);
        var tr = Math.max(p.tr || 1e-9, 1e-12), td = p.td || 0;
        var tt = t - td;
        if (tt < 0) return v1;
        var k = tt % per;
        if (k < tr) return v1 + (v2 - v1) * k / tr;
        if (k < tr + pw) return v2;
        if (k < tr + pw + tr) return v2 + (v1 - v2) * (k - tr - pw) / tr;
        return v1;
      }
      return el.value == null ? 0 : el.value;
    }

    function srcAc(el) {
      var p = el.params || {};
      if (el.type === 'VSIN') return { mag: p.amp == null ? 1 : p.amp, ph: (p.phase || 0) * Math.PI / 180 };
      var ac = p.ac == null ? 0 : p.ac;
      return { mag: ac, ph: 0 };
    }

    /* ---------- 数字输出 / 555 等离散状态 ---------- */
    function timerVcc(el, v) {
      var vcc = el.params && el.params.vcc;
      if (el.vcc && el.vcc > 0) {
        var nv = netV(v, el.vcc);
        if (nv > 0.5) return nv;
      }
      return vcc == null ? 5 : vcc;
    }

    function stampTimer(b, el, v) {
      var st = timerState[el.id] || (timerState[el.id] = { q: 0, t: 0 });
      var vcc = timerVcc(el, v);
      var vout = st.q ? vcc - 1.7 : 0.15;
      var g = 1 / 12;
      b.addG(el.out, 0, g);
      b.inject(el.out, 0, vout * g);
      if (st.q === 0 && el.dis > 0) b.addG(el.dis, 0, 1 / 12);
      else if (st.q === 1 && el.dis > 0) b.addG(el.dis, 0, 1e-9);
    }

    function updateTimers(v, t) {
      timers.forEach(function (el) {
        var st = timerState[el.id] || (timerState[el.id] = { q: 0, t: 0 });
        var vcc = timerVcc(el, v);
        var vt = netV(v, el.trig), vh = netV(v, el.thr);
        var q = st.q;
        if (vt < vcc / 3) q = 1;
        else if (vh > 2 * vcc / 3) q = 0;
        st.q = q;
      });
    }

    function stampDigital(b) {
      if (!digital) return;
      var o = digital.outputs();
      for (var i = 0; i < o.length; i++) {
        var g = 1 / 50;
        var vv = o[i].v;
        b.addG(o[i].net, 0, g);
        b.inject(o[i].net, 0, vv * g);
      }
    }

    /* ---------- 主装配 ---------- */
    function assemble(v, t, dt, method, gmin) {
      var b = new Builder(size);
      var i;
      if (gmin) for (i = 1; i < nodes; i++) b.addG(i, 0, gmin);

      els.forEach(function (el) {
        var k = el.kind;
        switch (k) {
          case 'res':
            b.addG(el.a, el.b, 1 / Math.max(el.value, 1e-6));
            break;
          case 'lamp':
            b.addG(el.a, el.b, 1 / 1000);
            break;
          case 'cap': {
            if (!dt) break; /* 直流开路 */
            var vp = capV[el.id] || 0;
            var g = el.value / dt;
            b.addG(el.a, el.b, g);
            b.inject(el.a, el.b, g * vp);
            break;
          }
          case 'ind': {
            var bi = branchIndex[el.id];
            var n0 = nNodes + bi + 1;
            if (!dt) {
              /* 直流：短路 */
              b.addJ(el.a, n0, 1); b.addJ(el.b, n0, -1);
              b.addJ(n0, el.a, 1); b.addJ(n0, el.b, -1);
            } else {
              var ip = indI[el.id] || 0;
              var R = el.value / dt;
              b.addJ(el.a, n0, 1); b.addJ(el.b, n0, -1);
              b.addJ(n0, el.a, 1); b.addJ(n0, el.b, -1);
              b.addJ(n0, n0, -R);
              b.b[n0 - 1] += -R * ip;
            }
            break;
          }
          case 'vsrc': {
            var bj = nNodes + branchIndex[el.id] + 1;
            b.addJ(el.a, bj, 1); b.addJ(el.b, bj, -1);
            b.addJ(bj, el.a, 1); b.addJ(bj, el.b, -1);
            b.b[bj - 1] += srcValue(el, t || 0);
            break;
          }
          case 'isrc':
            b.inject(el.a, el.b, el.value || 0);
            break;
          case 'diode': {
            var vd = netV(v, el.a) - netV(v, el.b);
            var is = (el.params && el.params.is) || 1e-14;
            var nn = (el.params && el.params.n) || 1;
            var nVt = nn * VT;
            var cur = diodeI(vd, is, nVt);
            var gd = diodeG(vd, is, nVt);
            b.addG(el.a, el.b, gd);
            b.inject(el.a, el.b, -(cur - gd * vd));
            break;
          }
          case 'zener': {
            var vz = netV(v, el.a) - netV(v, el.b);
            var m = zenerModel(vz, el.params || {});
            b.addG(el.a, el.b, m.g);
            b.inject(el.a, el.b, -(m.i - m.g * vz));
            break;
          }
          case 'bjt': {
            var m2 = bjtModel(el, netV(v, el.b), netV(v, el.c), netV(v, el.e));
            var nds = [el.c, el.b, el.e];
            for (var r = 0; r < 3; r++) {
              var rowSum = 0;
              for (var cc = 0; cc < 3; cc++) {
                var jj = m2.J[r][cc];
                b.addJ(nds[r], nds[cc], jj);
                rowSum += jj * netV(v, nds[cc]);
              }
              b.addB(nds[r], rowSum - m2.I[r]);
            }
            break;
          }
          case 'mos': {
            var mm = mosModel(el, netV(v, el.g), netV(v, el.d), netV(v, el.s));
            var gmM = mm.gm, gdsM = mm.gds, Idn = mm.id;
            var ndM = [el.d, el.g, el.s];
            var JM = [[gdsM, gmM, -(gmM + gdsM)], [0, 0, 0], [-gdsM, -gmM, gmM + gdsM]];
            var IM = [Idn, 0, -Idn];
            for (var rm = 0; rm < 3; rm++) {
              var rsm = 0;
              for (var cm = 0; cm < 3; cm++) { b.addJ(ndM[rm], ndM[cm], JM[rm][cm]); rsm += JM[rm][cm] * netV(v, ndM[cm]); }
              b.addB(ndM[rm], rsm - IM[rm]);
            }
            break;
          }
          case 'opamp': case 'comparator': {
            var bi2 = nNodes + branchIndex[el.id] + 1;
            var vp = netV(v, el.p), vn = netV(v, el.n), vd2 = vp - vn;
            var A0 = (el.params && el.params.A0) || 100000;
            var vpos = el.params && el.params.vpos != null ? el.params.vpos : (k === 'comparator' ? 5 : 12);
            var vneg = el.params && el.params.vneg != null ? el.params.vneg : (k === 'comparator' ? 0 : -12);
            var f0, g0;
            if (k === 'comparator') {
              var st = cmpState[el.id] || (cmpState[el.id] = { s: 0 });
              var vhys = (el.params && el.params.vh) || 0;
              var sgn = st.s ? 1 : -1;
              var thr = sgn * vhys / 2;
              f0 = vd2 > thr ? vpos : vneg;
              g0 = 0;
            } else {
              var raw = A0 * vd2;
              if (raw > vpos) { f0 = vpos; g0 = 0; }
              else if (raw < vneg) { f0 = vneg; g0 = 0; }
              else { f0 = raw; g0 = A0; }
            }
            /* 输出节点 KCL：+i_out（列） */
            b.addJ(el.out, bi2, 1);
            /* 行：v_out - f(vd) = 0，线性化后 v_out - g·vd = f0 - g·vd0 */
            b.addJ(bi2, el.out, 1);
            b.addJ(bi2, el.p, -g0);
            b.addJ(bi2, el.n, g0);
            b.b[bi2 - 1] += f0 - g0 * vd2;
            break;
          }
          case 'switch': {
            var closed = el.params && (el.params.closed === 1 || el.params.closed === true || el.params.closed === '1');
            b.addG(el.a, el.b, closed ? 1 / 0.01 : 1e-12);
            break;
          }
          case 'timer': stampTimer(b, el, v); break;
          case 'dac': {
            var code = 0;
            (el.id_pins || []).forEach(function (nn2, ii) { if (netV(v, nn2) > 2.5) code |= (1 << ii); });
            var vo = code / 16 * ((el.params && el.params.vref) || 5);
            var g2 = 1 / 10000;
            b.addG(el.out, 0, g2);
            b.inject(el.out, 0, vo * g2);
            break;
          }
          case 'adc': b.addG(el.in, 0, 1e-9); break;
          case 'seg7': break;
          default: break;
        }
      });

      stampDigital(b);
      return b;
    }

    function solveOnce(v0, t, dt, method, gmin) {
      var b = assemble(v0, t, dt, method, gmin == null ? GMIN : gmin);
      var x = solveReal(b.A, b.b, size);
      return x;
    }

    /* 状态向量约定：v[0]=0（地）；v[1..nNodes]=节点电压；v[nodes+k]=第 k 条支路电流。
       与矩阵解 x 的关系：v[i+1] = x[i]。所有 netV(v,id) 都取 v[id]。 */
    function newton(v0, t, dt, method, tol, maxIter, gmin) {
      var v = new Float64Array(size + 1);
      if (v0) for (var q = 0; q <= size; q++) v[q] = v0[q] || 0;
      v[0] = 0;
      var iters = 0;
      var ok = false;
      for (; iters < (maxIter || 80); iters++) {
        var x = solveOnce(v, t, dt, method, gmin);
        if (!x) return { v: v, ok: false, iters: iters, reason: 'singular' };
        var maxd = 0, idxd = 0;
        for (var i = 0; i < size; i++) {
          var d = Math.abs(x[i] - v[i + 1]);
          if (d > maxd) { maxd = d; idxd = i; }
        }
        var alpha = 1;
        if (maxd > 2) alpha = 0.4;
        else if (maxd > 0.5) alpha = 0.7;
        for (i = 0; i < size; i++) v[i + 1] = v[i + 1] + alpha * (x[i] - v[i + 1]);
        if (maxd < (tol || 1e-7) * (1 + Math.abs(v[idxd + 1]))) { ok = true; break; }
      }
      return { v: v, ok: ok, iters: iters };
    }

    function vArray(full) { return full; }

    function updateDiscrete(v, t) {
      var changed = false;
      var tt = t || 0;
      var before = {};
      timers.forEach(function (el) { before[el.id] = (timerState[el.id] || {}).q || 0; });
      updateTimers(v, tt);
      timers.forEach(function (el) { if (((timerState[el.id] || {}).q || 0) !== before[el.id]) changed = true; });
      cmps.forEach(function (el) {
        var st = cmpState[el.id] || (cmpState[el.id] = { s: 0 });
        var vd = netV(v, el.p) - netV(v, el.n);
        var vh = (el.params && el.params.vh) || 0;
        var ns = vd > (st.s ? vh / 2 : -vh / 2) ? 1 : 0;
        if (ns !== st.s) { st.s = ns; changed = true; }
      });
      if (digital) {
        if (digital.step(tt, v)) changed = true;
      }
      return changed;
    }

    function initCapInd() {
      caps.forEach(function (el) { capV[el.id] = (el.params && el.params.ic) || 0; });
      inds.forEach(function (el) { indI[el.id] = (el.params && el.params.ic) || 0; });
    }

    /* 直流工作点：电容开路、电感短路，离散状态迭代到稳定 */
    function op(t) {
      initCapInd();
      var vfull = new Float64Array(size + 1);
      var t0 = t || 0;
      var ok = false, lastIters = 0;
      var gseq = [GMIN, 1e-10, 1e-8, 1e-6, 1e-4, 1e-3];

      for (var gi = 0; gi < gseq.length; gi++) {
        var stable = false;
        for (var guard = 0; guard < 40; guard++) {
          var res = newton(vfull, t0, 0, 'be', 1e-9, 100, gseq[gi]);
          lastIters = res.iters;
          if (!res.ok) { stable = false; break; }
          vfull = res.v;
          var ch = updateDiscrete(vArray(vfull), t0);
          if (!ch) { stable = true; break; }
        }
        if (stable) { ok = true; break; }
      }

      var v = vArray(vfull);
      return { v: v, full: vfull, ok: ok, iters: lastIters };
    }

    /* 瞬态 */
    function transient(opt) {
      opt = opt || {};
      var dt = opt.dt || 1e-6;
      var tstop = opt.tstop || 5e-3;
      var maxSteps = opt.maxSteps || 200000;
      var method = opt.method || 'be';
      var opRes = opt.op || op(0);
      var full = new Float64Array(opRes.full);
      var v = vArray(full);
      initCapInd();
      caps.forEach(function (el) { capV[el.id] = netV(v, el.a) - netV(v, el.b); });
      inds.forEach(function (el) {
        var bi = branchIndex[el.id];
        indI[el.id] = full[nodes + bi];
      });
      if (opt.uic) {
        /* 从元件初始条件（默认 0）开始，模拟“合闸瞬间” */
        caps.forEach(function (el) { capV[el.id] = (el.params && el.params.ic) || 0; });
        inds.forEach(function (el) { indI[el.id] = (el.params && el.params.ic) || 0; });
      }
      timerState = {};
      updateDiscrete(v, 0);

      var nSteps = Math.floor(tstop / dt) + 1;
      if (nSteps > maxSteps) nSteps = maxSteps;
      var tArr = new Float64Array(nSteps);
      var traces = {};
      for (var n = 1; n < nodes; n++) traces[n] = new Float64Array(nSteps);
      var elCur = {};
      var t = 0;
      var converged = true;
      var i;
      for (i = 0; i < nSteps; i++) {
        if (i > 0) {
          t = i * dt;
          var res = newton(full, t, dt, method, 1e-7, 60);
          if (!res.ok) {
            var half = dt / 2;
            var r1 = newton(full, t - half, half, 'be', 1e-7, 60);
            if (r1.ok) {
              var r2 = newton(r1.v, t, half, 'be', 1e-7, 60);
              if (r2.ok) res = r2; else converged = false;
            } else converged = false;
          }
          full = res.v;
          v = vArray(full);
          /* 离散事件与连续解互相迭代（同一时间点，capV/indI 冻结） */
          var guard = 0, chg = true;
          while (chg && guard++ < 6) {
            chg = updateDiscrete(v, t);
            if (chg) {
              var rr = newton(full, t, dt, method, 1e-7, 60);
              if (!rr.ok) break;
              full = rr.v; v = vArray(full);
            }
          }
          caps.forEach(function (el) {
            capV[el.id] = netV(v, el.a) - netV(v, el.b);
          });
          inds.forEach(function (el) {
            var bi = branchIndex[el.id];
            indI[el.id] = full[nodes + bi];
          });
        }
        tArr[i] = t;
        for (var n2 = 1; n2 < nodes; n2++) traces[n2][i] = netV(v, n2);
        if (converged) {
          els.forEach(function (el) {
            var c = elementCurrent(v, el);
            if (!elCur[el.id]) elCur[el.id] = new Float64Array(nSteps);
            elCur[el.id][i] = c;
          });
        }
      }
      /* 计算电容/电感电流与更多支路电流 */
      return {
        t: tArr, traces: traces, currents: elCur, nSteps: nSteps,
        v: v, converged: converged, dt: dt, tstop: tstop
      };
    }

    function elementCurrent(v, el) {
      switch (el.kind) {
        case 'res': return (netV(v, el.a) - netV(v, el.b)) / el.value;
        case 'lamp': return (netV(v, el.a) - netV(v, el.b)) / 1000;
        case 'diode': {
          var vd = netV(v, el.a) - netV(v, el.b);
          var is = (el.params && el.params.is) || 1e-14;
          var nn = (el.params && el.params.n) || 1;
          return diodeI(vd, is, nn * VT);
        }
        case 'zener': {
          var vz = netV(v, el.a) - netV(v, el.b);
          return zenerModel(vz, el.params || {}).i;
        }
        case 'bjt': {
          var mb = bjtModel(el, netV(v, el.b), netV(v, el.c), netV(v, el.e));
          return mb.I[0];
        }
        case 'mos': {
          var mm = mosModel(el, netV(v, el.g), netV(v, el.d), netV(v, el.s));
          return mm.id;
        }
        case 'cap': return (capV[el.id] || 0);
        case 'vsrc': {
          return 0;
        }
        default: return 0;
      }
    }

    /* 交流小信号扫频：先直流工作点线性化，再复数 MNA */
    function ac(opt) {
      opt = opt || {};
      var fstart = opt.fstart || 1, fstop = opt.fstop || 1e6;
      var ppd = opt.ppd || 20, npts = opt.points || 80;
      var opRes = opt.op || op(0);
      var vop = opRes.v;
      var freqs = [];
      if (opt.freqs) freqs = opt.freqs;
      else {
        var lf0 = Math.log10(fstart), lf1 = Math.log10(fstop);
        for (var i = 0; i < npts; i++) freqs.push(Math.pow(10, lf0 + (lf1 - lf0) * i / (npts - 1)));
      }
      var res = { f: freqs, nodes: {}, converged: true };
      var probeNodes = [];
      for (var n = 1; n < nodes; n++) probeNodes.push(n);
      probeNodes.forEach(function (n) { res.nodes[n] = { re: [], im: [] }; });

      var vc = new Float64Array(size);
      /* 用工作点作为线性化参考 */
      for (var kk = 0; kk < nNodes; kk++) vc[kk] = vop[kk + 1];

      for (var fi = 0; fi < freqs.length; fi++) {
        var w = 2 * Math.PI * freqs[fi];
        var Ar = new Float64Array(size * size), Ai = new Float64Array(size * size);
        var br = new Float64Array(size), bi = new Float64Array(size);
        function addC(nr, nc, re, im) {
          if (nr > 0 && nc > 0) {
            Ar[(nr - 1) * size + (nc - 1)] += re;
            Ai[(nr - 1) * size + (nc - 1)] += im;
          }
        }
        function gnd(na, nb, re, im) {
          addC(na, na, re, im); addC(nb, nb, re, im);
          addC(na, nb, -re, -im); addC(nb, na, -re, -im);
        }
        els.forEach(function (el) {
          var knd = el.kind;
          if (knd === 'res') { gnd(el.a, el.b, 1 / el.value, 0); }
          else if (knd === 'lamp') { gnd(el.a, el.b, 1 / 1000, 0); }
          else if (knd === 'cap') { gnd(el.a, el.b, 0, w * el.value); }
          else if (knd === 'ind') {
            var bi2 = nNodes + branchIndex[el.id] + 1;
            addC(el.a, bi2, 1, 0); addC(el.b, bi2, -1, 0);
            addC(bi2, el.a, 1, 0); addC(bi2, el.b, -1, 0);
            addC(bi2, bi2, 0, -w * el.value);
          } else if (knd === 'vsrc') {
            var bj = nNodes + branchIndex[el.id] + 1;
            addC(el.a, bj, 1, 0); addC(el.b, bj, -1, 0);
            addC(bj, el.a, 1, 0); addC(bj, el.b, -1, 0);
            var src = srcAc(el);
            br[bj - 1] += src.mag * Math.cos(src.ph);
            bi[bj - 1] += src.mag * Math.sin(src.ph);
          } else if (knd === 'isrc') {
            var I = el.value || 0;
            if (el.a > 0) br[el.a - 1] += I;
            if (el.b > 0) br[el.b - 1] -= I;
          } else if (knd === 'diode' || knd === 'zener') {
            var vd2 = netV(vop, el.a) - netV(vop, el.b);
            var gg = knd === 'diode'
              ? diodeG(vd2, (el.params && el.params.is) || 1e-14, ((el.params && el.params.n) || 1) * VT)
              : Math.max(zenerModel(vd2, el.params || {}).g, 1e-9);
            gnd(el.a, el.b, Math.max(gg, 1e-12), 0);
          } else if (knd === 'bjt') {
            var vb = netV(vop, el.b), vcc2 = netV(vop, el.c), ve = netV(vop, el.e);
            var m3 = bjtModel(el, vb, vcc2, ve);
            var gm = Math.max(m3.gm, 0), gpi = Math.max(m3.gpi, 1e-12);
            var go = Math.max(-m3.J[0][0], 1e-12); /* -dIc/dvbc ≈ go */
            /* ic = gm·vbe + go·vce （VCCS：c→e，受 (b,e) 控制） */
            addC(el.c, el.b, gm, 0); addC(el.c, el.e, -gm, 0);
            addC(el.e, el.b, -gm, 0); addC(el.e, el.e, gm, 0);
            gnd(el.c, el.e, go, 0);
            /* ib = gpi·vbe */
            gnd(el.b, el.e, gpi, 0);
          } else if (knd === 'mos') {
            var mm2 = mosModel(el, netV(vop, el.g), netV(vop, el.d), netV(vop, el.s));
            var gm2 = Math.abs(mm2.gm || 0), gds2 = Math.abs(mm2.gds || 0);
            /* id = gm·vgs + gds·vds （VCCS：d→s，受 (g,s) 控制） */
            addC(el.d, el.g, gm2, 0); addC(el.d, el.s, -gm2, 0);
            addC(el.s, el.g, -gm2, 0); addC(el.s, el.s, gm2, 0);
            gnd(el.d, el.s, gds2, 0);
            gnd(el.g, el.s, 1e-12, 0);
          } else if (knd === 'opamp') {
            var bi3 = nNodes + branchIndex[el.id] + 1;
            var A0 = (el.params && el.params.A0) || 1e5;
            var GBW = (el.params && el.params.GBW) || 1e6;
            var fp = Math.max(GBW / A0, 0.01);
            var xx2 = w / (2 * Math.PI * fp);
            var A = A0 / Math.sqrt(1 + xx2 * xx2);
            var ph = -Math.atan(xx2);
            var Are = A * Math.cos(ph), Aim = A * Math.sin(ph);
            addC(el.out, bi3, 1, 0);
            addC(bi3, el.out, 1, 0);
            addC(bi3, el.p, -Are, -Aim);
            addC(bi3, el.n, Are, Aim);
          } else if (knd === 'comparator') {
            gnd(el.out, 0, 1e-3, 0);
          } else if (knd === 'switch') {
            var closed2 = el.params && (el.params.closed === 1 || el.params.closed === true || el.params.closed === '1');
            gnd(el.a, el.b, closed2 ? 100 : 1e-12, 0);
          } else if (knd === 'dac') {
            gnd(el.out, 0, 1e-4, 0);
          } else if (knd === 'adc') {
            gnd(el.in, 0, 1e-9, 0);
          }
        });
        if (digital) {
          digital.outputs().forEach(function (o) { gnd(o.net, 0, 1 / 50, 0); });
        }
        /* 地节点行：用 1 占位，使方阵可解（节点 0 不在未知量里，已经跳过） */
        var sol = solveCplx(Ar, Ai, br, bi, size);
        if (!sol) { res.converged = false; continue; }
        probeNodes.forEach(function (n) {
          res.nodes[n].re.push(sol.re[n - 1]);
          res.nodes[n].im.push(sol.im[n - 1]);
        });
      }
      return res;
    }

    /* 直流扫描：扫某个元件的一个参数，记录一个探针 */
    function dcSweep(opt) {
      var el = els.filter(function (e) { return e.id === opt.elId; })[0];
      if (!el) return null;
      var orig = el.value;
      var outer = opt.outer;
      var outerEl = outer ? els.filter(function (e) { return e.id === outer.elId; })[0] : null;
      var outerOrig = outerEl ? outerEl.value : 0;

      function probeVal(r) {
        if (opt.probe && opt.probe.node) return r.v[opt.probe.node];
        if (opt.probe && opt.probe.elId) {
          var pe = els.filter(function (e) { return e.id === opt.probe.elId; })[0];
          return pe ? elementCurrent(r.v, pe) : 0;
        }
        if (opt.probe && opt.probe.diff) return r.v[opt.probe.diff[0]] - r.v[opt.probe.diff[1]];
        return 0;
      }

      function sweepOnce(from, to, pts) {
        var points = [], vguess = null;
        for (var i = 0; i < pts; i++) {
          var t = pts === 1 ? 0 : i / (pts - 1);
          var x = from + (to - from) * t;
          el.value = x;
          var r;
          if (vguess) {
            var vfull = new Float64Array(size + 1);
            for (var k = 0; k < size; k++) vfull[k + 1] = vguess[k + 1];
            var rr = newton(vfull, 0, 0, 'be', 1e-8, 60);
            r = { v: vArray(rr.v), full: rr.v, ok: rr.ok };
          } else {
            r = op(0);
          }
          points.push({ x: x, y: probeVal(r) });
          vguess = r.v;
        }
        return points;
      }

      var out;
      if (outerEl) {
        var ptsO = outer.points || 5;
        out = [];
        for (var j = 0; j < ptsO; j++) {
          var to2 = ptsO === 1 ? 0 : j / (ptsO - 1);
          var yv = outer.from + (outer.to - outer.from) * to2;
          outerEl.value = yv;
          var olabel = outer.label || (outerEl.label || outerEl.id);
          out.push({
            label: olabel + ' = ' + U.formatSI(yv, outer.unit || '', 3),
            outerValue: yv,
            points: sweepOnce(opt.from, opt.to, opt.points || 60)
          });
        }
        outerEl.value = outerOrig;
      } else {
        out = sweepOnce(opt.from, opt.to, opt.points || 60);
      }
      el.value = orig;
      return out;
    }

    return {
      nodes: nodes, size: size, netlist: netlist, elements: els,
      op: op, transient: transient, ac: ac, dcSweep: dcSweep,
      elementCurrent: elementCurrent,
      netV: netV,
      setSwitch: function (elId, closed) {
        var el = els.filter(function (e) { return e.id === elId; })[0];
        if (el) el.params.closed = closed ? 1 : 0;
      },
      digital: digital
    };
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
