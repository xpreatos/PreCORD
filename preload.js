const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("precordWindow", {
  minimize: () => ipcRenderer.send("precord:minimize"),
  maximize: () => ipcRenderer.send("precord:maximize"),
  close: () => ipcRenderer.send("precord:close"),
});