/* 实验室页面脚本 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, E = NS.engine;

  function init() {
    function $(s) { return document.querySelector(s); }
    if (!$('#canvas') || !window.CM || !NS.Editor) return;

    var api = NS.Editor.create({
      canvas: $('#canvas'),
      palette: $('#palette'),
      side: $('#side'),
      instruments: $('#instruments'),
      status: $('#status'),
      name: $('#exp-name'),
      toolbar: $('#toolbar')
    });
    root.CM.api = api;

    var C = NS.pages.common;
    var labKey = C.query('lab') || C.query('demo');
    var def = labKey ? NS.Labs.get(labKey) : null;
    if (def) {
      setTimeout(function () { NS.Labs.load(api, labKey); }, 40);
    } else if (labKey) {
      U.toast('没有找到实验「' + labKey + '」，已打开空白画布');
      setTimeout(function () { U.toast('从左侧拖出元件开始搭建，或在右侧「30 秒体验」里选一个实验'); }, 1400);
    } else {
      setTimeout(function () { U.toast('从左侧拖出元件开始搭建，或在右侧「30 秒体验」里选一个实验', 3600); }, 500);
    }

    var addType = C.query('add');
    if (addType && E.DEVICES[addType]) {
      var dev = E.DEVICES[addType];
      api.load({ components: [{ type: addType, x: 420, y: 280 }], wires: [] }, { name: dev.name, run: false });
      setTimeout(function () { U.toast('已放置「' + dev.name + '」，继续拖入其他元件并连线'); }, 400);
    }

    var dock = $('#inst-dock'), btn = $('#dock-toggle');
    if (dock && btn) {
      btn.addEventListener('click', function () {
        var collapsed = dock.classList.toggle('collapsed');
        btn.textContent = collapsed ? '展开' : '收起';
      });
    }

    /* 在实验台打开其它实验：右侧 30 秒体验由 editor 处理，这里只同步标题 */
    var nameEl = $('#exp-name');
    if (nameEl) {
      nameEl.addEventListener('change', function () {
        document.title = (nameEl.value || '电路实验室') + ' · CircuitMind';
      });
    }
    document.title = (api.getName() || '电路实验室') + ' · CircuitMind';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
