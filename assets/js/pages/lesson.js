/* 课程详情页：内容渲染 + 内嵌电路实验 + 测验 + 进度 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, PG = NS.pages, C = PG.common;

  function esc(s) { return U.escapeHtml(s == null ? '' : s); }

  function init() {
    C.initHeader('course');
    var CD = NS.CourseData;
    var id = C.query('id');
    var rootEl = document.getElementById('lesson-root');
    var crumb = document.getElementById('crumb-title');
    var les = id ? CD.get(id) : null;
    if (!rootEl) return;

    if (!les) {
      if (crumb) crumb.textContent = '未找到课程';
      rootEl.innerHTML = '<div class="card"><h3>没有找到这节课</h3><p>请确认课程编号（例如 <code>lesson.html?id=a1</code>），或者返回 <a href="course.html">课程中心</a> 选择一节课。</p></div>';
      return;
    }

    document.title = les.title + ' · CircuitMind';
    if (crumb) crumb.textContent = les.title;

    var isDig = les.subject === 'digital';
    var subjName = isDig ? '数字电子技术' : '模拟电子技术';
    var ordinal = CD.list(les.subject).indexOf(les) + 1;
    var expKeys = [];
    if (les.experiment) expKeys = Array.isArray(les.experiment) ? les.experiment.slice() : [les.experiment];
    expKeys = expKeys.filter(function (k) { return NS.Labs.get(k); });

    var h = '<div class="lesson-layout">';

    /* ---------- 目录 ---------- */
    h += '<aside class="lesson-toc"><h4>本节目录</h4><ul class="toc-list">';
    (les.sections || []).forEach(function (s, i) {
      h += '<li><a href="#sec-' + (i + 1) + '">' + esc(s.h) + '</a></li>';
    });
    if (expKeys.length) h += '<li><a href="#sec-lab">交互实验</a></li>';
    if (les.pitfalls && les.pitfalls.length) h += '<li><a href="#sec-pit">常见误区</a></li>';
    if (les.example) h += '<li><a href="#sec-ex">例题解析</a></li>';
    if (les.quiz && les.quiz.length) h += '<li><a href="#sec-quiz">随堂测验</a></li>';
    h += '</ul><div class="toc-actions">' +
      '<button class="btn small primary done-btn" type="button">标记为已学</button>' +
      (expKeys.length ? '<a class="btn small ghost" href="lab.html?lab=' + expKeys[0] + '">在实验台打开本课实验</a>' : '<a class="btn small ghost" href="lab.html">去实验室自由搭建</a>') +
      '<a class="btn small ghost" href="course.html">返回课程中心</a>' +
      '</div></aside>';

    /* ---------- 正文 ---------- */
    h += '<article class="lesson-article">';
    h += '<div class="lesson-hero' + (isDig ? ' digital' : '') + '">' +
      '<div class="lh-meta"><span class="badge">' + subjName + ' · 第 ' + String(ordinal).padStart(2, '0') + ' 课</span>' +
      '<span>⏱ ' + (les.minutes || 15) + ' 分钟</span>' +
      (expKeys.length ? '<span>⚗ ' + expKeys.length + ' 个交互实验</span>' : '') +
      '<span>编号 ' + les.id + '</span></div>' +
      '<h1>' + esc(les.title) + '</h1>' +
      '<p class="lead">' + esc(les.summary || '') + '</p></div>';

    if (les.objectives && les.objectives.length) {
      h += '<div class="objectives"><h3>学习目标</h3><ul>' + les.objectives.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ul></div>';
    }
    if (les.intro) h += '<section class="lesson-section"><p>' + esc(les.intro) + '</p></section>';

    (les.sections || []).forEach(function (s, i) {
      h += '<section class="lesson-section" id="sec-' + (i + 1) + '"><h2>' + esc(s.h) + '</h2>';
      var ps = Array.isArray(s.p) ? s.p : (s.p ? [s.p] : []);
      ps.forEach(function (p) { h += '<p>' + esc(p) + '</p>'; });
      if (s.formula) h += '<div class="formula" style="white-space:pre-wrap">' + esc(s.formula) + '</div>';
      if (s.table && s.table.head && s.table.rows) {
        h += '<table class="lesson-table"><thead><tr>' + s.table.head.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          s.table.rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
      }
      if (s.note) h += '<div class="note">' + esc(s.note) + '</div>';
      h += '</section>';
    });

    /* ---------- 交互实验 ---------- */
    if (expKeys.length) {
      h += '<section class="lesson-section" id="sec-lab"><h2>交互实验</h2>';
      expKeys.forEach(function (key) {
        var d = NS.Labs.get(key);
        h += '<div class="exp-embed" data-lab="' + key + '">' +
          '<div class="ee-head"><b>⚗ ' + esc(d.title) + '</b>' +
          '<div class="ee-actions">' +
          '<button class="btn tiny" type="button" data-ee="run">▶ 重新运行</button>' +
          '<button class="btn tiny ghost" type="button" data-ee="fit">适应视图</button>' +
          '<a class="btn tiny ghost" href="lab.html?lab=' + key + '">在实验台打开 ↗</a>' +
          '</div></div>' +
          '<div class="ee-canvas"><svg class="canvas-svg" xmlns="http://www.w3.org/2000/svg" aria-label="交互实验"><g id="viewport"><g id="layer"></g></g></svg></div>' +
          '<div class="ee-toolbar" style="display:none"></div>' +
          '<div style="padding:12px 14px 16px;">' +
          '<div class="ee-status" style="font-size:12px;color:var(--muted);margin-bottom:8px">正在载入实验并仿真…</div>' +
          '<b style="font-size:13px">实验步骤</b>' +
          '<ol class="exp-steps">' + (d.steps || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
          '<b style="display:block;margin-top:10px;font-size:13px">自动检查单</b>' +
          '<ul class="exp-checks"></ul>' +
          '<div class="note" style="margin-top:10px">' + esc(d.goal || '') + '</div>' +
          '</div></div>';
      });
      h += '<p style="font-size:13px;color:var(--muted)">提示：在实验画布上点击元件可选中，按 <b>R</b> 旋转、<b>F</b> 翻转、<b>Delete</b> 删除；点击引脚即可连线。修改后按「重新运行」。</p>';
      h += '</section>';
    }

    /* ---------- 常见误区 ---------- */
    if (les.pitfalls && les.pitfalls.length) {
      h += '<section class="lesson-section" id="sec-pit"><h2>常见误区</h2><div class="pitfalls">' +
        les.pitfalls.map(function (p) { return '<div class="pitfall"><b>✗ </b>' + esc(p) + '</div>'; }).join('') + '</div></section>';
    }

    /* ---------- 例题 ---------- */
    if (les.example) {
      h += '<section class="lesson-section" id="sec-ex"><h2>例题解析</h2><div class="example"><h4>题目</h4>' +
        '<div class="ex-q">' + esc(les.example.q) + '</div>' +
        '<button class="btn tiny ghost" type="button" id="ex-toggle">显示解答</button>' +
        '<div class="ex-a" style="display:none;margin-top:10px">' + esc(les.example.a) + '</div></div></section>';
    }

    /* ---------- 测验 ---------- */
    if (les.quiz && les.quiz.length) {
      h += '<section class="lesson-section" id="sec-quiz"><h2>随堂测验</h2><div class="quiz-box">';
      les.quiz.forEach(function (q, qi) {
        h += '<div class="quiz-q" data-q="' + qi + '"><div class="qq-title">' + (qi + 1) + '. ' + esc(q.q) + '</div>';
        (q.options || []).forEach(function (o, oi) {
          h += '<button class="quiz-opt" type="button" data-o="' + oi + '">' + String.fromCharCode(65 + oi) + '. ' + esc(o) + '</button>';
        });
        h += '<div class="quiz-explain"><b>解析：</b>' + esc(q.explain || '') + '</div></div>';
      });
      h += '<div class="quiz-result" id="quiz-result">已答 0 / ' + les.quiz.length + ' 题</div></div></section>';
    }

    /* ---------- 完成情况 + 上下节 ---------- */
    h += '<div class="done-row"><button class="btn primary done-btn" type="button">标记为已学</button>' +
      '<span style="font-size:12.5px;color:var(--muted)">学习进度自动保存在本机浏览器</span></div>';

    var idx = CD.indexOf(les.id);
    var prev = CD.lessons[idx - 1], next = CD.lessons[idx + 1];
    if (prev || next) {
      h += '<div class="lesson-nav">' +
        (prev ? '<a href="lesson.html?id=' + prev.id + '"><small>← 上一课</small>' + esc(prev.title) + '</a>' : '') +
        (next ? '<a class="next" href="lesson.html?id=' + next.id + '"><small>下一课 →</small>' + esc(next.title) + '</a>' : '') +
        '</div>';
    }

    h += '</article></div>';
    rootEl.innerHTML = h;

    /* ---------- 完成按钮 ---------- */
    function isDone() {
      var pr = NS.store.progress();
      return !!(pr.lessons[les.id] && pr.lessons[les.id].done);
    }
    function syncDone() {
      var d = isDone();
      U.qsa('.done-btn', rootEl).forEach(function (b) {
        b.classList.toggle('done', d);
        b.textContent = d ? '✓ 已学完（点击取消）' : '标记为已学';
      });
    }
    U.qsa('.done-btn', rootEl).forEach(function (b) {
      b.addEventListener('click', function () {
        var d = !isDone();
        try { NS.store.markLesson(les.id, { done: d, last: Date.now() }); } catch (e) { /* ignore */ }
        syncDone();
        U.toast(d ? '已标记为学完，可以继续下一课了' : '已取消完成标记');
      });
    });
    syncDone();

    /* 若之前已做完测验，回显最好成绩 */
    try {
      var pr0 = NS.store.progress();
      var qz = pr0.quiz[les.id];
      if (qz && les.quiz && les.quiz.length) {
        var qr = document.getElementById('quiz-result');
        if (qr) qr.textContent = '历史最好成绩：' + qz.score + ' / ' + qz.total + '（可以重新做一遍）';
      }
    } catch (e3) { /* ignore */ }

    /* ---------- 例题解答切换 ---------- */
    var exBtn = document.getElementById('ex-toggle');
    if (exBtn) {
      exBtn.addEventListener('click', function () {
        var a = rootEl.querySelector('.ex-a');
        if (!a) return;
        var show = a.style.display === 'none';
        a.style.display = show ? 'block' : 'none';
        exBtn.textContent = show ? '收起解答' : '显示解答';
      });
    }

    /* ---------- 测验交互 ---------- */
    if (les.quiz && les.quiz.length) {
      var quizState = { ans: les.quiz.map(function () { return null; }), correct: 0, saved: false };
      var qrEl = document.getElementById('quiz-result');
      function answeredCount() { return quizState.ans.filter(function (a) { return a != null; }).length; }
      function updateResult() {
        if (!qrEl) return;
        var n = answeredCount();
        if (n < les.quiz.length) qrEl.textContent = '已答 ' + n + ' / ' + les.quiz.length + ' 题，答对 ' + quizState.correct + ' 题';
        else {
          qrEl.textContent = '完成！共 ' + les.quiz.length + ' 题，答对 ' + quizState.correct + ' 题，正确率 ' + Math.round(quizState.correct / les.quiz.length * 100) + '%';
          if (!quizState.saved) {
            quizState.saved = true;
            try { NS.store.saveQuiz(les.id, quizState.correct, les.quiz.length); } catch (e) { /* ignore */ }
          }
        }
      }
      U.qsa('.quiz-q', rootEl).forEach(function (qEl) {
        var qi = +qEl.getAttribute('data-q');
        U.qsa('.quiz-opt', qEl).forEach(function (btn) {
          btn.addEventListener('click', function () {
            if (quizState.ans[qi] != null) return;
            var oi = +btn.getAttribute('data-o');
            var q = les.quiz[qi];
            var ok = oi === q.a;
            quizState.ans[qi] = oi;
            if (ok) quizState.correct++;
            U.qsa('.quiz-opt', qEl).forEach(function (b) {
              b.disabled = true;
              var bi = +b.getAttribute('data-o');
              if (bi === q.a) b.classList.add('correct');
              else if (bi === oi) b.classList.add('wrong');
            });
            var ex = qEl.querySelector('.quiz-explain');
            if (ex) ex.classList.add('show');
            updateResult();
            if (!ok) {
              try { NS.store.addWrong(les.id, { q: q.q }); } catch (e) { /* ignore */ }
            }
          });
        });
      });
    }

    /* ---------- 目录高亮 ---------- */
    var links = U.qsa('.toc-list a', rootEl);
    if (links.length) {
      var active = null;
      function spy() {
        var cur = links[0];
        for (var i = 0; i < links.length; i++) {
          var href = links[i].getAttribute('href') || '';
          var t = document.getElementById(href.slice(1));
          if (t && t.getBoundingClientRect().top <= 130) cur = links[i];
        }
        if (cur !== active) {
          active = cur;
          links.forEach(function (a) { a.classList.toggle('active', a === cur); });
        }
      }
      root.addEventListener('scroll', U.debounce(spy, 60));
      spy();
    }

    /* ---------- 内嵌实验 ---------- */
    function initEmbeds() {
      U.qsa('.exp-embed', rootEl).forEach(function (box) {
        var key = box.getAttribute('data-lab');
        var d = NS.Labs.get(key);
        if (!d) return;
        var canvas = box.querySelector('.ee-canvas');
        var hiddenToolbar = box.querySelector('.ee-toolbar');
        var statusEl = box.querySelector('.ee-status');
        var checkList = box.querySelector('.exp-checks');
        function onSim(ctx) {
          var results = [];
          try { results = NS.Labs.runChecks(key, ctx); } catch (e) { results = [{ label: '检查执行失败：' + e.message, ok: false, detail: '' }]; }
          var passed = 0;
          results.forEach(function (r) { if (r.ok) passed++; });
          if (checkList) {
            checkList.innerHTML = results.map(function (r) {
              return '<li class="' + (r.ok ? 'ok-line' : 'err') + '"><span class="k">' + (r.ok ? '✓' : '✗') + '</span>' + esc(r.label) +
                (r.detail ? '<div style="margin-top:2px;font-size:12.5px;color:var(--muted)">' + esc(r.detail) + '</div>' : '') + '</li>';
            }).join('');
          }
          if (statusEl) {
            if (passed === results.length) {
              statusEl.textContent = '✓ 仿真完成，全部 ' + results.length + ' 项自动检查通过';
              statusEl.style.color = 'var(--green)';
              try { NS.store.markLab(key, { score: passed }); } catch (e) { /* ignore */ }
            } else {
              statusEl.textContent = '仿真完成：' + passed + ' / ' + results.length + ' 项检查通过（可打开实验台查看波形与修改电路）';
              statusEl.style.color = 'var(--amber)';
            }
          }
        }
        var ed = NS.Editor.create({ canvas: canvas, toolbar: hiddenToolbar, onSim: onSim });
        if (!ed) return;
        var runBtn = box.querySelector('[data-ee="run"]');
        if (runBtn) runBtn.addEventListener('click', function () { ed.run(); });
        var fitBtn = box.querySelector('[data-ee="fit"]');
        if (fitBtn) fitBtn.addEventListener('click', function () { ed.fitView(); });
        ed.load(d.schematic, { name: d.title });
      });
    }

    /* 等待布局完成后再加载实验 */
    setTimeout(initEmbeds, 30);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
