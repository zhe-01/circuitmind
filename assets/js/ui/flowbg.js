/* 交互式流动背景（全站）：
 *  - 粒子网络缓慢漂移，鼠标/手指划过时被涡流带动，形成随指针流动的连线与光带
 *  - 没有鼠标活动（或移动端空闲）时，指针自动沿平滑轨道巡游，保持画面流动
 *  - 尊重 prefers-reduced-motion：只绘制一帧静态画面
 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var FB = (NS.flowbg = {});
  var cv = null, ctx = null, W = 0, H = 0, DPR = 1;
  var parts = [], trail = [], ptr = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: 0, px: -9999, py: -9999 };
  var raf = 0, running = false, last = 0, time = 0, reduce = false, bound = false;

  function rndSeed(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function isLight() { return document.body.classList.contains('theme-light'); }

  function targetCount() {
    var n = Math.round((W * H) / 17000);
    return Math.max(22, Math.min(86, n));
  }

  function makeParticles(seed) {
    var rnd = rndSeed(seed || 20241207);
    var n = targetCount(), arr = [];
    for (var i = 0; i < n; i++) {
      var ang = rnd() * Math.PI * 2;
      var sp = 8 + rnd() * 20;
      arr.push({
        x: rnd() * W, y: rnd() * H,
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        bvx: Math.cos(ang) * sp, bvy: Math.sin(ang) * sp,
        r: 1.1 + rnd() * 1.7,
        hue: rnd() < 0.28 ? 1 : 0,
        ph: rnd() * Math.PI * 2
      });
    }
    return arr;
  }

  function resize() {
    if (!cv) return;
    W = root.innerWidth || document.documentElement.clientWidth || 1200;
    H = root.innerHeight || document.documentElement.clientHeight || 800;
    DPR = Math.min(root.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var want = targetCount();
    if (!parts.length || Math.abs(parts.length - want) > 6) {
      parts = makeParticles(Math.floor(W * 31 + H * 17));
    } else {
      parts.forEach(function (p) {
        p.x = Math.min(W - 1, Math.max(1, p.x));
        p.y = Math.min(H - 1, Math.max(1, p.y));
      });
    }
    if (reduce && !running) drawFrame(0, true);
  }

  function onPointer(e) {
    if (e.touches && e.touches.length) {
      ptr.tx = e.touches[0].clientX; ptr.ty = e.touches[0].clientY;
    } else if (typeof e.clientX === 'number') {
      ptr.tx = e.clientX; ptr.ty = e.clientY;
    }
    ptr.active = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
  }
  function onLeave() { ptr.active = 0; }

  function bind() {
    if (bound) return;
    bound = true;
    root.addEventListener('pointermove', onPointer, { passive: true });
    root.addEventListener('pointerdown', onPointer, { passive: true });
    root.addEventListener('touchmove', onPointer, { passive: true });
    root.addEventListener('mouseleave', onLeave);
    root.addEventListener('blur', onLeave);
    root.addEventListener('resize', function () {
      if (raf) root.cancelAnimationFrame(raf);
      resize();
      if (running) raf = root.requestAnimationFrame(frame);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && running && !raf) { last = 0; raf = root.requestAnimationFrame(frame); }
    });
  }

  function frame(now) {
    if (!running) return;
    raf = root.requestAnimationFrame(frame);
    if (document.hidden) { raf = 0; return; }
    if (!last) last = now;
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += dt;
    drawFrame(dt, false, now);
  }

  function mix(a, b, t) { return a + (b - a) * t; }

  function drawFrame(dt, still, now) {
    if (!ctx) return;
    var light = isLight();
    var t = still ? 6.2 : time;
    ctx.clearRect(0, 0, W, H);

    /* 柔和光晕：随指针轻微视差移动 */
    var pxn = ptr.x > -1000 ? (ptr.x / W) : 0.5;
    var pyn = ptr.y > -1000 ? (ptr.y / H) : 0.5;
    var halo = function (cx, cy, r, rgb, a) {
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    var R1 = Math.max(W, H) * 0.42;
    if (light) {
      halo(W * (0.72 + (pxn - 0.5) * 0.06), H * (0.22 + (pyn - 0.5) * 0.05), R1, '53,180,230', 0.10);
      halo(W * (0.16 + (pxn - 0.5) * 0.04), H * (0.72 + (pyn - 0.5) * 0.05), R1 * 0.9, '130,110,240', 0.08);
    } else {
      halo(W * (0.72 + (pxn - 0.5) * 0.08) + Math.sin(t * 0.11) * 30, H * (0.24 + (pyn - 0.5) * 0.06) + Math.cos(t * 0.09) * 24, R1, '53,180,230', 0.11);
      halo(W * (0.14 + (pxn - 0.5) * 0.05), H * (0.74 + (pyn - 0.5) * 0.06) + Math.sin(t * 0.08) * 26, R1 * 0.9, '130,110,240', 0.10);
    }

    /* 指针：活动时跟随鼠标，空闲时自动巡游 */
    var idle = !ptr.active || (Date.now() - ptr.active > 2600);
    if (still) {
      ptr.x = W * 0.62; ptr.y = H * 0.38;
    } else {
      if (idle || ptr.tx < 0) {
        ptr.tx = W * (0.5 + 0.34 * Math.sin(t * 0.24) + 0.07 * Math.sin(t * 0.57 + 0.6));
        ptr.ty = H * (0.47 + 0.28 * Math.sin(t * 0.36 + 1.3) + 0.06 * Math.cos(t * 0.71));
      }
      if (ptr.x < -1000) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
      var ease = Math.min(1, dt * (idle ? 3.2 : 9));
      ptr.x += (ptr.tx - ptr.x) * ease;
      ptr.y += (ptr.ty - ptr.y) * ease;
    }
    var pvx = dt > 0 ? (ptr.x - ptr.px) / dt : 0, pvy = dt > 0 ? (ptr.y - ptr.py) / dt : 0;
    ptr.px = ptr.x; ptr.py = ptr.y;

    /* 光带轨迹 */
    if (!still && dt > 0) {
      var moved = Math.hypot(ptr.x - (trail.length ? trail[trail.length - 1].x : ptr.x), ptr.y - (trail.length ? trail[trail.length - 1].y : ptr.y));
      if (trail.length === 0 || moved > 3) trail.push({ x: ptr.x, y: ptr.y, t: t });
      while (trail.length && t - trail[0].t > 0.85) trail.shift();
      if (trail.length > 26) trail.shift();
    }

    /* 粒子：漂移 + 指针涡流 */
    var PR = W < 600 ? 130 : 190;
    var i, j, p, k;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (!still) {
        /* 缓慢游移的流场 */
        var fx = Math.sin(p.y * 0.0045 + t * 0.22 + p.ph) * 0.55;
        var fy = Math.cos(p.x * 0.004 + t * 0.19 + p.ph) * 0.55;
        /* 回到基准速度 */
        p.vx += (p.bvx - p.vx) * Math.min(1, dt * 0.5) + fx * dt * 7;
        p.vy += (p.bvy - p.vy) * Math.min(1, dt * 0.5) + fy * dt * 7;
        /* 指针涡流 */
        var dx = p.x - ptr.x, dy = p.y - ptr.y;
        var d2 = dx * dx + dy * dy;
        if (d2 < PR * PR) {
          var d = Math.sqrt(d2) + 0.01;
          var f = 1 - d / PR;
          f = f * f;
          var nx = dx / d, ny = dy / d;
          /* 切向（绕指针旋转）+ 轻微外推 + 被指针速度带动 */
          p.vx += (-ny * 46 - nx * 8 + pvx * 0.18) * f * dt;
          p.vy += (nx * 46 - ny * 8 + pvy * 0.18) * f * dt;
        }
        var spd = Math.hypot(p.vx, p.vy);
        if (spd > 90) { p.vx *= 90 / spd; p.vy *= 90 / spd; }
        else if (spd < 5) { p.vx *= 1.04; p.vy *= 1.04; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
        if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;
      }
    }

    /* 连线：按透明度分桶批量描边，控制绘制调用次数 */
    var LINK = W < 600 ? 118 : 175;
    var link2 = LINK * LINK;
    var buckets = [[], [], [], []];
    for (i = 0; i < parts.length; i++) {
      var a = parts[i];
      for (j = i + 1; j < parts.length; j++) {
        var b = parts[j];
        var ddx = a.x - b.x, ddy = a.y - b.y;
        if (Math.abs(ddx) > LINK || Math.abs(ddy) > LINK) continue;
        var dd = ddx * ddx + ddy * ddy;
        if (dd > link2) continue;
        var ratio = 1 - Math.sqrt(dd) / LINK;
        var near = 0;
        if (!still && ptr.x > -1000) {
          var mp = Math.min(Math.hypot(a.x - ptr.x, a.y - ptr.y), Math.hypot(b.x - ptr.x, b.y - ptr.y));
          if (mp < 240) near = 1 - mp / 240;
        }
        k = Math.min(3, Math.floor(ratio * 3 + near * 1.6));
        buckets[k].push(a.x, a.y, b.x, b.y);
      }
    }
    var lineCol = light ? '40,90,160' : '120,180,255';
    var glowCol = light ? '20,130,180' : '90,215,255';
    for (k = 0; k < 4; k++) {
      var arr = buckets[k];
      if (!arr.length) continue;
      ctx.beginPath();
      for (i = 0; i < arr.length; i += 4) {
        ctx.moveTo(arr[i], arr[i + 1]);
        ctx.lineTo(arr[i + 2], arr[i + 3]);
      }
      var al = (light ? 0.10 : 0.07) + k * (light ? 0.075 : 0.085);
      ctx.strokeStyle = 'rgba(' + (k === 3 ? glowCol : lineCol) + ',' + al.toFixed(3) + ')';
      ctx.lineWidth = k === 3 ? 1.25 : 0.9;
      ctx.stroke();
    }

    /* 指针与粒子之间的连线（高亮） */
    if (!still && ptr.x > -1000) {
      ctx.beginPath();
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        var pd = Math.hypot(p.x - ptr.x, p.y - ptr.y);
        if (pd > 215) continue;
        ctx.moveTo(ptr.x, ptr.y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = light ? 'rgba(20,130,180,0.22)' : 'rgba(110,220,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    /* 光带轨迹 */
    if (trail.length > 1) {
      for (i = 1; i < trail.length; i++) {
        var a1 = trail[i - 1], a2 = trail[i];
        var age = (t - a2.t) / 0.85;
        if (age >= 1) continue;
        var kk = i / trail.length;
        var alpha = (1 - age) * kk * 0.75;
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.strokeStyle = light
          ? 'rgba(40,' + Math.round(150 - kk * 40) + ',220,' + alpha.toFixed(3) + ')'
          : 'rgba(' + Math.round(120 + kk * 40) + ',' + Math.round(220 - kk * 40) + ',255,' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 0.8 + kk * 2.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    /* 粒子点 */
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      var glow = 0;
      if (!still && ptr.x > -1000) {
        var q = Math.hypot(p.x - ptr.x, p.y - ptr.y);
        if (q < 190) glow = 1 - q / 190;
      }
      var rr = p.r + glow * 1.4;
      if (light) {
        ctx.fillStyle = p.hue ? 'rgba(110,90,220,' + (0.42 + glow * 0.4).toFixed(3) + ')' : 'rgba(20,120,170,' + (0.45 + glow * 0.4).toFixed(3) + ')';
      } else {
        ctx.fillStyle = p.hue ? 'rgba(170,150,255,' + (0.5 + glow * 0.45).toFixed(3) + ')' : 'rgba(120,220,255,' + (0.5 + glow * 0.45).toFixed(3) + ')';
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
      ctx.fill();
      if (glow > 0.35) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr * 3.4, 0, Math.PI * 2);
        ctx.fillStyle = light ? 'rgba(50,160,220,0.08)' : 'rgba(120,220,255,0.10)';
        ctx.fill();
      }
    }

    /* 指针光点 */
    if (!still && ptr.x > -1000) {
      var gr = ctx.createRadialGradient(ptr.x, ptr.y, 0, ptr.x, ptr.y, 46);
      gr.addColorStop(0, light ? 'rgba(30,150,210,0.30)' : 'rgba(120,225,255,0.38)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(ptr.x, ptr.y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = light ? 'rgba(20,120,180,0.9)' : 'rgba(200,245,255,0.92)';
      ctx.beginPath();
      ctx.arc(ptr.x, ptr.y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  FB.init = function () {
    if (running) return;
    if (typeof document === 'undefined') return;
    var el = document.getElementById('flowbg');
    if (!el) {
      el = document.createElement('canvas');
      el.id = 'flowbg';
      el.className = 'flow-bg';
      el.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(el, document.body.firstChild);
    } else if (el.tagName !== 'CANVAS') {
      var c = document.createElement('canvas');
      c.id = 'flowbg'; c.className = 'flow-bg'; c.setAttribute('aria-hidden', 'true');
      el.parentNode.replaceChild(c, el);
      el = c;
    }
    if (!el.getContext) return;
    cv = el;
    ctx = cv.getContext('2d');
    reduce = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    bind();
    resize();
    if (reduce) { drawFrame(0, true); return; }
    running = true;
    last = 0;
    ptr.x = -9999; ptr.y = -9999; ptr.tx = -9999; ptr.ty = -9999;
    raf = root.requestAnimationFrame(frame);
  };
  FB.stop = function () {
    running = false;
    if (raf) { root.cancelAnimationFrame(raf); raf = 0; }
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
