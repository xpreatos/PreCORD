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
const { execFile } = require("child_process");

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

// WYKRYWANIE GIER

const supportedGames = {
  "cs2.exe": "Counter-Strike 2",
  "csgo.exe": "Counter-Strike 2",
  "League of Legends.exe": "League of Legends",
  "VALORANT.exe": "VALORANT",
  "FortniteClient-Win64-Shipping.exe": "Fortnite",
  "GTA5.exe": "Grand Theft Auto V",
  "GTA5_Enhanced.exe": "Grand Theft Auto V Enhanced",
  "Cyberpunk2077.exe": "Cyberpunk 2077",
  "witcher3.exe": "The Witcher 3",
  "eurotrucks2.exe": "Euro Truck Simulator 2",
  "amtrucks.exe": "American Truck Simulator",
  "Minecraft.Windows.exe": "Minecraft",
};

let currentGameActivity = null;
let gameDetectionTimer = null;
let gameDetectionRunning = false;
// STEAM — AUTOMATYCZNE WYKRYWANIE GIER

let steamGameCache = [];
let steamCacheLastUpdate = 0;

// CACHE GRAFIK STEAM

const steamImageCache = new Map();

async function getSteamGameImage(appId) {
  if (!appId) return "";

  if (steamImageCache.has(appId)) {
    return steamImageCache.get(appId);
  }

  try {
    const response = await fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=english`
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = await response.json();

    const image = result?.[appId]?.success
      ? result[appId].data?.header_image || ""
      : "";

    steamImageCache.set(appId, image);

    log.info(`Grafika Steam ${appId}: ${image || "brak grafiki"}`);

    return image;
  } catch (error) {
    log.error(`Błąd pobierania grafiki Steam ${appId}:`, error);
    return "";
  }
}

function getSteamLibraries(processes) {
  const steamRoots = new Set();

  // Domyślna lokalizacja Steam
  steamRoots.add(
    path.join(
      process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
      "Steam"
    )
  );

  // Inne typowe lokalizacje
  if (process.env.ProgramFiles) {
    steamRoots.add(path.join(process.env.ProgramFiles, "Steam"));
  }

  // Wykrywanie lokalizacji działającego Steama
  for (const process of processes) {
    if ((process.Name || "").toLowerCase() === "steam.exe") {
      if (process.ExecutablePath) {
        steamRoots.add(path.dirname(process.ExecutablePath));
      }
    }
  }

  const libraries = new Set();

  for (const root of steamRoots) {
    if (!fs.existsSync(root)) continue;

    libraries.add(root);

    const libraryFile = path.join(
      root,
      "steamapps",
      "libraryfolders.vdf"
    );

    if (!fs.existsSync(libraryFile)) continue;

    try {
      const content = fs.readFileSync(libraryFile, "utf8");

      const matches = content.matchAll(
        /"path"\s+"([^"]+)"/g
      );

      for (const match of matches) {
        const libraryPath = match[1].replace(/\\\\/g, "\\");

        if (fs.existsSync(libraryPath)) {
          libraries.add(libraryPath);
        }
      }
    } catch (error) {
      log.error("Błąd odczytu bibliotek Steam:", error);
    }
  }

  return [...libraries];
}

function loadSteamGames(processes) {
  const now = Date.now();

  // Odświeżanie pamięci podręcznej co 60 sekund
  if (now - steamCacheLastUpdate < 60000) {
    return steamGameCache;
  }

  const games = [];

  const libraries = getSteamLibraries(processes);

  for (const library of libraries) {
    const steamAppsPath = path.join(library, "steamapps");

    if (!fs.existsSync(steamAppsPath)) continue;

    try {
      const files = fs.readdirSync(steamAppsPath);

      for (const file of files) {
        if (!/^appmanifest_\d+\.acf$/i.test(file)) continue;

        try {
          const manifestPath = path.join(steamAppsPath, file);
          const content = fs.readFileSync(manifestPath, "utf8");

          const nameMatch = content.match(/"name"\s+"([^"]+)"/);
          const installMatch = content.match(/"installdir"\s+"([^"]+)"/);

          if (!nameMatch || !installMatch) continue;

          const gameName = nameMatch[1];
          const installDir = installMatch[1];

          const installPath = path.join(
            steamAppsPath,
            "common",
            installDir
          );

          if (!fs.existsSync(installPath)) continue;

       games.push({
  appId: file.match(/\d+/)?.[0],
  name: gameName,
  installPath: path.resolve(installPath).toLowerCase(),
});
        } catch (error) {
          log.error("Błąd odczytu manifestu Steam:", file, error);
        }
      }
    } catch (error) {
      log.error("Błąd odczytu biblioteki Steam:", error);
    }
  }

  steamGameCache = games;
  steamCacheLastUpdate = now;

  log.info(`Załadowano ${games.length} gier Steam.`);

  return steamGameCache;
}

async function detectSteamGame(processes) {
  const games = loadSteamGames(processes);

  for (const process of processes) {
    if (!process.ExecutablePath) continue;

    const executablePath = path
      .resolve(process.ExecutablePath)
      .toLowerCase();

    const game = games.find((game) =>
      executablePath.startsWith(game.installPath + path.sep)
    );

    if (game) {
      const image = await getSteamGameImage(game.appId);

      return {
        name: game.name,
        image,
      };
    }
  }

  return null;
}
// SINGLE INSTANCE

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

// IPC

ipcMain.handle("precord:get-game-activity", () => {
  return currentGameActivity;
});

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

// SPLASH SCREEN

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

// WYKRYWANIE URUCHOMIONYCH GIER

function detectRunningGame() {
  if (gameDetectionRunning) return;

  gameDetectionRunning = true;

  execFile(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process | Select-Object Name, CommandLine, ExecutablePath | ConvertTo-Json -Compress",
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    },
    async (error, stdout) => {
      gameDetectionRunning = false;

      if (error) {
        log.error("Błąd wykrywania gier:", error);
        return;
      }

      let processes = [];

      try {
        processes = JSON.parse(stdout.trim() || "[]");

        if (!Array.isArray(processes)) {
          processes = [processes];
        }
      } catch (parseError) {
        log.error("Błąd odczytu procesów:", parseError);
        return;
      }

      let detectedGame = null;

// STEAM — AUTOMATYCZNE WYKRYWANIE GIER

const steamGame = await detectSteamGame(processes);

if (steamGame) {
  detectedGame = {
    name: steamGame.name,
    image: steamGame.image,
    startedAt: Date.now(),
  };
}




    // ZWYKŁE GRY

if (!detectedGame) {
  for (const process of processes) {
    const processName = (process.Name || "").toLowerCase();

    const supportedGame = Object.entries(supportedGames).find(
      ([name]) => name.toLowerCase() === processName
    );

    if (supportedGame) {
      let image = "";

      // AMERICAN TRUCK SIMULATOR
      if (processName === "amtrucks.exe") {
        image = await getSteamGameImage("270880");
      }

      // EURO TRUCK SIMULATOR 2
      if (processName === "eurotrucks2.exe") {
        image = await getSteamGameImage("227300");
      }

      detectedGame = {
        name: supportedGame[1],
        image,
        startedAt: Date.now(),
      };

      break;
    }
  }
}

      // MINECRAFT JAVA EDITION — SKLAUNCHER, FABRIC, FORGE, QUILT

      if (!detectedGame) {
        const minecraftProcess = processes.find((process) => {
          const processName = (process.Name || "").toLowerCase();
          const commandLine = (process.CommandLine || "").toLowerCase();

          if (
            processName !== "javaw.exe" &&
            processName !== "java.exe"
          ) {
            return false;
          }

          return (
            commandLine.includes("-dmcemu=net.minecraft.client.main.main") ||
            commandLine.includes("net.minecraft.client.main.main") ||
            commandLine.includes("cpw.mods.bootstraplauncher.bootstraplauncher") ||
            commandLine.includes("net.fabricmc.loader.impl.launch.knot.knotclient") ||
            commandLine.includes("org.quiltmc.loader.impl.launch.knot.knotclient")
          );
        });

if (minecraftProcess) {
  detectedGame = {
    name: "Minecraft: Java Edition",
    image: "https://gaming-cdn.com/images/products/442/616x353/minecraft-java-bedrock-edition-pc-cover.jpg?v=1787555845",
    startedAt: Date.now(),
  };
}
      }



    // AKTUALIZACJA AKTYWNOŚCI

const previousName = currentGameActivity?.name || null;
const previousImage = currentGameActivity?.image || "";

const newName = detectedGame?.name || null;
const newImage = detectedGame?.image || "";

if (
  previousName !== newName ||
  previousImage !== newImage
) {
  currentGameActivity = detectedGame;

  log.info(
    newName
      ? `Wykryto grę: ${newName}, grafika: ${newImage || "brak"}`
      : "Nie wykryto już uruchomionej gry."
  );

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(
      "precord:game-activity-changed",
      currentGameActivity
    );
  }
}
    }
  );
}

function startGameDetection() {
  if (gameDetectionTimer) return;

  detectRunningGame();

  gameDetectionTimer = setInterval(() => {
    detectRunningGame();
  }, 5000);
}

// OKNO GŁÓWNE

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

// TRAY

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

// OBSŁUGA AKTUALIZACJI

autoUpdater.on("checking-for-update", () => {
  log.info("Sprawdzanie aktualizacji...");
});

autoUpdater.on("update-available", (info) => {
  availableUpdateVersion = info.version;

  log.info("Znaleziono aktualizację:", info.version);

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

  availableUpdateVersion = app.getVersion();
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

// URUCHAMIANIE APLIKACJI

if (gotTheLock) {
  app.whenReady().then(() => {
    if (app.isPackaged) {
      app.setLoginItemSettings({
        openAtLogin: true,
        openAsHidden: true,
      });
    }

    app.setAppUserModelId("com.precord.desktop");

    // ŹRÓDŁA EKRANÓW I OKIEN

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

    startGameDetection();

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