/* 仪器工作台：示波器 / 万用表 / 波特图 / 逻辑分析仪 / 真值表 / 实验报告 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var CI = (NS.instruments = {});
  var U = NS.util, M = NS.measure;
  var COLORS = ['#35e0ff', '#9b8cff', '#ffd166', '#ff6b8a', '#4ade80', '#fb923c', '#f472b6', '#a3e635'];

  var state = {
    tab: 'scope',
    ch1: null, ch2: null,
    win: 1,
    meter: { kind: 'vdc', net: null },
    bode: { net: null, f1: 10, f2: 1e6, pts: 41, auto: true },
    logicMax: 8,
    truth: { selected: {} },
    reportHtml: ''
  };
  var rootEl = null, ed = null;

  function ctx() { return ed && ed.ctx ? ed.ctx() : null; }

  function netName(net, id) {
    if (id === 0) return 'GND';
    var n = net && net.nets ? net.nets[id] : null;
    if (n && n.pins && n.pins.length) {
      var best = null;
      n.pins.forEach(function (p) { if (!best || p.compId.length < best.length) best = p.compId; });
      return best;
    }
    return 'N' + id;
  }

  function netOptions(net, sel) {
    var c = ctx();
    var N = c && c.net ? c.net.nodeCount : 1;
    var h = '';
    for (var i = 1; i < N; i++) {
      var nm = netName(net, i);
      h += '<option value="' + i + '"' + (String(sel) === String(i) ? ' selected' : '') + '>' + U.escapeHtml(nm) + '</option>';
    }
    return h;
  }

  function btn(tab, label) {
    return '<button class="tab-btn' + (state.tab === tab ? ' active' : '') + '" data-itab="' + tab + '">' + label + '</button>';
  }

  /* ---------------- 示波器 ---------------- */
  function renderScope(c) {
    var res = c.res, net = c.net;
    var h = '<div class="inst-row">';
    h += '<label>CH1 <select data-ich="1">' + netOptions(net, state.ch1) + '</select></label>';
    h += '<label>CH2 <select data-ich="2">' + netOptions(net, state.ch2) + '</select></label>';
    h += '<label>时间窗 <select data-iwin>' +
      '<option value="1"' + (state.win === 1 ? ' selected' : '') + '>全程</option>' +
      '<option value="0.5"' + (state.win === 0.5 ? ' selected' : '') + '>后半</option>' +
      '<option value="0.25"' + (state.win === 0.25 ? ' selected' : '') + '>最后 1/4</option></select></label>';
    h += '</div>';
    if (!res || res.mode !== 'tran') {
      h += '<div class="inst-empty">还没有时域仿真数据。点击顶部「运行」——含电容/电感/交流源/脉冲源的电路会自动做瞬态分析，纯电阻电路做直流工作点分析（示波器无波形，请看万用表）。</div>';
      return h;
    }
    var tr = res.tr, t = tr.t, n = t.length;
    var i0 = Math.max(0, Math.floor(n * (1 - state.win)));
    var F = function (v) { return U.formatSI(v, 'V', 3); };
    var chans = [];
    if (state.ch1 == null) state.ch1 = 1;
    if (state.ch2 == null) state.ch2 = null;
    [state.ch1, state.ch2].forEach(function (id, k) {
      if (id == null || id === '' || !tr.traces[id]) return;
      chans.push({ net: +id, y: tr.traces[id], color: COLORS[k], label: (k ? 'CH2 ' : 'CH1 ') + netName(net, +id) });
    });
    if (!chans.length) return h + '<div class="inst-empty">请选择一个通道。</div>';
    var ymin = Infinity, ymax = -Infinity;
    chans.forEach(function (ch) {
      for (var i = i0; i < n; i++) { if (ch.y[i] < ymin) ymin = ch.y[i]; if (ch.y[i] > ymax) ymax = ch.y[i]; }
    });
    if (!isFinite(ymin)) { ymin = -1; ymax = 1; }
    var span = ymax - ymin;
    if (span < 1e-6) { span = 1; ymin -= 0.5; ymax += 0.5; }
    var y0 = ymin - span * 0.1, y1 = ymax + span * 0.1;
    var W = 900, H = 240, PL = 56, PR = 12, PT = 12, PB = 26;
    var svg = '<svg class="scope-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
    /* 网格 */
    for (var g = 0; g <= 8; g++) {
      var gx = PL + (W - PL - PR) * g / 8;
      svg += '<line x1="' + gx + '" y1="' + PT + '" x2="' + gx + '" y2="' + (H - PB) + '" class="grid-line' + (g === 4 ? ' mid' : '') + '"/>';
    }
    for (g = 0; g <= 5; g++) {
      var gy = PT + (H - PT - PB) * g / 5;
      svg += '<line x1="' + PL + '" y1="' + gy + '" x2="' + (W - PR) + '" y2="' + gy + '" class="grid-line' + (g === 2 ? ' mid' : '') + '"/>';
      var val = y1 - (y1 - y0) * g / 5;
      svg += '<text x="' + (PL - 6) + '" y="' + (gy + 4) + '" class="axis-txt" text-anchor="end">' + F(val) + '</text>';
    }
    svg += '<text x="' + (PL - 48) + '" y="' + (PT + 10) + '" class="axis-txt">V</text>';
    var t0 = t[i0], t1 = t[n - 1];
    for (g = 0; g <= 4; g++) {
      var tt = t0 + (t1 - t0) * g / 4;
      var tx = PL + (W - PL - PR) * g / 4;
      svg += '<text x="' + tx + '" y="' + (H - 8) + '" class="axis-txt" text-anchor="middle">' + U.formatSI(tt, 's', 3) + '</text>';
    }
    chans.forEach(function (ch) {
      var step = Math.max(1, Math.floor((n - i0) / 500));
      var d = '';
      for (var i = i0; i < n; i += step) {
        var px = PL + (t[i] - t0) / (t1 - t0 || 1) * (W - PL - PR);
        var py = PT + (y1 - ch.y[i]) / (y1 - y0) * (H - PT - PB);
        d += (d ? ' L' : 'M') + px.toFixed(1) + ',' + py.toFixed(1);
      }
      svg += '<path d="' + d + '" fill="none" stroke="' + ch.color + '" stroke-width="1.8"/>';
    });
    svg += '</svg>';
    h += '<div class="scope-wrap">' + svg + '</div>';
    h += '<div class="scope-legend">' + chans.map(function (ch) { return '<span><i style="background:' + ch.color + '"></i>' + U.escapeHtml(ch.label) + '</span>'; }).join('') + '</div>';
    /* 自动量测 */
    h += '<div class="measure-grid">';
    chans.forEach(function (ch) {
      var a = M.analyze(t.slice(i0), ch.y.slice(i0));
      h += '<div class="measure-card"><h4>' + U.escapeHtml(ch.label) + '</h4><table>';
      h += '<tr><td>Vpp</td><td>' + F(a.vpp) + '</td><td>Vmax</td><td>' + F(a.vmax) + '</td></tr>';
      h += '<tr><td>Vmin</td><td>' + F(a.vmin) + '</td><td>Vavg</td><td>' + F(a.vavg) + '</td></tr>';
      h += '<tr><td>Vrms</td><td>' + F(a.vrms) + '</td><td>频率</td><td>' + (a.freq > 0 ? U.formatSI(a.freq, 'Hz', 3) : '—') + '</td></tr>';
      h += '<tr><td>周期</td><td>' + (a.period > 0 ? U.formatSI(a.period, 's', 3) : '—') + '</td><td>占空比</td><td>' + (a.freq > 0 ? a.duty.toFixed(1) + '%' : '—') + '</td></tr>';
      h += '<tr><td>上升时间</td><td>' + (a.riseTime > 0 ? U.formatSI(a.riseTime, 's', 2) : '—') + '</td><td>AC 有效值</td><td>' + F(a.acRms) + '</td></tr>';
      h += '</table></div>';
    });
    h += '</div>';
    if (chans.length >= 2) {
      var ph = M.phaseDiff(t.slice(i0), chans[0].y.slice(i0), chans[1].y.slice(i0));
      h += '<div class="inst-note">CH1 相对 CH2 相位差：<b>' + ph.deg.toFixed(1) + '°</b>（正=超前），波形相似度 ' + (Math.abs(ph.corr)).toFixed(2) + '</div>';
    }
    /* FFT 频谱 */
    var ch = chans[0];
    var spec = M.fft(t.slice(i0), ch.y.slice(i0));
    if (spec.length > 4) {
      var smax = 0;
      spec.forEach(function (s) { if (s.mag > smax) smax = s.mag; });
      if (smax > 1e-9) {
        var peaks = spec.slice().sort(function (a, b) { return b.mag - a.mag; }).slice(0, 5).filter(function (s) { return s.mag > smax * 0.08; });
        peaks.sort(function (a, b) { return a.f - b.f; });
        h += '<div class="inst-note">FFT 主频谱分量（' + U.escapeHtml(ch.label) + '）：' +
          peaks.map(function (s) { return U.formatSI(s.f, 'Hz', 3) + ' → ' + U.formatSI(s.mag, 'V', 2); }).join('，') + '</div>';
      }
    }
    return h;
  }

  /* ---------------- 万用表 ---------------- */
  function renderMeter(c) {
    var res = c.res, net = c.net;
    var h = '<div class="inst-row"><label>测量 <select data-imeter>' +
      '<option value="vdc"' + (state.meter.kind === 'vdc' ? ' selected' : '') + '>直流电压</option>' +
      '<option value="vac"' + (state.meter.kind === 'vac' ? ' selected' : '') + '>交流电压 (有效值)</option>' +
      '<option value="vpp"' + (state.meter.kind === 'vpp' ? ' selected' : '') + '>峰峰值</option>' +
      '<option value="freq"' + (state.meter.kind === 'freq' ? ' selected' : '') + '>频率</option>' +
      '<option value="idc"' + (state.meter.kind === 'idc' ? ' selected' : '') + '>直流电流</option>' +
      '</select></label>';
    h += '<label>' + (state.meter.kind === 'idc' ? '元件 ' : '测量点 ') + '<select data-inet>' + netOptions(net, state.meter.net) + '</select></label></div>';
    if (!res) return h + '<div class="inst-empty">先点击「运行」得到仿真结果。</div>';
    var val = 0, unit = 'V', label = '';
    if (state.meter.kind === 'idc') {
      if (res.mode === 'tran') {
        var elId = state.meter.el || (c.net.elements[0] && c.net.elements[0].id);
        var cur = res.tr.currents && res.tr.currents[elId];
        val = cur ? cur[cur.length - 1] : 0;
        label = '元件 ' + elId + ' 电流（末值）';
      } else {
        label = '直流工作点';
      }
      unit = 'A';
    } else {
      var id = +state.meter.net || 1;
      if (res.mode === 'tran') {
        var tr = res.tr, t = tr.t, y = tr.traces[id];
        if (!y) val = 0;
        else {
          var a = M.analyze(t, y);
          if (state.meter.kind === 'vdc') val = a.vavg;
          else if (state.meter.kind === 'vac') val = a.acRms;
          else if (state.meter.kind === 'vpp') val = a.vpp;
          else if (state.meter.kind === 'freq') { val = a.freq; unit = 'Hz'; }
        }
      } else {
        val = c.net.elements && res.sim ? res.sim.netV(res.v, id) : 0;
      }
      label = (state.meter.kind === 'freq' ? '' : '节点 ') + netName(net, id);
    }
    var disp = state.meter.kind === 'idc' ? U.formatSI(val, 'A', 4) : (unit === 'Hz' ? U.formatSI(val, 'Hz', 4) : U.formatSI(val, 'V', 4));
    h += '<div class="meter-display"><div class="meter-value">' + disp + '</div><div class="meter-label">' + U.escapeHtml(label) + '</div></div>';
    if (state.meter.kind === 'idc') {
      state.meter.el = state.meter.el || (net.elements[0] && net.elements[0].id);
      h += '<div class="inst-row"><label>元件 <select data-iel>' + net.elements.map(function (e) {
        return '<option value="' + e.id + '"' + (state.meter.el === e.id ? ' selected' : '') + '>' + U.escapeHtml(e.label || e.id) + '</option>';
      }).join('') + '</select></label></div>';
    }
    return h;
  }

  /* ---------------- 波特图 ---------------- */
  function renderBode(c) {
    var net = c.net, sim = c.sim;
    var h = '<div class="inst-row">';
    h += '<label>输出节点 <select data-ibode>' + netOptions(net, state.bode.net) + '</select></label>';
    h += '<label>起始 <input data-if1 type="text" value="' + state.bode.f1 + '" style="width:70px"> Hz</label>';
    h += '<label>终止 <input data-if2 type="text" value="' + state.bode.f2 + '" style="width:80px"> Hz</label>';
    h += '<button class="btn small" data-ibode-run>计算波特图</button></div>';
    if (!sim || !net) return h + '<div class="inst-empty">先运行电路，再点击「计算波特图」。需要电路中有幅值非 0 的 VSIN（作交流激励）或 VDC 的 AC 幅值非 0。</div>';
    var hasAc = net.elements.some(function (e) { return e.kind === 'vsrc' && ((e.type === 'VSIN' && (e.params.amp || 0) > 0) || (e.params.ac || 0) > 0); });
    if (!state.bodeResult && !hasAc) return h + '<div class="inst-empty">没有找到交流激励：把 VSIN 的幅值设为大于 0，或给 VDC 设置 AC 幅值。</div>';
    var r = state.bodeResult;
    if (!r) return h + '<div class="inst-empty">点击「计算波特图」，将在 ' + state.bode.f1 + ' Hz ~ ' + state.bode.f2 + ' Hz 对数扫描。</div>';
    var outId = state.bode.net && r.nodes[state.bode.net] ? state.bode.net : Object.keys(r.nodes)[0];
    var nd = r.nodes[outId];
    if (!nd) return h + '<div class="inst-empty">无数据。</div>';
    var mags = [], phs = [];
    for (var i = 0; i < r.f.length; i++) {
      var mag = Math.hypot(nd.re[i], nd.im[i]);
      mags.push(20 * Math.log10(Math.max(mag, 1e-12)));
      phs.push(Math.atan2(nd.im[i], nd.re[i]) * 180 / Math.PI);
    }
    var W = 900, H = 300, PL = 56, PR = 50, PT = 14, PB = 26;
    var midY = PT + (H - PT - PB) / 2;
    var lo = Math.log10(r.f[0]), hi = Math.log10(r.f[r.f.length - 1]);
    var mMin = Math.min.apply(null, mags), mMax = Math.max.apply(null, mags);
    if (mMax - mMin < 6) { mMax += 3; mMin -= 3; }
    var pad = (mMax - mMin) * 0.1; mMax += pad; mMin -= pad;
    var xOf = function (f) { return PL + (Math.log10(f) - lo) / (hi - lo) * (W - PL - PR); };
    var yMag = function (db) { return PT + (mMax - db) / (mMax - mMin) * (H - PT - PB); };
    var yPh = function (deg) { return PT + (180 - deg) / 360 * (H - PT - PB); };
    var svg = '<svg class="scope-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">';
    for (var g = 0; g <= 6; g++) {
      var gx = PL + (W - PL - PR) * g / 6;
      svg += '<line x1="' + gx + '" y1="' + PT + '" x2="' + gx + '" y2="' + (H - PB) + '" class="grid-line"/>';
      svg += '<text x="' + gx + '" y="' + (H - 8) + '" class="axis-txt" text-anchor="middle">' + U.formatSI(Math.pow(10, lo + (hi - lo) * g / 6), 'Hz', 2) + '</text>';
    }
    for (g = 0; g <= 4; g++) {
      var gy = PT + (H - PT - PB) * g / 4;
      svg += '<line x1="' + PL + '" y1="' + gy + '" x2="' + (W - PR) + '" y2="' + gy + '" class="grid-line"/>';
      svg += '<text x="' + (PL - 6) + '" y="' + (gy + 4) + '" class="axis-txt" text-anchor="end">' + (mMax - (mMax - mMin) * g / 4).toFixed(0) + ' dB</text>';
      svg += '<text x="' + (W - PR + 6) + '" y="' + (gy + 4) + '" class="axis-txt">' + (180 - 90 * g) + '°</text>';
    }
    var dM = '', dP = '';
    for (i = 0; i < r.f.length; i++) {
      dM += (i ? ' L' : 'M') + xOf(r.f[i]).toFixed(1) + ',' + yMag(mags[i]).toFixed(1);
      dP += (i ? ' L' : 'M') + xOf(r.f[i]).toFixed(1) + ',' + yPh(phs[i]).toFixed(1);
    }
    svg += '<path d="' + dM + '" fill="none" stroke="#35e0ff" stroke-width="2"/>';
    svg += '<path d="' + dP + '" fill="none" stroke="#9b8cff" stroke-width="1.6" stroke-dasharray="5 4"/>';
    svg += '</svg>';
    h += '<div class="scope-wrap">' + svg + '</div>';
    h += '<div class="scope-legend"><span><i style="background:#35e0ff"></i>幅频特性 (dB)</span><span><i style="background:#9b8cff"></i>相频特性 (°)</span><span>' + U.escapeHtml(netName(net, +outId)) + '</span></div>';
    /* 关键指标 */
    var lowGain = mags[0];
    var f3 = null;
    for (i = 0; i < r.f.length; i++) if (mags[i] < lowGain - 3.0103) { f3 = r.f[i]; break; }
    var uf = null;
    for (i = 0; i < r.f.length - 1; i++) {
      if (mags[i] >= 0 && mags[i + 1] < 0) {
        var frac = mags[i] / (mags[i] - mags[i + 1]);
        uf = { f: Math.pow(10, Math.log10(r.f[i]) + frac * (Math.log10(r.f[i + 1]) - Math.log10(r.f[i]))), ph: phs[i] + frac * (phs[i + 1] - phs[i]) };
        break;
      }
    }
    h += '<div class="measure-grid"><div class="measure-card"><table>';
    h += '<tr><td>低频增益</td><td>' + lowGain.toFixed(2) + ' dB (' + Math.pow(10, lowGain / 20).toFixed(2) + '×)</td></tr>';
    h += '<tr><td>-3 dB 带宽</td><td>' + (f3 ? U.formatSI(f3, 'Hz', 3) : '（在扫描范围内未降到 -3dB）') + '</td></tr>';
    h += '<tr><td>单位增益频率</td><td>' + (uf ? U.formatSI(uf.f, 'Hz', 3) + '，相位 ' + uf.ph.toFixed(1) + '°，相位裕度 ' + (180 + uf.ph).toFixed(1) + '°' : '—') + '</td></tr>';
    h += '</table></div></div>';
    return h;
  }

  /* ---------------- 逻辑分析仪 ---------------- */
  function logicNets(c) {
    var net = c.net, out = [];
    if (!net) return out;
    var driven = {};
    if (c.sim && c.sim.digital) c.sim.digital.outputs().forEach(function (o) { driven[o.net] = true; });
    net.elements.forEach(function (el) {
      if (['gate', 'dff', 'jkff', 'tff', 'clock', 'counter', 'shift', 'adder', 'mux', 'decoder', 'rom', 'adc'].indexOf(el.kind) >= 0) {
        (el.pins ? Object.keys(el.pins) : []).forEach(function (pn) {
          var n = el.pins[pn];
          if (!n) return;
          var name = netName(net, n);
          if (!out.some(function (x) { return x.id === n; })) out.push({ id: n, name: name, driven: !!driven[n] });
        });
      }
    });
    return out;
  }

  function renderLogic(c) {
    var res = c.res, net = c.net;
    if (!res || res.mode !== 'tran') return '<div class="inst-empty">逻辑分析仪需要时域仿真数据：在电路中放入数字时钟或脉冲源后运行。</div>';
    var tr = res.tr, t = tr.t, n = t.length;
    var nets = logicNets(c);
    if (!nets.length) return '<div class="inst-empty">当前电路里没有数字器件。</div>';
    var chosen = nets.slice(0, state.logicMax);
    var W = 900, rowH = 34, PT = 18, PL = 96, PR = 12, PB = 22;
    var H = PT + chosen.length * rowH + PB;
    var t0 = t[0], t1 = t[n - 1];
    var svg = '<svg class="scope-svg" viewBox="0 0 ' + W + ' ' + H + '" style="height:' + Math.min(H, 420) + 'px">';
    chosen.forEach(function (nx, k) {
      var y = PT + k * rowH, hi = y + 6, lo = y + rowH - 8;
      svg += '<text x="' + (PL - 8) + '" y="' + (y + rowH / 2) + '" class="axis-txt" text-anchor="end">' + U.escapeHtml(nx.name) + '</text>';
      svg += '<line x1="' + PL + '" y1="' + hi + '" x2="' + (W - PR) + '" y2="' + hi + '" class="grid-line"/>';
      svg += '<line x1="' + PL + '" y1="' + lo + '" x2="' + (W - PR) + '" y2="' + lo + '" class="grid-line"/>';
      var y0 = tr.traces[nx.id];
      if (!y0) return;
      var d = '', prev = null, first = true;
      var step = Math.max(1, Math.floor(n / 400));
      for (var i = 0; i < n; i += step) {
        var v = y0[i] > 2.5 ? 1 : 0;
        var px = PL + (t[i] - t0) / (t1 - t0 || 1) * (W - PL - PR);
        var py = v ? hi : lo;
        if (first) { d += 'M' + px.toFixed(1) + ',' + py; first = false; }
        else if (v !== prev) { d += ' L' + px.toFixed(1) + ',' + (prev ? hi : lo) + ' L' + px.toFixed(1) + ',' + py; }
        prev = v;
      }
      d += ' L' + (W - PR) + ',' + (prev ? hi : lo);
      svg += '<path d="' + d + '" fill="none" stroke="' + COLORS[k % COLORS.length] + '" stroke-width="1.8"/>';
    });
    svg += '</svg>';
    return '<div class="scope-wrap">' + svg + '</div><div class="inst-note">显示前 ' + chosen.length + ' 个数字相关信号。绿色/黄色/紫色等曲线分别对应各节点，高电平 5V、低电平 0V。</div>';
  }

  /* ---------------- 真值表 ---------------- */
  function renderTruth(c) {
    var net = c.net;
    if (!net) return '<div class="inst-empty">先运行电路。</div>';
    var els = net.elements.filter(function (el) { return ['gate', 'adder', 'mux', 'decoder', 'rom'].indexOf(el.kind) >= 0; });
    if (!els.length) return '<div class="inst-empty">真值表工具适用于组合逻辑电路（逻辑门 / 加法器 / 选择器 / 译码器 / ROM）。</div>';
    var driven = {}, inputs = [], outs = [];
    els.forEach(function (el) {
      var outPins = { gate: ['Y'], adder: ['S0', 'S1', 'S2', 'S3', 'COUT'], mux: ['Y'], decoder: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'], rom: ['D0', 'D1', 'D2', 'D3'] }[el.kind] || [];
      outPins.forEach(function (pn) { if (el.pins[pn]) driven[el.pins[pn]] = true; });
    });
    els.forEach(function (el) {
      var outPins = { gate: ['Y'], adder: ['S0', 'S1', 'S2', 'S3', 'COUT'], mux: ['Y'], decoder: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'], rom: ['D0', 'D1', 'D2', 'D3'] }[el.kind] || [];
      Object.keys(el.pins).forEach(function (pn) {
        var n = el.pins[pn];
        if (outPins.indexOf(pn) >= 0 || !n) return;
        if (!driven[n] && !inputs.some(function (x) { return x.net === n; })) inputs.push({ net: n, label: netName(net, n) });
      });
      outPins.forEach(function (pn) {
        var n = el.pins[pn];
        if (!n) return;
        if (!outs.some(function (x) { return x.net === n; })) outs.push({ net: n, label: netName(net, n), comp: el.label, pin: pn });
      });
    });
    if (inputs.length === 0) return '<div class="inst-empty">没有找到独立输入网络（所有输入都被数字输出驱动）。</div>';
    if (inputs.length > 12) inputs = inputs.slice(0, 12);
    if (outs.length > 12) outs = outs.slice(0, 12);
    var rows = 1 << inputs.length;
    if (rows > 4096) return '<div class="inst-empty">输入变量太多（>' + inputs.length + '），无法列出完整真值表。</div>';
    var h = '<div class="inst-row"><span class="inst-note">自动枚举 ' + inputs.length + ' 个输入网络的 2^' + inputs.length + ' = ' + rows + ' 种组合（按当前电路拓扑计算）。</span></div>';
    h += '<div class="truth-wrap"><table class="truth-table"><thead><tr>';
    inputs.forEach(function (x) { h += '<th>' + U.escapeHtml(x.label) + '</th>'; });
    h += '<th class="sep">|</th>';
    outs.forEach(function (x) { h += '<th>' + U.escapeHtml(x.label) + '</th>'; });
    h += '</tr></thead><tbody>';
    for (var r = 0; r < rows; r++) {
      var v = new Float64Array(net.nodeCount);
      for (var bi = 0; bi < inputs.length; bi++) v[inputs[bi].net] = ((r >> bi) & 1) ? 5 : 0;
      var dg = NS.engine.createDigital(net);
      if (!dg) break;
      dg.step(0, v);
      var lv = dg.levels();
      h += '<tr>';
      for (bi = 0; bi < inputs.length; bi++) h += '<td class="in">' + ((r >> bi) & 1) + '</td>';
      h += '<td class="sep"></td>';
      for (var oi = 0; oi < outs.length; oi++) {
        var o = outs[oi];
        h += '<td>' + (lv[o.net] ? 1 : 0) + '</td>';
      }
      h += '</tr>';
    }
    h += '</tbody></table></div>';
    return h;
  }

  /* ---------------- 实验报告 ---------------- */
  function renderReport(c) {
    var res = c.res, net = c.net;
    var h = '<div class="inst-row"><button class="btn" data-ireport>生成报告</button><button class="btn ghost" data-iprint>打印 / 导出 PDF</button></div>';
    if (!state.reportHtml) return h + '<div class="inst-empty">点击「生成报告」，汇总电路结构、工作点、电流与量测结果；可打印为 PDF 或另存。</div>';
    return h + '<div class="report-body" id="report-body">' + state.reportHtml + '</div>';
  }

  function buildReport(c) {
    var net = c.net, res = c.res, sch = ed && ed.getSchematic ? ed.getSchematic() : { components: [], wires: [] };
    var h = '<h2>CircuitMind 电路实验报告</h2>';
    h += '<p class="rep-meta">生成时间：' + new Date().toLocaleString('zh-CN') + '　|　项目：' + U.escapeHtml(ed && ed.getName ? ed.getName() : '未命名实验') + '</p>';
    if (!net || !res) return '<p>尚未运行仿真。</p>';
    h += '<h3>1. 电路组成</h3><table class="rep-table"><tr><th>编号</th><th>器件</th><th>参数</th></tr>';
    sch.components.forEach(function (cp) {
      var dev = NS.engine.DEVICES[cp.type];
      h += '<tr><td>' + U.escapeHtml(cp.label || cp.id) + '</td><td>' + (dev ? dev.name : cp.type) + '</td><td>' + describeComp(cp) + '</td></tr>';
    });
    h += '</table>';
    h += '<h3>2. 节点与直流工作点</h3>';
    if (res.mode === 'op') {
      h += '<table class="rep-table"><tr><th>节点</th><th>直流电压</th><th>节点</th><th>直流电压</th></tr>';
      var N = net.nodeCount;
      for (var i = 1; i < N; i += 2) {
        h += '<tr><td>' + netName(net, i) + '</td><td>' + U.formatSI(res.sim.netV(res.v, i), 'V', 4) + '</td>' +
          '<td>' + (i + 1 < N ? netName(net, i + 1) : '') + '</td><td>' + (i + 1 < N ? U.formatSI(res.sim.netV(res.v, i + 1), 'V', 4) : '') + '</td></tr>';
      }
      h += '</table>';
      h += '<table class="rep-table"><tr><th>器件</th><th>端电压</th><th>电流</th><th>功率</th></tr>';
      net.elements.forEach(function (el, idx) {
        if (['res', 'cap', 'ind', 'diode', 'zener', 'led', 'bjt', 'mos', 'lamp'].indexOf(el.kind) < 0) return;
        var cur = res.sim.elementCurrent(res.v, el);
        var v1 = res.sim.netV(res.v, el.a || el.d || 0), v2 = res.sim.netV(res.v, el.b || el.s || 0);
        var vd = v1 - v2, pw = Math.abs(vd * cur);
        h += '<tr><td>' + U.escapeHtml(el.label || el.id) + '</td><td>' + U.formatSI(vd, 'V', 3) + '</td><td>' + U.formatSI(cur, 'A', 3) + '</td><td>' + U.formatSI(pw, 'W', 3) + '</td></tr>';
      });
      h += '</table>';
    } else if (res.mode === 'tran') {
      h += '<p>瞬态仿真：步长 ' + U.formatSI(res.sim ? (res.tr.t[1] - res.tr.t[0]) : 0, 's', 2) + '，总时长 ' + U.formatSI(res.tr.t[res.tr.t.length - 1], 's', 3) + '，共 ' + res.tr.t.length + ' 个时间点，' + U.formatSI((res.tr.t[1] - res.tr.t[0]) ? 1 / (res.tr.t[1] - res.tr.t[0]) : 0, 'Hz', 3) + ' 采样率。</p>';
      h += '<table class="rep-table"><tr><th>节点</th><th>Vmax</th><th>Vmin</th><th>Vpp</th><th>Vavg</th><th>Vrms</th><th>频率</th></tr>';
      var visited = 0;
      for (var n2 in res.tr.traces) {
        var a = M.analyze(res.tr.t, res.tr.traces[n2]);
        h += '<tr><td>' + netName(net, +n2) + '</td><td>' + U.formatSI(a.vmax, 'V', 3) + '</td><td>' + U.formatSI(a.vmin, 'V', 3) + '</td><td>' + U.formatSI(a.vpp, 'V', 3) + '</td><td>' + U.formatSI(a.vavg, 'V', 3) + '</td><td>' + U.formatSI(a.vrms, 'V', 3) + '</td><td>' + (a.freq > 0 ? U.formatSI(a.freq, 'Hz', 3) : '—') + '</td></tr>';
        if (++visited >= 14) break;
      }
      h += '</table>';
      h += '<table class="rep-table"><tr><th>器件</th><th>电流峰值</th><th>电流有效值</th></tr>';
      for (var eid in (res.tr.currents || {})) {
        var arr = res.tr.currents[eid];
        if (!arr) continue;
        var mx = 0, rms = 0;
        for (var k2 = 0; k2 < arr.length; k2++) { if (Math.abs(arr[k2]) > mx) mx = Math.abs(arr[k2]); rms += arr[k2] * arr[k2]; }
        rms = Math.sqrt(rms / Math.max(arr.length, 1));
        h += '<tr><td>' + U.escapeHtml(eid) + '</td><td>' + U.formatSI(mx, 'A', 3) + '</td><td>' + U.formatSI(rms, 'A', 3) + '</td></tr>';
      }
      h += '</table>';
    }
    h += '<h3>3. 结论与思考</h3><p>（可在此处编辑补充：对照理论公式验证误差、记录观察到的现象、回答实验册中的思考题。）</p>';
    return h;
  }

  function describeComp(cp) {
    var dev = NS.engine.DEVICES[cp.type];
    if (!dev) return '';
    var fields = [];
    (dev.fields || []).forEach(function (f) {
      if (f.k === 'value' && cp.value != null) fields.push(f.label + ' ' + U.formatSI(cp.value, f.unit || '', 3));
      else if (f.k !== 'value' && cp.params && cp.params[f.k] != null) {
        var v = cp.params[f.k];
        fields.push(f.label + ' ' + (f.unit ? U.formatSI(v, f.unit, 3) : v));
      }
    });
    return fields.join('，');
  }

  /* ---------------- 总渲染 ---------------- */
  var TABS = [['scope', '示波器'], ['meter', '万用表'], ['bode', '波特图'], ['logic', '逻辑分析仪'], ['truth', '真值表'], ['report', '实验报告']];

  CI.render = function () {
    if (!rootEl) return;
    var c = ctx() || {};
    var h = '<div class="inst-tabs">' + TABS.map(function (t) { return btn(t[0], t[1]); }).join('') + '</div>';
    h += '<div class="inst-body">';
    if (state.tab === 'scope') h += renderScope(c);
    else if (state.tab === 'meter') h += renderMeter(c);
    else if (state.tab === 'bode') h += renderBode(c);
    else if (state.tab === 'logic') h += renderLogic(c);
    else if (state.tab === 'truth') h += renderTruth(c);
    else if (state.tab === 'report') h += renderReport(c);
    h += '</div>';
    rootEl.innerHTML = h;
    bind();
  };

  CI.init = function (el, editor) {
    rootEl = el; ed = editor;
    bind();
    CI.render();
  };

  function bind() {
    if (!rootEl) return;
    var c = ctx();
    U.qsa('[data-itab]', rootEl).forEach(function (b) {
      b.onclick = function () { state.tab = b.getAttribute('data-itab'); CI.render(); };
    });
    U.qsa('[data-ich]', rootEl).forEach(function (s) {
      s.onchange = function () {
        var v = s.value ? +s.value : null;
        if (s.getAttribute('data-ich') === '1') state.ch1 = v; else state.ch2 = v;
        CI.render();
      };
    });
    U.qsa('[data-iwin]', rootEl).forEach(function (s) {
      s.onchange = function () { state.win = +s.value; CI.render(); };
    });
    U.qsa('[data-imeter]', rootEl).forEach(function (s) {
      s.onchange = function () { state.meter.kind = s.value; CI.render(); };
    });
    U.qsa('[data-inet]', rootEl).forEach(function (s) {
      s.onchange = function () { state.meter.net = +s.value; CI.render(); };
    });
    U.qsa('[data-iel]', rootEl).forEach(function (s) {
      s.onchange = function () { state.meter.el = s.value; CI.render(); };
    });
    U.qsa('[data-ibode]', rootEl).forEach(function (s) {
      s.onchange = function () { state.bode.net = +s.value; CI.render(); };
    });
    U.qsa('[data-if1]', rootEl).forEach(function (s) { s.onchange = function () { state.bode.f1 = parseFloat(s.value) || 10; }; });
    U.qsa('[data-if2]', rootEl).forEach(function (s) { s.onchange = function () { state.bode.f2 = parseFloat(s.value) || 1e6; }; });
    U.qsa('[data-ibode-run]', rootEl).forEach(function (b) {
      b.onclick = function () {
        if (!ed || !c || !c.net || !c.sim) { U.toast('请先运行电路'); return; }
        try {
          var r = c.sim.ac({ fstart: state.bode.f1, fstop: state.bode.f2, points: 61 });
          state.bodeResult = r;
          if (!state.bode.net) state.bode.net = c.net.nets.length > 1 ? 1 : 1;
          CI.render();
        } catch (e) { U.toast('AC 计算失败：' + e.message); }
      };
    });
    U.qsa('[data-ireport]', rootEl).forEach(function (b) {
      b.onclick = function () {
        state.reportHtml = buildReport(ctx() || {});
        CI.render();
      };
    });
    U.qsa('[data-iprint]', rootEl).forEach(function (b) {
      b.onclick = function () { printReport(); };
    });
  }

  function printReport() {
    var w = root.open('', '_blank', 'width=900,height=700');
    if (!w) { U.toast('浏览器拦截了弹窗，请允许弹窗后重试'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>电路实验报告</title><style>body{font:14px/1.6 system-ui,Microsoft YaHei,sans-serif;color:#111;padding:28px;max-width:900px;margin:auto}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #bbb;padding:5px 8px;text-align:left}th{background:#f0f0f0}h2{color:#0a4}h3{margin-top:22px}</style></head><body>' +
      state.reportHtml + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.print(); } catch (e) { /* ignore */ } }, 300);
  }

  CI.state = state;
  CI.netName = netName;
  CI.update = function () { if (state.tab === 'report' && state.reportHtml) return; CI.render(); };
  CI.clearResults = function () { state.bodeResult = null; state.reportHtml = ''; };

})(typeof globalThis !== 'undefined' ? globalThis : this);
