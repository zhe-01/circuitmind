/* 页面公共脚本：站点头、主题切换、星空背景、原理图缩略图 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var U = NS.util;
  var PG = (NS.pages = NS.pages || {});
  var C = (PG.common = {});

  var NAV = [
    { k: 'home', href: 'index.html', t: '首页' },
    { k: 'course', href: 'course.html', t: '课程' },
    { k: 'lab', href: 'lab.html', t: '实验室' },
    { k: 'parts', href: 'parts.html', t: '器件库' },
    { k: 'guide', href: 'guide.html', t: '新手指南' }
  ];

  C.theme = function () { return document.body.classList.contains('theme-light') ? 'light' : 'dark'; };

  C.applyTheme = function (t) {
    document.body.classList.toggle('theme-light', t === 'light');
    var b = document.getElementById('theme-btn');
    if (b) b.textContent = t === 'light' ? '☾' : '☀';
  };

  C.initTheme = function () {
    var t = 'dark';
    try {
      var s = NS.store.settings();
      if (s && s.theme) t = s.theme;
    } catch (e) { /* ignore */ }
    C.applyTheme(t);
  };

  C.toggleTheme = function () {
    var t = C.theme() === 'light' ? 'dark' : 'light';
    C.applyTheme(t);
    try {
      var s = NS.store.settings();
      s.theme = t;
      NS.store.saveSettings(s);
    } catch (e) { /* ignore */ }
  };

  C.initHeader = function (active) {
    var host = document.getElementById('site-header');
    if (!host) {
      host = document.createElement('div');
      host.id = 'site-header';
      document.body.insertBefore(host, document.body.firstChild);
    }
    var links = NAV.map(function (n) {
      return '<a href="' + n.href + '"' + (n.k === active ? ' class="active"' : '') + '>' + n.t + '</a>';
    }).join('');
    host.innerHTML =
      '<header class="site-header"><div class="inner">' +
      '<a class="brand" href="index.html"><span class="logo">⚡</span><span>CircuitMind<small>模电数电虚拟实验室</small></span></a>' +
      '<nav class="site-nav">' + links + '<a class="nav-cta" href="lab.html">开始探索 →</a></nav>' +
      '<button class="theme-btn" id="theme-btn" title="切换深浅色" aria-label="切换深浅色">☀</button>' +
      '</div></header>';
    var b = document.getElementById('theme-btn');
    if (b) b.addEventListener('click', C.toggleTheme);
    C.applyTheme(C.theme());
  };

  C.query = function (name) {
    try {
      var p = new URLSearchParams(root.location.search);
      return p.get(name);
    } catch (e) { return null; }
  };

  /* 星座背景：确定性随机，一次生成 */
  C.initStars = function () {
    var svg = document.getElementById('stars');
    if (!svg) return;
    var W = 1600, H = 900;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    var rnd = U.rng(20240607);
    var pts = [];
    for (var i = 0; i < 80; i++) pts.push({ x: rnd() * W, y: rnd() * H, r: 0.6 + rnd() * 1.3, o: 0.18 + rnd() * 0.45 });
    var lines = '';
    for (var a = 0; a < pts.length; a++) {
      for (var b = a + 1; b < pts.length; b++) {
        var dx = pts[a].x - pts[b].x, dy = pts[a].y - pts[b].y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 185 && rnd() < 0.5) {
          lines += '<line x1="' + pts[a].x.toFixed(1) + '" y1="' + pts[a].y.toFixed(1) + '" x2="' + pts[b].x.toFixed(1) + '" y2="' + pts[b].y.toFixed(1) + '" opacity="' + (0.08 + (1 - d / 185) * 0.2).toFixed(2) + '"/>';
        }
      }
    }
    var dots = pts.map(function (p) {
      return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + p.r.toFixed(2) + '" opacity="' + p.o.toFixed(2) + '"/>';
    }).join('');
    svg.innerHTML = '<g stroke="#7fb6d8" stroke-width="0.8" fill="none">' + lines + '</g><g fill="#9fd8ff">' + dots + '</g>';
  };

  /* 把原理图渲染成可嵌入的缩略 SVG */
  C.thumbSvg = function (sch) {
    if (!sch || !sch.components || !sch.components.length) return '';
    var SY = NS.symbols;
    var comps = sch.components, wires = sch.wires || [];
    var E = NS.engine;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function pt(x, y) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    comps.forEach(function (c) {
      var d = E.DEVICES[c.type];
      var w = d ? d.size[0] : 60, h = d ? d.size[1] : 60;
      var hw = (c.rot === 90 || c.rot === 270) ? h : w;
      var hh = (c.rot === 90 || c.rot === 270) ? w : h;
      pt(c.x - hw / 2, c.y - hh / 2);
      pt(c.x + hw / 2, c.y + hh / 2);
    });
    wires.forEach(function (w) { pt(w.x1, w.y1); pt(w.x2, w.y2); });
    var bw = Math.max(maxX - minX, 10), bh = Math.max(maxY - minY, 10);
    var VW = 400, VH = 140, k = Math.min((VW - 24) / bw, (VH - 24) / bh);
    var tx = (VW - bw * k) / 2 - minX * k, ty = (VH - bh * k) / 2 - minY * k;
    var out = '<svg viewBox="0 0 ' + VW + ' ' + VH + '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">';
    out += '<g transform="translate(' + tx.toFixed(2) + ',' + ty.toFixed(2) + ') scale(' + k.toFixed(4) + ')">';
    wires.forEach(function (w) {
      out += '<line class="wire" x1="' + w.x1 + '" y1="' + w.y1 + '" x2="' + w.x2 + '" y2="' + w.y2 + '"/>';
    });
    comps.forEach(function (c) { out += SY.compSvg(c, {}); });
    out += '</g></svg>';
    return out;
  };

  /* 给缩略图去除交互命中元素（避免被点击） */
  C.stripInteractive = function (svgHtml) {
    return svgHtml.replace(/class="pin"/g, 'class="pin thumb-hidden"');
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
