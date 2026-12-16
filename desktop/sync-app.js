/* 把站点静态文件同步到 desktop/app（打包前执行：node sync-app.js）
 * 只复制 6 个页面与 assets，不带 tests/ 与截图。
 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(__dirname, 'app');
const pages = ['index.html', 'lab.html', 'course.html', 'lesson.html', 'parts.html', 'guide.html'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
pages.forEach(function (p) {
  fs.copyFileSync(path.join(root, p), path.join(out, p));
});
fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });

let count = 0;
(function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (d) {
    if (d.isDirectory()) walk(path.join(dir, d.name));
    else count += 1;
  });
})(out);
console.log('synced ' + count + ' files -> ' + out);
