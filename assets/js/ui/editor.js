/* CircuitMind 原理图编辑器：画布、元件库、属性、仿真、导出、AI 助教 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var U = NS.util, E = NS.engine, SY = NS.symbols, CI = NS.instruments, T = NS.tutor, S = NS.store;
  var GRID = 10;
  var PREFIX = {
    R: 'R', C: 'C', L: 'L', D: 'D', LED: 'LED', ZENER: 'ZD', VDC: 'V', VSIN: 'V', VPULSE: 'V', IDC: 'I',
    NPN: 'Q', PNP: 'Q', NMOS: 'Q', PMOS: 'Q', OPAMP: 'U', COMPARE: 'U', NE555: 'U', AND: 'U', OR: 'U', NOT: 'U',
    NAND: 'U', NOR: 'U', XOR: 'U', XNOR: 'U', DFF: 'U', JKFF: 'U', TFF: 'U', COUNTER4: 'U', SHIFT4: 'U',
    ADDER4: 'U', MUX4: 'U', DEC38: 'U', LUT4: 'U', DAC4: 'U', ADC4: 'U', SEG7: 'DS', CLOCK: 'CLK', LAMP: 'H',
    SW: 'S', VCC: 'VCC', GND: 'GND'
  };
  var TARGETS = {};

  function snap(v) { return Math.round(v / GRID) * GRID; }
  function fmtSI(v, unit) { return U.formatSI(v, unit || '', 3); }

  function fmtValue(c) {
    var t = c.type;
    if (t === 'R' || t === 'LAMP') return U.formatSI(c.value, 'Ω', 3);
    if (t === 'C') return U.formatSI(c.value, 'F', 3);
    if (t === 'L') return U.formatSI(c.value, 'H', 3);
    if (t === 'VDC') return U.formatSI(c.value, 'V', 3);
    if (t === 'IDC') return U.formatSI(c.value, 'A', 3);
    if (t === 'VSIN') return (c.params.amp || 0) + ' V / ' + U.formatSI(c.params.freq || 1, 'Hz', 2) + (c.params.offset ? '，偏置 ' + c.params.offset + ' V' : '');
    if (t === 'VPULSE') return (c.params.v2 != null ? c.params.v2 : 5) + ' V 脉冲 / ' + U.formatSI(c.params.per || 1e-3, 's', 2);
    if (t === 'ZENER') return 'Vz=' + (c.params.vz || 5.1) + ' V';
    if (t === 'NE555') return 'vcc=' + (c.params.vcc || 5) + ' V';
    if (t === 'SW') return c.params.closed ? '闭合' : '断开';
    if (t === 'NPN' || t === 'PNP') return 'β=' + ((c.params && c.params.beta) || 100);
    return '';
  }

  function createEditor(opts) {
    opts = opts || {};
    var $ = U.qs;
    var canvas = typeof opts.canvas === 'string' ? $(opts.canvas) : opts.canvas;
    var paletteEl = typeof opts.palette === 'string' ? $(opts.palette) : opts.palette;
    var sideEl = typeof opts.side === 'string' ? $(opts.side) : opts.side;
    var instrEl = typeof opts.instruments === 'string' ? $(opts.instruments) : opts.instruments;
    var statusEl = typeof opts.status === 'string' ? $(opts.status) : opts.status;
    var nameEl = typeof opts.name === 'string' ? $(opts.name) : opts.name;
    var toolbarEl = typeof opts.toolbar === 'string' ? $(opts.toolbar) : opts.toolbar;
    var layer = canvas ? canvas.querySelector('#layer') : null;
    var viewport = canvas ? canvas.querySelector('#viewport') : null;
    if (!canvas || !layer || !viewport) { console.error('[editor] 缺少画布元素'); return null; }

    var st = {
      name: '未命名实验', comps: [], wires: [], sel: null,
      view: { x: 120, y: 80, k: 1 },
      undo: [], redo: [],
      res: null, sim: null, net: null, running: false,
      showV: true, showI: true,
      projectId: null, dirty: false, sideTab: 'project',
      statusText: '就绪', statusKind: 'ok'
    };
    var wiring = null;      /* {x,y,cx,cy} */
    var drag = null;        /* {id, sx, sy, before, moved} */
    var pan = null;         /* {px, py, vx, vy} */
    var pointers = {};      /* 触屏：pointerId → {x,y}，用于双指捏合 */
    var pinch = null;       /* {d, k, vx, vy, mx, my} */
    var chatLog = [{ who: 'ai', text: '你好！我是 CircuitMind 本地助教。我了解电路原理图与仿真结果，可以帮你检查电路、给出搭建建议、对比理论与实测。试试右侧的快捷提示，或者直接问我。' }];
    var api = {};
    function pinTargetAt(e) {
      var el = e.target && e.target.closest ? e.target.closest('.pin, .pin-hit') : null;
      if (!el && e.pointerType !== 'mouse') {
        var u = document.elementFromPoint(e.clientX, e.clientY);
        if (u && u.closest) el = u.closest('.pin, .pin-hit');
      }
      return el;
    }

    /* ---------------- 工具 ---------------- */
    function toast(m) { U.toast(m); }
    function setStatus(kind, text) { st.statusKind = kind; st.statusText = text; renderStatus(); }
    function renderStatus() {
      if (nameEl && document.activeElement !== nameEl) nameEl.value = st.name;
      if (!statusEl) return;
      statusEl.className = 'status-bar ' + st.statusKind;
      statusEl.innerHTML = '<span>' + U.escapeHtml(st.statusText) + '</span><span>' + U.escapeHtml(st.name) + ' · ' + st.comps.length + ' 个元件 · ' + st.wires.length + ' 根导线 · 缩放 ' + Math.round(st.view.k * 100) + '%</span>';
    }
    function countOf(type) {
      var n = 0;
      st.comps.forEach(function (c) { if (c.type === type) n++; });
      return n;
    }
    function nextId(type) {
      for (var i = 1; i < 9999; i++) {
        var id = type + i;
        if (!st.comps.some(function (c) { return c.id === id; })) return id;
      }
      return type + U.uid();
    }
    function nextLabel(type) {
      var p = PREFIX[type] || type;
      for (var i = 1; i < 9999; i++) {
        var l = p + i;
        if (!st.comps.some(function (c) { return c.label === l; })) return l;
      }
      return p + U.uid();
    }
    function compById(id) {
      for (var i = 0; i < st.comps.length; i++) if (st.comps[i].id === id) return st.comps[i];
      return null;
    }
    function snapshot() {
      return JSON.stringify({ c: st.comps, w: st.wires });
    }
    function pushUndo() {
      st.undo.push(snapshot());
      if (st.undo.length > 60) st.undo.shift();
      st.redo = [];
    }
    function restore(str) {
      var o = JSON.parse(str);
      st.comps = o.c; st.wires = o.w; st.sel = null; wiring = null; st.dirty = true;
      draw(); renderSide();
    }
    function undo() {
      if (!st.undo.length) return;
      st.redo.push(snapshot());
      restore(st.undo.pop());
    }
    function redo() {
      if (!st.redo.length) return;
      st.undo.push(snapshot());
      restore(st.redo.pop());
    }

    /* ---------------- 坐标与引脚 ---------------- */
    function toWorld(e) {
      var r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left - st.view.x) / st.view.k, y: (e.clientY - r.top - st.view.y) / st.view.k };
    }
    function pinPosOf(comp) {
      return E.pinPos(comp.type, comp.rot || 0, !!comp.flip, comp.x, comp.y);
    }
    function pointKey(x, y) { return Math.round(x) + ',' + Math.round(y); }
    function pinPointMap(comp) {
      var pos = pinPosOf(comp), map = {};
      Object.keys(pos).forEach(function (pn) { map[pointKey(pos[pn].x, pos[pn].y)] = pos[pn]; });
      return pos;
    }
    /* 元件位置/旋转变化后，把连接到引脚端点的导线一起移动 */
    function transformComp(comp, newX, newY, newRot, newFlip) {
      var oldPos = pinPosOf(comp);
      var oldPts = {};
      Object.keys(oldPos).forEach(function (pn) { oldPts[pointKey(oldPos[pn].x, oldPos[pn].y)] = pn; });
      comp.x = newX; comp.y = newY; comp.rot = newRot; comp.flip = newFlip;
      var newPos = pinPosOf(comp);
      st.wires.forEach(function (w) {
        var k;
        k = pointKey(w.x1, w.y1);
        if (oldPts[k]) { var p1 = newPos[oldPts[k]]; w.x1 = p1.x; w.y1 = p1.y; }
        k = pointKey(w.x2, w.y2);
        if (oldPts[k]) { var p2 = newPos[oldPts[k]]; w.x2 = p2.x; w.y2 = p2.y; }
      });
    }

    /* ---------------- 场景绘制 ---------------- */
    function labelSvg(c) {
      var dev = E.DEVICES[c.type];
      if (!dev) return '';
      if (c.type === 'GND' || c.type === 'VCC') return '';
      var val = fmtValue(c);
      var vertical = (c.rot === 90 || c.rot === 270);
      var hw = (vertical ? dev.size[1] : dev.size[0]) / 2;
      var hh = (vertical ? dev.size[0] : dev.size[1]) / 2;
      var h = '';
      if (vertical) {
        h += '<text x="' + (c.x - hw - 10) + '" y="' + (c.y - 2) + '" class="comp-label" text-anchor="end">' + U.escapeHtml(c.label || '') + '</text>';
        if (val) h += '<text x="' + (c.x + hw + 10) + '" y="' + (c.y + 11) + '" class="comp-value" text-anchor="start">' + U.escapeHtml(val) + '</text>';
      } else {
        h += '<text x="' + c.x + '" y="' + (c.y - hh - 10) + '" class="comp-label" text-anchor="middle">' + U.escapeHtml(c.label || '') + '</text>';
        if (val) h += '<text x="' + c.x + '" y="' + (c.y + hh + 16) + '" class="comp-value" text-anchor="middle">' + U.escapeHtml(val) + '</text>';
      }
      return h;
    }
    function sceneInner(hit) {
      var h = '';
      st.wires.forEach(function (w, i) {
        var sel = st.sel && st.sel.kind === 'wire' && st.sel.i === i;
        h += '<line x1="' + w.x1 + '" y1="' + w.y1 + '" x2="' + w.x2 + '" y2="' + w.y2 + '" class="wire' + (sel ? ' sel' : '') + '"/>';
        if (hit) h += '<line x1="' + w.x1 + '" y1="' + w.y1 + '" x2="' + w.x2 + '" y2="' + w.y2 + '" class="wire-hit" data-wire="' + i + '"/>';
      });
      st.wires.forEach(function (w) {
        h += '<circle cx="' + w.x1 + '" cy="' + w.y1 + '" r="3" class="wire-dot"/><circle cx="' + w.x2 + '" cy="' + w.y2 + '" r="3" class="wire-dot"/>';
      });
      st.comps.forEach(function (c) {
        h += SY.compSvg(c, { sel: st.sel && st.sel.kind === 'comp' && st.sel.id === c.id });
        h += labelSvg(c);
      });
      if (wiring) h += '<line x1="' + wiring.x + '" y1="' + wiring.y + '" x2="' + wiring.cx + '" y2="' + wiring.cy + '" class="wire-preview"/>';
      return h;
    }
    function repPinPos(net, id) {
      var n = net && net.nets ? net.nets[id] : null;
      if (!n || !n.pins || !n.pins.length) return null;
      var pin = n.pins[0], c = compById(pin.compId);
      if (!c) return null;
      var pos = pinPosOf(c)[pin.pin];
      if (!pos) return null;
      return { x: pos.x, y: pos.y };
    }
    function badgesHtml() {
      if (!st.res || !st.net) return '';
      var net = st.net, res = st.res, h = '';
      if (st.showV) {
        for (var id = 1; id < net.nodeCount; id++) {
          var p = repPinPos(net, id);
          if (!p) continue;
          var v;
          if (res.mode === 'op') v = res.sim.netV(res.v, id);
          else {
            var tr = res.tr.traces[id];
            v = tr ? tr[tr.length - 1] : res.sim.netV(res.v, id);
          }
          var txt = U.formatSI(v, 'V', 2);
          h += '<text x="' + (p.x + 8) + '" y="' + (p.y - 8) + '" class="vbadge">' + U.escapeHtml(txt) + '</text>';
        }
      }
      if (st.showI) {
        net.elements.forEach(function (el) {
          if (['res', 'cap', 'ind', 'diode', 'zener', 'led', 'lamp', 'bjt', 'mos'].indexOf(el.kind) < 0) return;
          var c = compById(el.id);
          if (!c) return;
          var cur = 0;
          if (res.mode === 'op') cur = res.sim.elementCurrent(res.v, el);
          else if (res.tr.currents && res.tr.currents[el.id]) { var a = res.tr.currents[el.id]; cur = a[a.length - 1]; }
          if (Math.abs(cur) < 1e-6) return; // 忽略反向漏电/仿真噪声级别的微电流
          var dev = E.DEVICES[c.type];
          var txt = U.formatSI(cur, 'A', 2);
          h += '<text x="' + (c.x - dev.size[0] / 2 - 14) + '" y="' + (c.y - dev.size[1] / 2 - 4) + '" class="ibadge" text-anchor="end">' + U.escapeHtml(txt) + '</text>';
        });
      }
      return h;
    }
    function draw() {
      var svg = '';
      if (st.res && st.net) svg += badgesHtml();
      svg += sceneInner(true);
      layer.innerHTML = svg;
      updateView();
      renderStatus();
      renderToolbarState();
    }
    function updateView() {
      viewport.setAttribute('transform', 'translate(' + st.view.x + ',' + st.view.y + ') scale(' + st.view.k + ')');
      canvas.style.backgroundPosition = st.view.x + 'px ' + st.view.y + 'px';
      var s = 20 * st.view.k;
      canvas.style.backgroundSize = s + 'px ' + s + 'px';
      var zl = document.getElementById('zoom-label');
      if (zl) zl.textContent = Math.round(st.view.k * 100) + '%';
    }
    function zoomAt(f, mx, my) {
      var r = canvas.getBoundingClientRect();
      if (mx == null) { mx = r.width / 2; my = r.height / 2; }
      var wx = (mx - st.view.x) / st.view.k, wy = (my - st.view.y) / st.view.k;
      var k2 = U.clamp(st.view.k * f, 0.3, 3);
      st.view.x = mx - wx * k2; st.view.y = my - wy * k2; st.view.k = k2;
      draw();
    }
    function fitView() {
      var r = canvas.getBoundingClientRect();
      if (!st.comps.length) {
        st.view = { x: Math.max(r.width / 2 - 200, 60), y: 80, k: 1 };
        draw(); return;
      }
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      st.comps.forEach(function (c) {
        var dev = E.DEVICES[c.type], w = dev.size[0] / 2 + 20, h = dev.size[1] / 2 + 26;
        minX = Math.min(minX, c.x - w); maxX = Math.max(maxX, c.x + w);
        minY = Math.min(minY, c.y - h); maxY = Math.max(maxY, c.y + h);
      });
      st.wires.forEach(function (w) {
        minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
      });
      var bw = Math.max(maxX - minX, 120), bh = Math.max(maxY - minY, 80);
      var padX = r.width < 520 ? 26 : 44;
      var availW = r.width - padX * 2, availH = r.height - 52 - 22;
      var k = U.clamp(Math.min(availW / bw, availH / bh), 0.35, 2.2);
      st.view = {
        x: (r.width - bw * k) / 2 - minX * k,
        y: 52 + Math.max((availH - bh * k) / 2, 0) - minY * k,
        k: k
      };
      draw();
    }

    /* ---------------- 元件库 ---------------- */
    function renderPalette() {
      if (!paletteEl) return;
      var groups = {};
      Object.keys(E.DEVICES).forEach(function (type) {
        var d = E.DEVICES[type];
        var g = d.cat || d.group || '其他';
        (groups[g] = groups[g] || []).push(type);
      });
      var order = E.GROUPS && E.GROUPS.length ? E.GROUPS : Object.keys(groups);
      var h = '<div class="pal-head"><div class="pal-title-row"><span class="pal-title">元件库</span><button class="drawer-close pal-close" type="button" aria-label="关闭元件库" title="关闭">✕</button></div><div class="pal-search"><input type="text" id="pal-filter" placeholder="搜索元件 / 命令" autocomplete="off"><kbd class="pal-kbd">/</kbd></div></div><div class="pal-scroll">';
      var quick = ['VDC', 'R', 'C', 'GND'];
      h += '<div class="pal-quick"><div class="pal-quick-title">常用</div><div class="pal-quick-row">';
      quick.forEach(function (t) {
        var d = E.DEVICES[t]; if (!d) return;
        var QW = d.size[0] / 2 + 20, QH = d.size[1] / 2 + 12;
        h += '<button class="pal-q" type="button" data-type="' + t + '" title="' + U.escapeHtml(d.name) + '">' +
          '<svg viewBox="' + (-QW) + ' ' + (-QH) + ' ' + (2 * QW) + ' ' + (2 * QH) + '" aria-hidden="true">' + SY.draw(t) + '</svg>' +
          '<em>' + U.escapeHtml(d.short || d.name) + '</em></button>';
      });
      h += '</div></div>';
      order.forEach(function (g) {
        if (!groups[g] || !groups[g].length) return;
        h += '<div class="pal-group" data-group="' + U.escapeHtml(g) + '"><h4>' + U.escapeHtml(g) + '</h4><div class="pal-grid">';
        groups[g].forEach(function (type) {
          var d = E.DEVICES[type];
          var W = d.size[0] / 2 + 22, H = d.size[1] / 2 + 14;
          h += '<button class="pal-item" draggable="true" data-type="' + type + '" title="' + U.escapeHtml(d.name + (d.hint ? '：' + d.hint : '')) + '">' +
            '<svg viewBox="' + (-W) + ' ' + (-H) + ' ' + (2 * W) + ' ' + (2 * H) + '" aria-hidden="true">' + SY.draw(type) + '</svg>' +
            '<span>' + U.escapeHtml(d.short || d.name) + '</span></button>';
        });
        h += '</div></div>';
      });
      h += '</div>';
      paletteEl.innerHTML = h;
      var filter = $('#pal-filter', paletteEl);
      if (filter) {
        filter.addEventListener('input', function () {
          var q = filter.value.trim().toLowerCase();
          U.qsa('.pal-item', paletteEl).forEach(function (b) {
            var d = E.DEVICES[b.getAttribute('data-type')];
            var hit = !q || (d.name + d.type + (d.short || '')).toLowerCase().indexOf(q) >= 0;
            b.style.display = hit ? '' : 'none';
          });
          U.qsa('.pal-group', paletteEl).forEach(function (g) {
            var any = U.qsa('.pal-item', g).some(function (b) { return b.style.display !== 'none'; });
            g.style.display = any ? '' : 'none';
          });
        });
      }
      U.qsa('.pal-item', paletteEl).forEach(function (b) {
        b.addEventListener('click', function () {
          var type = b.getAttribute('data-type');
          var r = canvas.getBoundingClientRect();
          var wx = (r.width / 2 - st.view.x) / st.view.k + (countOf(type) % 3 - 1) * 90;
          var wy = (r.height / 2 - 60 - st.view.y) / st.view.k + (countOf(type) % 2) * 40;
          addComp(type, wx, wy);
        });
        b.addEventListener('dragstart', function (e) {
          e.dataTransfer.setData('text/plain', 'cm:' + b.getAttribute('data-type'));
          e.dataTransfer.effectAllowed = 'copy';
        });
      });
      U.qsa('.pal-q', paletteEl).forEach(function (b) {
        b.addEventListener('click', function () {
          var type = b.getAttribute('data-type');
          var r = canvas.getBoundingClientRect();
          var wx = (r.width / 2 - st.view.x) / st.view.k + (countOf(type) % 3 - 1) * 90;
          var wy = (r.height / 2 - 60 - st.view.y) / st.view.k + (countOf(type) % 2) * 40;
          addComp(type, wx, wy);
          b.blur();
        });
      });
    }

    /* ---------------- 编辑操作 ---------------- */
    function addComp(type, x, y) {
      var dev = E.DEVICES[type];
      if (!dev) return null;
      pushUndo();
      var id = nextId(type);
      var defaults = U.deepClone(dev.defaults || {});
      var c = {
        id: id, type: type, x: snap(x), y: snap(y), rot: 0, flip: false,
        value: defaults.value != null ? defaults.value : null,
        params: defaults, label: nextLabel(type)
      };
      st.comps.push(c);
      st.sel = { kind: 'comp', id: id };
      st.dirty = true;
      draw(); renderSide();
      return c;
    }
    function deleteComp(id) {
      pushUndo();
      var comp = compById(id);
      var pts = {};
      if (comp) {
        var pos = pinPosOf(comp);
        Object.keys(pos).forEach(function (pn) { pts[pointKey(pos[pn].x, pos[pn].y)] = true; });
      }
      st.comps = st.comps.filter(function (c) { return c.id !== id; });
      st.wires = st.wires.filter(function (w) {
        if (pts[pointKey(w.x1, w.y1)] && pts[pointKey(w.x2, w.y2)]) return false;
        if (pts[pointKey(w.x1, w.y1)] || pts[pointKey(w.x2, w.y2)]) return false;
        return true;
      });
      st.sel = null; st.dirty = true;
      draw(); renderSide();
    }
    function deleteWire(i) {
      pushUndo();
      st.wires.splice(i, 1);
      st.sel = null; st.dirty = true;
      draw(); renderSide();
    }
    function deleteSelection() {
      if (!st.sel) return;
      if (st.sel.kind === 'comp') deleteComp(st.sel.id);
      else if (st.sel.kind === 'wire') deleteWire(st.sel.i);
    }
    function rotateSel() {
      if (!st.sel || st.sel.kind !== 'comp') return;
      var c = compById(st.sel.id); if (!c) return;
      pushUndo();
      transformComp(c, c.x, c.y, ((c.rot || 0) + 90) % 360, !!c.flip);
      st.dirty = true; draw(); renderSide();
    }
    function flipSel() {
      if (!st.sel || st.sel.kind !== 'comp') return;
      var c = compById(st.sel.id); if (!c) return;
      pushUndo();
      transformComp(c, c.x, c.y, c.rot || 0, !c.flip);
      st.dirty = true; draw(); renderSide();
    }
    function completeWire(x, y) {
      if (!wiring) return;
      if (wiring.x === x && wiring.y === y) { wiring = null; draw(); return; }
      pushUndo();
      st.wires.push({ x1: wiring.x, y1: wiring.y, x2: x, y2: y });
      wiring = null; st.dirty = true;
      draw(); renderSide();
    }

    /* ---------------- 画布交互 ---------------- */
    function onDown(e) {
      if (e.pointerType === 'touch' && e.pointerId != null) {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        var ids = Object.keys(pointers);
        if (ids.length >= 2) {
          drag = null; pan = null;
          if (wiring) { wiring = null; draw(); }
          var a = pointers[ids[0]], b = pointers[ids[1]];
          var cr = canvas.getBoundingClientRect();
          pinch = {
            d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: st.view.k, vx: st.view.x, vy: st.view.y,
            mx: (a.x + b.x) / 2 - cr.left, my: (a.y + b.y) / 2 - cr.top
          };
          e.preventDefault();
          return;
        }
      }
      if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
        pan = { px: e.clientX, py: e.clientY, vx: st.view.x, vy: st.view.y };
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      var w = toWorld(e);
      var pinEl = pinTargetAt(e);
      var compEl = e.target.closest ? e.target.closest('.comp') : null;
      var wireEl = e.target.closest ? e.target.closest('[data-wire]') : null;

      if (wiring) {
        if (pinEl) {
          var pc = compById(pinEl.getAttribute('data-id'));
          var pp = pc ? pinPosOf(pc)[pinEl.getAttribute('data-pin')] : null;
          completeWire(pp ? pp.x : snap(w.x), pp ? pp.y : snap(w.y));
          return;
        }
        completeWire(snap(w.x), snap(w.y));
        return;
      }
      if (pinEl) {
        var c = compById(pinEl.getAttribute('data-id'));
        var p = c ? pinPosOf(c)[pinEl.getAttribute('data-pin')] : null;
        if (p) {
          wiring = { x: p.x, y: p.y, cx: p.x, cy: p.y };
          st.sel = { kind: 'comp', id: c.id };
          draw(); renderSide();
          e.preventDefault();
          return;
        }
      }
      if (compEl) {
        var id = compEl.getAttribute('data-id');
        st.sel = { kind: 'comp', id: id };
        var cc = compById(id);
        drag = { id: id, sx: w.x - cc.x, sy: w.y - cc.y, before: snapshot(), moved: false };
        draw(); renderSide();
        e.preventDefault();
        return;
      }
      if (wireEl) {
        st.sel = { kind: 'wire', i: +wireEl.getAttribute('data-wire') };
        draw(); renderSide();
        return;
      }
      st.sel = null;
      draw(); renderSide();
      if (e.pointerType !== 'mouse') {
        pan = { px: e.clientX, py: e.clientY, vx: st.view.x, vy: st.view.y };
        e.preventDefault();
      }
    }
    function onMove(e) {
      if (e.pointerType === 'touch' && e.pointerId != null && pointers[e.pointerId]) {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      }
      if (pinch) {
        var pids = Object.keys(pointers);
        if (pids.length >= 2) {
          var pa = pointers[pids[0]], pb = pointers[pids[1]];
          var pd = Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
          var pr = canvas.getBoundingClientRect();
          var pmx = (pa.x + pb.x) / 2 - pr.left, pmy = (pa.y + pb.y) / 2 - pr.top;
          var pk = U.clamp(pinch.k * pd / pinch.d, 0.3, 3);
          var pwx = (pinch.mx - pinch.vx) / pinch.k, pwy = (pinch.my - pinch.vy) / pinch.k;
          st.view.k = pk; st.view.x = pmx - pwx * pk; st.view.y = pmy - pwy * pk;
          updateView();
        }
        return;
      }
      if (pan) {
        st.view.x = pan.vx + (e.clientX - pan.px);
        st.view.y = pan.vy + (e.clientY - pan.py);
        updateView();
        return;
      }
      var w = toWorld(e);
      if (drag) {
        var c = compById(drag.id);
        if (!c) { drag = null; return; }
        var nx = snap(w.x - drag.sx), ny = snap(w.y - drag.sy);
        if (nx !== c.x || ny !== c.y) {
          transformComp(c, nx, ny, c.rot || 0, !!c.flip);
          drag.moved = true;
          st.dirty = true;
          draw();
        }
        return;
      }
      if (wiring) {
        var pinEl = pinTargetAt(e);
        var x = snap(w.x), y = snap(w.y);
        if (pinEl) {
          var pc = compById(pinEl.getAttribute('data-id'));
          var pp = pc ? pinPosOf(pc)[pinEl.getAttribute('data-pin')] : null;
          if (pp) { x = pp.x; y = pp.y; }
        }
        wiring.cx = x; wiring.cy = y;
        draw();
      }
    }
    function onUp(e) {
      if (e && e.pointerType === 'touch' && e.pointerId != null) {
        delete pointers[e.pointerId];
        if (pinch) { if (Object.keys(pointers).length < 2) pinch = null; return; }
      }
      if (pan) { pan = null; return; }
      if (drag) {
        if (drag.moved) {
          st.undo.push(drag.before);
          if (st.undo.length > 60) st.undo.shift();
          st.redo = [];
          renderSide();
        }
        drag = null;
      }
    }
    function onWheel(e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect();
      var mx = e.clientX - r.left, my = e.clientY - r.top;
      var wx = (mx - st.view.x) / st.view.k, wy = (my - st.view.y) / st.view.k;
      var k2 = U.clamp(st.view.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1), 0.3, 3);
      st.view.x = mx - wx * k2; st.view.y = my - wy * k2; st.view.k = k2;
      draw();
    }

    /* ---------------- 仿真 ---------------- */
    function schematicData() {
      return {
        components: st.comps.map(function (c) {
          return { id: c.id, type: c.type, x: c.x, y: c.y, rot: c.rot || 0, flip: !!c.flip, value: c.value, params: c.params, label: c.label };
        }),
        wires: st.wires.map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }; })
      };
    }
    function buildNetlist() {
      try {
        return E.buildNetlist(schematicData());
      } catch (e) {
        return { nets: [], elements: [], nodeCount: 0, errors: ['网表构建失败：' + e.message], warnings: [] };
      }
    }
    var DYNAMIC_KINDS = ['cap', 'ind', 'timer', 'clock', 'dff', 'jkff', 'tff', 'counter', 'shift', 'adc'];
    function autoTiming(net) {
      var periods = [];
      net.elements.forEach(function (el) {
        if (el.type === 'VSIN' && (el.params.freq || 0) > 0) periods.push(1 / el.params.freq);
        if (el.type === 'VPULSE' && (el.params.per || 0) > 0) periods.push(el.params.per);
        if (el.kind === 'clock' && (el.params.freq || 0) > 0) periods.push(1 / el.params.freq);
      });
      var hasDyn = net.elements.some(function (el) { return DYNAMIC_KINDS.indexOf(el.kind) >= 0 || el.type === 'VSIN' || el.type === 'VPULSE'; });
      if (!hasDyn) return { mode: 'op' };
      var tstop, dt;
      if (periods.length) {
        periods.sort(function (a, b) { return a - b; });
        var pmin = periods[0], pmax = periods[periods.length - 1];
        tstop = Math.min(Math.max(pmax * 3, 2e-3), 0.2);
        dt = pmin / 40;
        if (dt > tstop / 600) dt = tstop / 600;
      } else { tstop = 0.02; dt = 2e-5; }
      var steps = Math.ceil(tstop / dt);
      if (steps > 1500) { steps = 1500; dt = tstop / steps; }
      return { mode: 'tran', tstop: tstop, dt: dt, steps: steps };
    }
    function run() {
      if (st.running) return;
      var net = buildNetlist();
      st.net = net;
      if (net.errors && net.errors.length) {
        st.res = null; st.sim = null; st.net = net;
        setStatus('err', '网表错误：' + net.errors.join('；'));
        draw(); renderSide(); CI.render();
        toast('电路存在错误，请查看右侧「属性」');
        return;
      }
      var timing = autoTiming(net);
      st.running = true;
      setStatus('busy', '计算中…');
      renderToolbarState();
      setTimeout(function () {
        var t0 = U.now();
        try {
          var sim = E.createSim(net);
          st.sim = sim;
          var res;
          if (timing.mode === 'tran') {
            var tr = sim.transient({ dt: timing.dt, tstop: timing.tstop, uic: true });
            res = { mode: 'tran', sim: sim, net: net, tr: tr, t: tr.t, traces: tr.traces, v: tr.v, currents: tr.currents };
            setStatus('ok', '瞬态：' + U.formatSI(timing.tstop, 's', 3) + '，dt=' + U.formatSI(timing.dt, 's', 2) + '，' + tr.t.length + ' 点，' + (tr.converged ? '收敛' : '未完全收敛') + ' · ' + Math.round(U.now() - t0) + ' ms');
          } else {
            var op = sim.op(0);
            res = { mode: 'op', sim: sim, net: net, v: op.v, op: op };
            setStatus(op.converged === false ? 'warn' : 'ok', '直流工作点：' + net.nodeCount + ' 个节点，' + net.elements.length + ' 个器件，' + (op.converged === false ? '未完全收敛' : '收敛') + ' · ' + Math.round(U.now() - t0) + ' ms');
          }
          st.res = res;
          CI.clearResults();
        } catch (err) {
          console.error(err);
          st.res = null;
          setStatus('err', '仿真失败：' + err.message);
        }
        st.running = false;
        draw(); renderSide(); CI.render();
        renderToolbarState();
        if (opts.onSim) { try { opts.onSim(api.ctx(), api); } catch (e) { console.error(e); } }
      }, 30);
    }

    /* ---------------- 导出 ---------------- */
    function svgExport() {
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      st.comps.forEach(function (c) {
        var dev = E.DEVICES[c.type], w = dev.size[0] / 2 + 30, h = dev.size[1] / 2 + 34;
        minX = Math.min(minX, c.x - w); maxX = Math.max(maxX, c.x + w);
        minY = Math.min(minY, c.y - h); maxY = Math.max(maxY, c.y + h);
      });
      st.wires.forEach(function (w) {
        minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
        minY = Math.min(minY, w.y1, w.y2); maxY = Math.max(maxY, w.y1, w.y2);
      });
      if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 300; maxY = 200; }
      var pad = 40, W = Math.max(maxX - minX + pad * 2, 200), H = Math.max(maxY - minY + pad * 2, 120);
      var css = '.wire{stroke:#7fd4ff;stroke-width:2;fill:none}.wire-hit,.wire-dot,.pin{display:none}.sym-body{fill:#0c1626;stroke:#9dc5ee;stroke-width:1.8;stroke-linejoin:round}.sym-line{stroke:#9dc5ee;stroke-width:1.8;fill:none;stroke-linecap:round}.sym-wire{stroke:#9dc5ee;stroke-width:1.8}.comp-label{fill:#9fb6d9;font:11px "Microsoft YaHei",system-ui,sans-serif}.sym-text{fill:#cfe3ff;font:10px "Microsoft YaHei",system-ui,sans-serif;pointer-events:none}.sym-big{fill:#cfe3ff;font:22px system-ui;pointer-events:none}.seg-shape rect{fill:#35e0ff;opacity:.8}';
      var inner = '<g transform="translate(' + (pad - minX) + ',' + (pad - minY) + ')">' + sceneInner(false) + '</g>';
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W) + '" height="' + Math.round(H) + '" viewBox="0 0 ' + Math.round(W) + ' ' + Math.round(H) + '"><style>' + css + '</style><rect width="100%" height="100%" fill="#0a0f18"/>' + inner + '</svg>';
    }
    function download(name, content, mime) {
      var blob = new Blob([content], { type: mime || 'application/octet-stream' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); if (a.parentNode) a.parentNode.removeChild(a); }, 500);
    }
    function safeName() { return (st.name || '未命名实验').replace(/[\\/:*?"<>|]/g, '_'); }
    function exportJSON() {
      var data = { format: 'circuitmind-project', version: 1, name: st.name, components: st.comps, wires: st.wires };
      download(safeName() + '.json', JSON.stringify(data, null, 2), 'application/json');
    }
    function exportSVG() {
      download(safeName() + '.svg', svgExport(), 'image/svg+xml');
    }
    function exportPNG() {
      var svg = svgExport();
      var img = new Image();
      var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      img.onload = function () {
        try {
          var sc = 2;
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc || 1200); cv.height = Math.round(img.height * sc || 800);
          var ctx = cv.getContext('2d');
          ctx.scale(cv.width / (img.width || 1200), cv.height / (img.height || 800));
          ctx.drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
          cv.toBlob(function (b) {
            if (!b) { toast('PNG 导出失败'); return; }
            var a = document.createElement('a');
            a.href = URL.createObjectURL(b); a.download = safeName() + '.png';
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); if (a.parentNode) a.parentNode.removeChild(a); }, 500);
          }, 'image/png');
        } catch (e) { toast('PNG 导出失败：' + e.message); }
      };
      img.onerror = function () { toast('PNG 导出失败'); };
      img.src = url;
    }
    function exportSpice() {
      var net = buildNetlist();
      var lines = ['* CircuitMind SPICE netlist — ' + st.name, '* generated ' + new Date().toISOString()];
      function nn(id) { if (!id) return '0'; var nm = CI.netName(net, id).replace(/[^A-Za-z0-9_]/g, '_'); return nm + '_' + id; }
      function ref(el) { return el.id.replace(/[^A-Za-z0-9_]/g, ''); }
      var models = {};
      net.elements.forEach(function (el) {
        var k = el.kind, a = nn(el.a), b = nn(el.b);
        if (k === 'res') lines.push('R' + ref(el) + ' ' + a + ' ' + b + ' ' + el.value);
        else if (k === 'cap') lines.push('C' + ref(el) + ' ' + a + ' ' + b + ' ' + el.value);
        else if (k === 'ind') lines.push('L' + ref(el) + ' ' + a + ' ' + b + ' ' + el.value);
        else if (k === 'isrc') lines.push('I' + ref(el) + ' ' + a + ' ' + b + ' DC ' + el.value);
        else if (k === 'vsrc') {
          if (el.type === 'VDC') lines.push('V' + ref(el) + ' ' + a + ' ' + b + ' DC ' + el.value + (el.params.ac ? ' AC ' + el.params.ac : ''));
          else if (el.type === 'VSIN') lines.push('V' + ref(el) + ' ' + a + ' ' + b + ' SIN(' + (el.params.offset || 0) + ' ' + (el.params.amp || 1) + ' ' + (el.params.freq || 1000) + ' 0 0 ' + (el.params.phase || 0) + ')');
          else lines.push('V' + ref(el) + ' ' + a + ' ' + b + ' PULSE(' + el.params.v1 + ' ' + el.params.v2 + ' 0 ' + el.params.tr + ' ' + el.params.tr + ' ' + el.params.pw + ' ' + el.params.per + ')');
        }
        else if (k === 'diode') { models.DCM = models.DCM || '.model DCM D(IS=1e-14 N=1 RS=0.5)'; lines.push('D' + ref(el) + ' ' + a + ' ' + b + ' DCM'); }
        else if (k === 'zener') { models.ZM = models.ZM || '.model ZM D(IS=1e-14 N=1 RS=' + ((el.params && el.params.rz) || 5) + ' BV=' + ((el.params && el.params.vz) || 5.1) + ' IBV=50m)'; lines.push('D' + ref(el) + ' ' + a + ' ' + b + ' ZM'); }
        else if (k === 'led') { models.DCM = models.DCM || '.model DCM D(IS=1e-14 N=1 RS=0.5)'; lines.push('D' + ref(el) + ' ' + a + ' ' + b + ' DCM'); }
        else if (k === 'bjt') {
          var mt = el.type === 'PNP' ? 'PNP' : 'NPN';
          var mn = 'QM_' + mt;
          models[mn] = '.model ' + mn + ' ' + mt + '(BF=' + ((el.params && el.params.beta) || 100) + ' IS=' + ((el.params && el.params.is) || 1e-14) + ' VAF=' + ((el.params && el.params.va) || 100) + ')';
          lines.push('Q' + ref(el) + ' ' + nn(el.c) + ' ' + nn(el.b) + ' ' + nn(el.e) + ' ' + mn);
        }
        else if (k === 'mos') {
          var pm = 'MM_' + 'NMOS';
          models[pm] = '.model ' + pm + ' NMOS(VTO=' + ((el.params && el.params.vt) || 2) + ' KP=' + ((el.params && el.params.k) || 1e-3) + ' LAMBDA=' + ((el.params && el.params.lambda) || 0.02) + ')';
          lines.push('M' + ref(el) + ' ' + nn(el.d) + ' ' + nn(el.g) + ' ' + nn(el.s) + ' ' + nn(el.s) + ' ' + pm);
        }
        else if (k === 'switch') lines.push('R' + ref(el) + ' ' + a + ' ' + b + ' ' + (el.params && el.params.closed ? '0.01' : '1e9'));
        else if (k === 'lamp') lines.push('R' + ref(el) + ' ' + a + ' ' + b + ' 1000');
        else if (k === 'opamp' || k === 'comparator' || k === 'timer' || k === 'dac' || k === 'adc' || k === 'seg7' || ['gate', 'dff', 'jkff', 'tff', 'clock', 'counter', 'shift', 'adder', 'mux', 'decoder', 'rom'].indexOf(k) >= 0) {
          lines.push('* 注意：' + el.type + ' (' + ref(el) + ') 是教学行为模型，标准 SPICE 无直接对应；导出时以注释占位。');
        }
      });
      Object.keys(models).forEach(function (m) { lines.push(models[m]); });
      lines.push('.tran 1u 10m');
      lines.push('.end');
      download(safeName() + '.cir', lines.join('\n') + '\n', 'text/plain');
      toast('已导出 SPICE 网表（教学行为模型以注释占位）');
    }

    /* ---------------- 侧栏 ---------------- */
    function renderToolbarState() {
      if (!toolbarEl) return;
      var runBtn = toolbarEl.querySelector('[data-act="run"]');
      if (runBtn) {
        runBtn.classList.toggle('running', st.running);
        runBtn.disabled = st.running;
        runBtn.innerHTML = st.running ? '计算中…' : '▶ 运行';
      }
      var saveTag = toolbarEl.querySelector('[data-role="save-state"]');
      if (saveTag) saveTag.textContent = st.dirty ? '未保存' : '已保存';
      var vBtn = toolbarEl.querySelector('[data-act="toggle-v"]');
      if (vBtn) vBtn.classList.toggle('active', st.showV);
      var iBtn = toolbarEl.querySelector('[data-act="toggle-i"]');
      if (iBtn) iBtn.classList.toggle('active', st.showI);
      var chk = toolbarEl.querySelector('[data-role="check-state"]');
      if (chk) {
        var errN = st.net && st.net.errors ? st.net.errors.length : 0;
        if (st.net) {
          chk.textContent = errN ? '电路检查：' + errN + ' 个错误' : '电路检查通过';
          chk.classList.toggle('bad', errN > 0);
        } else { chk.textContent = '电路检查'; chk.classList.remove('bad'); }
      }
      var tm = toolbarEl.querySelector('#sim-time');
      if (tm) {
        if (st.res && st.res.mode === 'tran' && st.res.t && st.res.t.length) tm.textContent = 't = ' + U.formatSI(st.res.t[st.res.t.length - 1], 's', 2);
        else tm.textContent = st.res ? 'DC 工作点' : 't = 0 ms';
      }
      if (nameEl && document.activeElement !== nameEl) nameEl.value = st.name;
    }
    function sideTabs() {
      return '<div class="side-tabs">' +
        '<button data-stab="project" class="' + (st.sideTab === 'project' ? 'active' : '') + '">项目</button>' +
        '<button data-stab="props" class="' + (st.sideTab === 'props' ? 'active' : '') + '">属性 / 结果</button>' +
        '<button data-stab="ai" class="' + (st.sideTab === 'ai' ? 'active' : '') + '">AI 助手</button>' +
        '<button class="drawer-close side-close" type="button" aria-label="关闭面板" title="关闭">✕</button></div>';
    }
    function projectHTML() {
      var list = S.list();
      var h = '<div class="side-section"><h4>实验项目</h4>';
      h += '<div class="row2"><button class="btn small" data-act="save">保存项目</button><button class="btn small ghost" data-act="new">新建实验</button></div>';
      h += '<div class="row2" style="margin-top:8px"><button class="btn small ghost" data-act="export-json">导出 JSON</button><button class="btn small ghost" data-act="import-json">导入 JSON</button></div>';
      h += '<input type="file" id="import-file" accept=".json,application/json" style="display:none">';
      h += '</div>';
      h += '<div class="side-section"><h4>导出与分享</h4>';
      h += '<div class="row2"><button class="btn small ghost" data-act="export-svg">导出 SVG</button><button class="btn small ghost" data-act="export-png">导出 PNG</button></div>';
      h += '<div class="row2" style="margin-top:8px"><button class="btn small ghost" data-act="export-spice">导出 SPICE (.cir)</button><button class="btn small ghost" data-act="copy-json">复制分享 JSON</button></div>';
      h += '</div>';
      h += '<div class="side-section"><h4>30 秒亮点体验</h4><div class="demo-row">';
      h += '<button class="btn tiny" data-act="demo-led">LED 限流</button><button class="btn tiny" data-act="demo-rc">RC 充放电</button><button class="btn tiny" data-act="demo-ce">共射放大</button><button class="btn tiny" data-act="demo-op">反相放大</button><button class="btn tiny" data-act="demo-and">与门</button><button class="btn tiny" data-act="demo-cnt">计数器</button>';
      h += '</div></div>';
      h += '<div class="side-section"><h4>已保存的项目（' + list.length + '）</h4>';
      var items = list.map(function (x) { return x.summary || x; }).filter(function (s0) { return s0 && s0.id; });
      items.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      if (!items.length) h += '<div class="muted">还没有保存过项目。点击「保存项目」把当前电路存到浏览器本地。</div>';
      else {
        h += '<ul class="proj-list">';
        items.forEach(function (s0) {
          h += '<li><button class="link" data-open="' + s0.id + '">' + U.escapeHtml(s0.name || '未命名实验') + '</button><span class="muted">' + s0.comps + ' 元件 · ' + new Date(s0.updatedAt || Date.now()).toLocaleDateString('zh-CN') + '</span><button class="x" data-del="' + s0.id + '" title="删除">×</button></li>';
        });
        h += '</ul>';
      }
      h += '</div>';
      h += '<div class="side-section"><h4>快捷键</h4><div class="keys">' +
        '<span><kbd>R</kbd> 旋转选中元件</span><span><kbd>F</kbd> 水平翻转</span><span><kbd>Delete</kbd> 删除选中</span><span><kbd>Esc</kbd> 取消连线/取消选中</span><span><kbd>Shift</kbd>+拖动 平移画布</span><span>滚轮 缩放</span><span>点击引脚两次 连线</span><span><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Y</kbd> 撤销/重做</span>' +
        '</div></div>';
      h += '<div class="side-section"><h4>界面操作提示</h4><div class="tips">' +
        '<p>· 从左侧元件库点击或拖拽元件到画布；点击元件引脚开始连线，再点击另一个引脚或空白网格点结束。</p>' +
        '<p>· 拖动元件时，连在它引脚上的导线会跟随移动。</p>' +
        '<p>· 双击属性输入框可修改电阻/电容值（支持 <code>4.7k</code>、<code>10uF</code> 这类写法）。</p>' +
        '<p>· 点击顶部「运行」：纯电阻/直流电路做工作点分析，含电容/电感/交流源/数字时钟的电路自动做瞬态分析。</p>' +
        '</div></div>';
      return h;
    }
    function fieldInput(f, value, attr) {
      var isText = f.type === 'text' || (typeof value === 'string' && !isFinite(parseFloat(value)));
      var v = value == null ? '' : value;
      if (isText) return '<input type="text" ' + attr + ' value="' + U.escapeHtml(String(v)) + '">';
      var disp = f.k === 'value' || f.unit ? U.formatSI(Number(v), f.unit || '', 3).replace(/\s+[a-zA-ZΩ]*$/, function () { return ''; }) : v;
      return '<input type="text" ' + attr + ' value="' + U.escapeHtml(String(f.k === 'value' ? numToInput(v) : numToInput(v))) + '">';
    }
    function numToInput(v) {
      var n = Number(v);
      if (!isFinite(n)) return String(v);
      if (n === 0) return '0';
      var a = Math.abs(n);
      if (a >= 1e6) return (n / 1e6) + 'MEG';
      if (a >= 1e3) return (n / 1e3) + 'k';
      if (a >= 1) return String(n);
      if (a >= 1e-3) return (n * 1e3) + 'm';
      if (a >= 1e-6) return (n * 1e6) + 'u';
      if (a >= 1e-9) return (n * 1e9) + 'n';
      return (n * 1e12) + 'p';
    }
    function valueFieldName(type) {
      var d = E.DEVICES[type];
      return (d.fields || []).some(function (f) { return f.k === 'value'; });
    }
    function propsHTML() {
      var h = '';
      if (st.sel && st.sel.kind === 'comp') {
        var c = compById(st.sel.id);
        if (c) {
          var dev = E.DEVICES[c.type];
          h += '<div class="side-section"><h4>元件属性 — ' + U.escapeHtml(dev.name) + '</h4>';
          h += '<div class="form-row"><label>编号</label><input type="text" data-cf="label" value="' + U.escapeHtml(c.label || '') + '"></div>';
          (dev.fields || []).forEach(function (f) {
            var val = f.k === 'value' ? c.value : (c.params ? c.params[f.k] : undefined);
            if (f.type === 'text') {
              h += '<div class="form-row"><label>' + U.escapeHtml(f.label) + '</label><input type="text" data-cf="' + f.k + '" value="' + U.escapeHtml(String(val == null ? '' : val)) + '"></div>';
            } else {
              h += '<div class="form-row"><label>' + U.escapeHtml(f.label) + (f.unit ? ' <span class="unit">(' + U.escapeHtml(f.unit) + ')</span>' : '') + '</label><input type="text" data-cf="' + f.k + '" value="' + U.escapeHtml(numToInput(val)) + '"></div>';
            }
          });
          if (!(dev.fields && dev.fields.length)) h += '<div class="muted">该元件没有可调参数。</div>';
          if (dev.hint) h += '<div class="hint">' + U.escapeHtml(dev.hint) + '</div>';
          h += '<div class="row3" style="margin-top:10px"><button class="btn small ghost" data-act="rotate">旋转 R</button><button class="btn small ghost" data-act="flip">翻转 F</button><button class="btn small danger" data-act="delete">删除</button></div>';
          h += '</div>';
        }
      } else if (st.sel && st.sel.kind === 'wire') {
        h += '<div class="side-section"><h4>导线</h4><p class="muted">导线连接起点与终点两个网络点；导线端点落在另一条导线中间会形成 T 型连接。</p><button class="btn small danger" data-act="delete">删除导线</button></div>';
      } else {
        h += '<div class="side-section"><h4>当前选中</h4><p class="muted">未选中任何对象。点击画布上的元件或导线查看属性；点击引脚开始连线。</p></div>';
      }
      /* 检查结果 / 工作点 */
      if (st.net) {
        h += '<div class="side-section"><h4>电气规则检查（ERC）</h4>';
        if (st.net.errors && st.net.errors.length) h += '<ul class="issue-list err">' + st.net.errors.map(function (e) { return '<li>' + U.escapeHtml(e) + '</li>'; }).join('') + '</ul>';
        if (st.net.warnings && st.net.warnings.length) h += '<ul class="issue-list warn">' + st.net.warnings.map(function (e) { return '<li>' + U.escapeHtml(e) + '</li>'; }).join('') + '</ul>';
        if ((!st.net.errors || !st.net.errors.length) && (!st.net.warnings || !st.net.warnings.length)) h += '<div class="ok-line">✓ 通过：无悬空引脚、无电源短路，电路结构完整。</div>';
        h += '</div>';
      }
      if (st.res && st.net) {
        var res = st.res, net = st.net;
        h += '<div class="side-section"><h4>' + (res.mode === 'op' ? '直流工作点（节点电压）' : '瞬态仿真结果') + '</h4>';
        if (res.mode === 'op') {
          h += '<table class="mini-table"><tr><th>节点</th><th>电压</th><th>节点</th><th>电压</th></tr>';
          for (var i = 1; i < net.nodeCount; i += 2) {
            h += '<tr><td>' + U.escapeHtml(CI.netName(net, i)) + '</td><td>' + U.formatSI(res.sim.netV(res.v, i), 'V', 3) + '</td><td>' + (i + 1 < net.nodeCount ? U.escapeHtml(CI.netName(net, i + 1)) : '') + '</td><td>' + (i + 1 < net.nodeCount ? U.formatSI(res.sim.netV(res.v, i + 1), 'V', 3) : '') + '</td></tr>';
          }
          h += '</table>';
          h += '<table class="mini-table"><tr><th>器件</th><th>电流</th><th>端电压</th></tr>';
          net.elements.forEach(function (el) {
            if (['res', 'cap', 'ind', 'diode', 'zener', 'led', 'lamp', 'bjt', 'mos'].indexOf(el.kind) < 0) return;
            var cur = res.sim.elementCurrent(res.v, el);
            var v1 = res.sim.netV(res.v, el.a || el.d || 0), v2 = res.sim.netV(res.v, el.b || el.s || el.e || 0);
            h += '<tr><td>' + U.escapeHtml(el.label || el.id) + '</td><td>' + U.formatSI(cur, 'A', 3) + '</td><td>' + U.formatSI(v1 - v2, 'V', 3) + '</td></tr>';
          });
          h += '</table>';
        } else {
          var tr = res.tr, t = tr.t;
          h += '<table class="mini-table"><tr><th>信号</th><th>Vpp</th><th>Vavg</th><th>频率</th></tr>';
          var cnt = 0;
          Object.keys(tr.traces).forEach(function (id) {
            if (cnt++ >= 12) return;
            var a = NS.measure.analyze(t, tr.traces[id]);
            h += '<tr><td>' + U.escapeHtml(CI.netName(net, +id)) + '</td><td>' + U.formatSI(a.vpp, 'V', 2) + '</td><td>' + U.formatSI(a.vavg, 'V', 2) + '</td><td>' + (a.freq > 0 ? U.formatSI(a.freq, 'Hz', 2) : '—') + '</td></tr>';
          });
          h += '</table>';
          h += '<div class="muted">时长 ' + U.formatSI(t[t.length - 1] - t[0], 's', 3) + '，步长 ' + U.formatSI(t[1] - t[0], 's', 3) + '，' + t.length + ' 点' + (tr.converged ? '，收敛。' : '，部分未收敛。') + '</div>';
        }
        h += '</div>';
      }
      return h;
    }
    function aiHTML() {
      var h = '<div class="side-section ai-wrap"><h4>AI 交互原理诊断 <span class="badge">本地规则引擎</span></h4>';
      h += '<div class="ai-quick">' + T.quickPrompts.map(function (p) { return '<button class="chip" data-quick="' + U.escapeHtml(p.q) + '">' + U.escapeHtml(p.label) + '</button>'; }).join('') + '</div>';
      h += '<div class="chat-log" id="chat-log">';
      chatLog.forEach(function (m) {
        h += '<div class="chat ' + m.who + '"><div class="bubble">' + U.escapeHtml(m.text).replace(/\n/g, '<br>') + '</div></div>';
      });
      h += '</div>';
      h += '<div class="chat-input"><textarea id="ai-input" rows="2" placeholder="问我任何关于当前电路的问题… 例如：为什么三极管处于饱和区？"></textarea><button class="btn small" data-act="ai-send">发送</button></div>';
      h += '<div class="muted tiny">助教只读取本地电路与仿真结果，不联网，不会上传你的数据。</div></div>';
      return h;
    }
    function renderSide() {
      if (!sideEl) return;
      var html = sideTabs() + '<div class="side-body" id="side-body">';
      if (st.sideTab === 'project') html += projectHTML();
      else if (st.sideTab === 'props') html += propsHTML();
      else html += aiHTML();
      html += '</div>';
      sideEl.innerHTML = html;
      bindSide();
      var input = U.qs('#ai-input', sideEl);
      if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAI(); } });
      if (st.sideTab === 'ai') { var log = U.qs('#chat-log', sideEl); if (log) log.scrollTop = log.scrollHeight; }
      renderStatus(); renderToolbarState();
    }
    function sendAI(q) {
      var input = U.qs('#ai-input', sideEl);
      if (q == null) q = input ? input.value.trim() : '';
      if (!q) return;
      chatLog.push({ who: 'me', text: q });
      var ans;
      try { ans = T.answer(q, api); } catch (e) { ans = '抱歉，处理时出错：' + e.message; }
      chatLog.push({ who: 'ai', text: ans });
      if (chatLog.length > 40) chatLog = chatLog.slice(-40);
      st.sideTab = 'ai';
      renderSide();
      if (input) input.focus();
    }
    function applyCompField(el) {
      if (!st.sel || st.sel.kind !== 'comp') return;
      var c = compById(st.sel.id); if (!c) return;
      var dev = E.DEVICES[c.type];
      var key = el.getAttribute('data-cf');
      if (key === 'label') { pushUndo(); c.label = el.value.trim() || c.label; st.dirty = true; draw(); return; }
      var f = (dev.fields || []).filter(function (x) { return x.k === key; })[0];
      if (!f) return;
      var raw = el.value.trim();
      var val;
      if (f.type === 'text') val = raw;
      else {
        val = U.parseValue(raw);
        if (val == null || !isFinite(val)) { toast('无法识别的数值："' + raw + '"'); return; }
      }
      if (key === 'value') c.value = val; else c.params[key] = val;
      st.dirty = true;
      draw();
      toast(f.label + ' 已更新');
    }
    function bindSide() {
      U.qsa('[data-stab]', sideEl).forEach(function (b) {
        b.onclick = function () { st.sideTab = b.getAttribute('data-stab'); renderSide(); };
      });
      U.qsa('[data-cf]', sideEl).forEach(function (el) {
        el.onchange = function () { applyCompField(el); };
        el.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } };
      });
      U.qsa('[data-quick]', sideEl).forEach(function (b) {
        b.onclick = function () { sendAI(b.getAttribute('data-quick')); };
      });
      U.qsa('[data-open]', sideEl).forEach(function (b) {
        b.onclick = function () { openProject(b.getAttribute('data-open')); };
      });
      U.qsa('[data-del]', sideEl).forEach(function (b) {
        b.onclick = function () { S.remove(b.getAttribute('data-del')); toast('已删除'); renderSide(); };
      });
      var file = U.qs('#import-file', sideEl);
      if (file) file.onchange = function () {
        var f = file.files && file.files[0]; if (!f) return;
        var fr = new FileReader();
        fr.onload = function () {
          try {
            var o = S.importJSON(String(fr.result));
            load({ components: o.components, wires: o.wires, name: o.name || f.name.replace(/\.json$/i, '') });
            toast('已导入：' + st.name);
          } catch (e) { toast('导入失败：' + e.message); }
        };
        fr.readAsText(f);
      };
    }

    /* ---------------- 动作分发 ---------------- */
    function act(name) {
      switch (name) {
        case 'run': run(); break;
        case 'save': save(); break;
        case 'new': newProject(); break;
        case 'clear': clear(); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'rotate': rotateSel(); break;
        case 'flip': flipSel(); break;
        case 'delete':
          if (st.sel) deleteSelection();
          else { pushUndo(); st.comps = []; st.wires = []; st.sel = null; st.res = null; st.net = null; st.sim = null; CI.clearResults(); st.dirty = true; draw(); renderSide(); CI.render(); }
          break;
        case 'export-json': exportJSON(); break;
        case 'export-svg': exportSVG(); break;
        case 'export-png': exportPNG(); break;
        case 'export-spice': exportSpice(); break;
        case 'import-json': if (fileInput) fileInput.click(); break;
        case 'copy-json': U.copyText(JSON.stringify({ format: 'circuitmind-project', version: 1, name: st.name, components: st.comps, wires: st.wires })).then(function () { toast('已复制 JSON 到剪贴板'); }); break;
        case 'toggle-v': st.showV = !st.showV; draw(); break;
        case 'toggle-i': st.showI = !st.showI; draw(); break;
        case 'ai': st.sideTab = 'ai'; renderSide(); break;
        case 'check': checkCircuit(); break;
        case 'fit': fitView(); break;
        case 'ai-send': sendAI(); break;
        case 'demo-led': demo('led-5v'); break;
        case 'demo-rc': demo('rc-charge'); break;
        case 'demo-ce': demo('ce-amp'); break;
        case 'demo-op': demo('inv-amp'); break;
        case 'demo-and': demo('and-gate'); break;
        case 'demo-cnt': demo('counter4'); break;
      }
    }
    function checkCircuit() {
      var net = buildNetlist();
      st.net = net;
      st.sideTab = 'props';
      if (net.errors && net.errors.length) toast('ERC 发现 ' + net.errors.length + ' 个错误');
      else if (net.warnings && net.warnings.length) toast('ERC 通过，有 ' + net.warnings.length + ' 条提醒');
      else toast('ERC 通过：电路结构完整 ✓');
      draw(); renderSide();
    }
    function save() {
      var p = S.save({ id: st.projectId, name: st.name, components: st.comps, wires: st.wires });
      st.projectId = p; st.dirty = false;
      toast('已保存项目：' + st.name);
      renderSide(); draw();
    }
    function openProject(id) {
      var p = S.open(id);
      if (!p) { toast('项目不存在'); return; }
      load({ components: p.components, wires: p.wires, name: p.name, id: p.id });
    }
    function newProject(name) {
      st.name = name || '未命名实验';
      st.projectId = null;
      st.comps = []; st.wires = []; st.sel = null; st.undo = []; st.redo = [];
      st.res = null; st.sim = null; st.net = null; wiring = null; drag = null;
      st.dirty = false;
      CI.clearResults();
      setStatus('ok', '新实验已就绪');
      draw(); renderSide(); CI.render();
    }
    function clear() {
      if (!st.comps.length && !st.wires.length) return;
      pushUndo();
      st.comps = []; st.wires = []; st.sel = null; wiring = null;
      st.res = null; st.sim = null; st.net = null;
      CI.clearResults();
      st.dirty = true;
      draw(); renderSide(); CI.render();
    }
    function demo(key) {
      if (NS.Labs && NS.Labs.load) { NS.Labs.load(api, key); toast('已载入示例电路'); }
    }
    function load(sch, opt) {
      sch = sch || {};
      opt = opt || {};
      st.comps = [];
      st.wires = [];
      st.comps = (sch.components || []).map(function (c) {
        var dev = E.DEVICES[c.type] || { defaults: {}, size: [60, 40] };
        var params = U.deepClone(dev.defaults || {});
        if (c.params) Object.keys(c.params).forEach(function (k) { params[k] = c.params[k]; });
        return {
          id: c.id || nextId(c.type), type: c.type, x: (c.x != null ? c.x : 0), y: (c.y != null ? c.y : 0), rot: c.rot || 0, flip: !!c.flip,
          value: c.value != null ? c.value : (params.value != null ? params.value : null),
          params: params, label: c.label || nextLabel(c.type)
        };
      });
      st.wires = (sch.wires || []).map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }; });
      st.name = opt.name || sch.name || '未命名实验';
      st.projectId = opt.id || sch.id || null;
      st.undo = []; st.redo = []; st.sel = null; wiring = null; drag = null;
      st.res = null; st.sim = null; st.net = null;
      st.dirty = false;
      chatLog = [{ who: 'ai', text: '你好！我是 CircuitMind 本地助教。我了解电路原理图与仿真结果，可以帮你检查电路、给出搭建建议、对比理论与实测。' }];
      CI.clearResults();
      setStatus('ok', '已载入：' + st.name);
      renderPalette();
      renderSide();
      CI.render();
      fitView();
      if (opt.run !== false && st.comps.length) setTimeout(run, 60);
    }

    /* ---------------- 初始化 ---------------- */
    renderPalette();
    if (instrEl) CI.init(instrEl, api);
    if (toolbarEl) {
      toolbarEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.closest('#side')) return; /* 侧栏按钮由侧栏事件处理 */
        act(b.getAttribute('data-act'));
      });
    }
    if (sideEl) {
      sideEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act]');
        if (!b) return;
        if (!b.closest('#side-body')) return;
        act(b.getAttribute('data-act'));
      });
    }
    if (nameEl) {
      nameEl.addEventListener('change', function () { st.name = nameEl.value.trim() || '未命名实验'; st.dirty = true; renderStatus(); renderSide(); });
    }
    canvas.addEventListener('pointerdown', onDown);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dragover', function (e) { e.preventDefault(); });
    canvas.addEventListener('drop', function (e) {
      e.preventDefault();
      var data = e.dataTransfer.getData('text/plain') || '';
      if (data.indexOf('cm:') === 0) {
        var type = data.slice(3);
        var w = toWorld(e);
        addComp(type, w.x, w.y);
      }
    });
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        if (e.key === 'Escape' && t.id === 'pal-filter') { t.blur(); }
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var pf = null;
        try { pf = paletteEl && paletteEl.querySelector('#pal-filter'); } catch (err) { pf = null; }
        if (pf) { e.preventDefault(); if (paletteEl) paletteEl.classList.add('open'); pf.focus(); }
        return;
      }
      var mod = e.ctrlKey || e.metaKey;
      if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); redo(); return; }
      if (mod && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); return; }
      if (mod && (e.key === 'd' || e.key === 'D')) {
        if (!st.sel || st.sel.kind !== 'comp') return;
        e.preventDefault();
        var c = compById(st.sel.id); if (!c) return;
        pushUndo();
        var copy = U.deepClone(c);
        copy.id = nextId(c.type); copy.label = nextLabel(c.type); copy.x += 60; copy.y += 40;
        st.comps.push(copy);
        st.sel = { kind: 'comp', id: copy.id };
        draw(); renderSide(); return;
      }
      if (e.key === 'Escape') { wiring = null; st.sel = null; draw(); renderSide(); }
      else if (!mod && (e.key === 'r' || e.key === 'R')) { if (st.sel && st.sel.kind === 'comp') { e.preventDefault(); rotateSel(); } }
      else if (!mod && (e.key === 'f' || e.key === 'F')) { if (st.sel && st.sel.kind === 'comp') { e.preventDefault(); flipSel(); } }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (st.sel) { e.preventDefault(); deleteSelection(); } }
    });
    var fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.accept = '.json,application/json'; fileInput.style.display = 'none';
    document.body.appendChild(fileInput);
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0]; if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var o = S.importJSON(String(fr.result));
          load({ components: o.components, wires: o.wires, name: o.name || f.name.replace(/\.json$/i, '') });
          toast('已导入：' + st.name);
        } catch (e) { toast('导入失败：' + e.message); }
        fileInput.value = '';
      };
      fr.readAsText(f);
    });

    /* ---------------- API ---------------- */
    api.ctx = function () { return { res: st.res, net: st.net, sim: st.sim, components: st.comps, wires: st.wires }; };
    api.getSchematic = function () { return { id: st.projectId || undefined, name: st.name, components: U.deepClone(st.comps), wires: U.deepClone(st.wires) }; };
    api.getName = function () { return st.name; };
    api.setName = function (n) { st.name = n || '未命名实验'; renderStatus(); renderToolbarState(); };
    api.load = load;
    api.clear = clear;
    api.newProject = newProject;
    api.run = run;
    api.buildNetlist = buildNetlist;
    api.getRes = function () { return st.res; };
    api.save = save;
    api.act = act;
    api.fitView = fitView;
    api.zoomBy = function (f) {
      var r = canvas.getBoundingClientRect();
      zoomAt(f, r.width / 2, r.height / 2);
    };
    api.state = st;
    api.draw = draw;
    api.ask = sendAI;
    api.exportJSON = exportJSON;
    api.setSideTab = function (t) { st.sideTab = t; renderSide(); };
    api.renderSide = renderSide;
    api.openProject = openProject;
    TARGETS = {};

    renderToolbarState();
    setStatus('ok', '就绪：从左侧选择元件开始搭建，或到「项目」里试试 30 秒亮点体验');
    draw();
    renderSide();
    return api;
  }

  NS.Editor = { create: createEditor };
})(typeof globalThis !== 'undefined' ? globalThis : this);
