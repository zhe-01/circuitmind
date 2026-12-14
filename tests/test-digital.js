/* 数字层自测：node tests/test-digital.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const ctx = { console: console, Math: Math, Float64Array: Float64Array, Int32Array: Int32Array, JSON: JSON };
vm.createContext(ctx);
ctx.globalThis = ctx; ctx.window = ctx;
['assets/js/core/ns.js', 'assets/js/core/units.js', 'assets/js/engine/devices.js',
 'assets/js/engine/netlist.js', 'assets/js/engine/digital.js', 'assets/js/engine/solver.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
});
const E = ctx.CM.engine;

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name + (detail ? '   ' + detail : '')); }
  else { fail++; console.log('  FAIL  ' + name + (detail ? '   ' + detail : '')); }
}
function build(comps, paths) {
  const sch = { components: [], wires: [] };
  const byId = {};
  comps.forEach(function (c, i) {
    const comp = { id: c.id || ('c' + i), type: c.type, x: c.x, y: c.y, rot: c.rot || 0, flip: false,
      value: c.value != null ? c.value : null, params: c.params || null, label: c.label || c.id || ('c' + i) };
    sch.components.push(comp); byId[comp.id] = comp;
  });
  function pt(p) {
    if (typeof p[0] === 'number') return { x: p[0], y: p[1] };
    const c = byId[p[0]];
    return E.pinPos(c.type, c.rot, c.flip, c.x, c.y)[p[1]];
  }
  paths.forEach(function (pa) {
    const pts = pa.map(pt);
    for (let i = 0; i + 1 < pts.length; i++) sch.wires.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y });
  });
  return E.buildNetlist(sch);
}
function nodesOf(net) {
  const o = {};
  net.nets.forEach(function (n, i) { (n.pins || []).forEach(function (p) { o[p.compId + '.' + p.pin] = i; }); });
  return o;
}

/* 1. 与门：5V 与 0V → 输出 0V */
console.log('\n[1] AND 门：A=5V, B=0V → Y=0V');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 100, y: 100, rot: 90, value: 5 },
    { id: 'V2', type: 'VDC', x: 100, y: 260, rot: 90, value: 0 },
    { id: 'U1', type: 'AND', x: 360, y: 200 },
    { id: 'RL', type: 'R', x: 520, y: 200, rot: 0, value: 10000 },
    { id: 'G1', type: 'GND', x: 120, y: 420 },
    { id: 'G2', type: 'GND', x: 560, y: 300 }
  ], [
    [['V1', '+'], [200, 70], ['U1', 'A']],
    [['V2', '+'], [200, 230], ['U1', 'B']],
    [['U1', 'Y'], ['RL', '1']],
    [['RL', '2'], [560, 300], ['G2', '0']],
    [['V1', '−'], [40, 130], [40, 400], ['G1', '0']],
    [['V2', '−'], [40, 290]],
    [['G1', '0'], [560, 400], [560, 300]]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = E.createSim(net);
  const o = s.op(0);
  const no = nodesOf(net);
  ok('Y ≈ 0V', s.netV(o.v, no['U1.Y']) < 0.5, 'V(Y)=' + s.netV(o.v, no['U1.Y']).toFixed(3));
}

/* 2. 异或门：5V, 0V → Y=5V */
console.log('\n[2] XOR 门：A=5V, B=0V → Y=5V');
{
  const net = build([
    { id: 'V1', type: 'VDC', x: 100, y: 100, rot: 90, value: 5 },
    { id: 'V2', type: 'VDC', x: 100, y: 260, rot: 90, value: 0 },
    { id: 'U1', type: 'XOR', x: 360, y: 200 },
    { id: 'RL', type: 'R', x: 520, y: 200, rot: 0, value: 10000 },
    { id: 'G1', type: 'GND', x: 120, y: 420 },
    { id: 'G2', type: 'GND', x: 560, y: 300 }
  ], [
    [['V1', '+'], [200, 70], ['U1', 'A']],
    [['V2', '+'], [200, 230], ['U1', 'B']],
    [['U1', 'Y'], ['RL', '1']],
    [['RL', '2'], [560, 300], ['G2', '0']],
    [['V1', '−'], [40, 130], [40, 400], ['G1', '0']],
    [['V2', '−'], [40, 290]],
    [['G1', '0'], [560, 400], [560, 300]]
  ]);
  const s = E.createSim(net);
  const o = s.op(0);
  const no = nodesOf(net);
  ok('Y ≈ 5V', s.netV(o.v, no['U1.Y']) > 4.5, 'V(Y)=' + s.netV(o.v, no['U1.Y']).toFixed(3));
}

