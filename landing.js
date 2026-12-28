// ============================================================
// NYITÓOLDAL – belépő ablak, felúszó kártyák, kipróbálható pohár
// ============================================================
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const modal = $('authModal');
    const guestView = $('guestView');

    // ---------- Belépő ablak ----------

    window.openAuthModal = function (mode) {
        const isRegister = mode === 'register';
        $('loginCard').classList.toggle('active', !isRegister);
        $('registerCard').classList.toggle('active', isRegister);
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        document.documentElement.style.overflow = 'hidden'; // mögötte ne görgessen az oldal
    };

    window.closeAuthModal = function () {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        document.documentElement.style.overflow = '';
    };

    document
        .querySelectorAll('[data-auth-open]')
        .forEach((button) => button.addEventListener('click', () => window.openAuthModal(button.dataset.authOpen)));
    modal.addEventListener('click', (e) => e.target === modal && window.closeAuthModal());
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('active')) window.closeAuthModal();
    });

    // Sikeres belépéskor a vendég nézet eltűnik: ilyenkor az ablak is bezárul
    new MutationObserver(() => guestView.style.display === 'none' && window.closeAuthModal()).observe(guestView, {
        attributes: true,
        attributeFilter: ['style']
    });

    // ---------- Görgetésre felúszó kártyák ----------

    const observer = new IntersectionObserver(
        (entries) =>
            entries.forEach(({ isIntersecting, target }) => {
                if (!isIntersecting) return;
                target.classList.add('in-view');
                observer.unobserve(target);
            }),
        { threshold: 0.18, rootMargin: '0px 0px -8% 0px' }
    );
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

    // ---------- Kipróbálható pohár: a pontok töltik, a gombok cserélik ----------

    const DEMO_TYPES = [
        ['IPA', 'Sör'],
        ['Koktél', 'Koktél'],
        ['Bor', 'Bor'],
        ['Whisky', 'Whisky']
    ];
    const fillGlass = SorUi.vessel($('secretAdminTrigger'));
    const inputs = [...$('demoScores').querySelectorAll('input')];
    const hero = guestView.querySelector('.hero');
    let demoType = 'IPA';

    function renderDemo() {
        const scores = inputs.map((input) => Math.min(10, Math.max(0, Number(input.value) || 0)));
        fillGlass(scores.reduce((sum, score) => sum + score, 0) / scores.length, demoType);
    }

    function pickDemoType(type) {
        demoType = type;
        $('demoTypes')
            .querySelectorAll('button')
            .forEach((button) => button.setAttribute('aria-pressed', button.dataset.type === type));
        hero.classList.toggle('dr', type !== 'IPA');
        hero.querySelector('canvas').dataset.fruit = SorUi.LOOKS[type].fruit || ''; // italnál gyümölcs száll buborék helyett
        renderDemo();
    }

    $('demoTypes').innerHTML = DEMO_TYPES.map(
        ([type, label]) =>
            `<button type="button" class="chip" data-type="${type}" style="--c: ${SorUi.LOOKS[type].color}"><i></i>${label}</button>`
    ).join('');
    $('demoTypes').addEventListener('click', (e) => {
        const button = e.target.closest('button');
        if (button) pickDemoType(button.dataset.type);
    });
    document.querySelectorAll('#demoScores .score-row').forEach((row) => SorUi.initScoreRow(row));
    $('demoScores').addEventListener('input', renderDemo);
    pickDemoType('IPA');
})();
