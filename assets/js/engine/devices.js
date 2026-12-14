/* 器件库：引脚定义（局部坐标，原点在元件中心）+ 参数定义 + 电学模型默认值
 * 引脚坐标必须是 10 的倍数，保证旋转后仍落在栅格上。
 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var E = (NS.engine = NS.engine || {});

  function p(name, x, y, extra) {
    var o = { name: name, x: x, y: y };
    if (extra) { for (var k in extra) o[k] = extra[k]; }
    return o;
  }

  E.GROUPS = ['电源与地', '无源元件', '二极管', '三极管与场效应管', '运算放大器', '模拟功能', '数字门', '触发器', '数字功能块', '显示与指示'];

  var DEVICES = {
    /* ---------------- 电源与地 ---------------- */
    GND: {
      name: '接地', short: 'GND', cat: '电源与地', pins: [p('0', 0, 0, { role: 'ground' })],
      size: [30, 30], fields: [], kind: 'ground',
      hint: '全电路参考点，必须至少有一个。多个接地符号自动连成同一节点。'
    },
    VCC: {
      name: '正电源轨', short: 'VCC', cat: '电源与地', pins: [p('+', 0, 0, { role: 'power' })],
      size: [40, 50], kind: 'vcc',
      fields: [{ k: 'value', label: '电压', unit: 'V', def: 5 }],
      hint: '相对地的直流电源，元件本身就是一条从该点到地的电压源。'
    },
    VDC: {
      name: '直流电压源', short: 'VDC', cat: '电源与地', pins: [p('+', -30, 0), p('−', 30, 0)],
      size: [60, 40], kind: 'vsrc',
      fields: [{ k: 'value', label: '电压', unit: 'V', def: 5 }, { k: 'ac', label: 'AC 幅值', unit: 'V', def: 0 }],
      hint: '理想电压源：内阻为零。两个电压源直接并联会报短路。'
    },
    VSIN: {
      name: '正弦交流源', short: 'SIN', cat: '电源与地', pins: [p('+', -30, 0), p('−', 30, 0)],
      size: [60, 40], kind: 'vsrc', waveform: 'sin',
      fields: [
        { k: 'amp', label: '幅值', unit: 'V', def: 1 },
        { k: 'freq', label: '频率', unit: 'Hz', def: 1000 },
        { k: 'offset', label: '直流偏置', unit: 'V', def: 0 },
        { k: 'phase', label: '初相', unit: '°', def: 0 }
      ],
      hint: 'v(t) = offset + amp·sin(2πft + φ)。交流小信号分析时自动作为激励源。'
    },
    VPULSE: {
      name: '脉冲源', short: 'PULSE', cat: '电源与地', pins: [p('+', -30, 0), p('−', 30, 0)],
      size: [60, 40], kind: 'vsrc', waveform: 'pulse',
      fields: [
        { k: 'v1', label: '低电平', unit: 'V', def: 0 },
        { k: 'v2', label: '高电平', unit: 'V', def: 5 },
        { k: 'per', label: '周期', unit: 's', def: 1e-3 },
        { k: 'pw', label: '脉宽', unit: 's', def: 5e-4 },
        { k: 'tr', label: '上升时间', unit: 's', def: 1e-8 },
        { k: 'td', label: '起始延时', unit: 's', def: 0 }
      ],
      hint: '用于观察开关、计数时钟、单稳态触发等。'
    },
    IDC: {
      name: '直流电流源', short: 'IDC', cat: '电源与地', pins: [p('→', -30, 0), p('←', 30, 0)],
      size: [60, 40], kind: 'isrc',
      fields: [{ k: 'value', label: '电流', unit: 'A', def: 1e-3 }],
      hint: '电流方向：从“→”端流入，由“←”端流出。'
    },

    /* ---------------- 无源元件 ---------------- */
    R: {
      name: '电阻', short: 'R', cat: '无源元件', pins: [p('1', -30, 0), p('2', 30, 0)],
      size: [60, 20], kind: 'res',
      fields: [{ k: 'value', label: '阻值', unit: 'Ω', def: 1000 }],
      hint: '欧姆定律元件。阻值≈0 会被当作导线，过大相当于开路。'
    },
    C: {
      name: '电容', short: 'C', cat: '无源元件', pins: [p('1', -30, 0), p('2', 30, 0)],
      size: [60, 26], kind: 'cap',
      fields: [{ k: 'value', label: '容值', unit: 'F', def: 1e-6 }, { k: 'ic', label: '初始电压', unit: 'V', def: 0 }],
      hint: 'i = C·dv/dt：电压不能突变，直流稳态相当于开路。'
    },
    L: {
      name: '电感', short: 'L', cat: '无源元件', pins: [p('1', -30, 0), p('2', 30, 0)],
      size: [60, 26], kind: 'ind',
      fields: [{ k: 'value', label: '感值', unit: 'H', def: 1e-3 }, { k: 'ic', label: '初始电流', unit: 'A', def: 0 }],
      hint: 'v = L·di/dt：电流不能突变，直流稳态相当于短路。'
    },

    /* ---------------- 二极管 ---------------- */
    D: {
      name: '二极管', short: 'D', cat: '二极管', pins: [p('A', -30, 0), p('K', 30, 0)],
      size: [60, 30], kind: 'diode',
      fields: [
        { k: 'is', label: '饱和电流 Is', unit: 'A', def: 1e-14 },
        { k: 'n', label: '理想因子 n', unit: '', def: 1 }
      ],
      hint: '指数模型：i = Is·(e^(v/nVt) − 1)，硅管导通压降约 0.7 V。'
    },
    LED: {
      name: '发光二极管', short: 'LED', cat: '二极管', pins: [p('A', -30, 0), p('K', 30, 0)],
      size: [60, 30], kind: 'diode', led: true,
      fields: [
        { k: 'is', label: '饱和电流 Is', unit: 'A', def: 2e-19 },
        { k: 'n', label: '理想因子 n', unit: '', def: 2 }
      ],
      hint: '导通压降 1.8–3.3 V 取决于颜色，必须串限流电阻。'
    },
    ZENER: {
      name: '稳压二极管', short: 'DZ', cat: '二极管', pins: [p('A', -30, 0), p('K', 30, 0)],
      size: [60, 30], kind: 'zener',
      fields: [
        { k: 'vz', label: '稳压值', unit: 'V', def: 5.1 },
        { k: 'rz', label: '动态电阻', unit: 'Ω', def: 5 }
      ],
      hint: '反向击穿区工作：需要串限流电阻，否则会烧毁（本仿真会给出过流警告）。'
    },

    /* ---------------- 三极管 / 场效应管 ---------------- */
    NPN: {
      name: 'NPN 三极管', short: 'Q', cat: '三极管与场效应管',
      pins: [p('B', -40, 0), p('C', 20, -40), p('E', 20, 40)],
      size: [70, 80], kind: 'bjt', polarity: 1,
      fields: [
        { k: 'beta', label: 'β', unit: '', def: 100 },
        { k: 'is', label: 'Is', unit: 'A', def: 1e-14 },
        { k: 'va', label: '厄尔利电压', unit: 'V', def: 100 }
      ],
      hint: '放大区：发射结正偏、集电结反偏。本模型含厄尔利效应。'
    },
    PNP: {
      name: 'PNP 三极管', short: 'Q', cat: '三极管与场效应管',
      pins: [p('B', -40, 0), p('C', 20, -40), p('E', 20, 40)],
      size: [70, 80], kind: 'bjt', polarity: -1,
      fields: [
        { k: 'beta', label: 'β', unit: '', def: 100 },
        { k: 'is', label: 'Is', unit: 'A', def: 1e-14 },
        { k: 'va', label: '厄尔利电压', unit: 'V', def: 100 }
      ],
      hint: '与 NPN 电流方向相反，常用于互补功放与镜像电流源。'
    },
    NMOS: {
      name: 'NMOS', short: 'M', cat: '三极管与场效应管',
      pins: [p('G', -40, 0), p('D', 20, -40), p('S', 20, 40)],
      size: [70, 80], kind: 'mos', polarity: 1,
      fields: [
        { k: 'vt', label: '阈值电压', unit: 'V', def: 2 },
        { k: 'k', label: 'K = µCox·W/L', unit: 'A/V²', def: 1e-3 },
        { k: 'lambda', label: '沟道调制 λ', unit: '1/V', def: 0.02 }
      ],
      hint: '平方律模型，分截止 / 恒流（饱和）/ 可变电阻（线性）三个区。'
    },
    PMOS: {
      name: 'PMOS', short: 'M', cat: '三极管与场效应管',
      pins: [p('G', -40, 0), p('D', 20, -40), p('S', 20, 40)],
      size: [70, 80], kind: 'mos', polarity: -1,
      fields: [
        { k: 'vt', label: '阈值电压', unit: 'V', def: -2 },
        { k: 'k', label: 'K', unit: 'A/V²', def: 1e-3 },
        { k: 'lambda', label: '沟道调制 λ', unit: '1/V', def: 0.02 }
      ],
      hint: 'vGS 越负越导通，常用于高边开关与 CMOS 反相器。'
    },

    /* ---------------- 运算放大器 ---------------- */
    OPAMP: {
      name: '运算放大器', short: 'OA', cat: '运算放大器',
      pins: [p('+', -40, -20), p('−', -40, 20), p('OUT', 40, 0)],
      size: [80, 60], kind: 'opamp',
      fields: [
        { k: 'A0', label: '开环增益', unit: '', def: 100000 },
        { k: 'GBW', label: '增益带宽积', unit: 'Hz', def: 1e6 },
        { k: 'vpos', label: '正电源', unit: 'V', def: 12 },
        { k: 'vneg', label: '负电源', unit: 'V', def: -12 }
      ],
      hint: '输出被限制在正负电源之间；深负反馈时满足“虚短 + 虚断”。'
    },
    COMPARE: {
      name: '比较器', short: 'CMP', cat: '运算放大器',
      pins: [p('+', -40, -20), p('−', -40, 20), p('OUT', 40, 0)],
      size: [80, 60], kind: 'comparator',
      fields: [
        { k: 'vpos', label: '输出高', unit: 'V', def: 5 },
        { k: 'vneg', label: '输出低', unit: 'V', def: 0 },
        { k: 'vh', label: '迟滞宽度', unit: 'V', def: 0.2 }
      ],
      hint: '开环使用时输出只有高低两态；加正反馈可构成施密特触发器。'
    },

    /* ---------------- 模拟功能 ---------------- */
    SW: {
      name: '手动开关', short: 'SW', cat: '模拟功能', pins: [p('1', -30, 0), p('2', 30, 0)],
      size: [60, 24], kind: 'switch',
      fields: [{ k: 'closed', label: '闭合 (1/0)', unit: '', def: 0 }],
      hint: '运行中可直接点击元件切换通断，用来观察充放电与开关电路。'
    },
    NE555: {
      name: '555 定时器', short: '555', cat: '模拟功能',
      pins: [p('VCC', 0, -60), p('GND', 0, 60), p('TRIG', -70, 20), p('THR', -70, -20), p('DIS', 70, 20), p('OUT', 70, -20)],
      size: [140, 120], kind: 'timer',
      fields: [{ k: 'vcc', label: '电源 (接 VCC 时忽略)', unit: 'V', def: 5 }],
      hint: '内部两个比较器 + RS 触发器：TRIG<⅓Vcc 置位，THR>⅔Vcc 复位，DIS 在输出低时对地导通。'
    },

    /* ---------------- 数字门 ---------------- */
    AND: { name: '与门', short: 'AND', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'and', fields: [] },
    OR: { name: '或门', short: 'OR', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'or', fields: [] },
    NOT: { name: '非门', short: 'NOT', cat: '数字门', pins: [p('A', -40, 0), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'not', fields: [] },
    NAND: { name: '与非门', short: 'NAND', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'nand', fields: [] },
    NOR: { name: '或非门', short: 'NOR', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'nor', fields: [] },
    XOR: { name: '异或门', short: 'XOR', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'xor', fields: [] },
    XNOR: { name: '同或门', short: 'XNOR', cat: '数字门', pins: [p('A', -40, -10), p('B', -40, 10), p('Y', 40, 0)], size: [80, 50], kind: 'gate', op: 'xnor', fields: [] },

    /* ---------------- 触发器 ---------------- */
    DFF: {
      name: 'D 触发器', short: 'DFF', cat: '触发器',
      pins: [p('D', -40, -20), p('CLK', -40, 20), p('Q', 40, -20), p('QN', 40, 20)],
      size: [80, 70], kind: 'dff', fields: [], hint: '上升沿把 D 送到 Q，QN 为反相输出。'
    },
    JKFF: {
      name: 'JK 触发器', short: 'JK', cat: '触发器',
      pins: [p('J', -50, -30), p('K', -50, -10), p('CLK', -50, 10), p('Q', 50, -20), p('QN', 50, 20)],
      size: [100, 80], kind: 'jkff', fields: [], hint: 'J=K=1 时翻转，是计数器与分频器的基础。'
    },
    TFF: {
      name: 'T 触发器', short: 'TFF', cat: '触发器',
      pins: [p('T', -40, -20), p('CLK', -40, 20), p('Q', 40, -20), p('QN', 40, 20)],
      size: [80, 70], kind: 'tff', fields: [], hint: 'T=1 时每个时钟沿翻转一次，即二分频。'
    },

    /* ---------------- 数字功能块 ---------------- */
    CLOCK: {
      name: '数字时钟', short: 'CLK', cat: '数字功能块', pins: [p('Y', 40, 0)],
      size: [80, 50], kind: 'clock',
      fields: [
        { k: 'freq', label: '频率', unit: 'Hz', def: 1000 },
        { k: 'duty', label: '占空比', unit: '%', def: 50 }
      ],
      hint: '理想方波时钟，逻辑高 5 V。'
    },
    COUNTER4: {
      name: '4 位计数器', short: 'CNT', cat: '数字功能块',
      pins: [p('CLK', -60, 20), p('CLR', -60, 0), p('EN', -60, -20), p('Q0', 60, -30), p('Q1', 60, -10), p('Q2', 60, 10), p('Q3', 60, 30)],
      size: [120, 100], kind: 'counter',
      fields: [{ k: 'mod', label: '模值（0=16）', unit: '', def: 0 }],
      hint: '上升沿加 1；CLR 高有效清零；EN 低停止；模值可实现任意进制计数。'
    },
    SHIFT4: {
      name: '4 位移位寄存器', short: 'SR', cat: '数字功能块',
      pins: [p('D', -60, 0), p('CLK', -60, -30), p('Q0', 60, -30), p('Q1', 60, -10), p('Q2', 60, 10), p('Q3', 60, 30)],
      size: [120, 100], kind: 'shift',
      fields: [], hint: '上升沿把 D 移入 Q0，原 Q0→Q1→Q2→Q3，可做串并转换与流水灯。'
    },
    ADDER4: {
      name: '4 位加法器', short: 'ADD', cat: '数字功能块',
      pins: [p('A0', -100, -80), p('A1', -100, -60), p('A2', -100, -40), p('A3', -100, -20),
        p('B0', -100, 0), p('B1', -100, 20), p('B2', -100, 40), p('B3', -100, 60), p('CIN', -100, 80),
        p('S0', 100, -60), p('S1', 100, -40), p('S2', 100, -20), p('S3', 100, 0), p('COUT', 100, 80)],
      size: [200, 190], kind: 'adder', fields: [], hint: '组合逻辑：S = A + B + CIN，COUT 为进位输出。'
    },
    MUX4: {
      name: '4 选 1 数据选择器', short: 'MUX', cat: '数字功能块',
      pins: [p('S0', -60, -40), p('S1', -60, -20), p('I0', -60, 0), p('I1', -60, 20), p('I2', -60, 40), p('I3', -60, 60), p('Y', 60, 20)],
      size: [120, 120], kind: 'mux', fields: [], hint: 'S1S0 选择 I0–I3 之一送到 Y，可实现任意组合逻辑函数。'
    },
    DEC38: {
      name: '3-8 译码器', short: 'DEC', cat: '数字功能块',
      pins: [p('A0', -60, -30), p('A1', -60, 0), p('A2', -60, 30), p('EN', -60, 60),
        p('Y0', 60, -70), p('Y1', 60, -50), p('Y2', 60, -30), p('Y3', 60, -10),
        p('Y4', 60, 10), p('Y5', 60, 30), p('Y6', 60, 50), p('Y7', 60, 70)],
      size: [120, 160], kind: 'decoder', fields: [], hint: 'EN 高有效；选中的输出为低电平（低有效输出）。'
    },
    LUT4: {
      name: 'ROM / 查找表', short: 'ROM', cat: '数字功能块',
      pins: [p('A0', -70, -30), p('A1', -70, -10), p('A2', -70, 10), p('A3', -70, 30),
        p('D0', 70, -30), p('D1', 70, -10), p('D2', 70, 10), p('D3', 70, 30)],
      size: [140, 100], kind: 'rom',
      fields: [{ k: 'table', label: '查找表（16×4bit 十六进制）', type: 'text', def: '1,2,3,4,5,6,7,8,9,A,B,C,D,E,F,0' }],
      hint: '16 个地址 × 4 位数据，双击编辑内容。可做七段译码、序列发生器等。'
    },
    DAC4: {
      name: '4 位 DAC', short: 'DAC', cat: '数字功能块',
      pins: [p('D0', -70, -30), p('D1', -70, -10), p('D2', -70, 10), p('D3', -70, 30), p('OUT', 70, 0)],
      size: [140, 100], kind: 'dac',
      fields: [{ k: 'vref', label: '参考电压', unit: 'V', def: 5 }],
      hint: 'R-2R 结构：Vout = D/16 × Vref，输出内阻 10 kΩ。'
    },
    ADC4: {
      name: '4 位 ADC', short: 'ADC', cat: '数字功能块',
      pins: [p('IN', -70, 0), p('CLK', -70, -40), p('D0', 70, -30), p('D1', 70, -10), p('D2', 70, 10), p('D3', 70, 30)],
      size: [140, 100], kind: 'adc',
      fields: [{ k: 'vref', label: '参考电压', unit: 'V', def: 5 }],
      hint: '上升沿采样，输出 0–15 的数字码，量化误差 ½LSB。'
    },
    SEG7: {
      name: '七段数码管', short: '7SEG', cat: '显示与指示',
      pins: [p('a', -50, -30), p('b', -50, -20), p('c', -50, -10), p('d', -50, 0),
        p('e', -50, 10), p('f', -50, 20), p('g', -50, 30), p('COM', 50, 30)],
      size: [100, 110], kind: 'seg7', fields: [], hint: '共阴数码管：段引脚为高电平时点亮；COM 接 GND。'
    },
    LAMP: {
      name: '逻辑指示灯', short: 'LED', cat: '显示与指示', pins: [p('A', -30, 0), p('B', 30, 0)],
      size: [60, 40], kind: 'lamp', fields: [], hint: '逻辑电平指示：高电平发光。'
    }
  };

  /* 统一补默认值，便于实例化 */
  Object.keys(DEVICES).forEach(function (type) {
    var d = DEVICES[type];
    d.type = type;
    d.pins = d.pins.map(function (pp) { return { name: pp.name, x: pp.x, y: pp.y, role: pp.role || null }; });
    d.defaults = {};
    (d.fields || []).forEach(function (f) { d.defaults[f.k] = f.def; });
  });

  E.DEVICES = DEVICES;
  E.getDevice = function (type) { return DEVICES[type] || null; };

  /* 引脚绝对坐标 */
  E.pinPos = function (type, rot, flip, cx, cy) {
    var dev = DEVICES[type];
    if (!dev) return null;
    var r = ((rot || 0) % 360 + 360) % 360;
    var out = {};
    dev.pins.forEach(function (pp) {
      var x = flip ? -pp.x : pp.x;
      var y = pp.y;
      var nx = x, ny = y;
      if (r === 90) { nx = -y; ny = x; }
      else if (r === 180) { nx = -x; ny = -y; }
      else if (r === 270) { nx = y; ny = -x; }
      out[pp.name] = { x: Math.round(cx + nx), y: Math.round(cy + ny) };
    });
    return out;
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
