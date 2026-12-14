/* 工程量解析与格式化：支持 4.7k / 4k7 / 10uF / 1MEG / 2n2 等写法 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var U = NS.util;

  var PREFIX = {
    p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3,
    k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, R: 1, r: 1
  };

  /* "4.7k" -> 4700 ; "4k7" -> 4700 ; "10uF" -> 1e-5 ; "1M" -> 1e6 */
  U.parseValue = function (input) {
    if (typeof input === 'number') return input;
    if (input == null) return NaN;
    var s = String(input).trim().replace(/[Ω欧姆弗亨安伏法]/g, '').replace(/\s+/g, '');
    if (!s) return NaN;
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return parseFloat(s);
    var m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([pnuµmkKMGRr])(\d*)(?:[a-zA-Z]*)$/);
    if (m) {
      var base = parseFloat(m[1]);
      var mul = PREFIX[m[2]];
      if (mul == null) return NaN;
      if (m[3]) base = parseFloat(m[1] + '.' + m[3]);
      return base * mul;
    }
    m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+))([eE][+-]?\d+)?(?:[a-zA-Z]+)?$/);
    if (m) return parseFloat(m[1] + (m[2] || ''));
    return NaN;
  };

  var STEPS = [
    { v: 1e9, s: 'G' }, { v: 1e6, s: 'M' }, { v: 1e3, s: 'k' },
    { v: 1, s: '' }, { v: 1e-3, s: 'm' }, { v: 1e-6, s: 'µ' },
    { v: 1e-9, s: 'n' }, { v: 1e-12, s: 'p' }
  ];

  /* 4700 -> "4.7 k" ; 0.00001 -> "10 µ" */
  U.formatSI = function (value, unit, digits) {
    if (value == null || !isFinite(value)) return '—';
    var av = Math.abs(value);
    if (av === 0) return '0 ' + (unit || '');
    var pick = STEPS[STEPS.length - 1];
    for (var i = 0; i < STEPS.length; i++) {
      if (av >= STEPS[i].v * 0.99999) { pick = STEPS[i]; break; }
    }
    var scaled = value / pick.v;
    var d = digits == null ? (Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2) : digits;
    var s = scaled.toFixed(d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    return s + ' ' + pick.s + (unit || '');
  };

  U.formatOhm = function (v) { return U.formatSI(v, 'Ω'); };
  U.formatHz = function (v) { return U.formatSI(v, 'Hz'); };
  U.formatSec = function (v) {
    if (!isFinite(v)) return '—';
    var a = Math.abs(v);
    if (a >= 1) return U.formatSI(v, 's');
    if (a >= 1e-3) return (v * 1e3).toFixed(2).replace(/\.?0+$/, '') + ' ms';
    if (a >= 1e-6) return (v * 1e6).toFixed(2).replace(/\.?0+$/, '') + ' µs';
    return (v * 1e9).toFixed(1) + ' ns';
  };

  /* 元件默认显示：阻值/容值/感值 */
  U.formatPart = function (type, value, params) {
    params = params || {};
    switch (type) {
      case 'R': return U.formatSI(value, 'Ω');
      case 'C': return U.formatSI(value, 'F');
      case 'L': return U.formatSI(value, 'H');
      case 'VDC': case 'VCC': return U.formatSI(value, 'V');
      case 'IDC': return U.formatSI(value, 'A');
      case 'VSIN': return U.formatSI(params.amp == null ? value : params.amp, 'V') + ' / ' + U.formatSI(params.freq || 1000, 'Hz');
      case 'VPULSE': return U.formatSI(params.v1 == null ? 0 : params.v1, 'V') + '→' + U.formatSI(params.v2 == null ? 5 : params.v2, 'V');
      default: return U.formatSI(value, '');
    }
  };

  /* 示波器刻度：1-2-5 序列 */
  U.niceStep = function (raw) {
    var e = Math.floor(Math.log10(Math.abs(raw) || 1));
    var f = raw / Math.pow(10, e);
    var n = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
    return n * Math.pow(10, e);
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
