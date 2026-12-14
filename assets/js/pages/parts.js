/* 器件库页面：枚举引擎里的全部元件，支持搜索与分类过滤 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, C = NS.pages.common;
  var E = NS.engine, SY = NS.symbols;

  function esc(s) { return U.escapeHtml(s == null ? '' : s); }

  function devSvg(type) {
    var d = E.DEVICES[type];
    if (!d) return '';
    var w = d.size[0] + 26, h = d.size[1] + 26;
    return '<svg viewBox="' + (-w / 2) + ' ' + (-h / 2) + ' ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">' + SY.draw(type) + '</svg>';
  }

  function fieldsHtml(d) {
    var fs = (d.fields || []).filter(function (f) { return f.k !== 'ic'; });
    if (!fs.length) return '<span class="p-muted">无可调参数</span>';
    return fs.map(function (f) {
      var def = f.def;
      var v = (def == null) ? '—' : (typeof def === 'number' ? U.formatSI(def, f.unit || '') : String(def));
      return '<span class="pin-chip">' + esc(f.label) + '：' + esc(v) + '</span>';
    }).join('');
  }

  function init() {
    C.initHeader('parts');
    var grid = document.getElementById('part-grid');
    var qEl = document.getElementById('parts-q');
    var catEl = document.getElementById('parts-cat');
    var countEl = document.getElementById('parts-count');
    if (!grid || !E || !E.DEVICES) return;

    var keys = Object.keys(E.DEVICES);
    var cats = [];
    keys.forEach(function (k) { var c = E.DEVICES[k].cat; if (cats.indexOf(c) < 0) cats.push(c); });
    if (catEl) {
      catEl.innerHTML = '<option value="">全部分类（' + keys.length + ' 种元件）</option>' + cats.map(function (c) {
        return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
      }).join('');
    }

    function render() {
      var q = (qEl && qEl.value || '').trim().toLowerCase();
      var cat = catEl ? catEl.value : '';
      var list = keys.filter(function (k) {
        var d = E.DEVICES[k];
        if (cat && d.cat !== cat) return false;
        if (!q) return true;
        var hay = [k, d.name, d.short, d.cat, d.hint || ''].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      });

      if (countEl) {
        countEl.innerHTML = '共 <b>' + keys.length + '</b> 种可搭建的元件，当前显示 <b>' + list.length + '</b> 种。点击「在实验室中搭建」会打开实验台并自动放好该元件；每个元件都带有教学用的器件模型与默认参数。';
      }

      if (!list.length) {
        grid.innerHTML = '<div class="part-empty card"><h3>没有匹配「' + esc(q) + '」的元件</h3><p>换个关键词试试，例如 <b>电阻</b>、<b>稳定</b>、<b>555</b>、<b>AND</b> 或 <b>触发器</b>。</p></div>';
        return;
      }

      grid.innerHTML = list.map(function (k) {
        var d = E.DEVICES[k];
        return '<div class="card part-card">' +
          '<div class="pc-top">' +
          '<div class="pc-sym">' + devSvg(k) + '</div>' +
          '<div style="min-width:0">' +
          '<span class="pc-cat">' + esc(d.cat) + '</span>' +
          '<h3>' + esc(d.name) + ' <span class="pc-short">' + esc(d.short || k) + '</span></h3>' +
          '</div>' +
          '</div>' +
          '<p>' + esc(d.hint || '') + '</p>' +
          '<div class="pc-pins"><b>引脚</b> ' + (d.pins || []).map(function (p) { return '<span class="pin-chip">' + esc(p.name) + '</span>'; }).join('') + '</div>' +
          '<div class="pc-pins"><b>参数</b> ' + fieldsHtml(d) + '</div>' +
          '<div class="pc-actions">' +
          '<a class="btn tiny primary" href="lab.html?add=' + encodeURIComponent(k) + '">在实验室中搭建 →</a>' +
          '<a class="btn tiny ghost" href="lab.html">打开空白画布</a>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    if (qEl) qEl.addEventListener('input', U.debounce(render, 90));
    if (catEl) catEl.addEventListener('change', render);
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
