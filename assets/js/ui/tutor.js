/* 规则式 AI 助教：根据当前电路网表/仿真结果回答问题并给出搭建建议 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var T = (NS.tutor = {});
  var U = NS.util, E = NS.engine;

  function netName(net, id) {
    if (id === 0) return 'GND';
    var n = net && net.nets ? net.nets[id] : null;
    if (n && n.pins && n.pins.length) return n.pins[0].compId;
    return 'N' + id;
  }

  T.quickPrompts = [
    { label: '理论与实际对比', q: '我的电路实测和理论对比结果怎么样？' },
    { label: '检查电路与工作区', q: '帮我检查一下当前电路' },
    { label: '5V 驱动 LED 15mA', q: '帮我搭建一个 5V 驱动 LED 15mA 的电路' },
    { label: '1kHz RC 低通滤波', q: '搭建一个 1kHz RC 低通滤波电路' },
    { label: '增益 -3 倍反相放大', q: '帮我搭建增益 -3 倍的反相放大电路' }
  ];

  function fmtV(v) { return U.formatSI(v, 'V', 3); }
  function fmtA(v) { return U.formatSI(v, 'A', 3); }

  /* 根据当前电路找元件 */
  function find(net, pred) {
    return net && net.elements ? net.elements.filter(pred) : [];
  }
  function resOf(net) { return find(net, function (e) { return e.kind === 'res'; }); }
  function opV(ed, el) {
    var ctx = ed.ctx();
    if (!ctx || !ctx.res || !ctx.net) return null;
    var r = ctx.res;
    if (r.mode === 'op') return r.sim.netV(r.v, el.a || el.d || 0) - r.sim.netV(r.v, el.b || el.s || 0);
    var tr = r.tr, i = tr.t.length - 1;
    var va = tr.traces[el.a || el.d || 0], vb = tr.traces[el.b || el.s || 0];
    return (va ? va[i] : 0) - (vb ? vb[i] : 0);
  }

  T.answer = function (q, ed) {
    q = String(q || '').trim();
    if (!q) return '请输入你的问题，或者点下面的快捷提示。';
    var ctx = ed.ctx ? ed.ctx() : {};
    var net = ctx.net, res = ctx.res;
    var ql = q.toLowerCase();

    /* 1. 搭建 LED 限流电路 */
    if (/led|发光二极管/.test(ql) && /(搭|建|做|5v|驱动|15ma|限流|电阻)/.test(ql)) {
      var mv = q.match(/(\d+(?:\.\d+)?)\s*v/i);
      var mi = q.match(/(\d+(?:\.\d+)?)\s*ma/i);
      var V = mv ? parseFloat(mv[1]) : 5;
      var I = mi ? parseFloat(mi[1]) / 1000 : 0.015;
      var vf = 2.0;
      var R = (V - vf) / I;
      var std = [220, 240, 270, 300, 330, 360, 390, 430, 470, 510, 560, 620, 680, 750, 820, 910, 1000, 1200, 1500, 2000, 2200, 2400, 2700, 3000, 3300, 3600, 3900, 4300, 4700, 5100, 5600, 6200, 6800, 7500, 8200, 9100, 10000];
      var pick = std[std.length - 1];
      for (var i = 0; i < std.length; i++) if (std[i] >= R) { pick = std[i]; break; }
      var Ipick = (V - vf) / pick;
      return '好，按「电源 → 限流电阻 → LED → 地」串联搭建：\n' +
        '· 电源 ' + V + ' V，LED 正向压降取约 ' + vf + ' V\n' +
        '· 理论限流电阻 R = (V − Vf) / I = (' + V + ' − ' + vf + ') / ' + (I * 1000) + ' mA ≈ ' + U.formatSI(R, 'Ω', 3) + '\n' +
        '· 取标称值 ' + U.formatSI(pick, 'Ω', 3) + '，实际电流 ≈ ' + U.formatSI(Ipick, 'A', 3) + '（略小于目标值，LED 更安全）\n' +
        '· 电阻功率 ≈ I²R = ' + U.formatSI(Ipick * Ipick * pick, 'W', 2) + '，1/4 W 电阻即可。\n' +
        '需要的话可以点左侧「经典实验」里的 LED 限流电路直接载入，再点「运行」验证。';
    }
    if (/5v.*led|led.*5v/.test(ql) && !/(搭|建|驱动)/.test(ql)) {
      return '5 V 驱动 LED：串联电阻约 200 Ω（15 mA，Vf≈2 V）即可，电流 I=(5−2)/200=15 mA。';
    }

    /* 2. RC 低通搭建 */
    if (/rc|低通|滤波/.test(ql) && /(搭|建|做|1k)/.test(ql)) {
      var mf = q.match(/(\d+(?:\.\d+)?)\s*k?hz/i);
      var fc = mf ? parseFloat(mf[1]) : 1000;
      var R2 = 1000, C2 = 1 / (2 * Math.PI * R2 * fc);
      return '按「VSIN → R → 输出节点 A → C → 地」搭一阶低通：\n' +
        '· 截止频率 f_c = 1/(2πRC)，目标 ' + U.formatSI(fc, 'Hz', 3) + '\n' +
        '· 取 R = 1 kΩ，则 C = 1/(2π·1000·' + fc + ') ≈ ' + U.formatSI(C2, 'F', 3) + '\n' +
        '· 在输出节点 A 对地接电容，输入接 VSIN（幅值 1 V，频率设成 f_c 附近）\n' +
        '· 运行后把示波器 CH1 接输入、CH2 接输出，看 f_c 处输出是否降到输入的 0.707 倍（−3 dB），相位滞后约 45°。\n' +
        '也可切到「波特图」标签页，点「计算波特图」直接看幅频/相频曲线。';
    }

    /* 3. 反相放大搭建 */
    if (/(反相|放大)/.test(ql) && /(搭|建|做|增益|倍)/.test(ql)) {
      var mg = q.match(/-?\s*(\d+(?:\.\d+)?)\s*倍/);
      var G = mg ? Math.abs(parseFloat(mg[1])) : 3;
      var Rf = 10 * G, R1 = 10;
      return '按反相比例放大电路（运放 "−" 端虚短到 0 V）：\n' +
        '· 输入 VSIN → R1 → 运放反相输入端(−)；反馈电阻 Rf 接在输出与 "−" 之间；同相输入端(+) 接地\n' +
        '· 增益 A = −Rf/R1，目标 −' + G + ' → 取 R1 = 10 kΩ，Rf = ' + Rf + ' kΩ\n' +
        '· 输入建议 0.5 V 峰值 @1 kHz，输出约 ' + (0.5 * G).toFixed(2) + ' V 峰值、相位差 180°\n' +
        '· 运行后看示波器 CH1(输入)/CH2(输出) 波形，或到波特图看低频增益 ' + (20 * Math.log10(G)).toFixed(1) + ' dB（' + G + ' 倍）。\n' +
        '注意电源需给运放供正负电源（默认 ±12 V 已内置）。';
    }

    /* 4. 检查电路 */
    if (/检查|错误|问题|诊断|怎么回事|为什么/.test(ql) && !/理论|对比/.test(ql)) {
      if (!net) {
        var built = ed.buildNetlist ? ed.buildNetlist() : null;
        net = built;
      }
      if (!net) return '画布上还没有电路。你可以从左侧拖入元器件，或告诉我你想搭什么（如「5V 驱动 LED 15mA」）。';
      var out = [];
      if (net.errors && net.errors.length) {
        out.push('发现 ' + net.errors.length + ' 个错误：');
        net.errors.forEach(function (e) { out.push('· ' + e); });
      }
      if (net.warnings && net.warnings.length) {
        out.push('提醒：');
        net.warnings.slice(0, 6).forEach(function (w) { out.push('· ' + w); });
      }
      if (!out.length) out.push('电气规则检查（ERC）通过：没有悬空引脚、没有电压源短路/并联，地已连接。');
      if (res) {
        if (res.mode === 'op') {
          out.push('直流工作点（最终各节点电压）：');
          for (var n = 1; n < Math.min(net.nodeCount, 10); n++) out.push('· ' + netName(net, n) + '：' + fmtV(res.sim.netV(res.v, n)));
          var qs = find(net, function (e) { return e.kind === 'bjt'; });
          qs.forEach(function (el) {
            var vb = res.sim.netV(res.v, el.b), vc = res.sim.netV(res.v, el.c), ve = res.sim.netV(res.v, el.e);
            var vbe = vb - ve, vce = vc - ve;
            var reg = vbe < 0.4 ? '截止区（vBE<0.4V，几乎无电流）' : (vce < 0.3 ? '饱和区（vCE≈0.2~0.3V，IC 不再受 IB 控制）' : '放大区（发射结正偏、集电结反偏）');
            var ic = res.sim.elementCurrent(res.v, el);
            out.push('· 三极管 ' + el.label + '：VBE=' + fmtV(vbe) + '，VCE=' + fmtV(vce) + '，IC≈' + fmtA(Math.abs(ic)) + ' → ' + reg);
          });
        } else {
          out.push('瞬态仿真完成：' + res.tr.t.length + ' 个时间点，时间 ' + fmtV(0).replace('0 V', '') + U.formatSI(res.tr.t[res.tr.t.length - 1], 's', 3) + '，' + (res.tr.converged ? '收敛正常。' : '部分时间点未完全收敛，请减小步长或检查电路。'));
          out.push('可在下方「示波器」里查看波形与自动量测，或切到「万用表」读有效值/直流分量。');
        }
      } else {
        out.push('还没有运行仿真：点击顶部「运行」计算工作点或波形。');
      }
      return out.join('\n');
    }

    /* 5. 理论与实际对比 */
    if (/理论|对比|实测|误差|验证/.test(ql)) {
      if (!net || !res) return '先搭一个电路并点击「运行」，我再来帮你把实测结果和理论公式逐项对比。';
      var out2 = ['【理论 vs 实测】'];
      var rl = resOf(net);
      var vdcs = find(net, function (e) { return e.type === 'VDC'; });
      var hasCap = find(net, function (e) { return e.kind === 'cap'; }).length;
      var hasInd = find(net, function (e) { return e.kind === 'ind'; }).length;
      if (res.mode === 'op') {
        if (vdcs.length === 2 && rl.length === 2) {
          var V1 = vdcs[0].value, V2 = vdcs[1].value, r1 = rl[0].value, r2 = rl[1].value;
          var vth = (V1 * r2 + V2 * r1) / (r1 + r2);
          out2.push('· 分压/叠加定理理论值：V = ' + fmtV(vth) + '；实际仿真节点请核对万用表读数。');
        }
        var ibs = find(net, function (e) { return e.kind === 'bjt'; });
        ibs.forEach(function (el) {
          var vbe = res.sim.netV(res.v, el.b) - res.sim.netV(res.v, el.e);
          var ib = res.sim.elementCurrent(res.v, el);
          out2.push('· ' + el.label + '：VBE 理论按 0.65~0.7V 估算，实测 ' + fmtV(vbe) + '；IC 与 β·IB 对比可用电流表验证。');
        });
        if (rl.length && !vdcs.length) out2.push('· 纯电阻网络满足欧姆定律与 KCL/KVL，可直接用电流表验证。');
      } else {
        var tr = res.tr, t = tr.t;
        if (hasCap && rl.length) {
          var C = find(net, function (e) { return e.kind === 'cap'; })[0];
          out2.push('· RC 时间常数 τ = R·C（从元件参数计算），观察输出达到终值 63.2% 的时刻是否与 τ 一致。');
        }
        out2.push('· 瞬态仿真时间步长 dt=' + U.formatSI(t[1] - t[0], 's', 3) + '，分析时长 ' + U.formatSI(t[t.length - 1], 's', 3) + '；可在示波器里比较 Vpp/Vrms/相位与理论公式。');
        out2.push('· 若用 VPULSE/VSIN，理论峰值/有效值与示波器自动量测一致即验证通过（误差应 <3%）。');
      }
      out2.push('提示：点击下方「实验报告→生成报告」可以导出完整对比数据。');
      return out2.join('\n');
    }

    /* 6. 各章节知识点问答 */
    var topics = [
      { re: /三极管|bjt|β|贝塔|放大区|饱和|截止/, a: '三极管三种工作区：①放大区：发射结正偏(VBE≈0.6~0.7V)、集电结反偏，IC=β·IB，用于放大；②饱和区：两结都正偏，VCE≈0.2~0.3V，IC不再受IB控制，用于开关；③截止区：发射结反偏或 VBE<0.4V，IC≈0。用静态工作点分析判断：看 VBE 与 VCE 即可。' },
      { re: /运放|运算放大器|虚短|虚断/, a: '运算放大器负反馈时两条黄金法则：虚短（同相端与反相端电位相等，v+≈v−）与虚断（输入端几乎不取电流）。反相放大器增益 −Rf/R1；同相放大器增益 1+Rf/R1；跟随器增益 1。注意输出不能超过电源轨（默认 ±12V 饱和）。' },
      { re: /二极管|伏安|导通压降/, a: '硅二极管正向导通后压降约 0.6~0.7V，反向截止；稳压管反向击穿时两端电压≈Vz，需串联限流电阻。1N4007 类整流管在仿真中可近似为理想二极管+0.7V 导通。' },
      { re: /rc|时间常数|充电|放电/, a: '一阶 RC 电路：τ=RC；充电 v(t)=V∞+(V0−V∞)e^(−t/τ)，通常认为 3τ~5τ 后进入稳态；微分/积分电路也由 RC 构成。仿真里看 t=τ 时电压达到终值 63.2%，t=5τ 约 99.3%。' },
      { re: /555|定时器|多谐|振荡/, a: '555 定时器：阈值端 THR 高于 2/3 VCC 且触发端 TRIG 高于 1/3 VCC 时输出翻低并放电；TRIG 低于 1/3 VCC 时输出翻高并停止放电。多谐振荡器 f≈1.44/((R1+2R2)C)，占空比=(R1+R2)/(R1+2R2)。' },
      { re: /数字|逻辑门|与门|或门|非门|异或|真值表/, a: '基本逻辑门：与(全1才1)、或(有1就1)、非(取反)、与非、或非、异或(不同为1)。组合逻辑可用「真值表」标签页自动枚举；时序电路（触发器/计数器）看「逻辑分析仪」的时序波形。' },
      { re: /触发器|计数器|分频|时序|移位/, a: 'D 触发器上升沿采样 D 送到 Q；JK 在 J=K=1 时翻转；T 触发器 T=1 时每来一个上升沿翻转一次（二分频）。4 位计数器每个上升沿加 1，模值可设；移位寄存器把 D 移入 Q0、Q0→Q1→Q2→Q3。' },
      { re: /滤波|截止频率|波特|频率响应/, a: '一阶 RC 低通：fc=1/(2πRC)，低于 fc 的增益≈1(0dB)，高于 fc 以 −20dB/十倍频 下降，fc 处增益 −3dB、相位滞后 45°。用「波特图」标签页扫描可看到幅频/相频曲线与 −3dB 带宽。' },
      { re: /负反馈|反馈/, a: '负反馈：反馈信号与输入相减，降低增益但提高稳定性、展宽带宽、减小失真、改变输入输出电阻。闭环增益由反馈网络决定（深度负反馈时 A_f≈1/F）。' },
      { re: /稳压|zener|电源/, a: '稳压管反向击穿工作区：需保证流过稳压管的电流在 Izmin~Izmax 之间，串联电阻 Rs=(Vin−Vz)/(Iz+Iload)。桥式整流+电容滤波后接稳压管或 7805 类线性稳压器。' },
      { re: /adc|dac|采样|量化/, a: 'DAC：数字码 D 映射为模拟电压，本仿真 4 位 DAC 满足 Vout=D/16·Vref，分辨率 1 LSB=Vref/16；ADC 在 CLK 上升沿采样输入电压并输出 4 位码，量化误差 ±½LSB，参考电压越小分辨率越高但量程越小。' },
      { re: /共射|分压|增益怎么算|输出电阻/, a: '共射放大：静态工作点 Q 由偏置电路决定（VBE≈0.65V，IB=(VCC−VBE)/Rb）；交流小信号增益 Av=−β·RC/rbe（带负载取 RC∥RL），反相输出。分压偏置时用戴维南等效算 IB 与 Q 点。' }
    ];
    for (var k = 0; k < topics.length; k++) {
      if (topics[k].re.test(ql)) return topics[k].a;
    }

    /* 7. 通用帮助 */
    return '我是 CircuitMind 的本地助教，可以：\n' +
      '· 帮你检查当前电路（ERC、工作点、三极管工作区）\n' +
      '· 给出搭建建议：「5V 驱动 LED 15mA」「1kHz RC 低通」「增益 -3 倍反相放大」\n' +
      '· 把实测结果和理论公式做对比\n' +
      '· 讲解模电/数电知识点：三极管、运放、RC、555、逻辑门、触发器、计数器、滤波、稳压、ADC/DAC……\n' +
      '你可以直接问："我的电路为什么没有输出？" 或说出你正在学的章节。';
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
