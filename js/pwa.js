// Registro del service worker e instalación de la PWA.

export function initPWA({ onInstallAvailable = null, onInstalled = null, onUpdateAvailable = null } = {}) {
  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    onInstallAvailable?.(async () => {
      if (!deferredPrompt) return false;
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferredPrompt = null;
      return choice.outcome === 'accepted';
    });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    onInstalled?.();
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .then((registration) => {
          const notify = (worker) => {
            if (!worker || !navigator.serviceWorker.controller) return;
            onUpdateAvailable?.(() => worker.postMessage({ type: 'SKIP_WAITING' }));
          };

          if (registration.waiting) notify(registration.waiting);

          registration.addEventListener('updatefound', () => {
            const worker = registration.installing;
            if (!worker) return;
            worker.addEventListener('statechange', () => {
              if (worker.state === 'installed') notify(worker);
            });
          });

          registration.update().catch(() => {});
        })
        .catch(() => {
          // Sin SW el juego sigue funcionando online.
        });
    });
  }

  return {
    isStandalone() {
      return (
        window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
      );
    },
  };
}
