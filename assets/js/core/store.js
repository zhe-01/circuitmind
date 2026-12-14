/* 本地存储：项目、学习进度、实验记录（localStorage，带内存回退） */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  var mem = {};
  function lsGet(k) {
    try { return root.localStorage ? root.localStorage.getItem(k) : (mem[k] || null); }
    catch (e) { return mem[k] || null; }
  }
  function lsSet(k, v) {
    mem[k] = v;
    try { if (root.localStorage) root.localStorage.setItem(k, v); } catch (e) { /* 隐私模式回退 */ }
  }
  function readJSON(k, def) {
    try { var s = lsGet(k); return s ? JSON.parse(s) : def; } catch (e) { return def; }
  }
  function writeJSON(k, v) { lsSet(k, JSON.stringify(v)); }

  var S = (NS.store = {
    K_PROJECTS: 'cm_projects_v1',
    K_PROGRESS: 'cm_progress_v1',
    K_SETTINGS: 'cm_settings_v1',

    /* ---------- 项目 ---------- */
    list: function () {
      var arr = readJSON(S.K_PROJECTS, []);
      return Array.isArray(arr) ? arr : [];
    },
    save: function (project) {
      var arr = S.list();
      project = project || {};
      project.updatedAt = Date.now();
      if (!project.id) project.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (!project.name) project.name = '未命名实验';
      var i = -1;
      for (var k = 0; k < arr.length; k++) if (arr[k].id === project.id) { i = k; break; }
      var summary = {
        id: project.id, name: project.name, updatedAt: project.updatedAt,
        comps: (project.components || []).length, wires: (project.wires || []).length,
        icon: project.icon || '', lesson: project.lesson || ''
      };
      if (i >= 0) arr[i] = { id: project.id, summary: summary }; else arr.push({ id: project.id, summary: summary });
      /* 完整数据单独键存储，避免列表过大 */
      writeJSON('cm_proj_' + project.id, project);
      writeJSON(S.K_PROJECTS, arr);
      return project.id;
    },
    open: function (id) {
      var p = readJSON('cm_proj_' + id, null);
      if (p) return p;
      var arr = S.list();
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].id === id) return arr[i].data || arr[i].project || null;
      }
      return null;
    },
    remove: function (id) {
      var arr = S.list().filter(function (x) { return x.id !== id && (!x.summary || x.summary.id !== id); });
      writeJSON(S.K_PROJECTS, arr);
      try { if (root.localStorage) root.localStorage.removeItem('cm_proj_' + id); } catch (e) { /* ignore */ }
    },
    importJSON: function (text) {
      var o = JSON.parse(text);
      if (!o || !Array.isArray(o.components)) throw new Error('不是有效的 CircuitMind 项目 JSON');
      o.id = o.id && !S.open(o.id) ? o.id : undefined;
      return o;
    },

    /* ---------- 学习进度 ---------- */
    progress: function () {
      var p = readJSON(S.K_PROGRESS, null);
      if (!p || typeof p !== 'object') p = { lessons: {}, labs: {}, quiz: {}, wrong: [] };
      if (!p.lessons) p.lessons = {};
      if (!p.labs) p.labs = {};
      if (!p.quiz) p.quiz = {};
      if (!p.wrong) p.wrong = [];
      return p;
    },
    markLesson: function (id, state) {
      var p = S.progress();
      p.lessons[id] = { done: !!state.done, at: Date.now(), last: state.last != null ? state.last : ((p.lessons[id] || {}).last || 0) };
      writeJSON(S.K_PROGRESS, p);
      return p;
    },
    markLab: function (id, result) {
      var p = S.progress();
      var prev = p.labs[id] || {};
      p.labs[id] = { done: true, at: Date.now(), score: result && result.score != null ? result.score : prev.score, attempts: (prev.attempts || 0) + 1 };
      writeJSON(S.K_PROGRESS, p);
      return p;
    },
    saveQuiz: function (lessonId, score, total) {
      var p = S.progress();
      var prev = p.quiz[lessonId] || {};
      p.quiz[lessonId] = { score: Math.max(prev.score || 0, score), total: total, best: Math.max(prev.best || 0, score), at: Date.now() };
      writeJSON(S.K_PROGRESS, p);
      return p;
    },
    addWrong: function (lessonId, item) {
      var p = S.progress();
      p.wrong = (p.wrong || []).filter(function (w) { return !(w.lesson === lessonId && w.q === item.q); });
      p.wrong.push({ lesson: lessonId, q: item.q, at: Date.now() });
      if (p.wrong.length > 200) p.wrong = p.wrong.slice(-200);
      writeJSON(S.K_PROGRESS, p);
    },
    clearProgress: function () { writeJSON(S.K_PROGRESS, { lessons: {}, labs: {}, quiz: {}, wrong: [] }); },

    settings: function () {
      var s = readJSON(S.K_SETTINGS, null);
      return s && typeof s === 'object' ? s : { theme: 'dark', grid: 'dot', sound: false };
    },
    saveSettings: function (s) { writeJSON(S.K_SETTINGS, s); }
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
