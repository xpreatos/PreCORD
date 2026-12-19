const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("precordWindow", {
  minimize: () => ipcRenderer.send("precord:minimize"),
  maximize: () => ipcRenderer.send("precord:maximize"),
  close: () => ipcRenderer.send("precord:close"),

  getVersion: () => ipcRenderer.invoke("precord:get-version"),
  getUpdateStatus: () => ipcRenderer.invoke("precord:get-update-status"),
});

contextBridge.exposeInMainWorld("precordDesktop", {
  getScreenSources: () => ipcRenderer.invoke("precord:get-screen-sources"),

  getGameActivity: () => ipcRenderer.invoke("precord:get-game-activity"),

  onGameActivityChanged: (callback) => {
    ipcRenderer.on("precord:game-activity-changed", (_event, activity) => {
      callback(activity);
    });
  },

  removeGameActivityListener: () => {
    ipcRenderer.removeAllListeners("precord:game-activity-changed");
  },
});