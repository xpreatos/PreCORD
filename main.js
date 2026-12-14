const { app, BrowserWindow } = require("electron");
const path = require("path");

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
autoHideMenuBar: true,
backgroundColor: "#111111",
icon: path.join(__dirname, "frontend", "public", "precord-logo.png"),
  });

  if (app.isPackaged) {
  win.loadFile(path.join(__dirname, "frontend", "dist", "index.html"));
} else {
  win.loadURL("http://localhost:5173");
}
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});