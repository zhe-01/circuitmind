/* 课程数据注册表：data-registry.js 先于各课数据文件加载 */
(function (root) {
  'use strict';
  var NS = (root.CM = root.CM || {});
  NS.CourseData = {
    lessons: [],
    def: function (o) { this.lessons.push(o); return o; },
    get: function (id) {
      for (var i = 0; i < this.lessons.length; i++) if (this.lessons[i].id === id) return this.lessons[i];
      return null;
    },
    list: function (subject) {
      if (!subject) return this.lessons.slice();
      return this.lessons.filter(function (l) { return l.subject === subject; });
    },
    indexOf: function (id) {
      for (var i = 0; i < this.lessons.length; i++) if (this.lessons[i].id === id) return i;
      return -1;
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
