/* 用法: node tests/cdp-shot.js <url> <width> <height> <out.png> [mobile:1|0] [waitMs]
 * 需要 Edge/Chrome 与 Node 22+（全局 WebSocket/fetch）。可设环境变量 CM_EVAL 注入一段在页面中求值的 JS（如打开抽屉）。 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const EDGE = process.env.CM_BROWSER || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const url = process.argv[2];
const W = +process.argv[3] || 390;
const H = +process.argv[4] || 844;
const out = process.argv[5];
const mobile = process.argv[6] !== '0';
const waitMs = +process.argv[7] || 2800;
const port = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-cdp-'));

const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });

async function getWs() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/list');
      const j = await r.json();
      const page = j.find(x => x.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch (e) { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('no devtools endpoint');
}

function done(code) {
  try { proc.kill(); } catch (e) { /* ignore */ }
  setTimeout(() => process.exit(code), 150);
}

(async () => {
  const ws = new WebSocket(await getWs());
  let id = 0; const pend = new Map(); const logs = [];
  const send = (method, params) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('ERR ' + m.params.entry.text);
  };
  await new Promise(r => { ws.onopen = r; });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: !!mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, waitMs));
  if (process.env.CM_EVAL) {
    try {
      const r = await send('Runtime.evaluate', { expression: process.env.CM_EVAL, awaitPromise: true, returnByValue: true });
      console.log('EVAL:', JSON.stringify(r.result && r.result.value !== undefined ? r.result.value : r));
    } catch (e) { console.log('EVAL-ERR', e.message); }
    await new Promise(r => setTimeout(r, 700));
  }
  if (process.env.CM_EVAL2) {
    try {
      const r = await send('Runtime.evaluate', { expression: process.env.CM_EVAL2, awaitPromise: true, returnByValue: true });
      console.log('EVAL2:', JSON.stringify(r.result && r.result.value !== undefined ? r.result.value : r));
    } catch (e) { console.log('EVAL2-ERR', e.message); }
    await new Promise(r => setTimeout(r, 700));
  }
  if (process.env.CM_MOUSE) {
    /* 模拟真实鼠标轨迹: "x1,y1;x2,y2;..."，用于验证流光指针与悬停光边 */
    const pts = process.env.CM_MOUSE.split(';').map(s => s.split(',').map(Number));
    for (const p of pts) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1], button: 'none', buttons: 0 });
      await new Promise(r => setTimeout(r, 16));
    }
    await new Promise(r => setTimeout(r, 40));
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  if (logs.length) console.log(logs.join('\n'));
  console.log('saved', out);
  ws.close(); done(0);
})().catch(e => { console.error(e); done(1); });
