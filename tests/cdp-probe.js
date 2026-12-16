/* 连接已运行 Electron 应用的远程调试端口，执行表达式并截图。
 * 用法: node tests/cdp-probe.js <port> <urlOrDash> <evalExprOrDash> <shotPathOrDash>
 * 例:   node tests/cdp-probe.js 9341 - "document.title" tests/shots3/app.png
 */
'use strict';
const fs = require('fs');
const port = Number(process.argv[2] || 9341);
const url = process.argv[3] && process.argv[3] !== '-' ? process.argv[3] : null;
const expr = process.argv[4] && process.argv[4] !== '-' ? process.argv[4] : null;
const shotPath = process.argv[5] && process.argv[5] !== '-' ? process.argv[5] : null;

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
      target = list.find(t => t.type === 'page');
    } catch (e) { /* retry */ }
    if (!target) await sleep(250);
  }
  if (!target) { console.error('no page target'); process.exit(2); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = function (ev) {
    try {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    } catch (e) { /* ignore */ }
  };
  function send(method, params) {
    return new Promise(res => {
      const mid = ++id;
      pending.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
  }
  await send('Page.enable');
  await send('Runtime.enable');
  if (url) {
    await send('Page.navigate', { url });
    await sleep(2800);
  }
  if (expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    const v = r.result && r.result.result ? r.result.result.value : undefined;
    console.log('EVAL:', typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (shotPath) {
    const s = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    if (s.result && s.result.data) {
      fs.writeFileSync(shotPath, Buffer.from(s.result.data, 'base64'));
      console.log('saved', shotPath);
    } else {
      console.log('screenshot failed', JSON.stringify(s).slice(0, 300));
    }
  }
  ws.close();
}
main().catch(e => { console.error('ERR', e); process.exit(1); });
