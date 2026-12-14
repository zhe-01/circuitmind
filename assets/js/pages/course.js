/* 课程中心页面脚本 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, C = NS.pages.common;

  function init() {
    C.initHeader('course');
    var CD = NS.CourseData;
    var cur = C.query('subject') || 'all';
    if (['analog', 'digital', 'all'].indexOf(cur) < 0) cur = 'all';
    var seg = document.getElementById('course-seg');
    var grid = document.getElementById('lesson-grid');
    var progText = document.getElementById('course-prog-text');
    var progBar = document.getElementById('course-prog-bar');

    var ord = {};
    CD.lessons.forEach(function (l) {
      ord[l.subject] = (ord[l.subject] || 0) + 1;
      l._ordinal = ord[l.subject];
    });

    function expCount(l) {
      if (!l.experiment) return 0;
      return Array.isArray(l.experiment) ? l.experiment.length : 1;
    }

    function render() {
      U.qsa('button', seg).forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-subject') === cur);
      });
      var list = cur === 'all' ? CD.lessons : CD.list(cur);
      var pr = NS.store.progress();
      var done = 0;
      list.forEach(function (l) { if (pr.lessons[l.id] && pr.lessons[l.id].done) done++; });
      if (progText) progText.textContent = '已完成 ' + done + ' / ' + list.length + ' 节';
      if (progBar) progBar.style.width = (list.length ? (done / list.length * 100) : 0) + '%';

      grid.innerHTML = list.map(function (l) {
        var isDone = !!(pr.lessons[l.id] && pr.lessons[l.id].done);
        var isDig = l.subject === 'digital';
        var n = ord[l.subject] || 1;
        /* 重新按当前分科顺序编号 */
        var idx = CD.list(l.subject).indexOf(l) + 1;
        var quiz = pr.quiz[l.id];
        return '<a class="lesson-card ' + (isDig ? 'digital' : 'analog') + '" href="lesson.html?id=' + l.id + '">' +
          '<div class="lc-top"><span class="lc-num">' + (isDig ? '数电' : '模电') + ' 第 ' + String(idx).padStart(2, '0') + ' 课</span><span class="lc-id">' + l.id + '</span></div>' +
          '<h3>' + U.escapeHtml(l.title) + '</h3>' +
          '<p>' + U.escapeHtml(l.summary || '') + '</p>' +
          '<div class="lc-meta"><span>⏱ ' + (l.minutes || 15) + ' 分钟</span>' +
          (expCount(l) ? '<span class="lc-check">⚗ ' + expCount(l) + ' 个实验</span>' : '') +
          (quiz ? '<span>测验 ' + quiz.score + '/' + quiz.total + '</span>' : '') +
          '</div>' +
          (isDone ? '<span class="lc-status done">✓ 已完成</span>' : '') +
          '</a>';
      }).join('') || '<div class="part-empty">没有课程。</div>';
    }

    seg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-subject]') : null;
      if (!b) return;
      cur = b.getAttribute('data-subject');
      try {
        var url = new URL(root.location.href);
        if (cur === 'all') url.searchParams.delete('subject'); else url.searchParams.set('subject', cur);
        root.history.replaceState(null, '', url.toString());
      } catch (e2) { /* file:// 下可能不支持，忽略 */ }
      render();
    });

    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
