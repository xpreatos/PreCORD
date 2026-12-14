const { app, BrowserWindow } = require("electron");
const path = require("path");
const { autoUpdater } = require("electron-updater");
const log = require("electron-log");

autoUpdater.logger = log;
log.transports.file.level = "info";

log.info("PreCORD został uruchomiony.");
log.info("Wersja aplikacji:", app.getVersion());
log.info("Czy aplikacja jest spakowana:", app.isPackaged);



autoUpdater.on("checking-for-update", () => {
  log.info("Sprawdzanie aktualizacji...");
});

autoUpdater.on("update-available", (info) => {
  log.info("Znaleziono aktualizację:", info.version);
});

autoUpdater.on("update-not-available", (info) => {
  log.info("Brak dostępnych aktualizacji. Aktualna wersja:", info.version);
});

autoUpdater.on("download-progress", (progress) => {
  log.info(`Pobieranie aktualizacji: ${Math.round(progress.percent)}%`);
});

autoUpdater.on("update-downloaded", (info) => {
  log.info("Aktualizacja pobrana:", info.version);
});

autoUpdater.on("error", (error) => {
  log.error("Błąd aktualizacji:", error);
});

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
autoUpdater.on("download-progress", (progress) => {
  console.log(`Pobieranie aktualizacji: ${Math.round(progress.percent)}%`);
});

autoUpdater.on("update-downloaded", (info) => {
  console.log("Aktualizacja pobrana:", info.version);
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