/* 流光指针特效：
 *  - 鼠标移动时在指针后拖出会流动的流光尾迹、星屑火花；
 *  - 悬停/靠近可交互界面元素时，元素边框出现沿轮廓流动的流光，内部泛起跟随指针的柔光；
 *  - 点击时泛起一圈流光涟漪；触摸设备上点按也会泛起涟漪。
 * 只监听事件并绘制在独立的全屏 canvas 上，不拦截任何页面交互。
 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var FX = (NS.cursorfx = {});
  var TAU = Math.PI * 2;
  var HOVER_SEL = [
    'a', 'button', '.btn', '.chip', '.chip-tag', '.quiz-opt', '.pal-item', '.pal-q',
    '.tab-btn', '.bar-btn', '.task-chip', '.zoom-ctl button', '.side-tabs button',
    '.lesson-card', '.part-card', '.feature-card', '.scope-panel', '.stat', '.step-card',
    '.lab-mini', '.subject-card', '.lesson-toc', '.guide-toc', '.pcard', '.switch',
    '.done-btn', '.choice', '.lesson-nav a', '.cta-band', '.toc-list a',
    'input', 'select', 'textarea'
  ].join(',');

  var cv = null, ctx = null, W = 0, H = 0, DPR = 1;
  var raf = 0, lastT = 0;
  var px = -999, py = -999, inside = false, lastMove = 0;
  var tr = [];          /* 尾迹点 {x,y,t} */
  var parts = [];       /* 星屑 {x,y,vx,vy,life,max,size,c} */
  var rings = [];       /* 点击涟漪 {x,y,t0} */
  var hoverEl = null;

  function rand(a, b) { return a + Math.random() * (b - a); }
  function isLight() { return document.body.classList.contains('theme-light'); }
  function rgb(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function cols() {
    return isLight()
      ? [[8, 150, 196], [106, 85, 232], [200, 130, 20]]
      : [[53, 224, 255], [167, 139, 250], [255, 209, 102]];
  }

  function resize() {
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    W = root.innerWidth; H = root.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function setHover(el) {
    if (el === hoverEl) return;
    hoverEl = el || null;
    if (hoverEl) ensure();
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function emitSpark(x, y, dx, dy, speed) {
    if (parts.length > 150) return;
    var c = cols();
    var ang = Math.atan2(dy, dx) + Math.PI + rand(-1.0, 1.0);
    var sp = rand(0.02, 0.1) + Math.min(0.2, speed * 0.025);
    var r = Math.random();
    var col = r < 0.55 ? c[0] : (r < 0.86 ? c[1] : c[2]);
    var max = rand(320, 780);
    parts.push({
      x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      life: max, max: max, size: rand(1.1, 2.6), c: col
    });
  }

  function burst(x, y, n) {
    var c = cols();
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * TAU;
      var sp = rand(0.06, 0.26);
      var col = i % 3 === 0 ? c[1] : (i % 5 === 0 ? c[2] : c[0]);
      var max = rand(360, 760);
      parts.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: max, max: max, size: rand(1.2, 2.8), c: col });
    }
  }

  function onMove(e) {
    if (e.pointerType === 'touch') return;
    var now = (root.performance && performance.now) ? performance.now() : Date.now();
    var x = e.clientX, y = e.clientY;
    var dx = x - px, dy = y - py;
    if (!inside) { px = x; py = y; inside = true; }
    var dtm = Math.max(4, now - (lastMove || now - 16));
    var dist = Math.sqrt(dx * dx + dy * dy);
    var speed = dist / dtm;
    px = x; py = y; lastMove = now;

    if (dist > 0.5) {
      var last = tr[tr.length - 1];
      if (!last || (x - last.x) * (x - last.x) + (y - last.y) * (y - last.y) > 4) {
        tr.push({ x: x, y: y, t: now });
        if (tr.length > 46) tr.splice(0, tr.length - 46);
      }
      var cnt = Math.min(4, Math.floor(speed * 1.6 + (Math.random() < 0.5 ? 1 : 0)));
      for (var i = 0; i < cnt; i++) emitSpark(x + rand(-4, 4), y + rand(-4, 4), dx, dy, speed);
    }

    var t = (e.target && e.target.closest) ? e.target.closest(HOVER_SEL) : null;
    if (t && !(t.getClientRects().length)) t = null;
    setHover(t);
    ensure();
  }

  function onDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType !== 'touch') return;
    var now = (root.performance && performance.now) ? performance.now() : Date.now();
    rings.push({ x: e.clientX, y: e.clientY, t0: now });
    if (rings.length > 6) rings.shift();
    if (e.pointerType !== 'touch') {
      var c = cols();
      /* 点击时一簇向外迸射的星屑 */
      for (var i = 0; i < 9; i++) {
        var ang = Math.random() * TAU;
        var sp = rand(0.07, 0.28);
        var max = rand(300, 640);
        parts.push({ x: e.clientX, y: e.clientY, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: max, max: max, size: rand(1.2, 2.6), c: i % 3 === 0 ? c[1] : c[0] });
      }
    }
    ensure();
  }

  function clearPointer() {
    inside = false; px = -999; py = -999;
    tr.length = 0; parts.length = 0; rings.length = 0;
    setHover(null);
    ensure();
  }

  function step(now, dt) {
    while (tr.length && now - tr[0].t > 420) tr.shift();
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      var damp = Math.pow(0.982, dt / 16);
      p.vx *= damp; p.vy *= damp;
      p.vy += 0.00003 * dt; /* 极轻微的下坠，让星屑像漂浮的微光 */
    }
    for (var k = rings.length - 1; k >= 0; k--) {
      if (now - rings[k].t0 > 620) rings.splice(k, 1);
    }
  }

  function renderHover(now) {
    if (!hoverEl) return;
    if (!hoverEl.isConnected) { hoverEl = null; return; }
    if (hoverEl.closest('.wb-backdrop')) { hoverEl = null; return; }
    var r = hoverEl.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return;
    if (r.bottom < -10 || r.top > H + 10 || r.right < -10 || r.left > W + 10) return;
    var light = isLight(), c = cols();
    var cs = root.getComputedStyle(hoverEl);
    var rad = parseFloat(cs.borderTopLeftRadius) || 10;
    rad = Math.min(rad, r.width / 2, r.height / 2);
    var x = r.left, y = r.top, w = r.width, h = r.height;
    var per = Math.max(40, 2 * (w + h) - 8 * rad + TAU * rad);

    /* 内屏跟随指针的柔光 */
    ctx.save();
    roundRect(x, y, w, h, rad);
    ctx.clip();
    var R = Math.max(w, h) * 0.55 + 36;
    var g = ctx.createRadialGradient(px, py, 0, px, py, R);
    g.addColorStop(0, rgb(c[0], light ? 0.11 : 0.13));
    g.addColorStop(1, rgb(c[0], 0));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    /* 底边微光 + 沿轮廓流动的流光彗尾 */
    ctx.save();
    roundRect(x + 0.5, y + 0.5, w - 1, h - 1, rad);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgb(c[0], light ? 0.26 : 0.14);
    ctx.stroke();

    var speed = 1 / 2400; /* 一圈约 2.4 秒 */
    var comets = per > 520 ? 2 : 1;
    var seg = Math.min(per * 0.26, 120);
    for (var k = 0; k < comets; k++) {
      var head = ((now * speed) + k * per / comets) % per;
      ctx.setLineDash([seg, per + 4]);
      ctx.lineDashOffset = -head;
      roundRect(x + 0.5, y + 0.5, w - 1, h - 1, rad);
      ctx.lineWidth = 9; ctx.strokeStyle = rgb(k === 0 ? c[0] : c[1], light ? 0.10 : 0.15); ctx.stroke();
      ctx.lineWidth = 2.4; ctx.strokeStyle = rgb(k === 0 ? c[0] : c[1], light ? 0.55 : 0.8); ctx.stroke();
      ctx.lineWidth = 0.9; ctx.strokeStyle = light ? 'rgba(255,255,255,.38)' : 'rgba(255,255,255,.6)'; ctx.stroke();
    }
    /* 琥珀色光点沿轮廓环流 */
    var dots = per > 420 ? 3 : 2;
    for (var d = 0; d < dots; d++) {
      var hp = ((now * speed * 1.7) + d * per / dots) % per;
      ctx.setLineDash([5, per + 6]);
      ctx.lineDashOffset = -hp;
      roundRect(x + 0.5, y + 0.5, w - 1, h - 1, rad);
      ctx.lineWidth = 7; ctx.strokeStyle = rgb(c[2], light ? 0.14 : 0.18); ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = rgb(c[2], light ? 0.7 : 0.92); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function renderTrail(now) {
    var n = tr.length;
    if (n < 2) return;
    var light = isLight(), c = cols();
    var first = tr[0], last = tr[n - 1];
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var grd = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
    grd.addColorStop(0, rgb(c[1], 0));
    grd.addColorStop(0.35, rgb(c[1], 0.28));
    grd.addColorStop(0.78, rgb(c[0], 0.8));
    grd.addColorStop(1, 'rgba(255,255,255,' + (light ? 0.6 : 0.92) + ')');

    function path() {
      ctx.beginPath();
      ctx.moveTo(tr[0].x, tr[0].y);
      for (var i = 1; i < n - 1; i++) {
        var mx = (tr[i].x + tr[i + 1].x) / 2, my = (tr[i].y + tr[i + 1].y) / 2;
        ctx.quadraticCurveTo(tr[i].x, tr[i].y, mx, my);
      }
      ctx.lineTo(last.x, last.y);
    }
    ctx.strokeStyle = grd;
    path(); ctx.globalAlpha = light ? 0.16 : 0.15; ctx.lineWidth = 18; ctx.stroke();
    path(); ctx.globalAlpha = light ? 0.34 : 0.3; ctx.lineWidth = 7; ctx.stroke();
    path(); ctx.globalAlpha = light ? 0.8 : 0.92; ctx.lineWidth = 1.9; ctx.stroke();
    ctx.restore();
  }

  function renderParts() {
    var light = isLight();
    ctx.save();
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var k = p.life / p.max;
      var a = k * k;
      /* 外圈柔光 */
      ctx.fillStyle = rgb(p.c, a * (light ? 0.10 : 0.16));
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 4.2, 0, TAU); ctx.fill();
      /* 亮核 */
      ctx.fillStyle = rgb(p.c, a * (light ? 0.55 : 0.85));
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.55 + 0.45 * k), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function renderRings(now) {
    if (!rings.length) return;
    var light = isLight(), c = cols();
    ctx.save();
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      var k = (now - r.t0) / 620;
      if (k < 0 || k > 1) continue;
      var e = 1 - Math.pow(1 - k, 3);
      var rad = 8 + 44 * e;
      var a = Math.pow(1 - k, 1.6);
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU);
      ctx.lineWidth = 7; ctx.strokeStyle = rgb(c[0], a * (light ? 0.10 : 0.16)); ctx.stroke();
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU);
      ctx.lineWidth = 1.8; ctx.strokeStyle = rgb(i % 2 ? c[1] : c[0], a * (light ? 0.55 : 0.8)); ctx.stroke();
    }
    ctx.restore();
  }

  function renderHead(now) {
    if (!inside) return;
    var age = now - lastMove;
    if (age > 900) return;
    var a = age > 600 ? Math.max(0, 1 - (age - 600) / 300) : 1;
    if (a <= 0) return;
    var light = isLight(), c = cols();
    var rad = 34 + 5 * Math.sin(now / 280);
    var g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, rgb(c[0], (light ? 0.24 : 0.42) * a));
    g.addColorStop(0.45, rgb(c[1], (light ? 0.09 : 0.18) * a));
    g.addColorStop(1, rgb(c[1], 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (light ? 0.45 : 0.85) * a + ')';
    ctx.beginPath(); ctx.arc(px, py, 2.4, 0, TAU); ctx.fill();
  }

  function frame() {
    raf = 0;
    var now = (root.performance && performance.now) ? performance.now() : Date.now();
    var dt = lastT ? Math.min(48, now - lastT) : 16;
    lastT = now;
    step(now, dt);

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = isLight() ? 'source-over' : 'lighter';
    renderHover(now);
    renderTrail(now);
    renderParts();
    renderRings(now);
    renderHead(now);
    ctx.restore();

    var alive = tr.length > 0 || parts.length > 0 || rings.length > 0 || hoverEl || (inside && now - lastMove < 700);
    if (alive) raf = root.requestAnimationFrame(frame);
    else lastT = 0;
  }

  function ensure() {
    if (!cv) return;
    if (!raf) raf = root.requestAnimationFrame(frame);
  }

  FX.init = function () {
    if (cv) return FX;
    if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return FX;
    cv = document.createElement('canvas');
    cv.className = 'cursor-fx';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    ctx = cv.getContext('2d');
    if (!ctx) { cv = null; return FX; }
    resize();
    root.addEventListener('resize', resize);
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onDown, { passive: true });
    document.documentElement.addEventListener('mouseleave', clearPointer);
    root.addEventListener('blur', clearPointer);
    document.addEventListener('pointercancel', clearPointer, { passive: true });
    return FX;
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
