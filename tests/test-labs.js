/* 校验所有实验预设：网表无错 + 仿真可跑 + 检查项能通过（调试用） */
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, Float64Array, Int32Array, JSON };
vm.createContext(ctx); ctx.globalThis = ctx; ctx.window = ctx;
['assets/js/core/ns.js', 'assets/js/core/units.js', 'assets/js/engine/devices.js', 'assets/js/engine/netlist.js',
  'assets/js/engine/solver.js', 'assets/js/engine/digital.js', 'assets/js/engine/measure.js', 'assets/js/labs/labs.js'
].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const NS = ctx.CM, E = NS.engine, Labs = NS.Labs, U = NS.util, M = NS.measure;

const DYNAMIC_KINDS = ['cap', 'ind', 'timer', 'clock', 'dff', 'jkff', 'tff', 'counter', 'shift', 'adc'];
function autoTiming(net) {
  const periods = [];
  net.elements.forEach(el => {
    if (el.type === 'VSIN' && (el.params.freq || 0) > 0) periods.push(1 / el.params.freq);
    if (el.type === 'VPULSE' && (el.params.per || 0) > 0) periods.push(el.params.per);
    if (el.kind === 'clock' && (el.params.freq || 0) > 0) periods.push(1 / el.params.freq);
  });
  const hasDyn = net.elements.some(el => DYNAMIC_KINDS.indexOf(el.kind) >= 0 || el.type === 'VSIN' || el.type === 'VPULSE');
  if (!hasDyn) return { mode: 'op' };
  let tstop, dt;
  if (periods.length) {
    periods.sort((a, b) => a - b);
    const pmin = periods[0], pmax = periods[periods.length - 1];
    tstop = Math.min(Math.max(pmax * 3, 2e-3), 0.2);
    dt = Math.min(pmin / 40, tstop / 600);
  } else { tstop = 0.02; dt = 2e-5; }
  let steps = Math.ceil(tstop / dt);
  if (steps > 1500) { steps = 1500; dt = tstop / steps; }
  return { mode: 'tran', tstop, dt, steps };
}

const only = process.argv[2];
let totalFail = 0;
Labs.order.forEach(key => {
  if (only && only !== key) return;
  const d = Labs.get(key);
  let net;
  try { net = E.buildNetlist(d.schematic); } catch (e) { console.log(`[${key}] NETLIST THROW: ${e.message}`); totalFail++; return; }
  if (net.errors && net.errors.length) {
    console.log(`[${key}] NET ERRORS: ${net.errors.join(' | ')}`);
    totalFail++; return;
  }
  const warn = (net.warnings || []);
  let res = null, err = null;
  const timing = autoTiming(net);
  try {
    const sim = E.createSim(net);
    if (timing.mode === 'tran') {
      const tr = sim.transient({ dt: timing.dt, tstop: timing.tstop, uic: true });
      res = { mode: 'tran', sim, net, tr, t: tr.t, traces: tr.traces, v: tr.v, currents: tr.currents };
    } else {
      const op = sim.op(0);
      res = { mode: 'op', sim, net, v: op.v, op };
    }
  } catch (e) { err = e; }
  if (err) { console.log(`[${key}] SIM THROW: ${err.stack}`); totalFail++; return; }
  const checks = Labs.runChecks(key, { res, net, sim: res.sim });
  const fails = checks.filter(c => !c.ok);
  let line = `[${key}] ${timing.mode}${timing.mode === 'tran' ? ` t=${U.formatSI(timing.tstop, 's', 2)} dt=${U.formatSI(timing.dt, 's', 2)} pts=${res.tr.t.length} conv=${res.tr.converged}` : ''} nets=${net.nodeCount} el=${net.elements.length} checks ${checks.length - fails.length}/${checks.length}`;
  console.log(line);
  if (warn.length) console.log('   warn: ' + warn.join(' | '));
  fails.forEach(f => { console.log('   FAIL: ' + f.label + ' — ' + f.detail); });
  if (fails.length) {
    totalFail += fails.length;
    // 打印关键电平，便于调试
    let vtxt = [];
    for (let i = 1; i < net.nodeCount; i++) { try { const v = res.sim.netV(res.v, i); if (isFinite(v)) vtxt.push('N' + i + '=' + v.toFixed(3)); } catch (e) { } }
    console.log('   nodes: ' + vtxt.join(' '));
  }
});
console.log(totalFail ? `\n${totalFail} failure(s)` : '\nALL LABS OK');
process.exit(totalFail ? 1 : 0);
