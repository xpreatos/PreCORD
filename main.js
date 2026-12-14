const { app, BrowserWindow } = require("electron");
const path = require("path");
const { autoUpdater } = require("electron-updater");

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
autoHideMenuBar: true,
backgroundColor: "#111111",
icon: path.join(__dirname, "precord-icon.ico"),
  });

  if (app.isPackaged) {
  win.loadFile(path.join(__dirname, "frontend", "dist", "index.html"));
} else {
  win.loadURL("http://localhost:5173");
}
}
app.whenReady().then(() => {
  app.setAppUserModelId("com.precord.desktop");
  createWindow();

  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify();
  }
});







app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});