/* 3. 4 位计数器：时钟 1kHz，跑 10ms，Q0 应翻转 5 次左右 */
console.log('\n[3] 4 位计数器 + 1kHz 时钟');
{
  const net = build([
    { id: 'CLK', type: 'CLOCK', x: 150, y: 200, params: { freq: 1000, duty: 50 } },
    { id: 'V1', type: 'VDC', x: 150, y: 360, rot: 90, value: 5 },
    { id: 'CNT', type: 'COUNTER4', x: 380, y: 220, params: { mod: 0 } },
    { id: 'G1', type: 'GND', x: 150, y: 460 }
  ], [
    [['CLK', 'Y'], ['CNT', 'CLK']],
    [['V1', '+'], ['CNT', 'EN']],
    [['V1', '−'], ['G1', '0']]
  ]);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = E.createSim(net);
  const tr = s.transient({ dt: 50e-6, tstop: 10e-3 });
  const no = nodesOf(net);
  const q0 = tr.traces[no['CNT.Q0']], q1 = tr.traces[no['CNT.Q1']], q2 = tr.traces[no['CNT.Q2']], q3 = tr.traces[no['CNT.Q3']];
  let rising = 0, prev = 0;
  for (let i = 0; i < tr.nSteps; i++) {
    const cur = q0[i] > 2.5 ? 1 : 0;
    if (cur && !prev) rising++;
    prev = cur;
  }
  const lastCode = (q3[tr.nSteps - 1] > 2.5 ? 8 : 0) | (q2[tr.nSteps - 1] > 2.5 ? 4 : 0) |
    (q1[tr.nSteps - 1] > 2.5 ? 2 : 0) | (q0[tr.nSteps - 1] > 2.5 ? 1 : 0);
  ok('Q0 上升沿 5~6 次', rising >= 5 && rising <= 6, 'rising=' + rising);
  ok('计数最终值 10~12', lastCode >= 10 && lastCode <= 12, 'code=' + lastCode);
  ok('收敛标志', tr.converged);
}

/* 4. 4 位加法器：3 + 5 = 8 */
console.log('\n[4] 4 位加法器 3 + 5 = 8');
{
  const comps = [
    { id: 'U1', type: 'ADDER4', x: 400, y: 300 },
    { id: 'G1', type: 'GND', x: 50, y: 1300 }
  ];
  const paths = [];
  const bitsA = [1, 1, 0, 0], bitsB = [1, 0, 1, 0]; /* A0..A3=3, B=5 */
  for (let i = 0; i < 4; i++) {
    const ya = 100 + i * 110, yb = 600 + i * 110;
    comps.push({ id: 'VA' + i, type: 'VDC', x: 100, y: ya, rot: 90, value: bitsA[i] ? 5 : 0 });
    paths.push([['VA' + i, '+'], [230, ya - 30], ['U1', 'A' + i]]);
    paths.push([['VA' + i, '−'], [50, ya + 30]]);
    comps.push({ id: 'VB' + i, type: 'VDC', x: 100, y: yb, rot: 90, value: bitsB[i] ? 5 : 0 });
    paths.push([['VB' + i, '+'], [230, yb - 30], ['U1', 'B' + i]]);
    paths.push([['VB' + i, '−'], [50, yb + 30]]);
  }
  comps.push({ id: 'VCIN', type: 'VDC', x: 100, y: 1050, rot: 90, value: 0 });
  paths.push([['VCIN', '+'], [230, 1020], ['U1', 'CIN']]);
  paths.push([['VCIN', '−'], [50, 1080]]);
  paths.push([[50, 70], ['G1', '0']]);
  const net = build(comps, paths);
  ok('netlist 无错误', net.errors.length === 0, JSON.stringify(net.errors));
  const s = E.createSim(net);
  const o = s.op(0);
  const no = nodesOf(net);
  let sum = 0;
  for (let i = 0; i < 4; i++) if (s.netV(o.v, no['U1.S' + i]) > 2.5) sum |= (1 << i);
  ok('S = 8', sum === 8, 'S=' + sum);
  ok('COUT = 0', s.netV(o.v, no['U1.COUT']) < 2.5, 'COUT=' + s.netV(o.v, no['U1.COUT']).toFixed(2));
}

console.log('\n===== ' + pass + ' passed, ' + fail + ' failed =====');
process.exit(fail ? 1 : 0);
