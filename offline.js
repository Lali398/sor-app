(function () {
  'use strict';

  // ─── Offline banner injektálása ───────────────────────────
  const BANNER_ID = 'offlineBanner';
  const BADGE_ID  = 'offlineQueueBadge';

  function injectBanner() {
    if (document.getElementById(BANNER_ID)) return;

    const banner = document.createElement('div');
    banner.id = BANNER_ID;
    banner.innerHTML = `
      <span>Nincs internet, a mentett adatokat látod.</span>
      <span id="${BADGE_ID}" hidden></span>
      <button type="button" onclick="window.__offlineSync()">Szinkronizálás</button>
    `;
    document.body.appendChild(banner);
  }

  function showBanner() {
    document.body.classList.add('offline-mode'); // a sáv megjelenését a styles.css intézi
  }

  function hideBanner() {
    document.body.classList.remove('offline-mode');
  }

  function updateBadge(count) {
    const badge = document.getElementById(BADGE_ID);
    if (!badge) return;
    badge.hidden = !count;
    badge.textContent = count;
    badge.title = `${count} mentett módosítás vár szinkronizálásra`;
  }

  // ─── Queue számának lekérése a SW-tól ────────────────────
  function refreshQueueCount() {
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'GET_QUEUE_COUNT' });
    }
  }

  // ─── Manuális szinkronizálás ──────────────────────────────
  window.__offlineSync = function () {
    if (!navigator.onLine) {
      showToast('Még nincs internet. A szinkronizálás megvárja, amíg visszajön.', 'error');
      return;
    }
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'FORCE_SYNC' });
      showToast('Szinkronizálás folyamatban...');
    }
  };

  // ─── Értesítés az app saját buborékjával ─────────────────
  function showToast(message, type = 'info') {
    window.showToast?.(message, { type });
  }

  // ─── Online / Offline eseménykezelők ─────────────────────
  function handleOffline() {
    console.log('[Offline.js] Offline állapot detektálva');
    showBanner();
    refreshQueueCount();
  }

  function handleOnline() {
    console.log('[Offline.js] Online állapot visszaállt');
    hideBanner();

    // Automatikus szinkronizálás, ha vannak queue-olt kérések
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'FORCE_SYNC' });
    }
  }

  window.addEventListener('offline', handleOffline);
  window.addEventListener('online',  handleOnline);

  // ─── SW üzenetek fogadása ────────────────────────────────
  navigator.serviceWorker?.addEventListener('message', (event) => {
    const { type, count } = event.data || {};

    if (type === 'QUEUE_COUNT') {
      updateBadge(count);
    }

    if (type === 'SYNC_SUCCESS') {
      showToast('Szinkronizálás sikeres, az adatok elküldve!', 'success');
      refreshQueueCount(); // Frissítjük a badge-et
    }

    if (type === 'SYNC_COMPLETE') {
      showToast('Szinkronizálás befejezve!', 'success');
      updateBadge(0);
      // Adatok újra betöltése, ha az alkalmazás ezt támogatja
      if (typeof window.loadAllData === 'function')       window.loadAllData();
      if (typeof window.loadBeers === 'function')         window.loadBeers();
      if (typeof window.loadInitialData === 'function')   window.loadInitialData();
    }
  });

  // ─── Inicializálás DOM betöltés után ─────────────────────
  function init() {
    injectBanner();

    // Ha már offline vagyunk indításkor
    if (!navigator.onLine) {
      showBanner();
    }

    // Queue count lekérése indításkor
    refreshQueueCount();

    // Service Worker frissítések kezelése
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        console.log('[Offline.js] Service Worker frissítve – oldal újratöltése...');
        // Csak akkor töltjük újra, ha a felhasználó nem gépel
        if (document.activeElement?.tagName !== 'INPUT' &&
            document.activeElement?.tagName !== 'TEXTAREA') {
          window.location.reload();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
