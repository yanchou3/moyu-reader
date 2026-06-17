const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("moyuAPI", {
  getSettings: () => ipcRenderer.invoke("get-settings"),
  setSetting: (key, value) => ipcRenderer.invoke("set-setting", key, value),
  onBgOpacityChanged: (callback) => {
    ipcRenderer.on("bg-opacity-changed", (_e, value) => callback(value));
  },
});
