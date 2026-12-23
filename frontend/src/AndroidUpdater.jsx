
import { useState, useEffect, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { FileTransfer } from "@capacitor/file-transfer";
import { FileOpener } from "@capgo/capacitor-file-opener";

const RELEASE_URL =
  "https://api.github.com/repos/xpreatos/PreCORD/releases/latest";

const APK_NAME = "PreCORD.apk";
const APK_CONTENT_TYPE = "application/vnd.android.package-archive";

function parseVersion(version) {
  const clean = String(version || "").trim().replace(/^v/i, "");
  const match = clean.match(/^(\d+(?:\.\d+)*)(?:[-+].*)?$/);

  if (!match) return null;

  return match[1].split(".").map(Number);
}

function compareVersions(a, b) {
  const first = parseVersion(a);
  const second = parseVersion(b);

  if (!first || !second) return null;

  for (let i = 0; i < Math.max(first.length, second.length); i++) {
    const x = first[i] ?? 0;
    const y = second[i] ?? 0;

    if (x > y) return 1;
    if (x < y) return -1;
  }

  return 0;
}

export default function AndroidUpdater() {
  const isAndroid = Capacitor.getPlatform() === "android";

  const [release, setRelease] = useState(null);
  const [currentVersion, setCurrentVersion] = useState("");
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("checking");
  const [error, setError] = useState("");

  const checkForUpdate = useCallback(async () => {
    if (!isAndroid) return;

    try {
      setStatus("checking");
      setError("");
      setRelease(null);

      const appInfo = await App.getInfo();
      setCurrentVersion(appInfo.version || "");

      const response = await fetch(RELEASE_URL, {
        headers: {
          Accept: "application/vnd.github+json",
        },
      });

      if (!response.ok) {
        throw new Error(
          response.status === 404
            ? "Nie znaleziono wydania na GitHubie."
            : `GitHub zwrócił błąd HTTP ${response.status}.`
        );
      }

      const data = await response.json();

      if (data.draft || data.prerelease) {
        throw new Error("Najnowsze wydanie nie jest stabilną wersją.");
      }

      const latestVersion = String(data.tag_name || "").replace(/^v/i, "");
      const comparison = compareVersions(
        latestVersion,
        appInfo.version
      );

      if (comparison === null) {
        throw new Error("Nieprawidłowy numer wersji aplikacji lub wydania.");
      }

      if (comparison <= 0) {
        setStatus("up-to-date");
        return;
      }

      const apk = data.assets?.find(
        (asset) =>
          asset.name === APK_NAME &&
          asset.state === "uploaded" &&
          asset.size > 100000 &&
          typeof asset.browser_download_url === "string" &&
          asset.browser_download_url.startsWith("https://")
      );

      if (!apk) {
        throw new Error(
          "Nowa wersja istnieje, ale nie znaleziono prawidłowego pliku PreCORD.apk. Spróbuj ponownie później."
        );
      }

      setRelease({
        version: latestVersion,
        url: apk.browser_download_url,
        size: apk.size,
      });

      setStatus("available");
    } catch (err) {
      console.error("Aktualizator PreCORD:", err);
      setError(err.message || "Nie udało się sprawdzić aktualizacji.");
      setStatus("error");
    }
  }, [isAndroid]);

  useEffect(() => {
    checkForUpdate();
  }, [checkForUpdate]);

  async function downloadUpdate() {
    if (!release || status === "downloading") return;

    let progressListener = null;

    try {
      setStatus("downloading");
      setProgress(0);
      setError("");

      const fileInfo = await Filesystem.getUri({
        directory: Directory.Cache,
        path: APK_NAME,
      });

      // Usuń pozostałość po poprzednim pobieraniu.
      try {
        await Filesystem.deleteFile({
          directory: Directory.Cache,
          path: APK_NAME,
        });
      } catch {
        // Plik może jeszcze nie istnieć.
      }

      progressListener = await FileTransfer.addListener(
        "progress",
        (event) => {
          if (event.contentLength > 0) {
            const percentage = Math.round(
              (event.bytes / event.contentLength) * 100
            );

            setProgress(Math.max(0, Math.min(99, percentage)));
          }
        }
      );

      await FileTransfer.downloadFile({
        url: release.url,
        path: fileInfo.uri,
        progress: true,
      });

      const downloadedFile = await Filesystem.stat({
        directory: Directory.Cache,
        path: APK_NAME,
      });

      if (!downloadedFile.size || downloadedFile.size < 100000) {
        throw new Error("Pobrany plik APK jest niekompletny.");
      }

      if (downloadedFile.size !== release.size) {
        throw new Error(
          "Rozmiar pobranego APK nie zgadza się z plikiem na GitHubie."
        );
      }

      setProgress(100);
      setStatus("installing");

      await FileOpener.open({
        filePath: fileInfo.uri,
        contentType: APK_CONTENT_TYPE,
      });

      setStatus("waiting");
    } catch (err) {
      console.error("Pobieranie aktualizacji:", err);

      setError(
        err.message || "Nie udało się pobrać lub otworzyć aktualizacji."
      );

      setStatus("error");
    } finally {
      if (progressListener) {
        try {
          await progressListener.remove();
        } catch (err) {
          console.warn("Nie udało się usunąć listenera:", err);
        }
      }
    }
  }

  if (!isAndroid) return null;

  if (status === "checking" || status === "up-to-date") {
    return null;
  }

  const panelStyle = {
    position: "fixed",
    zIndex: 99999,
    left: 16,
    right: 16,
    bottom: 20,
    padding: 18,
    borderRadius: 14,
    background: "#191919",
    border: "1px solid #383838",
    color: "#fff",
    fontFamily: "Inter, sans-serif",
    boxShadow: "0 10px 40px rgba(0,0,0,.45)",
  };

  const buttonStyle = {
    width: "100%",
    padding: 12,
    marginTop: 14,
    border: "none",
    borderRadius: 9,
    background: "#ff4545",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
  };

  return (
    <div style={panelStyle}>
      <div style={{ fontSize: 17, fontWeight: 800 }}>
        Aktualizacja PreCORD
      </div>

      {status === "available" && (
        <>
          <p>
            Dostępna jest nowa wersja: <b>{release.version}</b>
          </p>

          <p style={{ color: "#aaa", fontSize: 12 }}>
            Obecna wersja: {currentVersion}
          </p>

          <button style={buttonStyle} onClick={downloadUpdate}>
            Pobierz i zainstaluj
          </button>
        </>
      )}

      {status === "downloading" && (
        <>
          <p>Pobieranie aktualizacji: {progress}%</p>

          <div
            style={{
              height: 7,
              background: "#333",
              borderRadius: 10,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${progress}%`,
                background: "#ff4545",
                transition: "width .15s",
              }}
            />
          </div>
        </>
      )}

      {status === "installing" && (
        <p>Przygotowywanie instalatora Androida...</p>
      )}

      {status === "waiting" && (
        <p>
          Instalator został uruchomiony. Dokończ aktualizację
          w systemie Android.
        </p>
      )}

      {status === "error" && (
        <>
          <p style={{ color: "#ff7777" }}>{error}</p>

          <button style={buttonStyle} onClick={checkForUpdate}>
            Sprawdź ponownie
          </button>
        </>
      )}
    </div>
  );
}
