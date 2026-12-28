/**
 * "A Pince Titka" – rejtett feladatlánc
 * 10 lépéses lánc az Eredmények tab-tól a végső unlock-ig
 */
(function () {
  'use strict';

  /* ─────────────────── KONFIGURÁCIÓ ─────────────────── */
  const PROGRESS_KEY   = 'pince_titka_step';
  const DONE_KEY       = 'pince_titka_done';
  const ACH_ID         = 'easter_pince_titka';

  const HINTS = [
    // [0] step 1 lépés után megjelenik
    'Minden nagy utazás egy első kortyal kezdődik... melyik volt a tied?',
    // [1] step 2 után
    'Az idő megáll egy pillanatra... de te messzebbre jutottál. Mi volt a csúcsod?',
    // [2] step 3 után
    'Az arany megvan. De a mélység is tanít... mi volt a legnagyobb csalódásod?',
    // [3] step 4 után
    'Végletek közt az egyensúly... hol látod magad egészben?',
    // [4] step 5 után
    'Az érzékeid feltérképezve. De mikor vagy a legszenvedélyesebb?',
    // [5] step 6 után
    'Az idő kerekét nem lehet visszaforgatni... bízd a véletlenre!',
    // [6] step 7 után
    'A véletlen szólt. Most te szólj... ajánlj valamit a közösségnek!',
    // [7] step 8 után
    'Az ajánlásod megvan. Van még egy üzeneted... küldj egyet a jövőnek!',
    // [8] step 9 után
    'A dicsőség örök. Már csak egy titkot őrzöl... nézz a tükörbe!',
  ];

  /* ─────────────────── ÁLLAPOT ─────────────────── */
  function getStep()  { try { return parseInt(localStorage.getItem(PROGRESS_KEY) || '0'); } catch { return 0; } }
  function setStep(n) { try { localStorage.setItem(PROGRESS_KEY, String(n)); } catch {} }
  function isDone()   { try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return false; } }
  function markDone() { try { localStorage.setItem(DONE_KEY, '1'); } catch {} }

  /* ─────────────────── LÉPÉS ELŐREHALADÁS ─────────────────── */
  function tryAdvance(expectedStep) {
    if (isDone() && expectedStep === 1) return;   // már teljesítve
    const cur = getStep();
    if (cur !== expectedStep - 1) return;          // nem a helyes sorrend

    setStep(expectedStep);

    if (expectedStep < 10) {
      showEggToast(HINTS[expectedStep - 1]);
    } else {
      triggerFinalUnlock();
    }
  }

  // A titkos kupak: zárva kérdőjel, a végén "Pince" felirat
  const eggCap = (unlocked) => SorUi.cap(unlocked ? 'Pince' : '?', { unlocked, progress: getStep() / 10, color: '#8fa0ff' });

  /* ─────────────────── TOAST ÜZENET ─────────────────── */
  function showEggToast(msg) {
    let old = document.getElementById('pinceToast');
    if (old) old.remove();

    const t = document.createElement('div');
    t.id = 'pinceToast';
    t.className = 'toast';
    t.innerHTML = `${eggCap(true)}<span>${msg}</span>`;
    document.getElementById('toasts').append(t);
    setTimeout(() => {
      t.classList.add('hiding');
      setTimeout(() => t.remove(), 500);
    }, 6000);
  }

  /* ─────────────────── VÉGSŐ UNLOCK ─────────────────── */
  function triggerFinalUnlock() {
    markDone();

    // 1) Confetti robbanás
    if (typeof confetti === 'function') {
      const burst = (origin) => confetti({
        particleCount: 150, spread: 100, origin,
        colors: ['#ffbf1f', '#ff7a5c', '#8fa0ff', '#ffefd2']
      });
      burst({ y: 0.7, x: 0.3 });
      setTimeout(() => burst({ y: 0.5, x: 0.7 }), 300);
      setTimeout(() => burst({ y: 0.6, x: 0.5 }), 600);
    }

    // 2) Achievement unlock (az app belső rendszerén keresztül)
    unlockEasterAchievement();

    // 3) Üdvözlő modal
    setTimeout(() => showUnlockModal(), 800);
  }

  function unlockEasterAchievement() {
    try {
      let userData = JSON.parse(localStorage.getItem('userData'));
      if (!userData) return;
      if (!userData.achievements) userData.achievements = { unlocked: [] };
      if (!userData.achievements.unlocked) userData.achievements.unlocked = [];

      const alreadyUnlocked = userData.achievements.unlocked.some(a => a.id === ACH_ID);
      if (!alreadyUnlocked) {
        userData.achievements.unlocked.push({ id: ACH_ID, unlockedAt: new Date().toISOString() });
        localStorage.setItem('userData', JSON.stringify(userData));

        // Mentés a cloudba az app saját függvényével
        if (typeof saveAchievementsToCloud === 'function') {
          saveAchievementsToCloud(userData.achievements, userData.badge).catch(() => {});
        }
      }

      // Frissíti az achievement gridet
      if (typeof renderAchievements === 'function') {
        renderAchievements();
      }
    } catch (e) {
      console.warn('A te titkod– achievement save hiba:', e);
    }
  }

  function showUnlockModal() {
    let old = document.getElementById('pinceModal');
    if (old) old.remove();

    const m = document.createElement('div');
    m.id = 'pinceModal';
    m.className = 'modal-overlay active';
    m.innerHTML = `
      <div class="modal-content small center">
        <div class="egg-cap">${eggCap(true)}</div>
        <h2>Megfejtetted a Pince Titkát!</h2>
        <p>Végigjártad mind a tíz lépést, a titkos kupak a tiéd. Gratulálunk!</p>
        <button type="button" class="btn" onclick="document.getElementById('pinceModal').remove()">Köszönöm!</button>
      </div>
    `;
    document.body.appendChild(m);
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
  }

  /* ═══════════════════════════════════════════════
       ACHIEVEMENT KÁRTYA INJEKTÁLÁS
  ═══════════════════════════════════════════════ */
  function injectSecretCard() {
    const grid = document.getElementById('achievementsGrid');
    if (!grid) return;
    if (grid.querySelector(`[data-egg-card="1"]`)) return; // már benne van

    const done = isDone();
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `achi-card ${done ? 'unlocked' : ''}`;
    card.setAttribute('data-egg-card', '1');
    card.innerHTML = done
      ? `<span class="achi-flip">${eggCap(true)}</span>A Pince Titka<small>Megvan</small>`
      : `<span class="achi-flip">${eggCap(false)}</span>Titok rejtőzik itt<small>Fedezd fel a pincét!</small>`;

    card.addEventListener('click', () => {
      if (isDone()) {
        showEggToast('A Pince Titkát már megfejtetted!');
        return;
      }
      tryAdvance(1);
    });

    // Mindig az első helyre kerül a gridben
    grid.insertBefore(card, grid.firstChild);
  }

  /* ═══════════════════════════════════════════════
       STEP 2 – Dátum szerint rendezés növekvő (legrégebbi elöl)
       STEP 3 – Átlag szerint rendezés csökkenő (legjobb elöl)
       STEP 4 – Átlag szerint rendezés növekvő (legrosszabb elöl)
  ═══════════════════════════════════════════════ */
  function hookSorting() {
    const selectors = [
      '#user-beers-content .sortable',
      '#user-drinks-content .sortable'
    ];

    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(header => {
        if (header.dataset.eggSortBound) return;
        header.dataset.eggSortBound = '1';

        header.addEventListener('click', () => {
          const column = header.dataset.sort;
          // Kis delay: updateSortArrows után olvassuk a CSS osztályt
          setTimeout(() => {
            const isAsc  = header.classList.contains('sort-asc');
            const isDesc = header.classList.contains('sort-desc');

            if (column === 'date' && isAsc)  tryAdvance(2); // legrégebbi elöl
            if (column === 'avg'  && isDesc) tryAdvance(3); // legjobb elöl
            if (column === 'avg'  && isAsc)  tryAdvance(4); // legrosszabb elöl
          }, 50);
        });
      });
    });
  }

  // Megtartjuk üresen, hogy a többi hívás ne törjön el
  function markSpecialCells() {}

  /* ═══════════════════════════════════════════════
       STEP 5 – Radar chart kattintás (Ízvilág)
       STEP 6 – Activity chart kattintás (Idővonal)
  ═══════════════════════════════════════════════ */
  function attachChartListeners() {
    const radar    = document.getElementById('statRadarChart');
    const activity = document.getElementById('statActivityChart');

    if (radar && !radar.dataset.eggBound) {
      radar.dataset.eggBound = '1';
      radar.style.cursor = 'pointer';
      radar.addEventListener('click', () => tryAdvance(5));
    }
    if (activity && !activity.dataset.eggBound) {
      activity.dataset.eggBound = '1';
      activity.style.cursor = 'pointer';
      activity.addEventListener('click', () => tryAdvance(6));
    }
  }

  /* ═══════════════════════════════════════════════
       STEP 7 – Sorsoló pörgetés
  ═══════════════════════════════════════════════ */
  function hookRoulette() {
    if (typeof window.startRoulette !== 'function') return;
    if (window._eggRouletteHooked) return;
    window._eggRouletteHooked = true;

    const original = window.startRoulette;
    window.startRoulette = function (...args) {
      tryAdvance(7);
      return original.apply(this, args);
    };
  }

  /* ═══════════════════════════════════════════════
       STEP 8 – Új Ajánlás modal megnyitása
  ═══════════════════════════════════════════════ */
  function hookRecModal() {
    if (typeof window.openRecModal !== 'function') return;
    if (window._eggRecHooked) return;
    window._eggRecHooked = true;

    const original = window.openRecModal;
    window.openRecModal = function (...args) {
      tryAdvance(8);
      return original.apply(this, args);
    };
  }

  /* ═══════════════════════════════════════════════
       STEP 9 – Dicsőségfal cím kattintás
  ═══════════════════════════════════════════════ */
  function attachHallOfFameListener() {
    const hall = document.querySelector('.hall-header h2');
    if (!hall || hall.dataset.eggBound) return;
    hall.dataset.eggBound = '1';
    hall.style.cursor = 'pointer';
    hall.addEventListener('click', () => tryAdvance(9));
  }

  /* ═══════════════════════════════════════════════
       STEP 10 – Avatar / Iniciálé kattintás (Fiókom tab)
  ═══════════════════════════════════════════════ */
  function injectAvatarIntoAccount() {
    const accountPanel = document.getElementById('user-account-content');
    if (!accountPanel) return;
    if (accountPanel.querySelector('#eggAvatarCard')) return;

    try {
      const userData = JSON.parse(localStorage.getItem('userData'));
      if (!userData) return;

      const name   = userData.name || '?';
      const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      const email  = userData.email || '';

      const card = document.createElement('div');
      card.id = 'eggAvatarCard';
      card.className = 'egg-account';
      card.innerHTML = `
        <button type="button" class="avatar" id="eggAvatarBubble" title="Nézz a tükörbe...">${escapeHtmlLocal(initials)}</button>
        <div><b>${escapeHtmlLocal(name)}</b><span>${escapeHtmlLocal(email)}</span></div>
      `;

      const bubble = card.querySelector('#eggAvatarBubble');
      bubble.addEventListener('click', () => tryAdvance(10));

      // Első gyerekként szúrjuk be a section-ba
      const firstSection = accountPanel.querySelector('section');
      if (firstSection) {
        const cardHeader = firstSection.querySelector('.card-header');
        if (cardHeader && cardHeader.nextSibling) {
          firstSection.insertBefore(card, cardHeader.nextSibling);
        } else {
          firstSection.prepend(card);
        }
      } else {
        accountPanel.prepend(card);
      }
    } catch (e) {
      console.warn('A te titkod – avatar inject hiba:', e);
    }
  }

  function escapeHtmlLocal(str) {
    return String(str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ═══════════════════════════════════════════════
       RENDERACHIEVEMENTS HOOK
  ═══════════════════════════════════════════════ */
  function hookRenderAchievements() {
    if (typeof window.renderAchievements !== 'function') return;
    if (window._eggAchHooked) return;
    window._eggAchHooked = true;

    const original = window.renderAchievements;
    window.renderAchievements = function (...args) {
      original.apply(this, args);
      // Kis delay, hogy a grid biztosan ki legyen töltve
      setTimeout(injectSecretCard, 50);
    };
  }

  /* ═══════════════════════════════════════════════
       MEGFIGYELŐK ÉS PERIÓDIKUS ELLENŐRZÉSEK
  ═══════════════════════════════════════════════ */

  // Navigáció figyelése (tab váltáskor újra hoookoljuk a dolgokat)
  function onTabSwitch() {
    setTimeout(() => {
      hookRoulette();
      hookRecModal();
      hookSorting();
      attachChartListeners();
      attachHallOfFameListener();
      injectAvatarIntoAccount();
    }, 200);
  }

  // Nav item klikk megfigyelés
  function watchNavClicks() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', onTabSwitch);
    });
  }

  /* ═══════════════════════════════════════════════
       INDÍTÁS
  ═══════════════════════════════════════════════ */
  function init() {
    hookRenderAchievements();
    hookRoulette();
    hookRecModal();
    hookSorting();
    watchNavClicks();
    attachChartListeners();
    attachHallOfFameListener();
    injectAvatarIntoAccount();

    // Achievements grid folyamatos figyelése
    const achGrid = document.getElementById('achievementsGrid');
    if (achGrid) {
      new MutationObserver(() => {
        injectSecretCard();
      }).observe(achGrid, { childList: true });
    }

    // Chart-ok utólagos beillesztésének figyelése
    new MutationObserver(() => {
      attachChartListeners();
      attachHallOfFameListener();
      injectAvatarIntoAccount();
    }).observe(document.body, { childList: true, subtree: true });

    console.log('A te titkod – Easter egg aktív. Haladás:', getStep(), '/ 10');
  }

  // DOM kész után indul
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Ha már kész, kis delay hogy a js.js is betöltődjön
    setTimeout(init, 300);
  }

})();
