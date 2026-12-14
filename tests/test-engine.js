/* CircuitMind 引擎自测：node tests/test-engine.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console: console, Math: Math, Float64Array: Float64Array, Int32Array: Int32Array, JSON: JSON };
vm.createContext(ctx);
ctx.globalThis = ctx;
ctx.window = ctx;

['assets/js/core/ns.js', 'assets/js/core/units.js', 'assets/js/engine/devices.js',
 'assets/js/engine/netlist.js', 'assets/js/engine/solver.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
});

const E = ctx.CM.engine, U = ctx.CM.util;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name + (detail ? '   ' + detail : '')); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '   ' + detail : '')); }
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

/* ---------- 电路搭建：conns 每条是一串拐点，元素为 ['元件','引脚'] 或 [x,y] ---------- */
function build(comps, paths) {
  const schematic = { components: [], wires: [] };
  const byId = {};
  comps.forEach(function (c, i) {
    const comp = {
      id: c.id || ('c' + i), type: c.type, x: c.x, y: c.y,
      rot: c.rot || 0, flip: c.flip || false,
      value: c.value != null ? c.value : null,
      params: c.params || null,
      label: c.label || c.id || ('c' + i)
    };
    schematic.components.push(comp);
    byId[comp.id] = comp;
  });
  function pt(p) {
    if (typeof p === 'string') throw new Error('expected [x,y] or [comp,pin]: ' + p);
    if (p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number') return { x: p[0], y: p[1] };
    const c = byId[p[0]];
    if (!c) throw new Error('no component ' + p[0]);
    const pos = E.pinPos(c.type, c.rot, c.flip, c.x, c.y);
    if (!pos || !pos[p[1]]) throw new Error('bad pin ' + p[0] + '.' + p[1]);
    return pos[p[1]];
  }
  paths.forEach(function (pathArr) {
    const pts = pathArr.map(pt);
    for (let i = 0; i + 1 < pts.length; i++) {
      schematic.wires.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y });
    }
  });
  return E.buildNetlist(schematic);
}

function nodesOf(net) {
  const o = {};
  net.nets.forEach(function (n, i) { (n.pins || []).forEach(function (p) { o[p.compId + '.' + p.pin] = i; }); });
  return o;
}

function sim(net, opts) { return E.createSim(net, opts || {}); }

