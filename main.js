const { app, BrowserWindow, Tray, Menu } = require("electron");
const path = require("path");
const fs = require("fs");
const { autoUpdater } = require("electron-updater");
const log = require("electron-log");

let tray = null;
let mainWindow = null;
let splashWindow = null;
let isQuitting = false;
let splashStartTime = Date.now();

let mainWindowReady = false;
let updateCheckFinished = false;
let startupFinished = false;
let startupTimer = null;
let updateCheckTimer = null;
let updateInProgress = false;
let updateDownloaded = false;

autoUpdater.logger = log;
log.transports.file.level = "info";

log.info("PreCORD został uruchomiony.");
log.info("Wersja aplikacji:", app.getVersion());

function showSplash(title, progress = null) {
  if (!splashWindow || splashWindow.isDestroyed()) {
    splashWindow = new BrowserWindow({
      width: 520,
      height: 420,
      frame: false,
      resizable: false,
      center: true,
      alwaysOnTop: true,
      backgroundColor: "#111111",
      icon: path.join(__dirname, "precord-icon.ico"),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    splashWindow.on("closed", () => {
      splashWindow = null;
    });
  }

  const logoPath = path.join(__dirname, "precord-logo.png");
  const logo = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;

  const html = `
    <!DOCTYPE html>
    <html lang="pl">
    <head>
      <meta charset="UTF-8">
      <style>
        * { box-sizing: border-box; }

        body {
          margin: 0;
          height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #111111;
          color: white;
          font-family: Arial, sans-serif;
          overflow: hidden;
        }

        .container {
          display: flex;
          flex-direction: column;
          align-items: center;
        }

.logo-container {
  width: 145px;
  height: 145px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: conic-gradient(
    from 0deg,
    #ff4545,
    #ffad46,
    #ffe45c,
    #ff4545
  );
  animation: rotate 2s linear infinite;

  -webkit-mask: radial-gradient(
    farthest-side,
    transparent calc(100% - 5px),
    #000 calc(100% - 4px)
  );
}

.ring::before {
  content: "";
  position: absolute;
  inset: -8px;
  border-radius: 50%;
  background: inherit;
  filter: blur(12px);
  opacity: 1;
  z-index: -1;
}

        .logo {
          width: 145px;
          height: 145px;
          object-fit: contain;
          border-radius: 50%;
          z-index: 2;
          transform: translateY(3px);
        }

        .title {
          margin-top: 45px;
          font-size: 19px;
          font-weight: 600;
          letter-spacing: 1px;
        }

        .subtitle {
          margin-top: 10px;
          font-size: 12px;
          color: #888;
        }

        .progress-container {
          width: 230px;
          height: 4px;
          background: #292929;
          border-radius: 10px;
          margin-top: 22px;
          overflow: hidden;
        }

        .progress {
          height: 100%;
          width: ${progress === null ? 35 : progress}%;
          background: linear-gradient(90deg, #ff4545, #ffad46);
          border-radius: 10px;
          transition: width 0.2s ease;
        }

        @keyframes rotate {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo-container">
          <div class="ring"></div>
          <img class="logo" src="${logo}">
        </div>

        <div class="title">PreCORD</div>
        <div class="subtitle">${title}</div>

        ${
          progress !== null
            ? `
              <div class="progress-container">
                <div class="progress"></div>
              </div>
            `
            : ""
        }
      </div>
    </body>
    </html>
  `;

  splashWindow.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(html)
  );

  splashWindow.show();
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
}

function finishStartup() {
  if (startupFinished || !mainWindowReady || !updateCheckFinished) {
    return;
  }

  if (startupTimer) return;

  const elapsed = Date.now() - splashStartTime;
  const remaining = Math.max(0, 5000 - elapsed);

  startupTimer = setTimeout(() => {
    startupTimer = null;

    if (startupFinished) return;

    startupFinished = true;

    closeSplash();

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }, remaining);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: "#111111",
    icon: path.join(__dirname, "precord-icon.ico"),
    show: false,
  });

  mainWindow.setFullScreen(true);

  if (app.isPackaged) {
    mainWindow.loadFile(
      path.join(__dirname, "frontend", "dist", "index.html")
    );
  } else {
    mainWindow.loadURL("http://localhost:5173");
  }

  mainWindow.once("ready-to-show", () => {
    mainWindowReady = true;

    if (!app.isPackaged) {
      updateCheckFinished = true;
    }

    finishStartup();
  });

  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function createTray() {
  tray = new Tray(path.join(__dirname, "precord-icon.ico"));

  tray.setToolTip("PreCORD");

  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Otwórz PreCORD",
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      { type: "separator" },
      {
        label: "Zamknij PreCORD",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ])
  );

  tray.on("click", () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// AKTUALIZACJE

autoUpdater.on("checking-for-update", () => {
  log.info("Sprawdzanie aktualizacji...");
});

autoUpdater.on("update-available", (info) => {
  log.info("Znaleziono aktualizację:", info.version);

  updateInProgress = true;

  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }

  showSplash(`Znaleziono wersję ${info.version}...`);
});

autoUpdater.on("update-not-available", () => {
  log.info("Brak dostępnych aktualizacji.");

  updateCheckFinished = true;

  if (updateCheckTimer) {
    clearTimeout(updateCheckTimer);
    updateCheckTimer = null;
  }

  finishStartup();
});

autoUpdater.on("download-progress", (progress) => {
  const percent = Math.round(progress.percent);

  log.info(`Pobieranie aktualizacji: ${percent}%`);

  showSplash(`Pobieranie aktualizacji ${percent}%`, percent);
});

autoUpdater.on("update-downloaded", (info) => {
  log.info("Aktualizacja pobrana:", info.version);

  updateDownloaded = true;

  showSplash("Aktualizacja pobrana. Instalowanie...");

  isQuitting = true;

  setTimeout(() => {
    autoUpdater.quitAndInstall(false, true);
  }, 2000);
});

autoUpdater.on("error", (error) => {
  log.error("Błąd aktualizacji:", error);

  if (!updateDownloaded) {
    updateInProgress = false;
    updateCheckFinished = true;

    if (updateCheckTimer) {
      clearTimeout(updateCheckTimer);
      updateCheckTimer = null;
    }

    showSplash("Uruchamianie PreCORD...");

    finishStartup();
  }
});

// URUCHAMIANIE

app.whenReady().then(() => {
  app.setAppUserModelId("com.precord.desktop");

  showSplash("Uruchamianie PreCORD...");

  createWindow();
  createTray();

  if (app.isPackaged) {
    autoUpdater.checkForUpdates().catch((error) => {
      log.error("Nie udało się sprawdzić aktualizacji:", error);

      updateCheckFinished = true;
      finishStartup();
    });

    updateCheckTimer = setTimeout(() => {
      if (!updateCheckFinished && !updateInProgress) {
        log.warn("Przekroczono czas sprawdzania aktualizacji.");

        updateCheckFinished = true;
        finishStartup();
      }
    }, 15000);
  } else {
    updateCheckFinished = true;
    finishStartup();
  }

  app.on("activate", () => {
    if (!mainWindow) {
      createWindow();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  // PreCORD pozostaje w zasobniku systemowym.
});