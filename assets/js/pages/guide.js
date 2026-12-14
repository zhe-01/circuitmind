/* 新手指南：目录高亮 + 清除本机数据 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, C = NS.pages.common;

  function init() {
    C.initHeader('guide');

    /* 目录滚动高亮 */
    var links = U.qsa('#guide-toc a');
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

    /* 清除本机学习数据 */
    var btn = document.getElementById('btn-clear-data');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!root.confirm('确定要清空本机保存的全部电路、课程进度和测验记录吗？此操作不可恢复。')) return;
        try {
          NS.store.clearProgress();
          NS.store.list().forEach(function (p) { NS.store.remove(p.id); });
          U.toast('已清除本机学习数据');
        } catch (e) {
          U.toast('清除失败：' + e.message);
        }
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
