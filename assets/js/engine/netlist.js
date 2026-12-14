/* 网表构建：把原理图（元件 + 导线）变成电路节点与器件清单，并做 ERC 检查 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var E = (NS.engine = NS.engine || {});
  var DEV = E.DEVICES;
  var pinPos = E.pinPos;

  function key(x, y) { return x + ',' + y; }

  function UF() {
    var parent = {};
    function find(k) {
      if (parent[k] === undefined) parent[k] = k;
      var p = parent[k];
      if (p === k) return k;
      var r = find(p);
      parent[k] = r;
      return r;
    }
    return {
      find: find,
      union: function (a, b) {
        var ra = find(a), rb = find(b);
        if (ra !== rb) parent[rb] = ra;
      },
      has: function (k) { return parent[k] !== undefined; }
    };
  }

  function onSegment(px, py, w) {
    var minx = Math.min(w.x1, w.x2), maxx = Math.max(w.x1, w.x2);
    var miny = Math.min(w.y1, w.y2), maxy = Math.max(w.y1, w.y2);
    if (w.x1 === w.x2) return px === w.x1 && py >= miny && py <= maxy;
    if (w.y1 === w.y2) return py === w.y1 && px >= minx && px <= maxx;
    return false;
  }

  /* 主要入口：schematic -> netlist */
  E.buildNetlist = function (schematic) {
    var errors = [], warnings = [];
    var comps = (schematic.components || []).filter(function (c) { return DEV[c.type]; });
    var wires = (schematic.wires || []).filter(function (w) { return w.x1 !== w.x2 || w.y1 !== w.y2; });

    var uf = UF();
    var pinMap = [];   /* {compId, pin, x, y, k} */
    var compById = {};
    var GNDKEY = 'gnd';

    comps.forEach(function (c) {
      compById[c.id] = c;
      var pos = pinPos(c.type, c.rot, c.flip, c.x, c.y);
      if (!pos) return;
      Object.keys(pos).forEach(function (pn) {
        var p = pos[pn];
        var k = key(p.x, p.y);
        var dev = DEV[c.type];
        var pinDef = dev.pins.filter(function (q) { return q.name === pn; })[0];
        var rec = { compId: c.id, pin: pn, x: p.x, y: p.y, k: k, role: (pinDef && pinDef.role) || null };
        pinMap.push(rec);
        uf.find(k);
        if (rec.role === 'ground') uf.union(GNDKEY, k);
      });
    });

    /* 导线：一条线段上的所有点同电位 */
    wires.forEach(function (w) {
      var ks = key(w.x1, w.y1), ke = key(w.x2, w.y2);
      uf.find(ks); uf.find(ke); uf.union(ks, ke);
    });
    /* 引脚 / 导线端点落在另一条导线内部 -> T 型连接 */
    wires.forEach(function (w) {
      var we = key(w.x1, w.y1);
      pinMap.forEach(function (rec) {
        if (rec.x === w.x1 && rec.y === w.y1) return;
        if (rec.x === w.x2 && rec.y === w.y2) return;
        if (onSegment(rec.x, rec.y, w)) uf.union(we, rec.k);
      });
      wires.forEach(function (w2) {
        if (w2 === w) return;
        if (onSegment(w2.x1, w2.y1, w) && !(w2.x1 === w.x1 && w2.y1 === w.y1)) uf.union(we, key(w2.x1, w2.y1));
        if (onSegment(w2.x2, w2.y2, w) && !(w2.x2 === w.x1 && w2.y2 === w.y1)) uf.union(we, key(w2.x2, w2.y2));
      });
    });

    /* 分配网号：地 = 0 */
    var hasGround = pinMap.some(function (r) { return r.role === 'ground'; });
    var idOf = {};
    var nets = [];
    var rootToId = {};
    function netForRoot(r) {
      if (rootToId[r] !== undefined) return rootToId[r];
      var id = nets.length;
      rootToId[r] = id;
      nets.push({ id: id, name: 'N' + id, pins: [], points: [], isGround: false });
      return id;
    }
    var groundRoot = hasGround ? uf.find(GNDKEY) : null;
    nets.push({ id: 0, name: 'GND', pins: [], points: [], isGround: true });
    if (!hasGround) {
      errors.push('电路里没有接地符号（GND）。请至少放一个接地，全电路才有统一的 0 V 参考点。');
    } else {
      rootToId[groundRoot] = 0;
    }

    /* 收集每个物理点的所有引脚（同点位自动短接） */
    pinMap.forEach(function (rec) {
      var r = uf.find(rec.k);
      var nid = (hasGround && r === groundRoot) ? 0 : netForRoot(r);
      rec.net = nid;
      nets[nid].pins.push({ compId: rec.compId, pin: rec.pin, x: rec.x, y: rec.y });
      nets[nid].points.push([rec.x, rec.y]);
      idOf[rec.compId] = idOf[rec.compId] || {};
      idOf[rec.compId][rec.pin] = nid;
    });

    /* 未连接引脚 & 单点网络 */
    function hasWireStub(px, py) {
      for (var wi = 0; wi < wires.length; wi++) {
        var w = wires[wi];
        if ((w.x1 === px && w.y1 === py) || (w.x2 === px && w.y2 === py)) return true;
        if (onSegment(px, py, w)) return true;
      }
      return false;
    }
    nets.forEach(function (n) {
      if (n.isGround) return;
      if (n.pins.length === 1) {
        var pi = n.pins[0];
        var c = compById[pi.compId];
        if (c && DEV[c.type] && DEV[c.type].pins.length > 1 && !hasWireStub(pi.x, pi.y)) {
          warnings.push('元件 ' + (c.label || c.id) + ' 的 “' + pi.pin + '” 引脚悬空（未接到任何导线或另一元件）。');
        }
      }
    });

    /* 器件清单 */
    var elements = [];
    comps.forEach(function (c) {
      var dev = DEV[c.type];
      var pins = idOf[c.id] || {};
      var el = {
        id: c.id, type: c.type, kind: dev.kind, comp: c,
        value: c.value, params: c.params || {}, pins: pins,
        label: c.label || c.id
      };
      if (c.value == null && dev.fields.length && dev.fields[0].k === 'value') el.value = dev.fields[0].def;
      if (dev.kind === 'ground') return;
      if (dev.kind === 'vcc') {
        el.kind = 'vsrc'; el.a = pins['+']; el.b = 0; el.isVcc = true;
        if (el.a == null) { errors.push('电源轨 ' + el.label + ' 没有连接。'); return; }
        elements.push(el); return;
      }
      if (dev.kind === 'vsrc' || dev.kind === 'isrc') {
        el.a = pins['+']; el.b = pins['−'];
        if (el.a == null || el.b == null) { errors.push('电源 ' + el.label + ' 引脚未连接。'); return; }
        elements.push(el); return;
      }
      if (dev.pins.length === 2) {
        el.a = pins[dev.pins[0].name]; el.b = pins[dev.pins[1].name];
      }
      switch (dev.kind) {
        case 'bjt': el.c = pins['C']; el.b = pins['B']; el.e = pins['E']; break;
        case 'mos': el.d = pins['D']; el.g = pins['G']; el.s = pins['S']; break;
        case 'opamp': case 'comparator': el.p = pins['+']; el.n = pins['−']; el.out = pins['OUT']; break;
        case 'timer': el.vcc = pins['VCC']; el.gnd = pins['GND']; el.trig = pins['TRIG']; el.thr = pins['THR']; el.dis = pins['DIS']; el.out = pins['OUT']; break;
        case 'seg7': el.segs = { a: pins['a'], b: pins['b'], c: pins['c'], d: pins['d'], e: pins['e'], f: pins['f'], g: pins['g'] }; el.com = pins['COM']; break;
        case 'dac': el.id_pins = [pins['D0'], pins['D1'], pins['D2'], pins['D3']]; el.out = pins['OUT']; break;
        case 'adc': el.in = pins['IN']; el.clk = pins['CLK']; el.outs = [pins['D0'], pins['D1'], pins['D2'], pins['D3']]; break;
      }
      elements.push(el);
    });

    /* 电压源短路 / 并联检查 */
    var vpairs = {};
    elements.forEach(function (el) {
      if (el.kind === 'vsrc') {
        if (el.a === el.b) errors.push('电压源 ' + el.label + ' 两端接在同一节点上（被短路），电路无法求解。');
        var k = Math.min(el.a, el.b) + '-' + Math.max(el.a, el.b);
        (vpairs[k] = vpairs[k] || []).push(el.label);
      }
    });
    Object.keys(vpairs).forEach(function (k) {
      if (vpairs[k].length > 1) errors.push('电压源 ' + vpairs[k].join('、') + ' 直接并联：两个理想电压源不能并联。');
    });

    /* 运放输出直连电压源 */
    elements.forEach(function (el) {
      if (el.kind === 'opamp' || el.kind === 'comparator') {
        elements.forEach(function (o) {
          if (o.kind === 'vsrc' && (o.a === el.out || o.b === el.out)) {
            warnings.push(el.label + ' 的输出直接接到电压源 ' + o.label + '，理想运放输出电流将不受限制。');
          }
        });
      }
    });

    /* 空网络（有导线却没有引脚） */
    var used = {};
    nets.forEach(function (n) { if (n.pins.length) used[n.id] = true; });
    if (wires.length && !pinMap.length) warnings.push('画布上只有导线，没有任何元件。');

    var nNodes = 0;
    nets.forEach(function (n) { if (n.id > nNodes) nNodes = n.id; });

    return {
      nets: nets, netOfPin: idOf, elements: elements,
      errors: errors, warnings: warnings,
      nodeCount: nNodes + 1,
      hasGround: hasGround
    };
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
