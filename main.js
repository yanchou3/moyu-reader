/**
 * moyu-reader (摸鱼阅读器) — 主进程
 *
 * 基于 Electron 的微信读书透明阅读工具。
 * 核心功能：鼠标移入窗口显示内容，移出窗口自动隐藏（摸鱼模式）。
 * 快捷键：F2 切换摸鱼模式，F3 老板键（隐藏/显示）。
 * 退出：托盘右键 → 退出。
 */

const {
  app,
  BrowserWindow,
  screen,
  Tray,
  Menu,
  nativeImage,
  globalShortcut
} = require('electron');
const path = require('path');
const fs = require('fs');

// ============================================================
// 状态变量
// ============================================================

/** @type {BrowserWindow|null} 主阅读窗口 */
let mainWindow = null;

/** @type {Tray|null} 系统托盘 */
let tray = null;

/** @type {boolean} 是否开启摸鱼模式 */
let ghostMode = false;

/** @type {string|null} 已注入透明 CSS 的 key，用于移除 */
let injectedCssKey = null;

/** @type {NodeJS.Timeout|null} 光标轮询定时器 */
let cursorPollTimer = null;

/** @type {boolean} 老板键隐藏状态 */
let bossHidden = false;

/** @type {boolean} 正在拖动窗口时为 true，暂停隐藏逻辑避免拖动中断 */
let isDragging = false;

/** @type {NodeJS.Timeout|null} 拖动结束判定计时器 */
let dragEndTimer = null;

/** @type {NodeJS.Timeout|null} 窗口状态保存防抖计时器 */
let saveStateTimer = null;

// ============================================================
// 窗口状态记忆（位置、大小）
// ============================================================

/**
 * 获取窗口状态文件路径（位于 userData 目录）
 * @returns {string}
 */
function getWindowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

/**
 * 读取上次保存的窗口状态，并校验窗口是否在可见屏幕范围内
 * @returns {{x:number,y:number,width:number,height:number}|null}
 */
function loadWindowState() {
  try {
    const data = fs.readFileSync(getWindowStateFile(), 'utf-8');
    const state = JSON.parse(data);
    if (
      typeof state.x !== 'number' ||
      typeof state.y !== 'number' ||
      typeof state.width !== 'number' ||
      typeof state.height !== 'number'
    ) {
      return null;
    }
    // 校验：窗口至少有部分在某个屏幕的工作区内，避免恢复到已断开的显示器
    const displays = screen.getAllDisplays();
    const visible = displays.some(d => {
      return (
        state.x + state.width > d.workArea.x + 50 &&
        state.x < d.workArea.x + d.workArea.width - 50 &&
        state.y + state.height > d.workArea.y + 50 &&
        state.y < d.workArea.y + d.workArea.height - 50
      );
    });
    return visible ? state : null;
  } catch (err) {
    // 文件不存在或解析失败，返回 null 使用默认值
    return null;
  }
}

/**
 * 保存当前窗口位置和大小（防抖 500ms）
 */
function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getBounds();
  const state = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height
  };
  if (saveStateTimer) clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(() => {
    try {
      fs.writeFileSync(getWindowStateFile(), JSON.stringify(state, null, 2));
    } catch (err) {
      console.warn('[moyu] 保存窗口状态失败:', err.message);
    }
  }, 500);
}

// ============================================================
// CSS 注入相关
// ============================================================

/**
 * 读取 inject/transparent.css 文件内容
 * @returns {string} CSS 文本，文件不存在返回空字符串
 */
function readInjectCss() {
  try {
    return fs.readFileSync(
      path.join(__dirname, 'inject', 'transparent.css'),
      'utf-8'
    );
  } catch (err) {
    console.warn('[moyu] 读取透明 CSS 文件失败:', err.message);
    return '';
  }
}

/**
 * 判断当前主窗口 URL 是否为微信读书阅读页
 * 阅读页 URL 格式：https://weread.qq.com/web/reader/xxx
 * @returns {boolean}
 */
function isOnReaderPage() {
  if (!mainWindow) return false;
  try {
    return /weread\.qq\.com\/.*\/reader\//.test(mainWindow.webContents.getURL());
  } catch (err) {
    return false;
  }
}

/**
 * 向主窗口注入透明化 CSS（先移除旧注入再重新注入）
 */
async function injectTransparencyCss() {
  if (!mainWindow) return;
  try {
    if (injectedCssKey !== null) {
      await removeTransparencyCss();
    }
    const css = readInjectCss();
    if (css) {
      injectedCssKey = await mainWindow.webContents.insertCSS(css);
      console.log('[moyu] 透明 CSS 注入成功');
    }
  } catch (err) {
    console.error('[moyu] 注入 CSS 失败:', err.message);
  }
}

