// Install and update controls for the same website when opened in a browser
// or from a mobile home screen.
export function initPwa() {
  const button = document.querySelector("#install-app");
  const info = document.querySelector("#install-info");
  const status = document.querySelector("#offline-status");
  const update = document.querySelector("#app-update");
  const mode = matchMedia("(display-mode: standalone)");
  let deferredPrompt = null;
  let ready = false;
  let applyingUpdate = false;

  function syncMode() {
    const installed = mode.matches || navigator.standalone === true;
    document.body.classList.toggle("installed-app", installed);
    button.hidden = installed || !window.isSecureContext;
  }
  function showStatus() {
    status.hidden = false;
    status.classList.toggle("ready", ready);
    status.textContent = ready
      ? navigator.onLine
        ? "Offline ready"
        : "Working offline"
      : navigator.onLine
        ? "Preparing offline mode…"
        : "Offline setup requires a connection";
  }
  function refreshInstall() {
    deferredPrompt = null;
    syncMode();
  }
  syncMode();
  mode.addEventListener?.("change", syncMode);
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    syncMode();
  });
  window.addEventListener("appinstalled", () => {
    refreshInstall();
    button.hidden = true;
  });
  button.onclick = async () => {
    if (!deferredPrompt) {
      info.showModal();
      return;
    }
    const prompt = deferredPrompt;
    deferredPrompt = null;
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      info.showModal();
    }
  };
  document.querySelector("#install-close").onclick = () => info.close();
  if (
    !("serviceWorker" in navigator) ||
    !window.isSecureContext ||
    !import.meta.env.PROD
  ) {
    button.hidden = true;
    return;
  }
  window.addEventListener("online", showStatus);
  window.addEventListener("offline", showStatus);
  showStatus();
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (applyingUpdate) {
      location.reload();
      return;
    }
    if (navigator.serviceWorker.controller) {
      ready = true;
      showStatus();
    }
  });

  (async () => {
    try {
      const root = new URL("./", document.baseURI);
      const registration = await navigator.serviceWorker.register(
        new URL("sw.js", root),
        {
          scope: root.pathname,
          updateViaCache: "none",
        },
      );
      const advertiseUpdate = () => {
        update.hidden =
          !registration.waiting || !navigator.serviceWorker.controller;
      };
      advertiseUpdate();
      function watchInstall() {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          advertiseUpdate();
          if (
            worker.state === "redundant" &&
            !navigator.serviceWorker.controller
          ) {
            status.textContent = "Offline setup unavailable";
            status.hidden = false;
          }
        });
      }
      watchInstall();
      registration.addEventListener("updatefound", watchInstall);
      update.onclick = () => {
        if (!registration.waiting) return;
        applyingUpdate = true;
        update.disabled = true;
        update.textContent = "Updating…";
        registration.waiting.postMessage("SKIP_WAITING");
      };
      await navigator.serviceWorker.ready;
      // If a previously installed service worker already controls this page,
      // the complete app cache is ready. First installs use controllerchange.
      ready = Boolean(navigator.serviceWorker.controller);
      showStatus();
      advertiseUpdate();
    } catch (error) {
      console.warn("Offline installation unavailable", error);
      status.textContent = "Offline setup unavailable";
      status.hidden = false;
    }
  })();
}
