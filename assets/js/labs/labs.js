/* 实验预设库：原理图 DSL 构建 + 自动判读检查项 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var E = NS.engine, U = NS.util, M = NS.measure;

  /* ---------------- DSL ---------------- */
  function B() {
    var s = { components: [], wires: [] }, byId = {};
    var self = {
      add: function (id, type, x, y, opts) {
        opts = opts || {};
        var d = E.DEVICES[type];
        if (!d) throw new Error('未知器件 ' + type);
        var p = U.deepClone(d.defaults || {});
        if (opts.params) Object.keys(opts.params).forEach(function (k) { p[k] = opts.params[k]; });
        var value = opts.value != null ? opts.value : (p.value != null ? p.value : null);
        var c = { id: id, type: type, x: x, y: y, rot: opts.rot || 0, flip: !!opts.flip, value: value, params: p, label: opts.label || id };
        s.components.push(c); byId[id] = c;
        return self;
      },
      pin: function (id, pin) {
        var c = byId[id];
        if (!c) throw new Error('元件不存在 ' + id);
        var m = E.pinPos(c.type, c.rot || 0, !!c.flip, c.x, c.y);
        if (!m[pin]) throw new Error('引脚不存在 ' + id + '.' + pin);
        return m[pin];
      },
      pt: function (x, y) { return { x: x, y: y }; },
      link: function (a, b) {
        var p = Array.isArray(a) ? self.pin(a[0], a[1]) : a;
        var q = Array.isArray(b) ? self.pin(b[0], b[1]) : b;
        s.wires.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
        return self;
      },
      /* 从公共节点（引脚或点）星形连到多个对象 */
      join: function () {
        var args = [].slice.call(arguments);
        for (var i = 1; i < args.length; i++) self.link(args[0], args[i]);
        return self;
      },
      build: function () { return U.deepClone(s); }
    };
    return self;
  }

  /* ---------------- 检查辅助 ---------------- */
  function netId(ctx, compId, pin) { return ctx.net && ctx.net.netOfPin[compId] ? ctx.net.netOfPin[compId][pin] : 0; }
  function V(ctx, compId, pin) { return ctx.res ? ctx.res.sim.netV(ctx.res.v, netId(ctx, compId, pin)) : 0; }
  function Vn(ctx, id) { return ctx.res ? ctx.res.sim.netV(ctx.res.v, id) : 0; }
  function trace(ctx, compId, pin) { return ctx.res && ctx.res.tr ? ctx.res.tr.traces[netId(ctx, compId, pin)] : null; }
  function elOf(ctx, id) { return ctx.net ? ctx.net.elements.filter(function (e) { return e.id === id; })[0] : null; }
  function current(ctx, id) {
    if (!ctx.res) return 0;
    if (ctx.res.mode === 'op') { var e = elOf(ctx, id); return e ? ctx.res.sim.elementCurrent(ctx.res.v, e) : 0; }
    var arr = ctx.res.tr.currents && ctx.res.tr.currents[id];
    return arr ? arr[arr.length - 1] : 0;
  }
  function vAuto(ctx, compId, pin) { return V(ctx, compId, pin); }
  function chk(label, fn) { return { label: label, fn: fn }; }
  function ok(cond, detail) { return { ok: !!cond, detail: detail == null ? '' : detail }; }
  function near(ctx, compId, pin, target, tol) {
    var v = V(ctx, compId, pin);
    var d = Math.abs(v - target);
    return ok(d <= tol, 'V=' + U.formatSI(v, 'V', 3) + '，理论 ' + U.formatSI(target, 'V', 3));
  }
  function ampOf(ctx, compId, pin) {
    var y = trace(ctx, compId, pin);
    if (!y) return null;
    return M.analyze(ctx.res.tr.t, y);
  }
  /* 边沿计数 */
  function edges(y, rising) {
    var c = 0;
    for (var i = 1; i < y.length; i++) {
      if (rising ? (y[i - 1] < 2.5 && y[i] >= 2.5) : (y[i - 1] > 2.5 && y[i] <= 2.5)) c++;
    }
    return c;
  }
  function atTime(t, tq) {
    var best = 0, bd = Infinity;
    for (var i = 0; i < t.length; i++) { var d = Math.abs(t[i] - tq); if (d < bd) { bd = d; best = i; } }
    return best;
  }

  /* ================= 实验定义 ================= */
  var defs = {};
  var order = [];
  function def(d) {
    if (d.schematic) {
      /* 构建原理图时做一次自检：网表无错、检查函数可执行 */
      try {
        var net = E.buildNetlist(d.schematic);
        d._netErrors = net.errors || [];
      } catch (e) { d._netErrors = [e.message]; }
    }
    defs[d.key] = d; order.push(d.key);
    return d;
  }

  /* ---------- 1. 分压器 ---------- */
  def({
    key: 'divider', title: '电阻分压器', subject: 'analog', lesson: 'a1', tag: '直流工作点', time: '2 分钟',
    desc: '两个 1 kΩ 电阻串联在 10 V 电源上，验证分压公式 Vout = Vin·R2/(R1+R2)。',
    goal: '用直流工作点分析验证分压关系，理解「串联电阻按比例分压」。',
    steps: ['点击「运行」得到直流工作点', '观察 R1 与 R2 中间节点的电压', '把 R1 改成 3 kΩ，再运行，看输出电压如何变化', '试着改变电源电压，记录输出变化'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VDC', 100, 200, { value: 10 });
      b.add('R1', 'R', 220, 200, { value: 1000 });
      b.add('R2', 'R', 360, 200, { value: 1000 });
      b.add('G1', 'GND', 130, 260); b.add('G2', 'GND', 450, 260);
      b.link(['V1', '+'], b.pt(70, 150)); b.link(b.pt(70, 150), b.pt(190, 150)); b.link(b.pt(190, 150), ['R1', '1']);
      b.link(['R1', '2'], ['R2', '1']); b.link(['R2', '2'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('构建正确的分压电路并运行', function (ctx) { return ok(ctx.net && !ctx.net.errors.length && ctx.res && ctx.res.mode === 'op', 'ERC 通过，直流工作点已求出'); }),
      chk('输出电压 Vout ≈ 5 V（R1 = R2 = 1 kΩ）', function (ctx) { return near(ctx, 'R2', '1', 5, 0.15); }),
      chk('流过 R1、R2 的电流相等（串联电流处处相同）', function (ctx) {
        var i1 = Math.abs(current(ctx, 'R1')), i2 = Math.abs(current(ctx, 'R2'));
        return ok(Math.abs(i1 - i2) < 1e-4 && i1 > 1e-4, 'I=' + U.formatSI(i1, 'A', 3) + '（理论 5 mA）');
      })
    ],
    notes: ['分压公式 Vout = Vin·R2/(R1+R2)：R2 越大，分得的电压越多。', '改变 R1 为 3 kΩ 后理论输出为 10×1/(3+1)=2.5 V。']
  });

  /* ---------- 2. LED 限流 ---------- */
  def({
    key: 'led-5v', title: '5 V 驱动 LED 限流电路', subject: 'analog', lesson: 'a3', tag: '直流工作点', time: '3 分钟',
    desc: '5 V 电源经 220 Ω 限流电阻驱动 LED，观察正向压降与工作电流。',
    goal: '理解 LED 需要串联限流电阻，掌握 I = (V − Vf)/R 的估算方法。',
    steps: ['运行电路，读取 LED 电流', '把电阻改成 330 Ω，观察电流变化', '把电阻改成 100 Ω，观察电流是否过大', '用公式 I=(5−Vf)/R 验算'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VDC', 100, 220, { value: 5 });
      b.add('R1', 'R', 220, 220, { value: 220 });
      b.add('LED1', 'LED', 360, 220);
      b.add('G1', 'GND', 130, 270); b.add('G2', 'GND', 460, 270);
      b.link(['V1', '+'], b.pt(70, 160)); b.link(b.pt(70, 160), b.pt(190, 160)); b.link(b.pt(190, 160), ['R1', '1']);
      b.link(['R1', '2'], ['LED1', 'A']); b.link(['LED1', 'K'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('LED 正向导通（A-K 压降约 2 V）', function (ctx) {
        var vf = V(ctx, 'LED1', 'A') - V(ctx, 'LED1', 'K');
        return ok(vf > 1.7 && vf < 2.4, 'Vf=' + U.formatSI(vf, 'V', 3));
      }),
      chk('LED 电流约 13~14 mA（220 Ω 限流）', function (ctx) {
        var i = Math.abs(current(ctx, 'LED1'));
        return ok(i > 0.010 && i < 0.017, 'I=' + U.formatSI(i, 'A', 3) + '，理论 ≈ 13.6 mA');
      }),
      chk('电阻 R1 两端电压约 3 V', function (ctx) {
        var vr = V(ctx, 'R1', '1') - V(ctx, 'R1', '2');
        return ok(vr > 2.7 && vr < 3.3, 'VR=' + U.formatSI(vr, 'V', 3));
      })
    ],
    notes: ['LED 不是线性电阻，导通后压降基本稳定在 2 V 左右（蓝/白 LED 约 3 V）。', '电阻越大电流越小：I=(5−Vf)/R。100 Ω 时电流会升到约 30 mA 以上，可能超过普通 LED 额定值。']
  });

  /* ---------- 3. 半波整流 ---------- */
  def({
    key: 'diode-halfwave', title: '二极管半波整流', subject: 'analog', lesson: 'a4', tag: '瞬态波形', time: '4 分钟',
    desc: '50 Hz、10 V 峰值交流源经二极管和 1 kΩ 负载，观察半波整流波形。',
    goal: '观察二极管单向导电：正半周导通输出约 (Vpk−0.7) V，负半周截止输出约 0 V。',
    steps: ['运行得到瞬态波形', '在示波器里把 CH1 设为输入，CH2 设为负载电压', '读取输出 Vmax / Vavg', '切换「波特图」或改动频率观察波形变化'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VSIN', 120, 220, { params: { amp: 10, freq: 50, offset: 0 } });
      b.add('D1', 'D', 260, 220);
      b.add('R1', 'R', 400, 220, { value: 1000 });
      b.add('G1', 'GND', 150, 270); b.add('G2', 'GND', 500, 270);
      b.link(['V1', '+'], b.pt(90, 160)); b.link(b.pt(90, 160), b.pt(230, 160)); b.link(b.pt(230, 160), ['D1', 'A']);
      b.link(['D1', 'K'], ['R1', '1']); b.link(['R1', '2'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('负载电压峰值约 9.3 V（10 V − 0.7 V 导通压降）', function (ctx) {
        var a = ampOf(ctx, 'R1', '1');
        return ok(a && a.vmax > 8.6 && a.vmax < 9.9, a ? 'Vmax=' + U.formatSI(a.vmax, 'V', 3) : '无波形');
      }),
      chk('负半周被截断：输出最小值接近 0 V（不低于 −0.5 V）', function (ctx) {
        var a = ampOf(ctx, 'R1', '1');
        return ok(a && a.vmin > -0.5 && a.vmin < 0.3, a ? 'Vmin=' + U.formatSI(a.vmin, 'V', 3) : '无波形');
      }),
      chk('输出为脉动直流：Vavg 明显小于 Vmax（约 1/π × 峰值）', function (ctx) {
        var a = ampOf(ctx, 'R1', '1');
        return ok(a && a.vavg > 0.8 && a.vavg < a.vmax * 0.75, a ? 'Vavg=' + U.formatSI(a.vavg, 'V', 3) : '无波形');
      })
    ],
    notes: ['半波整流输出电压平均值 Vavg ≈ Vpk/π ≈ 0.318·Vpk（理想二极管），加导通压降后略小。', '实际电路会用桥式整流 + 电容滤波得到更平滑的直流。']
  });

  /* ---------- 4. RC 充电 ---------- */
  def({
    key: 'rc-charge', title: 'RC 一阶电路充电（阶跃响应）', subject: 'analog', lesson: 'a2', tag: '瞬态波形', time: '4 分钟',
    desc: '1 kΩ 电阻 + 1 µF 电容，接 5 V 阶跃信号，观察电容电压按指数规律上升：τ = RC = 1 ms。',
    goal: '验证一阶 RC 电路的暂态过程：t = τ 时升到终值的 63.2%，5τ 后基本充满。',
    steps: ['运行得到瞬态波形', '观察电容电压波形（CH1 默认）', '在 1 ms、3 ms、5 ms 时刻读取电压', '计算 τ=RC 并与波形对照'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VPULSE', 100, 200, { params: { v1: 0, v2: 5, per: 0.02, pw: 0.015, tr: 1e-6, td: 0 } });
      b.add('R1', 'R', 240, 200, { value: 1000 });
      b.add('C1', 'C', 380, 250, { rot: 90, value: 1e-6 });
      b.add('G1', 'GND', 130, 260); b.add('G2', 'GND', 380, 320);
      b.link(['V1', '+'], b.pt(70, 150)); b.link(b.pt(70, 150), b.pt(210, 150)); b.link(b.pt(210, 150), ['R1', '1']);
      b.link(['R1', '2'], ['C1', '1']); b.link(['C1', '2'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('电容在 t ≈ τ = 1 ms 时充到约 3.16 V（63.2%）', function (ctx) {
        var y = trace(ctx, 'C1', '1'); if (!y) return ok(false, '无波形');
        var i = atTime(ctx.res.tr.t, 1e-3);
        return ok(y[i] > 2.7 && y[i] < 3.6, 't=1ms 时 Vc=' + U.formatSI(y[i], 'V', 3));
      }),
      chk('电容在 t = 5 ms 时已接近 5 V（> 4.8 V）', function (ctx) {
        var y = trace(ctx, 'C1', '1'); if (!y) return ok(false, '无波形');
        var i = atTime(ctx.res.tr.t, 5e-3);
        return ok(y[i] > 4.8, 't=5ms 时 Vc=' + U.formatSI(y[i], 'V', 3));
      }),
      chk('波形起始电压接近 0 V（初始储能为 0）', function (ctx) {
        var y = trace(ctx, 'C1', '1'); if (!y) return ok(false, '无波形');
        return ok(y[0] < 0.3, 'Vc(0)=' + U.formatSI(y[0], 'V', 3));
      })
    ],
    notes: ['τ=RC=1 kΩ×1 µF=1 ms；v(t)=V∞(1−e^(−t/τ))。', '可把 C 改成 2 µF 或 R 改成 2 kΩ，观察曲线变缓（τ 变大）。']
  });

  /* ---------- 5/6. RC 低通/高通 ---------- */
  function rcFilter(highpass) {
    var b = B();
    b.add('V1', 'VSIN', 100, 220, { params: { amp: 1, freq: 1000, offset: 0 } });
    b.add('G1', 'GND', 130, 270); b.add('G2', 'GND', 360, 310);
    if (!highpass) {
      b.add('R1', 'R', 240, 220, { value: 1000 });
      b.add('C1', 'C', 360, 250, { rot: 90, value: 1.59e-7 });
      b.link(['V1', '+'], b.pt(70, 160)); b.link(b.pt(70, 160), b.pt(210, 160)); b.link(b.pt(210, 160), ['R1', '1']);
      b.link(['R1', '2'], ['C1', '1']); b.link(['C1', '2'], ['G2', '0']);
    } else {
      b.add('C1', 'C', 240, 220, { value: 1.59e-7 });
      b.add('R1', 'R', 360, 250, { rot: 90, value: 1000 });
      b.link(['V1', '+'], b.pt(70, 160)); b.link(b.pt(70, 160), b.pt(210, 160)); b.link(b.pt(210, 160), ['C1', '1']);
      b.link(['C1', '2'], ['R1', '1']); b.link(['R1', '2'], ['G2', '0']);
    }
    b.link(['V1', '−'], ['G1', '0']);
    return b.build();
  }
  def({
    key: 'rc-lowpass', title: '一阶 RC 低通滤波器', subject: 'analog', lesson: 'a11', tag: '瞬态 + 波特图', time: '5 分钟',
    desc: 'R = 1 kΩ、C ≈ 159 nF，截止频率 fc = 1/(2πRC) = 1 kHz。输入 1 kHz、1 V 峰值正弦，观察输出是否降到 0.707 倍且相位滞后约 45°。',
    goal: '理解 RC 低通滤波器截止频率与 −3 dB 点：f_c 处输出变为输入的 0.707 倍，相位滞后 45°。',
    steps: ['运行看示波器 CH1/CH2 的幅度比与相位差', '到「波特图」里选择输出节点并计算', '找到 −3 dB 点是否在 1 kHz', '把 C 改成 31.8 nF（fc≈5 kHz）再测'],
    schematic: rcFilter(false),
    checks: [
      chk('截止频率附近输出幅度约为输入的 0.707 倍（0.6~0.82）', function (ctx) {
        var a = ampOf(ctx, 'C1', '1'); var vin = ampOf(ctx, 'V1', '+');
        if (!a || !vin) return ok(false, '无波形');
        var ratio = a.vpp / vin.vpp;
        return ok(ratio > 0.6 && ratio < 0.82, '|H|=' + ratio.toFixed(3) + '（理论 0.707）');
      }),
      chk('输出相位滞后输入约 45°（30°~60°）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'C1', '1');
        if (!yin || !yout) return ok(false, '无波形');
        var ph = M.phaseDiff(ctx.res.tr.t, yin, yout);
        return ok(ph.deg > 30 && ph.deg < 60, '相位差=' + ph.deg.toFixed(1) + '°（正=输出滞后输入）');
      }),
      chk('电路结构完整并收敛', function (ctx) { return ok(ctx.res && ctx.res.tr && ctx.res.tr.converged, '瞬态收敛'); })
    ],
    notes: ['fc=1/(2πRC)，本电路 R=1 kΩ、C=159 nF 时 fc≈1 kHz。', '低通：低频增益≈1（0 dB），fc 处 −3 dB，高频以 −20 dB/十倍频衰减。']
  });
  def({
    key: 'rc-highpass', title: '一阶 RC 高通滤波器', subject: 'analog', lesson: 'a11', tag: '瞬态 + 波特图', time: '5 分钟',
    desc: '电容串联、电阻并联输出：截止频率同样 1 kHz，fc 处输出 0.707 倍且相位超前约 45°。',
    goal: '对比低通，理解高通滤波器的相位超前与高频通过特性。',
    steps: ['运行看输出幅度与输入之比', '观察输出相位超前约 45°', '到「波特图」验证 −3 dB 点在 1 kHz', '把 C 改大 10 倍，看 fc 如何移动'],
    schematic: rcFilter(true),
    checks: [
      chk('截止频率附近输出幅度约为输入的 0.707 倍（0.6~0.82）', function (ctx) {
        var a = ampOf(ctx, 'R1', '1'); var vin = ampOf(ctx, 'V1', '+');
        if (!a || !vin) return ok(false, '无波形');
        var ratio = a.vpp / vin.vpp;
        return ok(ratio > 0.6 && ratio < 0.82, '|H|=' + ratio.toFixed(3));
      }),
      chk('输出相位超前输入约 45°（30°~60°）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'R1', '1');
        if (!yin || !yout) return ok(false, '无波形');
        var ph = M.phaseDiff(ctx.res.tr.t, yin, yout);
        return ok(ph.deg < -30 && ph.deg > -60, '相位差=' + ph.deg.toFixed(1) + '°（负=输出超前输入）');
      })
    ],
    notes: ['高通：fc 以下被衰减，fc 以上接近 0 dB；fc 处相位超前 45°。', '把 C 增大 10 倍，fc 降为 100 Hz。']
  });

  /* ---------- 7. 稳压管 ---------- */
  def({
    key: 'zener-reg', title: '稳压二极管并联稳压', subject: 'analog', lesson: 'a4', tag: '直流工作点', time: '3 分钟',
    desc: '12 V 电源经 470 Ω 限流电阻给 5.1 V 稳压管供电，观察稳压管反向击穿后的钳位作用。',
    goal: '理解稳压管工作在反向击穿区，串联限流电阻保证电流合适。',
    steps: ['运行，读取稳压管两端电压', '应约等于 Vz = 5.1 V', '计算限流电阻电流 (12−5.1)/470 ≈ 14.7 mA', '把电源改成 15 V，看电压是否仍稳定'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VDC', 100, 200, { value: 12 });
      b.add('R1', 'R', 240, 200, { value: 470 });
      b.add('ZD1', 'ZENER', 380, 222, { rot: 270, params: { vz: 5.1, rz: 5 } });
      b.add('G1', 'GND', 130, 260); b.add('G2', 'GND', 380, 300);
      b.link(['V1', '+'], b.pt(70, 150)); b.link(b.pt(70, 150), b.pt(210, 150)); b.link(b.pt(210, 150), ['R1', '1']);
      b.link(['R1', '2'], ['ZD1', 'K']); b.link(['ZD1', 'A'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('稳压管两端电压 ≈ 5.1 V（4.8~5.5 V）', function (ctx) {
        var v = V(ctx, 'ZD1', 'K');
        return ok(v > 4.8 && v < 5.5, 'Vz=' + U.formatSI(v, 'V', 3));
      }),
      chk('限流电阻电流约 12~16 mA', function (ctx) {
        var i = Math.abs(current(ctx, 'R1'));
        return ok(i > 0.011 && i < 0.016, 'I=' + U.formatSI(i, 'A', 3) + '，理论 14.7 mA');
      })
    ],
    notes: ['稳压管必须反向接：阴极 K 接高电位；正接时只是一个普通二极管（压降约 0.7 V）。', '输入电压变化时，多余的电压由限流电阻承担，稳压管两端电压近似不变。']
  });

  /* ---------- 8. 共射放大 ---------- */
  def({
    key: 'ce-amp', title: '共射极放大电路', subject: 'analog', lesson: 'a7', tag: '瞬态 + 工作点', time: '6 分钟',
    desc: 'NPN 三极管发射极接地，基极由带 0.68 V 直流偏置的 5 mV/1 kHz 信号源驱动，集电极经 2.2 kΩ 接 12 V 电源。',
    goal: '观察共射放大器的 Q 点、电压放大与反相输出（Av ≈ −gm·Rc）。',
    steps: ['运行：观察 Vbe、Vce 与 Ic 判断工作区', '把示波器 CH1 设为输入、CH2 设为集电极输出', '测量输出/输入峰峰值之比（增益）与相位差 180°', '把输入幅值逐渐加大，看何时出现截止/饱和失真'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VSIN', 100, 260, { params: { amp: 0.005, freq: 1000, offset: 0.68, phase: 0 } });
      b.add('Q1', 'NPN', 400, 260, { params: { beta: 100, is: 1e-14, va: 100 } });
      b.add('Rc1', 'R', 420, 160, { rot: 90, value: 2200 });
      b.add('VCC1', 'VCC', 420, 80, { value: 12 });
      b.add('G1', 'GND', 60, 330); b.add('G2', 'GND', 420, 340);
      b.link(['V1', '+'], b.pt(70, 210)); b.link(b.pt(70, 210), b.pt(360, 210)); b.link(b.pt(360, 210), ['Q1', 'B']);
      b.link(['Rc1', '2'], ['Q1', 'C']); b.link(['Rc1', '1'], ['VCC1', '+']);
      b.link(['Q1', 'E'], ['G2', '0']);
      b.link(['V1', '−'], ['G1', '0']);
      return b.build();
    })(),
    checks: [
      chk('三极管处于放大区：Vbe≈0.6~0.72 V，Vce≈4~8 V', function (ctx) {
        var vbe = V(ctx, 'Q1', 'B') - V(ctx, 'Q1', 'E');
        var vce = V(ctx, 'Q1', 'C') - V(ctx, 'Q1', 'E');
        return ok(vbe > 0.6 && vbe < 0.73 && vce > 4 && vce < 8, 'VBE=' + U.formatSI(vbe, 'V', 3) + '，VCE=' + U.formatSI(vce, 'V', 3));
      }),
      chk('集电极电流约 2~3 mA', function (ctx) {
        var i = Math.abs(current(ctx, 'Q1'));
        return ok(i > 0.0018 && i < 0.0035, 'IC≈' + U.formatSI(i, 'A', 3));
      }),
      chk('电压增益约为 −200 倍（输出与输入反相，|Av| 100~350）', function (ctx) {
        var yout = trace(ctx, 'Q1', 'C'), yin = trace(ctx, 'V1', '+');
        if (!yout || !yin) return ok(false, '无波形');
        var ao = M.analyze(ctx.res.tr.t, yout), ai = M.analyze(ctx.res.tr.t, yin);
        var av = ao.vpp / Math.max(ai.vpp, 1e-12);
        var ph = M.phaseDiff(ctx.res.tr.t, yin, yout);
        return ok(av > 100 && av < 350 && Math.abs(Math.abs(ph.deg) - 180) < 25, '|Av|=' + av.toFixed(1) + '，相位差=' + ph.deg.toFixed(0) + '°');
      })
    ],
    notes: ['共射放大器：输入在基极、输出在集电极，输出与输入反相 180°。', 'Av≈−gm·Rc（或 −β·Rc/rbe）；gm=IC/VT，rbe=β·VT/IC。', 'Q 点不合适（Vce 太小）会出现饱和失真，Q 点太低则截止失真。']
  });

  /* ---------- 9~11 运放 ---------- */
  def({
    key: 'inv-amp', title: '反相比例放大器（增益 −3）', subject: 'analog', lesson: 'a13', tag: '瞬态波形', time: '5 分钟',
    desc: 'R1 = 10 kΩ 输入电阻，Rf = 30 kΩ 反馈电阻，运放同相端接地。输出增益 −Rf/R1 = −3。',
    goal: '验证虚短、虚断，测量闭环增益 −Rf/R1 与 180° 反相。',
    steps: ['运行看输出与输入波形', '示波器 CH1 选输入、CH2 选输出', '测量增益是否为 3 倍、相位差是否 180°', '把 Rf 改成 20 kΩ，再测（应为 2 倍）'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VSIN', 90, 200, { params: { amp: 0.5, freq: 1000, offset: 0 } });
      b.add('R1', 'R', 230, 200, { value: 10000 });
      b.add('Rf', 'R', 380, 150, { value: 30000 });
      b.add('U1', 'OPAMP', 460, 260);
      b.add('G1', 'GND', 360, 240); b.add('G2', 'GND', 60, 260);
      b.link(['V1', '+'], b.pt(60, 150)); b.link(b.pt(60, 150), b.pt(200, 150)); b.link(b.pt(200, 150), ['R1', '1']);
      b.link(['R1', '2'], b.pt(310, 200));
      b.link(b.pt(310, 200), ['Rf', '1']);
      b.link(b.pt(310, 200), ['U1', '−']);
      b.link(['U1', '+'], ['G1', '0']);
      b.link(['U1', 'OUT'], ['Rf', '2']);
      b.link(['V1', '−'], ['G2', '0']);
      return b.build();
    })(),
    checks: [
      chk('输出与输入反相：相位差约 180°（±25°）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'U1', 'OUT');
        if (!yin || !yout) return ok(false, '无波形');
        var ph = M.phaseDiff(ctx.res.tr.t, yin, yout);
        return ok(Math.abs(Math.abs(ph.deg) - 180) < 25, '相位差=' + ph.deg.toFixed(0) + '°');
      }),
      chk('闭环增益 |Av| ≈ Rf/R1 = 3（2.7~3.3）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'U1', 'OUT');
        if (!yin || !yout) return ok(false, '无波形');
        var a = M.analyze(ctx.res.tr.t, yin), c = M.analyze(ctx.res.tr.t, yout);
        var av = c.vpp / Math.max(a.vpp, 1e-12);
        return ok(av > 2.7 && av < 3.3, '|Av|=' + av.toFixed(3));
      }),
      chk('反相输入端为「虚地」：直流电位接近 0 V', function (ctx) {
        var v = Vn(ctx, netId(ctx, 'U1', '−'));
        return ok(Math.abs(v) < 0.05, 'V−=' + U.formatSI(v, 'V', 3));
      }),
      chk('输出峰值 1.45~1.6 V（未饱和）', function (ctx) {
        var c = ampOf(ctx, 'U1', 'OUT');
        return ok(c && c.vmax > 1.35 && c.vmax < 1.65, c ? 'Vmax=' + U.formatSI(c.vmax, 'V', 3) : '无波形');
      })
    ],
    notes: ['虚短：v−≈v+；虚断：输入端几乎无电流 → 流过 R1 的电流全部流过 Rf，Av=−Rf/R1。', '输入 0.5 V 峰值、增益 −3 → 输出 1.5 V 峰值（反相），未超过 ±12 V 电源轨。']
  });
  def({
    key: 'noninv-amp', title: '同相比例放大器（增益 +3）', subject: 'analog', lesson: 'a13', tag: '瞬态波形', time: '5 分钟',
    desc: '输入信号接到同相端，反馈网络 R1 = 10 kΩ 到地、Rf = 20 kΩ 到输出：Av = 1 + Rf/R1 = 3。',
    goal: '对比反相放大：同相放大器输出与输入同相，增益 1 + Rf/R1。',
    steps: ['运行观察输出与输入同相', '测量电压增益 ≈ 3', '把 Rf 改为 10 kΩ，增益变为 2', '试试把 Rf 改成 0 Ω 会变成什么（电压跟随器）'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VSIN', 180, 260, { rot: 90, params: { amp: 0.5, freq: 1000, offset: 0 } });
      b.add('R1', 'R', 340, 330, { value: 10000 });
      b.add('Rf', 'R', 420, 170, { value: 20000 });
      b.add('U1', 'OPAMP', 480, 260);
      b.add('G1', 'GND', 370, 390); b.add('G2', 'GND', 180, 330);
      b.link(['V1', '+'], ['U1', '+']);
      b.link(['U1', '−'], ['Rf', '1']);
      b.link(['U1', '−'], ['R1', '1']);
      b.link(['R1', '2'], ['G1', '0']);
      b.link(['Rf', '2'], ['U1', 'OUT']);
      b.link(['V1', '−'], ['G2', '0']);
      return b.build();
    })(),
    checks: [
      chk('输出与输入同相（相位差在 ±25° 内）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'U1', 'OUT');
        if (!yin || !yout) return ok(false, '无波形');
        var ph = M.phaseDiff(ctx.res.tr.t, yin, yout);
        return ok(Math.abs(ph.deg) < 25, '相位差=' + ph.deg.toFixed(0) + '°');
      }),
      chk('闭环增益 Av ≈ 1 + Rf/R1 = 3（2.7~3.3）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), yout = trace(ctx, 'U1', 'OUT');
        if (!yin || !yout) return ok(false, '无波形');
        var a = M.analyze(ctx.res.tr.t, yin), c = M.analyze(ctx.res.tr.t, yout);
        var av = c.vpp / Math.max(a.vpp, 1e-12);
        return ok(av > 2.7 && av < 3.3, '|Av|=' + av.toFixed(3));
      }),
      chk('反相端电位跟随输入（虚短，相等）', function (ctx) {
        var yin = trace(ctx, 'V1', '+'), ym = trace(ctx, 'U1', '−');
        if (!yin || !ym) return ok(false, '无波形');
        var diff = 0, n = yin.length;
        for (var i = 0; i < n; i += Math.max(1, Math.floor(n / 100))) diff = Math.max(diff, Math.abs(yin[i] - ym[i]));
        return ok(diff < 0.05, '最大 |v+−v−|=' + U.formatSI(diff, 'V', 3));
      })
    ],
    notes: ['同相放大器输入阻抗极高（虚断），输出与输入同相；Av=1+Rf/R1。', 'Rf=0 时变成电压跟随器（增益 1），常用作缓冲隔离级。']
  });
  def({
    key: 'sum-amp', title: '反相求和放大器', subject: 'analog', lesson: 'a13', tag: '直流工作点', time: '4 分钟',
    desc: '两路直流输入 1 V（经 10 kΩ）与 2 V（经 20 kΩ）在运放反相端相加，反馈电阻 20 kΩ。输出 = −(1×20/10 + 2×20/20) = −4 V。',
    goal: '验证虚短虚断下的加权求和：Vout = −(Rf/R1·V1 + Rf/R2·V2)。',
    steps: ['运行得到直流工作点', '读取输出节点电压', '与公式 −(20/10×1 + 20/20×2) = −4 V 对比', '把 Rf 改成 10 kΩ 再算'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VDC', 100, 200, { value: 1 });
      b.add('V2', 'VDC', 100, 280, { value: 2 });
      b.add('R1', 'R', 220, 200, { value: 10000 });
      b.add('R2', 'R', 220, 280, { value: 20000 });
      b.add('Rf', 'R', 360, 150, { value: 20000 });
      b.add('U1', 'OPAMP', 500, 260);
      b.add('G1', 'GND', 130, 240); b.add('G2', 'GND', 130, 320);
      b.add('G3', 'GND', 400, 240);
      b.link(['V1', '+'], b.pt(70, 150)); b.link(b.pt(70, 150), b.pt(190, 150)); b.link(b.pt(190, 150), ['R1', '1']);
      b.link(['V2', '+'], b.pt(70, 340)); b.link(b.pt(70, 340), b.pt(190, 340)); b.link(b.pt(190, 340), ['R2', '1']);
      b.link(['R1', '2'], b.pt(300, 200)); b.link(['R2', '2'], b.pt(300, 280));
      b.link(b.pt(300, 200), b.pt(300, 280));
      b.link(b.pt(300, 280), ['U1', '−']);
      b.link(['Rf', '1'], b.pt(300, 200));
      b.link(['Rf', '2'], b.pt(540, 150));
      b.link(b.pt(540, 150), ['U1', 'OUT']);
      b.link(['U1', '+'], ['G3', '0']);
      b.link(['V1', '−'], ['G1', '0']); b.link(['V2', '−'], ['G2', '0']);
      return b.build();
    })(),
    checks: [
      chk('输出 Vout ≈ −4 V（±0.3 V）', function (ctx) {
        var v = V(ctx, 'U1', 'OUT');
        return ok(v < -3.7 && v > -4.3, 'Vout=' + U.formatSI(v, 'V', 3));
      }),
      chk('反相端为虚地（≈ 0 V）', function (ctx) {
        var v = V(ctx, 'U1', '−');
        return ok(Math.abs(v) < 0.05, 'V−=' + U.formatSI(v, 'V', 3));
      }),
      chk('工作点分析完成', function (ctx) { return ok(ctx.res && ctx.res.mode === 'op', '已得到直流工作点'); })
    ],
    notes: ['反相求和：Vout = −(Rf/R1·V1 + Rf/R2·V2 + …)，各输入按权重相加且彼此隔离（虚地特性）。', 'Rf=10 kΩ 时 Vout=−(1×1+2×0.5)=−2 V。']
  });

  /* ---------- 12. 差分放大 ---------- */
  def({
    key: 'diff-amp', title: '长尾对差分放大器', subject: 'analog', lesson: 'a10', tag: '瞬态 + 工作点', time: '6 分钟',
    desc: '两只对称 NPN 构成差分对，发射极经 10 kΩ 尾电阻接 −12 V，集电极各经 4.7 kΩ 接 +12 V，两路反相信号输入。',
    goal: '理解差分放大对差模信号的放大与对共模信号的抑制。',
    steps: ['运行：观察两支路静态集电极电压应接近对称', '对照输入（反相）与输出（反相放大）', '把 V2 的初相从 180° 改成 0°（共模输入），看输出是否明显变小', '思考 CMRR 的意义'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VSIN', 120, 260, { params: { amp: 0.005, freq: 1000, offset: 0.65, phase: 0 } });
      b.add('V2', 'VSIN', 120, 360, { params: { amp: 0.005, freq: 1000, offset: 0.65, phase: 180 } });
      b.add('Q1', 'NPN', 340, 260);
      b.add('Q2', 'NPN', 540, 260);
      b.add('RC1', 'R', 360, 150, { rot: 90, value: 4700 });
      b.add('RC2', 'R', 560, 150, { rot: 90, value: 4700 });
      b.add('VCC1', 'VCC', 360, 80, { value: 12 }); b.add('VCC2', 'VCC', 560, 80, { value: 12 });
      b.add('REE', 'R', 440, 390, { rot: 90, value: 10000 });
      b.add('VEE', 'VDC', 380, 500, { value: -12 });
      b.add('G1', 'GND', 160, 300); b.add('G2', 'GND', 160, 400);
      b.add('G3', 'GND', 320, 540);
      b.link(['V1', '+'], b.pt(90, 210)); b.link(b.pt(90, 210), b.pt(300, 210)); b.link(b.pt(300, 210), ['Q1', 'B']);
      b.link(['V1', '−'], ['G1', '0']);
      b.link(['V2', '+'], b.pt(90, 430)); b.link(b.pt(90, 430), b.pt(320, 430));
      b.link(b.pt(320, 430), b.pt(320, 290)); b.link(b.pt(320, 290), ['Q2', 'B']);
      b.link(['V2', '−'], ['G2', '0']);
      b.link(['Q1', 'C'], ['RC1', '2']); b.link(['RC1', '1'], ['VCC1', '+']);
      b.link(['Q2', 'C'], ['RC2', '2']); b.link(['RC2', '1'], ['VCC2', '+']);
      b.link(['Q1', 'E'], b.pt(440, 300)); b.link(b.pt(440, 300), ['Q2', 'E']);
      b.link(b.pt(440, 300), ['REE', '1']);
      b.link(['REE', '2'], ['VEE', '+']);
      b.link(['VEE', '−'], ['G3', '0']);
      return b.build();
    })(),
    checks: [
      chk('两只三极管静态集电极电压对称（差值 < 0.2 V）', function (ctx) {
        var v1 = V(ctx, 'Q1', 'C'), v2 = V(ctx, 'Q2', 'C');
        return ok(Math.abs(v1 - v2) < 0.2, 'VC1=' + U.formatSI(v1, 'V', 3) + '，VC2=' + U.formatSI(v2, 'V', 3));
      }),
      chk('静态集电极电压约 8~11 V（放大区）', function (ctx) {
        var v = V(ctx, 'Q1', 'C'), ve = V(ctx, 'Q1', 'E');
        return ok(v > 8 && v < 11 && (ve - V(ctx, 'Q1', 'B')) < -0.55 && (v - ve) > 0.3, 'VC=' + U.formatSI(v, 'V', 3) + '，VE=' + U.formatSI(ve, 'V', 3));
      }),
      chk('差模输入下集电极有放大信号（Vpp > 0.2 V）', function (ctx) {
        var a = ampOf(ctx, 'Q1', 'C');
        return ok(a && a.vpp > 0.2, a ? 'Vpp=' + U.formatSI(a.vpp, 'V', 3) : '无波形');
      })
    ],
    notes: ['差分放大只放大两输入的差值（差模），对同时变化的共模信号抑制；尾电阻/电流源越大共模抑制比越高。', '单端输出增益 ≈ gm·Rc/2，双端输出约 gm·Rc。']
  });

  /* ---------- 13. 555 多谐振荡器 ---------- */
  def({
    key: 'ne555', title: '555 多谐振荡器', subject: 'analog', lesson: 'a18', tag: '瞬态波形', time: '5 分钟',
    desc: 'NE555 外接 R1 = R2 = 10 kΩ、C = 100 nF，构成无稳态多谐振荡器，理论频率 f ≈ 1.44/((R1+2R2)C) ≈ 480 Hz。',
    goal: '理解 555 阈值 2/3VCC 与触发 1/3VCC 的翻转机制，验证振荡频率公式。',
    steps: ['运行得到输出方波', '在示波器看 OUT 节点频率与占空比', '用 f≈1.44/((R1+2R2)C) 验算', '把 C 改成 10 nF，看频率如何变化'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'NE555', 400, 300);
      b.add('VCC1', 'VCC', 400, 200);
      b.add('R1', 'R', 540, 200, { value: 10000 });
      b.add('R2', 'R', 570, 255, { rot: 90, value: 10000 });
      b.add('C1', 'C', 570, 395, { rot: 90, value: 1e-7 });
      b.add('G1', 'GND', 400, 420); b.add('G2', 'GND', 570, 450);
      b.add('LAMP1', 'LAMP', 670, 280); b.add('G3', 'GND', 700, 330);
      b.link(['VCC1', '+'], ['U1', 'VCC']);
      b.link(['U1', 'GND'], ['G1', '0']);
      b.link(['R1', '1'], ['VCC1', '+']);
      b.link(['R1', '2'], ['R2', '1']);
      b.link(['R2', '2'], ['C1', '1']);
      b.link(['C1', '2'], ['G2', '0']);
      /* 放电管 DIS 接在 R1/R2 中点，而不是定时节点 */
      b.link(b.pt(500, 225), ['R2', '1']);
      b.link(b.pt(500, 225), b.pt(500, 320));
      b.link(b.pt(500, 320), ['U1', 'DIS']);
      /* THR / TRIG 接定时节点（R2.2—C1.1 导线内部取点） */
      b.link(b.pt(570, 350), b.pt(290, 350));
      b.link(b.pt(290, 350), b.pt(290, 280));
      b.link(b.pt(290, 280), ['U1', 'THR']);
      b.link(b.pt(290, 350), b.pt(290, 320));
      b.link(b.pt(290, 320), ['U1', 'TRIG']);
      b.link(['U1', 'OUT'], ['LAMP1', 'A']);
      b.link(['LAMP1', 'B'], ['G3', '0']);
      return b.build();
    })(),
    checks: [
      chk('输出端产生持续方波（Vpp > 3 V）', function (ctx) {
        var a = ampOf(ctx, 'U1', 'OUT');
        return ok(a && a.vpp > 3, a ? 'Vpp=' + U.formatSI(a.vpp, 'V', 3) : '无波形');
      }),
      chk('振荡频率约 480 Hz（330~650 Hz）', function (ctx) {
        var a = ampOf(ctx, 'U1', 'OUT');
        return ok(a && a.freq > 330 && a.freq < 650, a ? 'f=' + U.formatSI(a.freq, 'Hz', 3) + '（理论 480 Hz）' : '无波形');
      }),
      chk('定时电容电压在 1/3VCC 与 2/3VCC 之间摆动', function (ctx) {
        var tr = ctx.res.tr, y = trace(ctx, 'C1', '1'), t = tr.t;
        if (!y || !t.length) return ok(false, '无波形');
        /* 取后半段稳态窗口，避开合闸第一周期的充电过程 */
        var k0 = 0, t0 = t[0], t1 = t[t.length - 1];
        while (k0 < t.length && t[k0] < t0 + 0.4 * (t1 - t0)) k0++;
        var mn = 1e9, mx = -1e9;
        for (var k = k0; k < t.length; k++) { if (y[k] < mn) mn = y[k]; if (y[k] > mx) mx = y[k]; }
        return ok(mn > 1.2 && mn < 2.2 && mx > 2.9 && mx < 3.8, 'Vc∈[' + U.formatSI(mn, 'V', 2) + ', ' + U.formatSI(mx, 'V', 2) + ']（理论 1.67~3.33 V）');
      })
    ],
    notes: ['充电时间 t1≈0.693(R1+R2)C，放电时间 t2≈0.693·R2·C，周期 T=t1+t2，f≈1.44/((R1+2R2)C)。', '占空比 D=(R1+R2)/(R1+2R2)≈2/3（本电路）。']
  });

  /* ================= 数字部分 ================= */
  function gateLab(key, type, title, aVal, bVal, outHigh, desc) {
    def({
      key: key, title: title, subject: 'digital', lesson: type === 'AND' ? 'd3' : 'd3', tag: '真值表 / 组合逻辑', time: '3 分钟',
      desc: desc,
      goal: '通过直流电平验证逻辑门真值关系，并尝试用「真值表」标签页自动枚举所有输入组合。',
      steps: ['运行看输出电平（>2.5 V 为高，<0.5 V 为低）', '把输入源电压 0 V/5 V 改成其他组合', '到「真值表」标签页自动枚举所有输入组合', '记下真值表并写出逻辑表达式'],
      schematic: (function () {
        var b = B();
        var Ux = type === 'AND' ? 'AND' : type === 'OR' ? 'OR' : 'XOR';
        b.add('V1', 'VDC', 120, 180, { value: aVal, flip: true });
        b.add('V2', 'VDC', 120, 280, { value: bVal, flip: true });
        b.add('U1', Ux, 420, 230);
        b.add('G1', 'GND', 80, 320); b.add('G2', 'GND', 90, 350);
        b.add('LAMP1', 'LAMP', 580, 220);
        b.add('G3', 'GND', 640, 270);
        b.link(['V1', '+'], ['U1', 'A']);
        b.link(['V2', '+'], ['U1', 'B']);
        b.link(['V1', '−'], b.pt(90, 180)); b.link(b.pt(90, 180), b.pt(90, 280));
        b.link(['V2', '−'], b.pt(90, 280));
        b.link(b.pt(90, 280), ['G2', '0']);
        b.link(['U1', 'Y'], ['LAMP1', 'A']);
        b.link(['LAMP1', 'B'], ['G3', '0']);
        return b.build();
      })(),
      checks: [
        chk('输出逻辑电平符合预期（' + (outHigh ? '高电平 ≈ 5 V' : '低电平 ≈ 0 V') + '）', function (ctx) {
          var v = V(ctx, 'U1', 'Y');
          return ok(outHigh ? v > 2.5 : v < 0.8, 'V(Y)=' + U.formatSI(v, 'V', 3));
        }),
        chk('指示灯负载下输出仍在正确逻辑区间', function (ctx) {
          var v = V(ctx, 'LAMP1', 'A');
          return ok(outHigh ? v > 2.5 : v < 0.8, 'V(灯)=' + U.formatSI(v, 'V', 3));
        }),
        chk('电路结构完整', function (ctx) { return ok(ctx.net && !ctx.net.errors.length && ctx.res, 'ERC 通过并已仿真'); })
      ],
      notes: ['', '真值表：与门「全 1 才 1」，或门「有 1 就 1」，异或门「不同为 1」。']
    });
  }
  gateLab('and-gate', 'AND', '与门逻辑验证（A=5 V，B=0 V）', 5, 0, false, '与门输入 A=5 V（高）、B=0 V（低），输出应为低电平；把 B 改成 5 V 后输出变高。');
  gateLab('or-gate', 'OR', '或门逻辑验证（A=5 V，B=0 V）', 5, 0, true, '或门输入 A=5 V（高）、B=0 V（低），输出应为高电平。');
  gateLab('xor-gate', 'XOR', '异或门逻辑验证（A=5 V，B=0 V）', 5, 0, true, '异或门两输入不同时输出高电平；把两个输入都改成 5 V 后输出变低。');

  /* ---------- 17. 半加器 ---------- */
  def({
    key: 'half-adder', title: '半加器（异或 + 与门）', subject: 'digital', lesson: 'd5', tag: '组合逻辑', time: '4 分钟',
    desc: '异或门输出本位和 S，与门输出进位 C。当前 A=5 V、B=5 V → S=0、C=1。',
    goal: '用基本逻辑门搭建半加器，理解 S = A⊕B、C = A·B。',
    steps: ['运行检查 S 与 C', '把 A、B 改成 5/0、0/5、0/0 四种组合并记录 S、C', '在真值表页面自动枚举', '思考两个半加器如何组成全加器'],
    schematic: (function () {
      var b = B();
      b.add('V1', 'VDC', 100, 170, { value: 5, flip: true });
      b.add('V2', 'VDC', 100, 320, { value: 5, flip: true });
      b.add('U1', 'XOR', 420, 190);
      b.add('U2', 'AND', 420, 320);
      b.add('G1', 'GND', 70, 400);
      b.link(['V1', '+'], ['U1', 'A']); b.link(['V1', '+'], ['U2', 'A']);
      b.link(['V2', '+'], ['U1', 'B']); b.link(['V2', '+'], ['U2', 'B']);
      b.link(['V1', '−'], ['G1', '0']);
      b.link(['U1', 'Y'], b.pt(580, 190));
      b.link(['U2', 'Y'], b.pt(580, 320));
      return b.build();
    })(),
    checks: [
      chk('A=5 V, B=5 V 时：本位和 S = 0 V', function (ctx) {
        var v = V(ctx, 'U1', 'Y'); return ok(v < 0.8, 'S=' + U.formatSI(v, 'V', 3));
      }),
      chk('A=5 V, B=5 V 时：进位 C = 5 V（高电平）', function (ctx) {
        var v = V(ctx, 'U2', 'Y'); return ok(v > 2.5, 'C=' + U.formatSI(v, 'V', 3));
      }),
      chk('电路结构完整并已仿真', function (ctx) { return ok(ctx.net && !ctx.net.errors.length && ctx.res, 'ERC 通过'); })
    ],
    notes: ['半加器：S=A⊕B，C=A·B。两个半加器 + 一个或门即可构成全加器。', '把 V1、V2 改成 0/5 改 0/5 的 4 种组合可手工验证全真值表。']
  });

  /* ---------- 18. 全加器 / 4 位加法器 ---------- */
  def({
    key: 'full-adder', title: '4 位二进制加法器（ADDER4）', subject: 'digital', lesson: 'd5', tag: '组合逻辑 / 数制', time: '4 分钟',
    desc: '4 位加法器输入 A=0101（5）、B=0101（5）、Cin=0，输出应为 S=1010（10）、Cout=0。',
    goal: '理解二进制加法、进位链与溢出（Cout）。',
    steps: ['运行读取 S0~S3 与 COUT 电平', '把 A 或 B 改成 1111 看进位；把 A=1111、B=0001 得出 S=0、Cout=1', '把 COUT 与 S3 对比判断无符号溢出', '用十进制作业本核对结果'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'ADDER4', 520, 320);
      var ins = [
        ['A0', 5], ['A1', 0], ['A2', 5], ['A3', 0],
        ['B0', 5], ['B1', 0], ['B2', 5], ['B3', 0],
        ['CIN', 0]
      ];
      ins.forEach(function (it, i) {
        var y = 240 + i * 20;
        b.add('V_' + it[0], 'VDC', 100, y, { value: it[1], flip: true });
      });
      b.add('G1', 'GND', 70, 520);
      ins.forEach(function (it) { b.link(['V_' + it[0], '+'], ['U1', it[0]]); });
      /* 所有电源负极竖直一条线接地（穿过各 − 引脚 → 全部接地） */
      b.link(['V_A0', '−'], ['G1', '0']);
      /* 输出引出点 */
      ['S0', 'S1', 'S2', 'S3', 'COUT'].forEach(function (pn) {
        var p = b.pin('U1', pn);
        b.link(['U1', pn], b.pt(p.x + 100, p.y));
      });
      return b.build();
    })(),
    checks: [
      chk('S1 = 5 V、S3 = 5 V（S = 1010₂ = 10）', function (ctx) {
        var s1 = V(ctx, 'U1', 'S1'), s3 = V(ctx, 'U1', 'S3');
        return ok(s1 > 2.5 && s3 > 2.5, 'S1=' + U.formatSI(s1, 'V', 2) + '，S3=' + U.formatSI(s3, 'V', 2));
      }),
      chk('S0 = 0 V、S2 = 0 V', function (ctx) {
        var s0 = V(ctx, 'U1', 'S0'), s2 = V(ctx, 'U1', 'S2');
        return ok(s0 < 0.8 && s2 < 0.8, 'S0=' + U.formatSI(s0, 'V', 2) + '，S2=' + U.formatSI(s2, 'V', 2));
      }),
      chk('COUT = 0 V（无进位溢出）', function (ctx) {
        var c = V(ctx, 'U1', 'COUT'); return ok(c < 0.8, 'COUT=' + U.formatSI(c, 'V', 2));
      })
    ],
    notes: ['5 + 5 = 10：A=0101、B=0101 → S=1010、Cout=0。', 'ADDER4 是 4 位全加器：S = (A + B + Cin) mod 16，Cout = 进位溢出位。']
  });

  /* ---------- 19. 4 位计数器 ---------- */
  def({
    key: 'counter4', title: '4 位二进制计数器', subject: 'digital', lesson: 'd9', tag: '时序逻辑', time: '5 分钟',
    desc: '1 kHz 时钟驱动 4 位计数器（使能 EN 接高电平、清零 CLR 接低），Q0~Q3 依次输出时钟的逐级二分频波形。',
    goal: '观察二进制计数与逐级分频：Q0 为时钟 2 分频，Q1 为 4 分频……Q3 为 16 分频。',
    steps: ['运行看示波器/逻辑分析仪中 Q0~Q3 的波形', '确认 Q0 频率约为时钟的 1/2', '把 CLOCK 频率改成 500 Hz 再运行', '在逻辑分析仪里读出 Q3 Q2 Q1 Q0 的计数序列'],
    schematic: (function () {
      var b = B();
      b.add('CLK1', 'CLOCK', 200, 320, { params: { freq: 1000, duty: 50 } });
      b.add('U1', 'COUNTER4', 430, 300, { params: { mod: 0 } });
      b.add('VCC1', 'VCC', 310, 280);
      b.add('G1', 'GND', 310, 300);
      b.link(['CLK1', 'Y'], ['U1', 'CLK']);
      b.link(['U1', 'EN'], ['VCC1', '+']);
      b.link(['U1', 'CLR'], ['G1', '0']);
      ['Q0', 'Q1', 'Q2', 'Q3'].forEach(function (pn, i) { b.link(['U1', pn], b.pt(580, 270 + i * 20)); });
      return b.build();
    })(),
    checks: [
      chk('计数器在计数（Q0 出现翻转）', function (ctx) {
        var y = trace(ctx, 'U1', 'Q0'); if (!y) return ok(false, '无波形');
        return ok(edges(y, true) + edges(y, false) >= 2, 'Q0 翻转 ' + (edges(y, true) + edges(y, false)) + ' 次');
      }),
      chk('Q1 出现完整脉冲（Q0 为最低位翻转最快）', function (ctx) {
        var y1 = trace(ctx, 'U1', 'Q1'); if (!y1) return ok(false, '无波形');
        var a1 = ampOf(ctx, 'U1', 'Q1');
        return ok(a1 && a1.vpp > 2.5, 'Q1 峰峰值=' + (a1 ? U.formatSI(a1.vpp, 'V', 2) : '—'));
      }),
      chk('各输出均为数字电平（高 > 2.5 V，低 < 0.8 V）', function (ctx) {
        var okk = true, det = '';
        ['Q0', 'Q1', 'Q2', 'Q3'].forEach(function (pn) {
          var v = V(ctx, 'U1', pn);
          if (!(v > 2.5 || v < 0.8)) { okk = false; det += pn + '=' + U.formatSI(v, 'V', 2) + ' '; }
        });
        return ok(okk, det || 'Q3..Q0 均为合法逻辑电平');
      })
    ],
    notes: ['4 位计数器每来一个时钟上升沿加 1，从 0000 计到 1111 后回到 0000（模 16）。', 'Q0 = 时钟/2，Q1 = 时钟/4，Q2 = 时钟/8，Q3 = 时钟/16（逐级分频）。']
  });

  /* ---------- 20. 移位寄存器 ---------- */
  def({
    key: 'shift4', title: '4 位移位寄存器（串入并出）', subject: 'digital', lesson: 'd10', tag: '时序逻辑', time: '4 分钟',
    desc: 'D 端接高电平，每个时钟上升沿把数据移入 Q0，并依次向 Q1→Q2→Q3 移位，最终四灯全亮。',
    goal: '理解移位寄存器的串行输入、并行输出与逐拍移位过程。',
    steps: ['运行，在逻辑分析仪中观察 Q0~Q3 依次变高的顺序', 'Q0 高电平 1 个时钟周期后移到 Q1', '把 D 改接低电平再运行', '思考如何用移位寄存器做序列检测/数码管驱动'],
    schematic: (function () {
      var b = B();
      b.add('CLK1', 'CLOCK', 180, 270, { params: { freq: 1000, duty: 50 } });
      b.add('U1', 'SHIFT4', 430, 300);
      b.add('V_D', 'VDC', 320, 330, { rot: 90, value: 5 });
      b.add('G1', 'GND', 320, 390);
      b.link(['CLK1', 'Y'], ['U1', 'CLK']);
      b.link(['V_D', '+'], ['U1', 'D']);
      b.link(['V_D', '−'], ['G1', '0']);
      ['Q0', 'Q1', 'Q2', 'Q3'].forEach(function (pn, i) { b.link(['U1', pn], b.pt(580, 270 + i * 20)); });
      return b.build();
    })(),
    checks: [
      chk('连续移位后 Q0 与 Q1 均为高电平', function (ctx) {
        var q0 = V(ctx, 'U1', 'Q0'), q1 = V(ctx, 'U1', 'Q1');
        return ok(q0 > 2.5 && q1 > 2.5, 'Q0=' + U.formatSI(q0, 'V', 2) + '，Q1=' + U.formatSI(q1, 'V', 2));
      }),
      chk('Q0 先变高、Q1 依次跟随（存在 1 个时钟周期的延迟）', function (ctx) {
        var y0 = trace(ctx, 'U1', 'Q0'), y1 = trace(ctx, 'U1', 'Q1');
        if (!y0 || !y1) return ok(false, '无波形');
        var t0 = -1, t1 = -1, t = ctx.res.tr.t;
        for (var i = 0; i < y0.length; i++) { if (t0 < 0 && y0[i] > 2.5) t0 = t[i]; if (t1 < 0 && y1[i] > 2.5) t1 = t[i]; if (t0 >= 0 && t1 >= 0) break; }
        return ok(t0 >= 0 && t1 > t0, 'Q0 变高 ' + U.formatSI(t0, 's', 2) + '，Q1 变高 ' + U.formatSI(t1, 's', 2));
      })
    ],
    notes: ['移位寄存器：上升沿采样 D 进 Q0，旧 Q0→Q1，Q1→Q2，Q2→Q3。', '串入并出可用于串行通信接收、并转串用于发送；4 位全 1 后继续移入 0 会逐拍移出。']
  });

  /* ---------- 21. JK 触发器 ---------- */
  def({
    key: 'jkff', title: 'JK 触发器二分频', subject: 'digital', lesson: 'd7', tag: '时序逻辑', time: '4 分钟',
    desc: 'J = K = 高电平（翻转模式），500 Hz 时钟每来一个上升沿输出 Q 翻转一次，实现二分频（250 Hz）。',
    goal: '理解 JK 触发器 J=K=1 时的翻转功能与二分频应用。',
    steps: ['运行，看 Q 和 QN 互补波形', '测量 Q 的频率应为时钟一半', '把 J 改接 GND（J=0,K=1 → 复位）再运行', '总结 J、K 四种组合的功能'],
    schematic: (function () {
      var b = B();
      b.add('CLK1', 'CLOCK', 180, 310, { params: { freq: 500, duty: 50 } });
      b.add('U1', 'JKFF', 420, 300);
      b.add('VH', 'VDC', 280, 280, { rot: 90, value: 5 });
      b.add('G1', 'GND', 280, 350);
      b.link(['CLK1', 'Y'], ['U1', 'CLK']);
      b.link(['VH', '+'], b.pt(300, 250));
      b.link(b.pt(300, 250), b.pt(300, 270));
      b.link(b.pt(300, 270), b.pt(300, 290));
      b.link(b.pt(300, 270), ['U1', 'J']);
      b.link(b.pt(300, 290), ['U1', 'K']);
      b.link(['VH', '−'], ['G1', '0']);
      b.link(['U1', 'Q'], b.pt(580, 280));
      b.link(['U1', 'QN'], b.pt(580, 320));
      return b.build();
    })(),
    checks: [
      chk('Q 的频率约为时钟的 1/2（200~300 Hz）', function (ctx) {
        var y = trace(ctx, 'U1', 'Q'), tt = ctx.res.tr.t;
        if (!y) return ok(false, '无波形');
        var ts = [], i;
        for (i = 1; i < y.length; i++) {
          if ((y[i - 1] < 2.5) !== (y[i] < 2.5)) {
            var fr = (2.5 - y[i - 1]) / ((y[i] - y[i - 1]) || 1e-9);
            ts.push(tt[i - 1] + fr * (tt[i] - tt[i - 1]));
          }
        }
        if (ts.length < 2) return ok(false, '翻转太少，无法判断周期（' + ts.length + ' 次跳变）');
        var dts = [];
        for (i = 1; i < ts.length; i++) dts.push(ts[i] - ts[i - 1]);
        var avg = dts.reduce(function (a, b) { return a + b; }, 0) / dts.length;
        var fq = 1 / (2 * avg);
        return ok(avg > 1.7e-3 && avg < 2.3e-3, 'Q 跳变间隔=' + U.formatSI(avg, 's', 3) + ' → f(Q)≈' + U.formatSI(fq, 'Hz', 3) + '（理论 250 Hz）');
      }),
      chk('Q 与 QN 互补（同一时刻电平相反）', function (ctx) {
        var q = V(ctx, 'U1', 'Q'), qn = V(ctx, 'U1', 'QN');
        return ok((q > 2.5 && qn < 0.8) || (q < 0.8 && qn > 2.5), 'Q=' + U.formatSI(q, 'V', 2) + '，QN=' + U.formatSI(qn, 'V', 2));
      }),
      chk('Q 在多个时钟周期内发生翻转', function (ctx) {
        var y = trace(ctx, 'U1', 'Q'); if (!y) return ok(false, '无波形');
        return ok(edges(y, true) + edges(y, false) >= 2, '翻转 ' + (edges(y, true) + edges(y, false)) + ' 次');
      })
    ],
    notes: ['JK 触发器：J=0,K=0 保持；J=0,K=1 置 0；J=1,K=0 置 1；J=1,K=1 翻转（T 触发器）。', '每个上升沿翻转一次，Q 周期为时钟的 2 倍，频率减半。']
  });

  /* ---------- 22. MUX4 ---------- */
  def({
    key: 'mux4', title: '4 选 1 数据选择器（MUX4）', subject: 'digital', lesson: 'd4', tag: '组合逻辑', time: '4 分钟',
    desc: '输入端 I0=0、I1=5、I2=5、I3=0；选择端 S0=5、S1=0（即 S1S0=01），输出应选通 I1 = 5 V。',
    goal: '理解多路选择器的地址选择与数据路由。',
    steps: ['运行，Y 应等于 I1（高电平）', '把 S0、S1 改成 10 或 11，看 Y 是否切换到 I2、I3', '在真值表页面查看所有组合', '思考如何用 MUX 实现任意逻辑函数'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'MUX4', 460, 300);
      [['S0', 5], ['S1', 0], ['I0', 0], ['I1', 5], ['I2', 5], ['I3', 0]].forEach(function (it, i) {
        b.add('V_' + it[0], 'VDC', 120, 260 + i * 20, { value: it[1], flip: true });
        b.link(['V_' + it[0], '+'], ['U1', it[0]]);
      });
      b.add('G1', 'GND', 90, 420);
      b.link(['V_S0', '−'], ['G1', '0']);
      b.link(['U1', 'Y'], b.pt(580, 320));
      return b.build();
    })(),
    checks: [
      chk('S1S0=01 时选中 I1：输出 Y = 5 V', function (ctx) {
        var y = V(ctx, 'U1', 'Y'); return ok(y > 2.5, 'Y=' + U.formatSI(y, 'V', 3));
      }),
      chk('输入端电平正确', function (ctx) {
        var v0 = V(ctx, 'U1', 'I0'), v1 = V(ctx, 'U1', 'I1'), v2 = V(ctx, 'U1', 'I2'), v3 = V(ctx, 'U1', 'I3');
        return ok(v0 < 0.8 && v1 > 2.5 && v2 > 2.5 && v3 < 0.8, 'I3..I0=' + [v3, v2, v1, v0].map(function (x) { return x > 2.5 ? '1' : '0'; }).join(''));
      })
    ],
    notes: ['MUX4：S1S0 选通 I0~I3 之一送到 Y。S1S0=01 → I1，S1S0=11 → I3。', '用 MUX 可实现任意组合逻辑（把输入接地址，输出固定数据）。']
  });

  /* ---------- 23. DAC4 ---------- */
  def({
    key: 'dac4', title: '4 位 DAC（数模转换）', subject: 'digital', lesson: 'd12', tag: '混合信号', time: '3 分钟',
    desc: 'D3..D0 = 0110（6），Vref=5 V，DAC 输出 Vout = 6/16×5 = 1.875 V。',
    goal: '理解二进制加权与分辨率：4 位 DAC 共 16 级，1 LSB = Vref/16。',
    steps: ['运行读取输出直流电压', '应约等于 1.875 V', '把输入改成 1111，输出应接近 Vref×(15/16)', '思考位数增加对分辨率的影响'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'DAC4', 460, 300, { params: { vref: 5 } });
      [['D0', 0], ['D1', 5], ['D2', 5], ['D3', 0]].forEach(function (it, i) {
        b.add('V_' + it[0], 'VDC', 120, 270 + i * 20, { value: it[1], flip: true });
        b.link(['V_' + it[0], '+'], ['U1', it[0]]);
      });
      b.add('G1', 'GND', 90, 380);
      b.link(['V_D0', '−'], ['G1', '0']);
      b.link(['U1', 'OUT'], b.pt(620, 300));
      return b.build();
    })(),
    checks: [
      chk('输入码 0110 时输出 ≈ 1.875 V（1.7~2.05 V）', function (ctx) {
        var v = V(ctx, 'U1', 'OUT'); return ok(v > 1.7 && v < 2.05, 'Vout=' + U.formatSI(v, 'V', 3));
      }),
      chk('工作点分析完成', function (ctx) { return ok(ctx.res && ctx.res.mode === 'op', '已得到直流工作点'); })
    ],
    notes: ['Vout = D/16 × Vref。0110₂=6 → 6/16×5=1.875 V。', '分辨率 1 LSB = Vref/16 ≈ 0.3125 V；实际 DAC 常用 R-2R 网络实现。']
  });

  /* ---------- 24. ADC4 ---------- */
  def({
    key: 'adc4', title: '4 位 ADC（模数转换）', subject: 'digital', lesson: 'd12', tag: '混合信号', time: '4 分钟',
    desc: '直流输入 3.0 V，Vref=5 V，1 kHz 时钟上升沿采样，输出码 = floor(3/5×16)=9 → D3..D0 = 1001。',
    goal: '理解采样量化过程与量化误差。',
    steps: ['运行得到 4 位输出码', '读取 D3..D0，应为 1001', '把输入改成 1.0 V，看输出码变为 0011', '计算量化误差 = 输入 − 码×LSB'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'ADC4', 460, 300, { params: { vref: 5 } });
      b.add('VIN', 'VDC', 120, 300, { value: 3, flip: true });
      b.add('CLK1', 'CLOCK', 200, 260, { params: { freq: 1000, duty: 50 } });
      b.add('G1', 'GND', 90, 350);
      b.link(['VIN', '+'], ['U1', 'IN']);
      b.link(['VIN', '−'], ['G1', '0']);
      b.link(['CLK1', 'Y'], ['U1', 'CLK']);
      ['D0', 'D1', 'D2', 'D3'].forEach(function (pn, i) { b.link(['U1', pn], b.pt(620, 270 + i * 20)); });
      return b.build();
    })(),
    checks: [
      chk('输出码为 1001（D3=5 V、D0=5 V、D2=0 V、D1=0 V）', function (ctx) {
        var d0 = V(ctx, 'U1', 'D0'), d1 = V(ctx, 'U1', 'D1'), d2 = V(ctx, 'U1', 'D2'), d3 = V(ctx, 'U1', 'D3');
        var rgb = [d0, d1, d2, d3].map(function (x) { return x > 2.5 ? 1 : 0; }).join('');
        return ok(rgb === '1001', 'D3..D0 = ' + rgb);
      }),
      chk('采样保持稳定：D3 在整个仿真后段为高电平', function (ctx) {
        var y = trace(ctx, 'U1', 'D3'); if (!y) return ok(false, '无波形');
        return ok(y[y.length - 1] > 2.5, 'D3(末)=' + U.formatSI(y[y.length - 1], 'V', 2));
      })
    ],
    notes: ['本 ADC 为 4 位量化：码 = floor(Vin/Vref×16)，在时钟上升沿采样。', '量化误差最多 ±½LSB=±0.156 V；位数越高（如 12 位）分辨率越细。']
  });

  /* ---------- 25. DEC38 ---------- */
  def({
    key: 'dec38', title: '3-8 译码器 + 七段显示', subject: 'digital', lesson: 'd4', tag: '组合逻辑', time: '4 分钟',
    desc: '输入 A2A1A0 = 001、使能 EN=5 V（高电平使能），输出 Y1 被拉低（0），其余输出为高（5V）。',
    goal: '理解二进制译码：3 条地址线选通 8 个输出之一（输出低有效）。',
    steps: ['运行读取 Y0~Y7 电平', 'Y1 应为低电平、其余输出为高电平（高电平有效需再接非门）', '把地址改成 011，看 Y3 变低', '在真值表页面自动枚举 16 种组合'],
    schematic: (function () {
      var b = B();
      b.add('U1', 'DEC38', 440, 320);
      [['A0', 5], ['A1', 0], ['A2', 0], ['EN', 5]].forEach(function (it, i) {
        b.add('V_' + it[0], 'VDC', 120, 290 + i * 30, { value: it[1], flip: true });
        b.link(['V_' + it[0], '+'], ['U1', it[0]]);
      });
      b.add('G1', 'GND', 90, 450);
      b.link(['V_A0', '−'], ['G1', '0']);
      for (var i = 0; i < 8; i++) b.link(['U1', 'Y' + i], b.pt(620, 250 + i * 20));
      return b.build();
    })(),
    checks: [
      chk('A2A1A0=001 时 Y1 为低电平（被选通）', function (ctx) {
        var v = V(ctx, 'U1', 'Y1'); return ok(v < 0.8, 'Y1=' + U.formatSI(v, 'V', 3));
      }),
      chk('未被选通的 Y0、Y2 为高电平', function (ctx) {
        var v0 = V(ctx, 'U1', 'Y0'), v2 = V(ctx, 'U1', 'Y2');
        return ok(v0 > 2.5 && v2 > 2.5, 'Y0=' + U.formatSI(v0, 'V', 2) + '，Y2=' + U.formatSI(v2, 'V', 2));
      })
    ],
    notes: ['3-8 译码器：输入 3 位二进制，选中对应的一路输出；本芯片输出低有效。', '译码器常用于地址译码、片选信号和七段显示驱动。']
  });

  /* ---------------- 对外接口 ---------------- */
  var Labs = (NS.Labs = {
    defs: defs,
    order: order,
    B: B,
    list: function (subject) {
      return order.map(function (k) { return defs[k]; }).filter(function (d) { return !subject || d.subject === subject; });
    },
    get: function (key) { return defs[key] || null; },
    load: function (editor, key) {
      var d = defs[key];
      if (!d) { U.toast('没有找到实验：' + key); return null; }
      editor.load(d.schematic, { name: d.title });
      return d;
    },
    /* 运行某个实验的检查（供实验页/课程页使用） */
    runChecks: function (key, ctx) {
      var d = defs[key];
      if (!d) return [];
      return d.checks.map(function (c) {
        try {
          var r = c.fn(ctx);
          return { label: c.label, ok: !!r.ok, detail: r.detail || '' };
        } catch (e) {
          return { label: c.label, ok: false, detail: '检查异常：' + e.message };
        }
      });
    }
  });

})(typeof globalThis !== 'undefined' ? globalThis : this);