/**
 * 从主窗口移除透明化 CSS
 */
async function removeTransparencyCss() {
  if (!mainWindow || injectedCssKey === null) return;
  try {
    await mainWindow.webContents.removeInsertedCSS(injectedCssKey);
  } catch (err) {
    // 导航后 key 可能已失效，忽略错误
  }
  injectedCssKey = null;
}

/**
 * 处理页面导航：只在阅读页注入透明 CSS，书架等其他页面移除
 * @param {number} delay 注入前延迟（毫秒），等待 SPA URL 更新
 */
function handleNavigation(delay = 0) {
  if (!ghostMode) return;

  if (isOnReaderPage()) {
    setTimeout(() => {
      if (ghostMode && isOnReaderPage()) {
        injectTransparencyCss();
      }
    }, delay);
  } else {
    removeTransparencyCss();
  }
}

// ============================================================
// 光标追踪 + 鼠标移出隐藏（核心交互）
// ============================================================

/**
 * 判断光标是否位于主窗口 bounds 内
 * @returns {boolean}
 */
function isCursorOverMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const cursor = screen.getCursorScreenPoint();
  const bounds = mainWindow.getBounds();
  return (
    cursor.x >= bounds.x &&
    cursor.x <= bounds.x + bounds.width &&
    cursor.y >= bounds.y &&
    cursor.y <= bounds.y + bounds.height
  );
}

/**
 * 启动光标轮询：每 80ms 检测一次鼠标位置
 * 鼠标在窗口上 → 显示窗口 + 响应鼠标事件
 * 鼠标移出窗口 → 隐藏窗口 + 鼠标穿透
 */
function startCursorPolling() {
  if (cursorPollTimer) return;
  console.log('[moyu] 开始光标轮询');

  cursorPollTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      stopCursorPolling();
      return;
    }

    // 老板键隐藏中，不执行光标逻辑
    if (bossHidden) return;

    // 正在拖动窗口时，不隐藏（避免拖动中断）
    if (isDragging) return;

    if (isCursorOverMainWindow()) {
      // 鼠标在窗口上 → 显示，响应鼠标
      mainWindow.setOpacity(1);
      mainWindow.setIgnoreMouseEvents(false);
    } else {
      // 鼠标不在窗口上 → 隐藏，鼠标穿透
      mainWindow.setOpacity(0);
      mainWindow.setIgnoreMouseEvents(true);
    }
  }, 80);
}

/**
 * 停止光标轮询，恢复窗口显示
 */
function stopCursorPolling() {
  if (cursorPollTimer) {
    clearInterval(cursorPollTimer);
    cursorPollTimer = null;
    console.log('[moyu] 停止光标轮询');
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setOpacity(1);
    mainWindow.setIgnoreMouseEvents(false);
  }
}

// ============================================================
// 切换摸鱼模式
// ============================================================

/**
 * 切换摸鱼模式（ghost mode）开关
 * 开启：注入透明 CSS + 启动光标轮询
 * 关闭：停止轮询 + 移除 CSS + 恢复窗口
 */
async function toggleGhostMode() {
  ghostMode = !ghostMode;
  console.log(`[moyu] 摸鱼模式: ${ghostMode ? '开启' : '关闭'}`);

  if (ghostMode) {
    handleNavigation(0);
    startCursorPolling();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setSkipTaskbar(true);
    }
  } else {
    stopCursorPolling();
    await removeTransparencyCss();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setOpacity(1);
      mainWindow.setIgnoreMouseEvents(false);
      mainWindow.setSkipTaskbar(false);
    }
  }

  updateTrayMenu();

  // 通知主窗口渲染进程更新拖动条显示
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('ghost-mode-changed', ghostMode);
  }
}

// ============================================================
// 老板键
// ============================================================

/**
 * 从老板键隐藏状态统一恢复：显示窗口 + 按需恢复轮询
 */
function restoreFromBoss() {
  bossHidden = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
  }
  if (ghostMode) {
    startCursorPolling();
  }
}

/**
 * 老板键：隐藏/显示主窗口
 */
function bossKey() {
  if (bossHidden) {
    console.log('[moyu] 老板键：显示窗口');
    restoreFromBoss();
  } else {
    bossHidden = true;
    console.log('[moyu] 老板键：隐藏窗口');
    stopCursorPolling();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
    }
  }
}

// ============================================================
// 系统托盘
// ============================================================

/**
 * 更新托盘菜单（用于切换 checkbox 状态）
 */
