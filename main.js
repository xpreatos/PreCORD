const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  desktopCapturer,
} = require("electron");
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
let availableUpdateVersion = null;

// SINGLE INSTANCE — tylko jedna instancja PreCORD

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }

    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }

    if (mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(true);
    }

    mainWindow.focus();
  });
}

ipcMain.handle("precord:get-version", () => {
  return app.getVersion();
});

ipcMain.handle("precord:get-update-status", () => {
  return {
    current: app.getVersion(),
    latest: availableUpdateVersion,
  };
});



ipcMain.on("precord:minimize", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.minimize();
  }
});

ipcMain.on("precord:maximize", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  if (mainWindow.isFullScreen()) {
    mainWindow.setFullScreen(false);
    mainWindow.maximize();
  } else if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on("precord:close", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }
});

// AKTUALIZACJE

autoUpdater.logger = log;
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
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

  const isDownloading = progress !== null;
  const isInstalling = title.toLowerCase().includes("instalowanie");

  const html = `
    <!DOCTYPE html>
    <html lang="pl">
    <head>
      <meta charset="UTF-8">
      <style>
        * {
          box-sizing: border-box;
        }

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
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 35px;
        }

        .logo {
          width: 100px;
          height: 100px;
          object-fit: contain;
          margin-bottom: 25px;
        }

        .brand {
          font-size: 21px;
          font-weight: 700;
          letter-spacing: 1px;
          margin-bottom: 35px;
        }

        .title {
          font-size: 20px;
          font-weight: 600;
          margin-bottom: 12px;
          text-align: center;
        }

        .subtitle {
          font-size: 13px;
          color: #888;
          text-align: center;
        }

        .progress-container {
          width: 280px;
          height: 5px;
          background: #292929;
          border-radius: 10px;
          margin-top: 25px;
          overflow: hidden;
        }

        .progress {
          height: 100%;
          width: ${progress === null ? 0 : progress}%;
          background: linear-gradient(90deg, #ff4545, #ffad46);
          border-radius: 10px;
          transition: width 0.2s ease;
        }

        .percentage {
          margin-top: 12px;
          font-size: 13px;
          color: #aaa;
        }

        .footer {
          position: absolute;
          bottom: 20px;
          font-size: 11px;
          color: #555;
        }
      </style>
    </head>

    <body>
      <div class="container">
        <img class="logo" src="${logo}">

        <div class="brand">PreCORD</div>

        <div class="title">${title}</div>

        <div class="subtitle">
          ${isDownloading
            ? "Trwa pobieranie aktualizacji. Nie wyłączaj aplikacji."
            : isInstalling
              ? "Trwa instalowanie nowej wersji. Nie wyłączaj aplikacji."
              : "Przygotowywanie aplikacji..."}
        </div>

        ${isDownloading ? `
          <div class="progress-container">
            <div class="progress"></div>
          </div>

          <div class="percentage">${progress}%</div>
        ` : ""}
      </div>

      <div class="footer">PreCORD Desktop</div>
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
  const remaining = Math.max(0, 2000 - elapsed);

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
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: "#111111",
    icon: path.join(__dirname, "precord-icon.ico"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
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
  availableUpdateVersion = info.version;
  log.info("Znaleziono aktualizację:", info.version);
  availableUpdateVersion = app.getVersion();

  updateInProgress = true;

  if (!startupFinished) {
    if (startupTimer) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }

    showSplash(`Znaleziono wersję ${info.version}...`);
  }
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

autoUpdater.on("update-downloaded", (info) => {
  log.info("Aktualizacja pobrana:", info.version);

  updateDownloaded = true;

  showSplash("Instalowanie aktualizacji...");

  isQuitting = true;

  setTimeout(() => {
    autoUpdater.quitAndInstall(true, true);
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

// AUTOMATYCZNE SPRAWDZANIE AKTUALIZACJI CO 3 MINUTY

function startPeriodicUpdateChecks() {
  setInterval(async () => {
    if (!app.isPackaged) return;
    if (updateInProgress || updateDownloaded) return;

    log.info("Automatyczne sprawdzanie aktualizacji...");

    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      log.error("Błąd automatycznego sprawdzania aktualizacji:", error);
    }
  }, 3 * 60 * 1000);
}



// URUCHAMIANIE

if (gotTheLock) {
  app.whenReady().then(() => {
    if (app.isPackaged) {
  app.setLoginItemSettings({
    openAtLogin: true,
    openAsHidden: true,
  });
}
    app.setAppUserModelId("com.precord.desktop");

    // Lista ekranów i okien dla własnego selektora PreCORD.
    ipcMain.handle("precord:get-screen-sources", async () => {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 480, height: 270 },
        fetchWindowIcons: true,
      });

      return sources.map((source) => ({
        id: source.id,
        name: source.name,
        thumbnail: source.thumbnail?.isEmpty()
          ? ""
          : source.thumbnail.toDataURL(),
      }));
    });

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

    if (app.isPackaged) {
  startPeriodicUpdateChecks();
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
}