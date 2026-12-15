/* 首页脚本 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, E = NS.engine, PG = NS.pages, C = PG.common;

  function init() {
    C.initStars();
    var tb = document.getElementById('theme-btn');
    if (tb) tb.addEventListener('click', C.toggleTheme);
    C.initTheme();
    var lt = document.getElementById('landing-nav-toggle'), ln = document.getElementById('landing-nav');
    if (lt && ln) {
      var setOpen = function (on) {
        ln.classList.toggle('open', on); lt.classList.toggle('open', on);
        lt.setAttribute('aria-expanded', on ? 'true' : 'false');
      };
      lt.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!ln.classList.contains('open')); });
      ln.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setOpen(false); });
      document.addEventListener('click', function (e) { if (ln.classList.contains('open') && !lt.contains(e.target) && !ln.contains(e.target)) setOpen(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    }

    /* 真实统计数字 */
    var devN = Object.keys(E.DEVICES).length;
    var labN = NS.Labs.order.length;
    var lesN = NS.CourseData.lessons.length;
    function setText(id, v) { var el = document.getElementById(id); if (el) el.textContent = v; }
    setText('stat-devices', devN);
    setText('stat-lessons', lesN);
    setText('stat-labs', labN);
    setText('stat-analog', NS.CourseData.list('analog').length);
    setText('stat-digital', NS.CourseData.list('digital').length);

    /* 亮眼示波器面板：用真实的共射放大电路原理图 */
    var ce = NS.Labs.get('ce-amp');
    var ck = document.getElementById('sp-ckt');
    if (ck && ce) ck.innerHTML = C.thumbSvg(ce.schematic);

    var host = document.getElementById('sp-scope');
    if (host) {
      var W = 400, H = 140, pad = 1;
      var g = '';
      for (var x = 0; x <= W; x += 25) {
        g += '<line class="grid-line' + (x === W / 2 ? ' mid' : '') + '" x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '"/>';
      }
      for (var y = 0; y <= H; y += 25) {
        g += '<line class="grid-line' + (y === H / 2 ? ' mid' : '') + '" x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '"/>';
      }
      host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + g +
        '<path id="live-ch1" fill="none" stroke="#35e0ff" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<path id="live-ch2" fill="none" stroke="#b08cff" stroke-width="1.8" stroke-linejoin="round" opacity=".9"/>' +
        '<text class="axis-txt" x="8" y="12">200 µs/div</text>' +
        '<text class="axis-txt" x="' + (W - 70) + '" y="12">0.5 V/div</text>' +
        '<text class="axis-txt" x="' + (W - 56) + '" y="' + (H - 6) + '">1 kHz</text>' +
        '</svg>';
      var p1 = document.getElementById('live-ch1');
      var p2 = document.getElementById('live-ch2');
      var reduce = false;
      try { reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
      var t0 = U.now();
      function draw(now) {
        var t = ((now - t0) / 1000) % 1000;
        var ph = t * 4.4;
        var d1 = '', d2 = '';
        for (var i = 0; i <= 100; i++) {
          var px = (i / 100) * W;
          var a = (i / 100) * Math.PI * 4 + ph;
          var y1 = H / 2 - 11 * Math.sin(a);
          var y2 = H / 2 + 26 * Math.sin(a); /* 输出反相 180° */
          d1 += (i ? 'L' : 'M') + px.toFixed(1) + ' ' + y1.toFixed(1);
          d2 += (i ? 'L' : 'M') + px.toFixed(1) + ' ' + y2.toFixed(1);
        }
        if (p1) p1.setAttribute('d', d1);
        if (p2) p2.setAttribute('d', d2);
        if (!reduce) U.raf(draw);
      }
      draw(U.now());
    }

    /* 实验模板迷你卡片 */
    var strip = document.getElementById('lab-strip');
    if (strip) {
      var picks = ['divider', 'rc-lowpass', 'ce-amp', 'zener-reg', 'full-adder', 'counter4'];
      strip.innerHTML = picks.map(function (k) {
        var d = NS.Labs.get(k);
        if (!d) return '';
        return '<a class="card hover lab-mini" href="lab.html?lab=' + k + '">' +
          '<span class="lm-top"><b>' + U.escapeHtml(d.title) + '</b><span class="tag">' + U.escapeHtml(d.tag) + '</span></span>' +
          '<p>' + U.escapeHtml(d.goal) + '</p></a>';
      }).join('');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
