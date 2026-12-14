/* 数字层：逻辑门 / 触发器 / 计数器 / 移位器 / 加法器 / 选择器 / 译码器 / ROM / ADC
 * 与模拟层混合仿真：solver 每个时间步调用 digital.step(t, v)，
 * 数字输出通过 stampDigital 以 5V/50Ω 戴维南源注入节点。 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var E = (NS.engine = NS.engine || {});

  var KINDS = ['gate', 'dff', 'jkff', 'tff', 'clock', 'counter', 'shift', 'adder', 'mux', 'decoder', 'rom', 'adc'];

  /* 每个器件驱动的输出引脚 */
  var OUT_PINS = {
    gate: ['Y'], dff: ['Q', 'QN'], jkff: ['Q', 'QN'], tff: ['Q', 'QN'],
    clock: ['Y'], counter: ['Q0', 'Q1', 'Q2', 'Q3'], shift: ['Q0', 'Q1', 'Q2', 'Q3'],
    adder: ['S0', 'S1', 'S2', 'S3', 'COUT'], mux: ['Y'], decoder: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
    rom: ['D0', 'D1', 'D2', 'D3'], adc: ['D0', 'D1', 'D2', 'D3']
  };

  E.createDigital = function (netlist) {
    var els = (netlist.elements || []).filter(function (e) { return KINDS.indexOf(e.kind) >= 0; });
    var st = {};
    var driven = {};      /* net -> true */
    var digNet = {};      /* net -> 0/1 当前输出 */
    var outList = [];

    els.forEach(function (el) {
      st[el.id] = { q: 0, cnt: 0, reg: 0, adc: 0, prevClk: 0, bits: 0, started: false };
      (OUT_PINS[el.kind] || []).forEach(function (pn) {
        var n = el.pins[pn];
        if (n != null) {
          driven[n] = true;
          if (!digNet.hasOwnProperty(n)) { digNet[n] = 0; outList.push(n); }
        }
      });
    });

    function PIN(el, name) {
      var n = el.pins[name];
      return n == null ? null : n;
    }

    function readLevel(net, v) {
      if (net == null) return 0;
      if (driven[net]) return digNet[net] || 0;
      var vv = v && net > 0 ? v[net] : 0;
      return vv > 2.5 ? 1 : 0;
    }

    function setNet(net, level) {
      if (net == null) return false;
      var lv = level ? 1 : 0;
      if (digNet[net] !== lv) { digNet[net] = lv; return true; }
      return false;
    }

    function numOut(el, bits, names) {
      var ch = false;
      for (var i = 0; i < names.length; i++) ch = setNet(PIN(el, names[i]), (bits >> i) & 1) || ch;
      return ch;
    }

    function clockAt(t, el) {
      var p = el.params || {};
      var f = p.freq > 0 ? p.freq : 1;
      var duty = p.duty == null ? 50 : p.duty;
      var phase = (t * f) % 1;
      if (phase < 0) phase += 1;
      return phase < duty / 100 ? 1 : 0;
    }

    function parseTable(str) {
      var s = String(str == null ? '' : str).replace(/[^0-9a-fA-F,]/g, '');
      var parts = s.split(',');
      var arr = [];
      for (var i = 0; i < 16; i++) {
        var p = parts[i];
        var v = (p == null || p === '') ? 0 : parseInt(p, 16);
        arr.push(isNaN(v) ? 0 : (v & 15));
      }
      return arr;
    }

    function edge(el, clkNet, v) {
      var s = st[el.id];
      var c = readLevel(clkNet, v);
      var e = c && !s.prevClk;
      s.prevClk = c;
      return e;
    }

    function evalComb(el, t, v) {
      var s = st[el.id];
      var k = el.kind;
      var ch = false;
      if (k === 'clock') {
        ch = setNet(PIN(el, 'Y'), clockAt(t, el)) || ch;
      } else if (k === 'gate') {
        var op = (E.DEVICES[el.type] || {}).op || 'and';
        var a, b, y;
        if (op === 'not') { a = readLevel(PIN(el, 'A'), v); y = a ? 0 : 1; }
        else {
          a = readLevel(PIN(el, 'A'), v); b = readLevel(PIN(el, 'B'), v);
          if (op === 'and') y = a & b;
          else if (op === 'or') y = a | b;
          else if (op === 'nand') y = (a & b) ? 0 : 1;
          else if (op === 'nor') y = (a | b) ? 0 : 1;
          else if (op === 'xor') y = a ^ b;
          else if (op === 'xnor') y = (a ^ b) ? 0 : 1;
          else y = a & b;
        }
        ch = setNet(PIN(el, 'Y'), y) || ch;
      } else if (k === 'adder') {
        var A = 0, B = 0;
        for (var i = 0; i < 4; i++) {
          A |= readLevel(PIN(el, 'A' + i), v) << i;
          B |= readLevel(PIN(el, 'B' + i), v) << i;
        }
        var sum = A + B + readLevel(PIN(el, 'CIN'), v);
        ch = numOut(el, sum & 15, ['S0', 'S1', 'S2', 'S3']) || ch;
        ch = setNet(PIN(el, 'COUT'), sum > 15 ? 1 : 0) || ch;
      } else if (k === 'mux') {
        var sel = readLevel(PIN(el, 'S0'), v) | (readLevel(PIN(el, 'S1'), v) << 1);
        ch = setNet(PIN(el, 'Y'), readLevel(PIN(el, 'I' + sel), v)) || ch;
      } else if (k === 'decoder') {
        var addr = readLevel(PIN(el, 'A0'), v) | (readLevel(PIN(el, 'A1'), v) << 1) | (readLevel(PIN(el, 'A2'), v) << 2);
        var en = readLevel(PIN(el, 'EN'), v);
        for (var o = 0; o < 8; o++) {
          ch = setNet(PIN(el, 'Y' + o), (en && o === addr) ? 0 : 1) || ch;
        }
      } else if (k === 'rom') {
        var a4 = 0;
        for (var j = 0; j < 4; j++) a4 |= readLevel(PIN(el, 'A' + j), v) << j;
        var tbl = parseTable(el.params && el.params.table);
        ch = numOut(el, tbl[a4 & 15], ['D0', 'D1', 'D2', 'D3']) || ch;
      }
      return ch;
    }

    function evalSeq(el, t, v) {
      var s = st[el.id];
      var k = el.kind;
      var ch = false;
      if (k === 'dff') {
        if (edge(el, PIN(el, 'CLK'), v)) s.q = readLevel(PIN(el, 'D'), v);
        ch = setNet(PIN(el, 'Q'), s.q) || ch;
        ch = setNet(PIN(el, 'QN'), s.q ? 0 : 1) || ch;
      } else if (k === 'jkff') {
        if (edge(el, PIN(el, 'CLK'), v)) {
          var j = readLevel(PIN(el, 'J'), v), kk = readLevel(PIN(el, 'K'), v);
          if (j && kk) s.q = s.q ? 0 : 1;
          else if (j) s.q = 1;
          else if (kk) s.q = 0;
        }
        ch = setNet(PIN(el, 'Q'), s.q) || ch;
        ch = setNet(PIN(el, 'QN'), s.q ? 0 : 1) || ch;
      } else if (k === 'tff') {
        if (edge(el, PIN(el, 'CLK'), v)) {
          if (readLevel(PIN(el, 'T'), v)) s.q = s.q ? 0 : 1;
        }
        ch = setNet(PIN(el, 'Q'), s.q) || ch;
        ch = setNet(PIN(el, 'QN'), s.q ? 0 : 1) || ch;
      } else if (k === 'counter') {
        var clr = readLevel(PIN(el, 'CLR'), v);
        if (clr) s.cnt = 0;
        var rise = edge(el, PIN(el, 'CLK'), v);
        if (rise && !clr && readLevel(PIN(el, 'EN'), v)) {
          var mod = (el.params && el.params.mod > 1) ? Math.floor(el.params.mod) : 16;
          s.cnt = (s.cnt + 1) % mod;
        }
        ch = numOut(el, s.cnt & 15, ['Q0', 'Q1', 'Q2', 'Q3']) || ch;
      } else if (k === 'shift') {
        if (edge(el, PIN(el, 'CLK'), v)) {
          var d = readLevel(PIN(el, 'D'), v);
          s.reg = ((s.reg << 1) | d) & 15;
        }
        ch = numOut(el, s.reg, ['Q0', 'Q1', 'Q2', 'Q3']) || ch;
      } else if (k === 'adc') {
        if (edge(el, PIN(el, 'CLK'), v)) {
          var vin = v && el.in > 0 ? v[el.in] : 0;
          var vref = (el.params && el.params.vref) || 5;
          var code = Math.floor(vin / vref * 16);
          if (code < 0) code = 0;
          if (code > 15) code = 15;
          s.adc = code;
        }
        ch = numOut(el, s.adc, ['D0', 'D1', 'D2', 'D3']) || ch;
      }
      return ch;
    }

    function isSeq(el) {
      var k = el.kind;
      return k === 'dff' || k === 'jkff' || k === 'tff' || k === 'counter' || k === 'shift' || k === 'adc';
    }

    function step(t, v) {
      var tt = t || 0;
      var totalChange = false;
      for (var pass = 0; pass < 40; pass++) {
        var ch = false;
        for (var ei = 0; ei < els.length; ei++) {
          if (!isSeq(els[ei])) {
            if (evalComb(els[ei], tt, v)) ch = true;
          }
        }
        for (var si = 0; si < els.length; si++) {
          if (isSeq(els[si])) {
            if (evalSeq(els[si], tt, v)) ch = true;
          }
        }
        if (ch) totalChange = true;
        else break;
      }
      return totalChange;
    }

    return {
      elements: els,
      step: step,
      outputs: function () {
        return outList.map(function (n) { return { net: n, v: digNet[n] ? 5 : 0 }; });
      },
      levels: function () {
        var o = {};
        outList.forEach(function (n) { o[n] = digNet[n] ? 1 : 0; });
        return o;
      },
      state: function (elId) { return st[elId]; },
      reset: function () {
        els.forEach(function (el) { st[el.id] = { q: 0, cnt: 0, reg: 0, adc: 0, prevClk: 0, bits: 0 }; });
        for (var n in digNet) digNet[n] = 0;
        return true;
      }
    };
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
