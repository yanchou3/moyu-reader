const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");

// ---------- Store ----------
let storePath;
const DEFAULTS = {
  windowOpacity: 0.85, textOpacity: 1, settingsOpacity: 0.94,
  mouseHideEnabled: true, alwaysOnTop: true, windowBounds: null,
  currentProfile: "默认",
  profiles: { "默认": { windowOpacity: 0.85, textOpacity: 1, settingsOpacity: 0.94, windowBounds: null } }
};

function loadStore() {
  try {
    if (fs.existsSync(storePath)) return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(storePath, "utf8")) };
  } catch (_) {}
  return { ...DEFAULTS };
}
function saveStore(data) { try { fs.writeFileSync(storePath, JSON.stringify(data, null, 2), "utf8"); } catch (_) {} }

let store;
function getSetting(key) { return store[key]; }
function setSetting(key, value) { store[key] = value; saveStore(store); }

// ---------- State ----------
let win = null, tray = null;
let isHiddenByMouse = false;
let hideCheckTimer = null, enterDelayTimer = null;
let currentWindowOpacity, mouseHideEnabled;

// ---------- Icon ----------
function makeTrayIcon() {
  const iconPath = path.join(__dirname, "assets", "icon.png");
  if (fs.existsSync(iconPath)) return nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  return nativeImage.createFromDataURL("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMklEQVQ4T2NkYPj/n4EBBJgYKAQMowYMDAz/////z0BNA4ZDw9FgGF0wjBbDoGgGAPaJFm/sREm1AAAAAElFTkSuQmCC");
}

// ---------- Window ----------
function createWindow() {
  const bounds = getSetting("windowBounds");
  win = new BrowserWindow({
    width: bounds?.width || 1200, height: bounds?.height || 800,
    x: bounds?.x, y: bounds?.y,
    transparent: true, frame: false,
    alwaysOnTop: getSetting("alwaysOnTop"),
    hasShadow: false, skipTaskbar: false,
    resizable: true, minWidth: 400, minHeight: 300,
    backgroundColor: "#00000000",
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      webviewTag: true, nodeIntegration: false, contextIsolation: true,
      backgroundThrottling: false, enablePreferredSizeMode: false,
    },
  });
  win.setOpacity(currentWindowOpacity);
  win.loadFile("renderer/index.html");
  win.on("resize", saveBounds);
  win.on("move", saveBounds);
  startMouseTracking();
  win.on("closed", () => { stopMouseTracking(); win = null; });
}

function saveBounds() {
  if (!win) return;
  const [w, h] = win.getSize(); const [x, y] = win.getPosition();
  setSetting("windowBounds", { x, y, width: w, height: h });
}
function hideToTray() { if (win) { win.hide(); stopMouseTracking(); } }
function showFromTray() { if (win) { win.show(); win.focus(); startMouseTracking(); } }

// ---------- Mouse Tracking ----------
function startMouseTracking() {
  stopMouseTracking();
  if (!mouseHideEnabled) return;
  let wasInside = true;
  hideCheckTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) { stopMouseTracking(); return; }
    const pt = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const inside = pt.x >= b.x && pt.x < b.x + b.width && pt.y >= b.y && pt.y < b.y + b.height;
    if (inside && !wasInside) {
      if (enterDelayTimer) clearTimeout(enterDelayTimer);
      enterDelayTimer = setTimeout(() => {
        if (!win || win.isDestroyed()) return;
        win.setOpacity(currentWindowOpacity); isHiddenByMouse = false;
      }, 180);
    } else if (!inside && wasInside) {
      if (enterDelayTimer) clearTimeout(enterDelayTimer);
      win.setOpacity(0.04); isHiddenByMouse = true;
    }
    wasInside = inside;
  }, 150);
}
function stopMouseTracking() {
  if (hideCheckTimer) { clearInterval(hideCheckTimer); hideCheckTimer = null; }
  if (enterDelayTimer) { clearTimeout(enterDelayTimer); enterDelayTimer = null; }
}

// ---------- Tray ----------
function createTray() {
  tray = new Tray(makeTrayIcon());
  tray.setToolTip("摸鱼阅读");
  updateTrayMenu();
}
function updateTrayMenu() {
  if (!tray) return;
  const ctx = Menu.buildFromTemplate([
    { label: "显示窗口", click: () => showFromTray() },
    { type: "separator" },
    { label: "始终置顶", type: "checkbox", checked: getSetting("alwaysOnTop"),
      click: (item) => { setSetting("alwaysOnTop", item.checked); if (win) win.setAlwaysOnTop(item.checked); } },
    { label: "鼠标移出隐藏", type: "checkbox", checked: mouseHideEnabled,
      click: (item) => {
        mouseHideEnabled = item.checked; setSetting("mouseHideEnabled", item.checked);
        if (item.checked) startMouseTracking(); else { stopMouseTracking(); if (win) win.setOpacity(currentWindowOpacity); }
      } },
    { type: "separator" },
    { label: "退出", click: () => app.quit() }
  ]);
  tray.setContextMenu(ctx);
}

// ---------- IPC ----------
ipcMain.handle("get-settings", () => store);

ipcMain.handle("set-setting", (_e, key, value) => {
  if (key === "_hideWindow") { hideToTray(); return; }
  if (key === "_quit") { app.quit(); return; }
  setSetting(key, value);
  if (key === "windowOpacity") { currentWindowOpacity = value; if (win && !isHiddenByMouse && win.isVisible()) win.setOpacity(value); }
  if (key === "alwaysOnTop" && win) win.setAlwaysOnTop(value);
  if (key === "mouseHideEnabled") {
    mouseHideEnabled = value;
    if (value) startMouseTracking(); else { stopMouseTracking(); if (win) win.setOpacity(currentWindowOpacity); }
    if (tray) updateTrayMenu();
  }
});

// ---------- Lifecycle ----------
app.whenReady().then(() => {
  storePath = path.join(app.getPath("userData"), "settings.json");
  store = loadStore();
  currentWindowOpacity = getSetting("windowOpacity");
  mouseHideEnabled = getSetting("mouseHideEnabled");
  createWindow();
  createTray();
});
app.on("window-all-closed", () => {});
app.on("activate", () => { if (!win) createWindow(); else showFromTray(); });
app.on("will-quit", () => { stopMouseTracking(); });