/* ================= 1. 分压器 ================= */
console.log('\n[1] 电阻分压 10V / 10k / 10k');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 200, y: 300, rot: 90, value: 10 },
    { id: 'R1', type: 'R', x: 400, y: 300, rot: 90, value: 10000 },
    { id: 'R2', type: 'R', x: 400, y: 420, rot: 90, value: 10000 },
    { id: 'G1', type: 'GND', x: 400, y: 520 }
  ], [
    [['V1', '+'], [400, 270], ['R1', '1']],
    [['R1', '2'], ['R2', '1']],
    [['R2', '2'], ['G1', '0']],
    [['V1', '−'], [200, 500], [400, 500], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = sim(net);
  const o = s.op(0);
  ok('工作点收敛', o.ok);
  const no = nodesOf(net);
  const vmid = s.netV(o.v, no['R1.2']);
  ok('中点电压 ≈ 5V', near(vmid, 5, 0.01), 'V=' + vmid.toFixed(4));
  const i1 = s.elementCurrent(o.v, net.elements.find(e => e.id === 'R1'));
  ok('电流 ≈ 0.5mA', near(Math.abs(i1), 0.5e-3, 1e-6), 'I=' + (i1 * 1e3).toFixed(4) + 'mA');
}

/* ================= 2. RC 充电 ================= */
console.log('\n[2] RC 充电 5V / 10k / 1uF，tau=10ms');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 150, y: 250, rot: 90, value: 5 },
    { id: 'R1', type: 'R', x: 300, y: 250, rot: 0, value: 10000 },
    { id: 'C1', type: 'C', x: 450, y: 250, rot: 90, value: 1e-6 },
    { id: 'G1', type: 'GND', x: 450, y: 380 }
  ], [
    [['V1', '+'], [270, 220], ['R1', '1']],
    [['R1', '2'], [410, 250], ['C1', '1']],
    [['C1', '2'], ['G1', '0']],
    [['V1', '−'], [150, 380], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = sim(net);
  const no = nodesOf(net);
  const tr = s.transient({ dt: 100e-6, tstop: 30e-3, uic: true });
  const nC = no['C1.1'];
  const vAt = tt => tr.traces[nC][Math.min(tr.nSteps - 1, Math.round(tt / tr.dt))];
  ok('30ms(3τ) 时 ≈ 4.75V', near(vAt(30e-3), 5 * (1 - Math.exp(-3)), 0.02), 'V=' + vAt(30e-3).toFixed(4));
  ok('t=tau 时 ≈ 3.16V', near(vAt(10e-3), 3.16, 0.12), 'V=' + vAt(10e-3).toFixed(4));
  ok('t=2tau 时 ≈ 4.32V', near(vAt(20e-3), 4.32, 0.15), 'V=' + vAt(20e-3).toFixed(4));
}

/* ================= 3. 二极管 ================= */
console.log('\n[3] 硅二极管 + 1k 限流，5V');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 150, y: 250, rot: 90, value: 5 },
    { id: 'R1', type: 'R', x: 300, y: 250, rot: 0, value: 1000 },
    { id: 'D1', type: 'D', x: 450, y: 250, rot: 0 },
    { id: 'G1', type: 'GND', x: 480, y: 350 }
  ], [
    [['V1', '+'], [270, 220], ['R1', '1']],
    [['R1', '2'], ['D1', 'A']],
    [['D1', 'K'], ['G1', '0']],
    [['V1', '−'], [150, 350], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = sim(net);
  const o = s.op(0);
  const no = nodesOf(net);
  const vd = s.netV(o.v, no['D1.A']);
  ok('二极管正向压降 0.55~0.78V', vd > 0.55 && vd < 0.78, 'Vd=' + vd.toFixed(4));
  const iR = s.elementCurrent(o.v, net.elements.find(e => e.id === 'R1'));
  ok('电流 (5-Vd)/1k 一致', near(Math.abs(iR), (5 - vd) / 1000, 1e-6), 'I=' + (iR * 1e3).toFixed(4) + 'mA');
}

/* ================= 4. 共射放大（固定偏置） ================= */
console.log('\n[4] 共射放大：12V, RB=1M, RC=4.7k, beta=100');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 150, y: 300, rot: 90, value: 12 },
    { id: 'RB', type: 'R', x: 560, y: 220, rot: 90, value: 1e6 },
    { id: 'RC', type: 'R', x: 680, y: 250, rot: 90, value: 4700 },
    { id: 'Q1', type: 'NPN', x: 600, y: 300 },
    { id: 'G1', type: 'GND', x: 620, y: 450 }
  ], [
    [['V1', '+'], [150, 200], [680, 200], ['RC', '1']],
    [[560, 200], ['RB', '1']],
    [['RB', '2'], ['Q1', 'B']],
    [['RC', '2'], [680, 320], [620, 320], ['Q1', 'C']],
    [['Q1', 'E'], ['G1', '0']],
    [['V1', '−'], [150, 450], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = sim(net);
  const o = s.op(0);
  const no = nodesOf(net);
  const vb = s.netV(o.v, no['Q1.B']);
  const vc = s.netV(o.v, no['Q1.C']);
  console.log('   Vb=' + vb.toFixed(4) + '  Vc=' + vc.toFixed(4) + '  (VBE=' + vb.toFixed(3) + ')');
  ok('VBE ≈ 0.7V', vb > 0.6 && vb < 0.8, 'Vb=' + vb.toFixed(4));
  ok('C 极在放大区 (0.5V < Vc < 11.5V)', vc > 0.5 && vc < 11.5, 'Vc=' + vc.toFixed(4));
  const ic = (12 - vc) / 4700;
  ok('IC ≈ beta·IB', near(ic, 100 * (12 - vb) / 1e6, 0.15e-3), 'IC=' + (ic * 1e3).toFixed(3) + 'mA');
}

/* ================= 5. 反相放大器 AC ================= */
console.log('\n[5] 运放反相放大：R1=10k, Rf=20k → 增益 -2');
{
  const net = build([
    { id: 'V1', type: 'VSIN', x: 150, y: 300, rot: 90, value: 1 },
    { id: 'R1', type: 'R', x: 300, y: 300, rot: 0, value: 10000 },
    { id: 'RF', type: 'R', x: 440, y: 200, rot: 0, value: 20000 },
    { id: 'U1', type: 'OPAMP', x: 520, y: 300 },
    { id: 'G1', type: 'GND', x: 480, y: 420 }
  ], [
    [['V1', '+'], [270, 270], ['R1', '1']],
    [['R1', '2'], [480, 300], ['U1', '−']],
    [['U1', '−'], [410, 320], ['RF', '1']],
    [['RF', '2'], [560, 200], ['U1', 'OUT']],
    [['U1', '+'], [430, 280], [430, 420], ['G1', '0']],
    [['V1', '−'], [150, 420], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = sim(net);
  const no = nodesOf(net);
  const acr = s.ac({ fstart: 100, fstop: 1000, points: 3 });
  const outN = no['U1.OUT'];
  const re = acr.nodes[outN].re[0], im = acr.nodes[outN].im[0];
  const gain = Math.hypot(re, im);
  ok('低频增益 ≈ 2', near(gain, 2, 0.15), '|A|=' + gain.toFixed(3));
  ok('相位 ≈ 180°', Math.abs(Math.atan2(im, re)) > 2.6, 'phase=' + (Math.atan2(im, re) * 180 / Math.PI).toFixed(1) + '°');
}

/* ================= 6. 二极管伏安扫描 ================= */
console.log('\n[6] 二极管伏安特性扫描');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 150, y: 250, rot: 90, value: 0 },
    { id: 'R1', type: 'R', x: 300, y: 250, rot: 0, value: 100 },
    { id: 'D1', type: 'D', x: 450, y: 250, rot: 0 },
    { id: 'G1', type: 'GND', x: 480, y: 350 }
  ], [
    [['V1', '+'], [270, 220], ['R1', '1']],
    [['R1', '2'], ['D1', 'A']],
    [['D1', 'K'], ['G1', '0']],
    [['V1', '−'], [150, 350], ['G1', '0']]
  ]);
  const s = sim(net);
  const no = nodesOf(net);
  const sw = s.dcSweep({ elId: 'V1', from: 0, to: 1.2, points: 13, probe: { node: no['D1.A'] } });
  const arr = Array.isArray(sw) ? sw : (sw.points || []);
  ok('扫描点数 = 13', arr.length === 13, 'n=' + arr.length);
  ok('0.4V 以下未导通 (Vd≈V1)', arr[4].y < 0.45, 'V(0.4)=' + arr[4].y.toFixed(4));
  ok('1.2V 时已导通 >0.6V', arr[12].y > 0.6, 'V(1.2)=' + arr[12].y.toFixed(4));
}

console.log('\n===== ' + pass + ' passed, ' + fail + ' failed =====');
process.exit(fail ? 1 : 0);
