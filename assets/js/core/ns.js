/* CircuitMind 教学电路实验室 —— 命名空间与通用工具
 * 采用 classic script + 全局命名空间，保证直接双击 index.html（file://）也能运行。
 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  NS.util = NS.util || {};

  var U = NS.util;

  /* ---------- 基础工具 ---------- */
  U.clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.uid = (function () { var n = 0; return function (p) { n += 1; return (p || 'id') + n.toString(36) + Math.random().toString(36).slice(2, 6); }; })();
  U.deepClone = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };

  U.escapeHtml = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  };

  U.el = function (tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') e.className = v;
        else if (k === 'html') e.innerHTML = v;
        else if (k === 'text') e.textContent = v;
        else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2).toLowerCase(), v);
        else e.setAttribute(k, v);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  };

  U.qs = function (sel, parent) { return (parent || document).querySelector(sel); };
  U.qsa = function (sel, parent) { return Array.prototype.slice.call((parent || document).querySelectorAll(sel)); };

  U.on = function (node, type, fn, opts) { if (node) node.addEventListener(type, fn, opts || false); };

  U.debounce = function (fn, ms) {
    var t = 0;
    return function () {
      var ctx = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms || 120);
    };
  };

  U.raf = function (fn) { return (root.requestAnimationFrame || function (f) { return setTimeout(function () { f(Date.now()); }, 16); })(fn); };
  U.caf = function (id) { (root.cancelAnimationFrame || clearTimeout)(id); };

  U.now = function () { return (root.performance && root.performance.now) ? root.performance.now() : Date.now(); };

  /* 确定性伪随机（星座背景需要每次刷新一致又不呆板） */
  U.rng = function (seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  };

  /* ---------- 事件总线 ---------- */
  U.Bus = function () {
    var map = {};
    return {
      on: function (k, fn) { (map[k] = map[k] || []).push(fn); return function () { this.off(k, fn); }.bind(this); },
      off: function (k, fn) { if (!map[k]) return; map[k] = map[k].filter(function (f) { return f !== fn; }); },
      emit: function (k, payload) { (map[k] || []).forEach(function (f) { try { f(payload); } catch (e) { console.error('[bus]', k, e); } }); },
      clear: function () { map = {}; }
    };
  };

  /* ---------- 键盘判断 ---------- */
  U.isMac = /Mac|iPod|iPhone|iPad/.test(root.navigator ? root.navigator.platform : '');
  U.modKey = function (e) { return U.isMac ? e.metaKey : e.ctrlKey; };

  /* ---------- 剪贴板（带降级） ---------- */
  U.copyText = function (text) {
    if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
      return root.navigator.clipboard.writeText(text).catch(function () { return U.copyFallback(text); });
    }
    return Promise.resolve(U.copyFallback(text));
  };
  U.copyFallback = function (text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    return true;
  };

  /* ---------- 数字格式化 ---------- */
  U.fixed = function (v, d) {
    if (!isFinite(v)) return '—';
    var s = Math.abs(v) >= 1000 ? v.toFixed(Math.max(0, d - 3)) : v.toFixed(d == null ? 3 : d);
    return s.replace(/\.?0+$/, function (m) { return m.indexOf('.') >= 0 ? '' : m; });
  };

  /* ---------- 轻提示 ---------- */
  U.toast = function (msg, ms) {
    if (typeof document === 'undefined') return;
    var box = document.querySelector('.toast-box');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toast-box';
      document.body.appendChild(box);
    }
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = String(msg);
    box.appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 10);
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 300);
    }, ms || 2200);
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
