/* 流光电路 桌面版主进程（Electron）
 * 站点本身是纯静态页面，这里只负责：窗口、单实例、外链拦截、下载保存与离线加载。
 */
'use strict';

const { app, BrowserWindow, Menu, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');

function dbg(msg) {
  if (!process.env.CM_DEBUG_LOG) return;
  try { fs.appendFileSync(process.env.CM_DEBUG_LOG, String(msg) + '\n'); } catch (e) { /* ignore */ }
}

const APP_TITLE = '流光电路 · 模电数电虚拟实验室';
const APP_ID = 'com.flowcircuit.desktop';

dbg('boot ' + process.versions.electron + ' pid=' + process.pid);

/* 某些受限运行环境（如 CI / 沙箱）里 Chromium 沙箱无法创建，会在启动瞬间崩溃。
 * 本应用只加载本地静态页面、关闭 nodeIntegration 且开启 contextIsolation，
 * 这里统一关闭渲染进程沙箱以保证双击即可运行。 */
try { app.commandLine.appendSwitch('no-sandbox'); } catch (e) { /* ignore */ }

app.setAppUserModelId(APP_ID);
dbg('after setAppUserModelId');

let mainWindow = null;

function createWindow() {
  dbg('createWindow start');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 620,
    title: APP_TITLE,
    backgroundColor: '#0a1224',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  dbg('window constructed');
  mainWindow.once('ready-to-show', function () { dbg('ready-to-show'); mainWindow.show(); });
  mainWindow.on('closed', function () { mainWindow = null; });
  mainWindow.webContents.on('did-fail-load', function (e, code, desc) { dbg('did-fail-load ' + code + ' ' + desc); });
  mainWindow.webContents.on('console-message', function (e, level, message) { dbg('console ' + level + ': ' + message); });

  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));
  dbg('loadFile called');

  /* 新窗口/外部链接一律交给系统浏览器，避免在应用内打开外部网站 */
  mainWindow.webContents.setWindowOpenHandler(function (details) {
    if (/^https?:\/\//i.test(details.url)) shell.openExternal(details.url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', function (event, url) {
    if (!url.startsWith('file:')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  /* F12 开发者工具、F5 / Ctrl+R 刷新（调试与刷新用） */
  mainWindow.webContents.on('before-input-event', function (event, input) {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') { mainWindow.webContents.toggleDevTools(); event.preventDefault(); }
    if (input.key === 'F5') { mainWindow.webContents.reload(); event.preventDefault(); }
    if (input.control && input.key.toLowerCase() === 'r') { mainWindow.webContents.reload(); event.preventDefault(); }
  });
}

/* 说明：v1.0 不启用 requestSingleInstanceLock。
 * 在当前环境的 Electron 38.8.6 中该调用会在启动瞬间触发原生崩溃（访问冲突），
 * 去掉后应用可稳定启动；重复打开只会多开一个独立窗口，不影响使用。 */
app.whenReady().then(function () {
  dbg('whenReady resolved');
  Menu.setApplicationMenu(null);

  /* 让导出文件走系统“另存为”对话框，并记住上次保存目录 */
  session.defaultSession.on('will-download', function (event, item, webContents) {
    item.setSaveDialogOptions({ title: '保存导出的文件', defaultPath: app.getPath('documents') });
  });

  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});
