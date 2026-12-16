/* 实验室页面脚本 */
(function (root) {
  'use strict';
  var NS = root.CM, U = NS.util, E = NS.engine;

  function init() {
    function $(s) { return document.querySelector(s); }
    if (!$('#canvas') || !NS.Editor) return;
    if (NS.cursorfx && NS.cursorfx.init) {
      try { NS.cursorfx.init(); } catch (e) { console.error('[cursorfx]', e); }
    }

    var paletteEl = $('#palette'), sideEl = $('#side'), backdrop = $('#wb-backdrop');
    var dock = $('#inst-dock');
    function isMobile() { return root.matchMedia && root.matchMedia('(max-width: 860px)').matches; }
    function closeDrawers() {
      if (paletteEl) paletteEl.classList.remove('open');
      if (sideEl) sideEl.classList.remove('open');
      document.body.classList.remove('drawer-open');
      if (backdrop) backdrop.classList.remove('show');
    }
    function openDrawer(which) {
      closeDrawers();
      if (!which) return;
      which.classList.add('open');
      document.body.classList.add('drawer-open');
      if (backdrop) backdrop.classList.add('show');
      if (which === paletteEl) {
        var f = paletteEl.querySelector('#pal-filter');
        if (f && !isMobile()) f.focus();
      }
    }
    function setDock(collapsed) {
      if (!dock) return;
      dock.classList.toggle('collapsed', collapsed);
      var t1 = $('#dock-toggle');
      if (t1) t1.textContent = collapsed ? '展开' : '收起';
      var b2 = $('#dock-btn');
      if (b2) b2.innerHTML = collapsed ? '⌄ 仪器工作台' : '⌃ 仪器工作台';
      if (!collapsed) {
        var body = $('#instruments');
        if (body && window.CM && NS.instruments && NS.instruments.render) NS.instruments.render();
      }
    }

    var api = NS.Editor.create({
      canvas: $('#canvas'),
      palette: paletteEl,
      side: sideEl,
      instruments: $('#instruments'),
      status: $('#status'),
      name: $('#exp-name'),
      toolbar: $('#toolbar'),
      onSim: function (ctx, ed) {
        var chip = $('#task-chip-text');
        if (chip) chip.textContent = ed.getName();
        document.title = (ed.getName() || '电池实验室') + ' · 流光电路';
      }
    });
    root.CM.api = api;

    if (isMobile() && dock) setDock(true);

    var C = NS.pages.common;
    var labKey = C.query('lab') || C.query('demo');
    var def = labKey ? NS.Labs.get(labKey) : null;
    if (def) {
      setTimeout(function () { NS.Labs.load(api, labKey); }, 40);
    } else if (labKey) {
      U.toast('没有找到实验「' + labKey + '」，已打开空白画布');
      setTimeout(function () { U.toast('从左侧拖出元件开始搭建，或在右侧「30 秒体验」里选一个实验'); }, 1400);
    } else {
      setTimeout(function () { U.toast('从元件库拖出元件开始搭建，或点左上角「实验任务」在「项目」里选一个 Demo', 3600); }, 500);
    }

    var addType = C.query('add');
    if (addType && E.DEVICES[addType]) {
      var dev = E.DEVICES[addType];
      api.load({ components: [{ type: addType, x: 420, y: 280 }], wires: [] }, { name: dev.name, run: false });
      var ct0 = $('#task-chip-text'); if (ct0) ct0.textContent = dev.name;
      setTimeout(function () { U.toast('已放置「' + dev.name + '」，继续拖入其他元件并连线'); }, 400);
    }

    /* 仪器工作台折叠 */
    var btn = $('#dock-toggle');
    if (dock) {
      if (btn) btn.addEventListener('click', function () { setDock(!dock.classList.contains('collapsed')); });
      var dockBtn = $('#dock-btn');
      if (dockBtn) dockBtn.addEventListener('click', function () {
        setDock(!dock.classList.contains('collapsed'));
        if (root.scrollTo && isMobile()) { /* 保持画布位置 */ }
      });
    }

    /* 快照（导出 PNG） */
    var snapBtn = $('#snap-btn');
    if (snapBtn) snapBtn.addEventListener('click', function () { api.act('export-png'); });

    /* 缩放控件 */
    var zc = $('#zoom-ctl');
    if (zc) {
      zc.addEventListener('click', function (e) {
        var b = e.target.closest('[data-zoom]'); if (!b) return;
        var k = b.getAttribute('data-zoom');
        if (k === 'in') api.zoomBy(1.2);
        else if (k === 'out') api.zoomBy(1 / 1.2);
        else api.fitView();
      });
    }

    /* 移动端抽屉 */
    var pbtn = $('#btn-palette-m'), sbtn = $('#btn-side-m'), mbtn = $('#btn-menu-m');
    if (pbtn) pbtn.addEventListener('click', function () { openDrawer(paletteEl); });
    if (sbtn) sbtn.addEventListener('click', function () { api.setSideTab('ai'); openDrawer(sideEl); });
    if (mbtn) mbtn.addEventListener('click', function () { api.setSideTab('project'); openDrawer(sideEl); });
    if (backdrop) backdrop.addEventListener('click', closeDrawers);
    if (paletteEl) {
      paletteEl.addEventListener('click', function (e) {
        if (e.target.closest('.pal-close')) { closeDrawers(); return; }
        if (e.target.closest('.pal-item') && isMobile()) setTimeout(closeDrawers, 80);
      });
    }
    if (sideEl) {
      sideEl.addEventListener('click', function (e) {
        if (e.target.closest('.side-close')) closeDrawers();
      });
    }
    var toolbar = $('#toolbar');
    if (toolbar) {
      toolbar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-act="ai"]');
        if (b && isMobile()) openDrawer(sideEl);
      });
    }
    var chip = $('#task-chip');
    if (chip) chip.addEventListener('click', function () {
      api.setSideTab('props');
      if (isMobile()) openDrawer(sideEl);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrawers();
    });
    root.addEventListener('resize', function () {
      if (!isMobile() && sideEl && sideEl.classList.contains('open')) closeDrawers();
    });

    /* 标题同步 */
    var nameEl = $('#exp-name');
    if (nameEl) {
      nameEl.addEventListener('change', function () {
        document.title = (nameEl.value || '电路实验室') + ' · 流光电路';
        var ct = $('#task-chip-text'); if (ct) ct.textContent = nameEl.value || '实验任务';
      });
    }
    document.title = (api.getName() || '电路实验室') + ' · 流光电路';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