function updateTrayMenu() {
  if (!tray) return;

  const menu = Menu.buildFromTemplate([
    { label: '摸鱼阅读器', enabled: false },
    { type: 'separator' },
    {
      label: '摸鱼模式 (F2)',
      type: 'checkbox',
      checked: ghostMode,
      click: () => toggleGhostMode()
    },
    {
      label: '老板键 (F4)',
      click: () => bossKey()
    },
    {
      label: '显示主窗口',
      click: () => restoreFromBoss()
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => app.quit()
    }
  ]);

  tray.setContextMenu(menu);
}

/**
 * 创建系统托盘
 */
function createTray() {
  // 16x16 深色方块 PNG (base64)
  const iconBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAH0lEQVR42mNkYGD4z0AEYBxVSF+Fj5EhMVAxYGBgYAFjHgAAAABJRU5ErkJggg==';
  const trayIcon = nativeImage.createFromBuffer(Buffer.from(iconBase64, 'base64'));

  tray = new Tray(trayIcon);
  tray.setToolTip('摸鱼阅读器');
  updateTrayMenu();

  // 点击托盘图标显示主窗口
  tray.on('click', () => restoreFromBoss());
}

// ============================================================
// 创建主窗口
// ============================================================

/**
 * 创建主阅读窗口，恢复上次窗口位置和大小
 */
function createMainWindow() {
  const saved = loadWindowState();

  mainWindow = new BrowserWindow({
    width: saved ? saved.width : 520,
    height: saved ? saved.height : 720,
    x: saved ? saved.x : undefined,
    y: saved ? saved.y : undefined,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setIgnoreMouseEvents(false);

  // 加载微信读书网页版
  mainWindow.loadURL('https://weread.qq.com');

  // 页面加载完成 → 同步摸鱼状态到渲染进程 + 注入 CSS
  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ghost-mode-changed', ghostMode);
    }
    handleNavigation(300);
  });

  // SPA 路由切换 → 立即保底防闪烁 + 延迟完整注入
  mainWindow.webContents.on('did-navigate-in-page', () => {
    if (ghostMode && isOnReaderPage()) {
      mainWindow.webContents
        .insertCSS(
          'html,body{background:transparent!important;background-color:transparent!important}'
        )
        .catch(() => {});
    }
    handleNavigation(200);
  });

  // 页面导航 → 立即保底防闪烁 + 延迟完整注入
  mainWindow.webContents.on('did-navigate', () => {
    if (ghostMode && isOnReaderPage()) {
      mainWindow.webContents
        .insertCSS(
          'html,body{background:transparent!important;background-color:transparent!important}'
        )
        .catch(() => {});
    }
    handleNavigation(200);
  });

  // 窗口移动 → 标记拖动中（暂停隐藏）+ 保存窗口状态
  mainWindow.on('move', () => {
    isDragging = true;
    if (dragEndTimer) clearTimeout(dragEndTimer);
    dragEndTimer = setTimeout(() => {
      isDragging = false;
    }, 300);
    saveWindowState();
  });

  // 窗口缩放 → 保存窗口状态
  mainWindow.on('resize', () => {
    saveWindowState();
  });
}

// ============================================================
// 全局快捷键
// ============================================================

/**
 * 注册单个全局快捷键，失败时重试若干次
 * @param {string} accel 快捷键加速器
 * @param {function} cb 回调
 * @param {string} name 名称（用于日志）
 */
function registerWithRetry(accel, cb, name) {
  let attempts = 0;
  const maxAttempts = 3;

  function tryRegister() {
    attempts++;
    if (globalShortcut.register(accel, cb)) {
      console.log(`[moyu] 注册 ${name} (${accel}) 成功`);
      return true;
    }
    if (attempts < maxAttempts) {
      // 延迟重试（可能被其他程序临时占用）
      setTimeout(tryRegister, 1000 * attempts);
    } else {
      console.error(
        `[moyu] 注册 ${name} (${accel}) 失败，可能被其他程序占用（如浏览器的查找功能）。仍可通过托盘菜单使用。`
      );
    }
    return false;
  }

  return tryRegister();
}

/**
 * 注册全局快捷键：F2 摸鱼模式，F4 老板键
 */
function registerShortcuts() {
  registerWithRetry('F2', () => toggleGhostMode(), '摸鱼模式');
  registerWithRetry('F4', () => bossKey(), '老板键');
}

// ============================================================
// App 生命周期
// ============================================================

app.whenReady().then(() => {
  createMainWindow();
  createTray();
  registerShortcuts();
});

// macOS 激活时重建/显示窗口
app.on('activate', () => {
  if (mainWindow === null || mainWindow.isDestroyed()) {
    createMainWindow();
  } else {
    mainWindow.show();
  }
  restoreFromBoss();
});

// 所有窗口关闭时退出（macOS 除外）
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// 应用退出前注销所有快捷键
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
