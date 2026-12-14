const { app, BrowserWindow } = require("electron");
const path = require("path");
const { autoUpdater } = require("electron-updater");
autoUpdater.logger = require("electron-log");
autoUpdater.logger.transports.file.level = "info";

autoUpdater.on("checking-for-update", () => {
  console.log("Sprawdzanie aktualizacji...");
});

autoUpdater.on("update-available", (info) => {
  console.log("Znaleziono aktualizację:", info.version);
});

autoUpdater.on("update-not-available", () => {
  console.log("Brak dostępnych aktualizacji.");
});

autoUpdater.on("error", (error) => {
  console.error("Błąd aktualizacji:", error);
});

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