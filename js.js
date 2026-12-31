/* ============================================================
   ITALAPP – fő alkalmazáslogika
   Felépítés: segédfüggvények → alap UI → belépés → nézetek →
   adatok → listák → statisztika → visszatekintő → modalok →
   közösségi funkciók → beállítások → admin → indítás
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
    'use strict';

    // ============================================================
    // SEGÉDFÜGGVÉNYEK
    // ============================================================

    const $ = (id) => document.getElementById(id);

    const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);

    // Szöveg biztonságos átadása inline onclick="fn(...)" attribútumban (az aposztróf sem töri el)
    const toJsArg = (value) => escapeHtml(JSON.stringify(String(value ?? '')));

    // A táblázatból tizedesvesszős szám is érkezhet ("7,5")
    const toNumber = (value) => parseFloat(String(value ?? '').replace(',', '.')) || 0;
    const sumBy = (items, getValue) => items.reduce((sum, item) => sum + getValue(item), 0);
    const averageOf = (items) => (items.length ? sumBy(items, (item) => toNumber(item.avg)) / items.length : 0);
    const itemName = (item) => item.beerName || item.drinkName;
    const itemAbv = (item) => toNumber(item.beerPercentage || item.drinkPercentage);
    const formatDate = (date, fallback) => (date ? new Date(date).toLocaleDateString('hu-HU') : fallback);
    // Szám magyarosan, tizedesvesszővel; digits nélkül annyi jeggyel, ahogy rögzítették
    const formatNumber = (value, digits) =>
        String(digits === undefined ? (value ?? 0) : toNumber(value).toFixed(digits)).replace('.', ',');
    const capitalize = (word) => word[0].toUpperCase() + word.slice(1);
    const pad2 = (number) => String(number).padStart(2, '0');

    function countBy(items, getKey) {
        const counts = {};
        items.forEach((item) => {
            const key = getKey(item);
            counts[key] = (counts[key] || 0) + 1;
        });
        return counts;
    }

    // [kulcs, darab] párok csökkenő sorrendben
    const rankedCounts = (items, getKey) => Object.entries(countBy(items, getKey)).sort((a, b) => b[1] - a[1]);
    const labelsOf = (entries) => entries.map(([label]) => label);

    // Dátum biztonságos konvertálása ("2023-10-10 12:00:00" és "2023. 10. 10." is érkezhet)
    function parseBeerDate(value) {
        if (!value) return null;
        for (const candidate of [String(value).replace(' ', 'T'), value]) {
            const date = new Date(candidate);
            if (!isNaN(date.getTime())) return date;
        }
        return null;
    }

    // Az év hányadik hete (heti bontású grafikonokhoz)
    function weekOfYear(date) {
        const jan1 = new Date(date.getFullYear(), 0, 1);
        return Math.ceil(((date - jan1) / 86400000 + jan1.getDay() + 1) / 7);
    }

    // --- Bejelentkezett felhasználó (localStorage) ---
    function getUserData() {
        try {
            return JSON.parse(localStorage.getItem('userData'));
        } catch {
            return null;
        }
    }
    const setUserData = (data) => localStorage.setItem('userData', JSON.stringify(data));
    function patchUserData(changes) {
        const userData = getUserData();
        if (userData) setUserData({ ...userData, ...changes });
    }

    // --- Szerverhívás: minden kérés ezen az egy helyen megy át ---
    async function api(action, payload = {}, { auth = true } = {}) {
        const headers = { 'Content-Type': 'application/json' };
        if (auth) headers.Authorization = `Bearer ${localStorage.getItem('userToken')}`;

        const response = await fetch('/api/sheet', {
            method: 'POST',
            headers,
            body: JSON.stringify({ action, ...payload })
        });
        if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw Object.assign(new Error(body.error || ''), { status: response.status, details: body });
        }
        return response.json();
    }

    // Hiba kiírása; lejárt munkamenetnél kiléptet
    function handleApiError(error, fallbackMessage) {
        console.error(fallbackMessage, error);
        if (error.status === 401) {
            showError('A munkameneted lejárt, kérlek jelentkezz be újra.');
            setTimeout(switchToGuestView, 2000);
            return;
        }
        showError(error.message || fallbackMessage);
    }

    // --- Értesítések ---
    const TOAST_ICONS = { success: 'check', error: 'warn', info: 'beer' };

    function showToast(content, { type = 'info', duration = 3500 } = {}) {
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = content;
        $('toasts').appendChild(toast);

        setTimeout(() => {
            toast.classList.add('hiding');
            setTimeout(() => toast.remove(), 300);
        }, duration);
        return toast;
    }
    window.showToast = (message, { type = 'info' } = {}) => showNotification(message, type); // az offline.js is ezt használja
    // action: { label, run } – gomb az üzenetben, például visszavonáshoz
    function showNotification(message, type = 'info', action = null) {
        const button = action ? `<button type="button">${action.label}</button>` : '';
        const toast = showToast(`${SorUi.icon(TOAST_ICONS[type])}<span>${escapeHtml(message)}</span>${button}`, {
            type,
            duration: action ? 8000 : 3500
        });
        toast.querySelector('button')?.addEventListener('click', () => {
            toast.remove();
            action.run();
        });
    }
    const showError = (message) => showNotification(message, 'error');
    const showSuccess = (message, action) => showNotification(message, 'success', action);

    // --- Gombok töltés közbeni állapota ---
    function setLoading(button, isLoading) {
        button.classList.toggle('loading', isLoading);
        button.disabled = isLoading;
    }

    // Átírja a gomb feliratát, és visszaad egy függvényt, ami mindent visszaállít
    function showBusy(button, busyText) {
        const label = button.querySelector('.btn-text');
        const originalText = label?.textContent;
        setLoading(button, true);
        if (label) {
            label.textContent = busyText;
            label.classList.add('loading-dots');
        }
        return () => {
            setLoading(button, false);
            if (label) {
                label.textContent = originalText;
                label.classList.remove('loading-dots');
            }
        };
    }

    // --- Modalok ---
    function openModal(id, lockScroll = true) {
        const modal = $(id);
        if (!modal) return;
        modal.classList.add('active');
        const content = modal.querySelector('.modal-content');
        content.scrollTop = 0;
        content.tabIndex = -1;
        content.focus({ preventScroll: true }); // billentyűzettel és képernyőolvasóval innen lehet továbblépni
        if (lockScroll) document.body.style.overflow = 'hidden';
    }

    function closeModal(id) {
        $(id)?.classList.remove('active');
        document.body.style.overflow = '';
    }

    const closeOnBackdropClick = (id, close) =>
        $(id)?.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) close();
        });

    // A gomb csak akkor aktív, ha a mezőbe a megerősítő szót írták
    function requireTypedConfirmation(input, button, isConfirmed) {
        const update = () => {
            button.disabled = !isConfirmed(input.value);
        };
        input.value = '';
        input.oninput = update;
        update();
    }
    const isDeleteConfirmed = (value) => value === 'TÖRLÉS';

    const fireConfetti = (options) => {
        if (typeof confetti === 'function') confetti(options);
    };

    // ============================================================
    // ALAP UI: SERVICE WORKER, KORHATÁR, SÜTIK, KURZOR, GÖRGETÉS
    // ============================================================

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker
                .register('/sw.js')
                .catch((error) => console.error('Service Worker regisztráció sikertelen:', error));
        });
    }

    if (localStorage.getItem('ageVerified') !== 'true') openModal('ageVerificationModal');

    window.verifyAge = function (isOver18) {
        if (!isOver18) {
            window.location.href = 'https://www.google.com';
            return;
        }
        localStorage.setItem('ageVerified', 'true');
        const modal = $('ageVerificationModal');
        modal.style.opacity = '0';
        setTimeout(() => {
            closeModal('ageVerificationModal');
            modal.style.opacity = '';
        }, 500);
        showSuccess('Jó szórakozást! Fogyassz felelősséggel!');
    };

    const cookieToast = $('cookieToast');
    if (cookieToast && !localStorage.getItem('cookieConsentSeen')) {
        setTimeout(() => (cookieToast.style.display = 'block'), 1000);
    }

    window.acceptCookies = function () {
        localStorage.setItem('cookieConsentSeen', 'true');
        if (!cookieToast) return;
        cookieToast.style.opacity = '0';
        setTimeout(() => (cookieToast.style.display = 'none'), 500);
    };

    window.togglePasswordVisibility = function (button) {
        const input = button.closest('.input-group').querySelector('input');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.innerHTML = SorUi.icon(show ? 'eye-off' : 'eye');
        button.setAttribute('aria-label', show ? 'Jelszó elrejtése' : 'Jelszó mutatása');
    };

    // --- Söröskorsó kurzor ---
    const beerCursor = $('beerCursor');
    const cursor = { x: 0, y: 0, tilt: -15, framePending: false };
    const CLICKABLE_SELECTOR =
        'button, a, input, select, textarea, label, canvas, .suggestion-item, .sortable, .avatar';

    const isCursorActive = () => document.body.classList.contains('custom-cursor-active');
    const isHoveringClickable = () => document.body.classList.contains('hovering-clickable');

    function drawCursor(pose = isHoveringClickable() ? 'rotate(-35deg) scale(1.2)' : `rotate(${cursor.tilt}deg)`) {
        beerCursor.style.transform = `translate(${cursor.x}px, ${cursor.y}px) translate(-50%, -50%) ${pose}`;
    }

    document.addEventListener('mousemove', (e) => {
        cursor.x = e.clientX;
        cursor.y = e.clientY;
        if (cursor.framePending || !isCursorActive()) return;
        cursor.framePending = true;
        requestAnimationFrame(() => {
            cursor.framePending = false;
            drawCursor();
        });
    });

    document.addEventListener('mouseover', (e) => {
        if (!isCursorActive()) return;
        document.body.classList.toggle('hovering-clickable', Boolean(e.target.closest(CLICKABLE_SELECTOR)));
        drawCursor();
    });

    document.addEventListener('click', (e) => {
        if (!isCursorActive()) return;
        createBeerBubbles(e.clientX, e.clientY);
        if (!isHoveringClickable()) {
            drawCursor('rotate(-90deg) scale(0.9)'); // koccintás
            setTimeout(drawCursor, 150);
        }
    });

    const BUBBLE_COLORS = ['rgba(255, 255, 255, 0.8)', 'rgba(255, 198, 0, 0.6)', 'rgba(255, 255, 255, 0.5)'];

    function createBeerBubbles(x, y) {
        for (let i = 0; i < 8; i++) {
            const size = 5 + Math.random() * 10;
            const bubble = document.createElement('div');
            bubble.className = 'beer-bubble';
            bubble.style.cssText = `
                left: ${x}px; top: ${y}px; width: ${size}px; height: ${size}px;
                --tx: ${(Math.random() - 0.5) * 100}px; --ty: ${-(50 + Math.random() * 100)}px;
                background-color: ${BUBBLE_COLORS[Math.floor(Math.random() * BUBBLE_COLORS.length)]};`;
            document.body.appendChild(bubble);
            setTimeout(() => bubble.remove(), 600);
        }
    }

    // --- Görgetés: lefelé haladva egyre jobban dől a korsó (képkockánként legfeljebb egyszer) ---
    let scrollFramePending = false;

    function applyScrollEffects() {
        scrollFramePending = false;
        if (!isCursorActive()) return;
        const scrollable = document.body.scrollHeight - window.innerHeight;
        const progress = scrollable > 0 ? Math.min(Math.max(window.scrollY / scrollable, 0), 1) : 0;
        cursor.tilt = -15 - progress * 55; // -15° fentről, -70° az oldal alján
        drawCursor();
    }

    window.addEventListener(
        'scroll',
        () => {
            if (scrollFramePending) return;
            scrollFramePending = true;
            requestAnimationFrame(applyScrollEffects);
        },
        { passive: true }
    );

    // --- Internetkapcsolat ---
    window.addEventListener('offline', () => {
        showError('Megszakadt az internet. Az app a mentett adatokkal működik tovább.');
        document.documentElement.style.filter = 'grayscale(0.5)';
    });
    window.addEventListener('online', () => {
        showSuccess('Újra online vagy!');
        document.documentElement.style.filter = '';
        if (userView.style.display !== 'none') loadUserData();
    });

    function requireOnline() {
        if (navigator.onLine) return true;
        showError('Nincs internetkapcsolat! Kérlek csatlakozz a hálózatra a mentéshez.');
        return false;
    }

    // ============================================================
    // ÁLLAPOT
    // ============================================================

    const adminView = $('adminView');
    const guestView = $('guestView');
    const userView = $('userView');
    const loginCard = $('loginCard');
    const registerCard = $('registerCard');

    let beersData = []; // admin: összes sör
    let usersData = []; // admin: összes felhasználó
    let filteredBeers = [];
    let currentUserBeers = [];
    let currentUserDrinks = [];
    let currentConsMap = {}; // { beerId: { count, totalDl } }
    let currentConsEntries = [];
    let allRecommendationsData = [];

    // ============================================================
    // BELÉPÉS, REGISZTRÁCIÓ, FIÓK
    // ============================================================

    let tempLoginEmail = ''; // a 2FA belépés két lépése között

    // Közös lezárás minden belépési módhoz (jelszó, 2FA, Google)
    function completeLogin({ token, user }) {
        localStorage.setItem('userToken', token);
        setUserData(user);
        if (user.settings && Object.keys(user.settings).length > 0) {
            applyCloudSettings(user.settings, user.email);
        } else {
            syncSettingsToCloud(); // még nincs felhőbeli beállítás
        }
    }

    async function handleAdminLogin(e) {
        e.preventDefault();
        const pinInput = $('adminPassword');
        if (pinInput.value.length < 4) {
            showError('A PIN kód túl rövid!');
            return;
        }

        const submitBtn = e.target.querySelector('.auth-btn');
        setLoading(submitBtn, true);
        try {
            const result = await api('GET_DATA', { pin: pinInput.value }, { auth: false });
            beersData = result.beers || [];
            usersData = result.users || [];

            if (result.adminToken) {
                localStorage.setItem('userToken', result.adminToken);
                setUserData({ name: 'Adminisztrátor', email: 'admin@sortablazat.hu', isAdmin: true });
            }
            pinInput.value = '';
            showSuccess('Sikeres admin belépés!');
            setTimeout(() => {
                closeModal('adminModal');
                SorUi.wipe(switchToAdminView);
            }, 600);
        } catch (error) {
            showError(error.message || 'Hibás PIN kód!');
            pinInput.style.borderColor = 'var(--danger)';
            setTimeout(() => (pinInput.style.borderColor = ''), 500);
        } finally {
            setLoading(submitBtn, false);
        }
    }

    async function handleGuestLogin(e) {
        e.preventDefault();
        if (!requireOnline()) return;

        const restore = showBusy(e.target.querySelector('.auth-btn'), 'Bejelentkezés folyamatban');
        try {
            const result = await api(
                'LOGIN_USER',
                { email: $('loginEmail').value, password: $('loginPassword').value },
                { auth: false }
            );

            if (result.require2fa) {
                tempLoginEmail = result.tempEmail;
                openModal('login2FAModal', false);
                setTimeout(() => $('login2FACode').focus(), 100);
                return;
            }

            completeLogin(result);
            showSuccess(`Sikeres bejelentkezés, ${result.user.name}!`);
            setTimeout(() => SorUi.wipe(switchToUserView), 400);
        } catch (error) {
            showError(error.message || 'Hibás e-mail cím vagy jelszó!');
        } finally {
            restore();
        }
    }

    async function handle2FALogin(e) {
        e.preventDefault();
        const codeInput = $('login2FACode');
        const btn = e.target.querySelector('button');
        const originalText = btn.textContent;
        btn.textContent = 'Ellenőrzés...';
        btn.disabled = true;

        try {
            const result = await api(
                'VERIFY_2FA_LOGIN',
                { email: tempLoginEmail, token: codeInput.value },
                { auth: false }
            );
            completeLogin(result);
            closeModal('login2FAModal');
            showSuccess('Sikeres belépés!');
            SorUi.wipe(switchToUserView);
        } catch (error) {
            showError(error.message || 'Hibás kód!');
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
            codeInput.value = '';
        }
    }

    const PASSWORD_RULES = [
        [(p) => p.length >= 8, 'A jelszónak legalább 8 karakter hosszúnak kell lennie!'],
        [(p) => /\d/.test(p), 'A jelszónak tartalmaznia kell legalább egy számot!'],
        [
            (p) => /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(p),
            'A jelszónak tartalmaznia kell legalább egy speciális karaktert!'
        ]
    ];

    async function handleGuestRegister(e) {
        e.preventDefault();
        const password = $('registerPassword').value;

        if (!community.isRegisterNameReady()) return undefined;
        const brokenRule = PASSWORD_RULES.find(([isValid]) => !isValid(password));
        if (brokenRule) return showError(brokenRule[1]);
        if (password !== $('registerPasswordConfirm').value) return showError('A két jelszó nem egyezik!');
        if (!$('registerTerms').checked) {
            return showError('A regisztrációhoz el kell fogadnod az Adatvédelmi Tájékoztatót!');
        }

        const restore = showBusy(e.target.querySelector('.auth-btn'), 'Regisztráció folyamatban');
        try {
            const result = await api(
                'REGISTER_USER',
                {
                    name: $('registerName').value,
                    username: $('registerUsername').value.trim(),
                    email: $('registerEmail').value,
                    password
                },
                { auth: false }
            );
            localStorage.setItem(POLICY_KEY, 'true'); // a mostani szabályzatokat épp most fogadta el
            registerCard.classList.remove('active');
            if (result.recoveryCode) {
                $('newRecoveryCodeDisplay').textContent = result.recoveryCode;
                openModal('recoveryCodeModal', false);
            } else {
                showSuccess('Sikeres regisztráció!');
                setTimeout(() => loginCard.classList.add('active'), 300);
            }
        } catch (error) {
            showError(error.message || 'A regisztráció sikertelen.');
        } finally {
            restore();
        }
    }

    document.querySelectorAll('.switch-auth').forEach((link) => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const toRegister = link.dataset.target === 'register';
            const [from, to] = toRegister ? [loginCard, registerCard] : [registerCard, loginCard];
            from.classList.remove('active');
            setTimeout(() => to.classList.add('active'), 300);
        });
    });

    window.copyRecoveryCode = async function () {
        try {
            await navigator.clipboard.writeText($('newRecoveryCodeDisplay').textContent);
            const feedback = $('copyFeedback');
            feedback.style.opacity = '1';
            setTimeout(() => (feedback.style.opacity = '0'), 2000);
        } catch (error) {
            console.error('Nem sikerült másolni', error);
        }
    };

    window.closeRecoveryModal = function () {
        closeModal('recoveryCodeModal');
        if (userView.style.display !== 'none') return; // Google-fiók átvétele után már bent van
        setTimeout(() => loginCard.classList.add('active'), 300);
    };

    // --- Elfelejtett jelszó ---
    window.openForgotModal = function () {
        loginCard.classList.remove('active');
        openModal('forgotPasswordModal', false);
    };
    window.closeForgotModal = function () {
        closeModal('forgotPasswordModal');
        loginCard.classList.add('active');
    };

    async function handleForgotPassword(e) {
        e.preventDefault();
        const form = e.target;
        const newPassword = $('forgotNewPassword').value;

        if (newPassword !== $('forgotNewPasswordConfirm').value) {
            showError('A két jelszó nem egyezik!');
            $('forgotNewPassword').value = '';
            $('forgotNewPasswordConfirm').value = '';
            return;
        }
        if (newPassword.length < 8) return showError('Az új jelszó túl rövid, legalább 8 karakter kell!');

        const restore = showBusy(form.querySelector('.auth-btn'), 'Mentés folyamatban');
        try {
            const result = await api(
                'RESET_PASSWORD',
                { email: $('forgotEmail').value, recoveryCode: $('forgotRecoveryCode').value, newPassword },
                { auth: false }
            );
            showSuccess(result.message);
            closeForgotModal();
            form.reset();
        } catch (error) {
            showError(error.message || 'Hiba történt.');
        } finally {
            restore();
        }
    }

    // --- Jelszómódosítás ---
    async function handleChangePassword(e) {
        e.preventDefault();
        const form = e.target;
        const newPassword = $('newPassword').value;
        if (newPassword !== $('newPasswordConfirm').value) return showError('Az új jelszavak nem egyeznek!');
        const brokenRule = PASSWORD_RULES.find(([isValid]) => !isValid(newPassword));
        if (brokenRule) return showError(brokenRule[1]);

        const restore = showBusy(form.querySelector('.action-btn'), 'Mentés folyamatban');
        try {
            const result = await api('CHANGE_PASSWORD', { oldPassword: $('currentPassword').value, newPassword });
            // A régi token a jelszócserével érvényét vesztette (a többi eszköz így kilép)
            if (result.token) localStorage.setItem('userToken', result.token);
            showSuccess('Jelszó sikeresen módosítva!');
            form.reset();
        } catch (error) {
            showError(error.message || 'Nem sikerült a jelszó módosítása.');
        } finally {
            restore();
        }
    }

    // --- Google fiók ---
    const GOOGLE_CLIENT_ID = '150385298353-bq6vu49q2rh1lvkbblfa3hf67nun0adl.apps.googleusercontent.com';

    window.addEventListener('load', () => {
        if (typeof google === 'undefined') return;
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleResponse });
        const container = $('googleLoginBtn');
        if (container) {
            google.accounts.id.renderButton(container, {
                theme: 'filled_black',
                size: 'large',
                width: '250',
                text: 'signin_with'
            });
        }
    });

    // Bejelentkezve összeköti a fiókot, vendégként beléptet
    async function handleGoogleResponse({ credential }) {
        const isLoggedIn = userView.style.display !== 'none';
        try {
            if (isLoggedIn) {
                const result = await api('LINK_GOOGLE_ACCOUNT', { token: credential });
                showSuccess(result.message);
                patchUserData({ isGoogleLinked: true });
                updateSettingsUI();
            } else {
                await loginWithGoogle({ token: credential });
            }
        } catch (error) {
            if (error.details?.needsPassword) {
                pendingGoogleToken = credential;
                $('googleLinkPassword').value = '';
                openModal('googleLinkModal', false);
                return;
            }
            showError(error.message || (isLoggedIn ? 'Hiba az összekötéskor' : 'Sikertelen Google belépés'));
        }
    }

    async function loginWithGoogle(payload) {
        const result = await api('GOOGLE_LOGIN', payload, { auth: false });
        completeLogin(result);
        closeGoogleLinkModal();
        showSuccess(`Sikeres belépés Google-lel! Szia, ${result.user.name}!`);
        SorUi.wipe(() => {
            switchToUserView();
            if (!result.recoveryCode) return;
            // Átvett fiók: a régi helyreállító kód is megszűnt
            $('newRecoveryCodeDisplay').textContent = result.recoveryCode;
            openModal('recoveryCodeModal', false);
        });
    }

    // Az e-mail-címhez már van fiók: jelszóval összeköthető, vagy a cím tulajdonosa átveheti
    let pendingGoogleToken = '';

    async function linkGoogleAtLogin(button, proof) {
        const restore = showBusy(button, 'Belépés folyamatban');
        try {
            await loginWithGoogle({ token: pendingGoogleToken, ...proof });
        } catch (error) {
            showError(error.message || 'Sikertelen Google belépés');
        } finally {
            restore();
        }
    }

    $('googleLinkForm').addEventListener('submit', (e) => {
        e.preventDefault();
        linkGoogleAtLogin(e.target.querySelector('.auth-btn'), { password: $('googleLinkPassword').value });
    });

    window.takeOverGoogleAccount = function (button) {
        const question =
            'Átveszed a fiókot? A régi jelszó és helyreállító kód megszűnik, és minden más eszköz kilép. Az adatok megmaradnak.';
        if (confirm(question)) linkGoogleAtLogin(button, { takeOver: true });
    };

    window.closeGoogleLinkModal = function () {
        pendingGoogleToken = '';
        closeModal('googleLinkModal');
    };

    window.unlinkGoogleAccount = async function () {
        if (!confirm('Biztosan meg akarod szüntetni a kapcsolatot a Google fiókoddal?')) return;
        const btn = document.querySelector('#googleLinkBtn button');
        if (btn) {
            btn.textContent = 'Bontás...';
            btn.disabled = true;
        }
        try {
            const result = await api('UNLINK_GOOGLE_ACCOUNT');
            showSuccess(result.message);
            patchUserData({ isGoogleLinked: false });
        } catch (error) {
            showError(error.message || 'Hiba a leválasztáskor.');
        }
        updateSettingsUI(); // újrarajzolja a gombot a tényleges állapot szerint
    };

    // --- Kétlépcsős azonosítás (2FA) ---
    const user2FAToggle = $('user2FAToggle');
    let temp2FASecret = '';

    // A kapcsoló csak a szerver visszaigazolása után vált át ténylegesen
    user2FAToggle?.addEventListener('change', async () => {
        const turnOn = user2FAToggle.checked;
        user2FAToggle.checked = !turnOn;
        if (!turnOn) return openDisable2FAModal();

        try {
            const result = await api('MANAGE_2FA', { subAction: 'GENERATE' });
            if (!result.qrCode) return;
            $('qrCodeImage').src = result.qrCode;
            $('manualSecret').textContent = result.secret;
            temp2FASecret = result.secret;
            openModal('setup2FAModal', false);
        } catch {
            showError('Hiba a 2FA generálásakor.');
        }
    });

    $('confirm2FABtn').addEventListener('click', async () => {
        const code = $('setup2FACode').value;
        if (code.length < 6) return showError('Add meg a 6 jegyű kódot!');
        try {
            await api('MANAGE_2FA', { subAction: 'ENABLE', code, secret: temp2FASecret });
            showSuccess('2FA sikeresen bekapcsolva!');
            close2FAModal();
            user2FAToggle.checked = true;
            patchUserData({ has2FA: true });
        } catch (error) {
            showError(error.message || 'Hibás kód!');
        }
    });

    window.close2FAModal = function () {
        closeModal('setup2FAModal');
        $('setup2FACode').value = '';
    };

    // 6 jegyű 2FA kód vagy a hosszabb helyreállító kód
    const isDisable2FAConfirmed = (value) => value.trim().length >= 6;

    window.openDisable2FAModal = function () {
        requireTypedConfirmation($('disable2FACode'), $('finalDisable2FABtn'), isDisable2FAConfirmed);
        openModal('disable2FAModal');
    };
    window.closeDisable2FAModal = () => closeModal('disable2FAModal');

    window.confirmDisable2FA = async function () {
        const code = $('disable2FACode').value;
        if (!isDisable2FAConfirmed(code)) return;
        const btn = $('finalDisable2FABtn');
        const originalText = btn.textContent;
        btn.textContent = 'Kikapcsolás...';
        btn.disabled = true;
        try {
            await api('MANAGE_2FA', { subAction: 'DISABLE', code });
            showSuccess('2FA sikeresen kikapcsolva!');
            closeDisable2FAModal();
            user2FAToggle.checked = false;
            patchUserData({ has2FA: false });
        } catch (error) {
            showError(error.message || 'Nem sikerült kikapcsolni a 2FA-t.');
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
        }
    };

    // --- Fiók törlése ---
    function openDeleteAccountModal() {
        requireTypedConfirmation($('deleteConfirmationInput'), $('finalDeleteBtn'), isDeleteConfirmed);
        openModal('deleteAccountModal', false);
    }
    window.closeDeleteModal = () => closeModal('deleteAccountModal');

    window.confirmDeleteAccount = async function () {
        if (!isDeleteConfirmed($('deleteConfirmationInput').value)) return;
        const btn = $('finalDeleteBtn');
        const originalText = btn.textContent;
        btn.textContent = 'Törlés folyamatban...';
        setLoading(btn, true);
        try {
            await api('DELETE_USER');
            closeDeleteModal();
            alert('A fiókodat és minden adatodat töröltük. Viszlát!');
            switchToGuestView();
        } catch (error) {
            showError(error.message || 'A fiók törlése nem sikerült.');
        } finally {
            setLoading(btn, false);
            btn.textContent = originalText;
        }
    };

    // ============================================================
    // NÉZETVÁLTÁS
    // ============================================================

    function showView(activeView) {
        [guestView, userView, adminView].forEach((view) => {
            view.style.display = view === activeView ? 'block' : 'none';
        });
        window.scrollTo(0, 0);
    }

    function switchToGuestView() {
        document.body.classList.remove('custom-cursor-active');
        localStorage.removeItem('userToken');
        localStorage.removeItem('userData');

        // Az előző felhasználó adatai nem maradhatnak a memóriában és a felületen
        currentUserBeers = [];
        currentUserDrinks = [];
        currentConsMap = {};
        currentConsEntries = [];
        beersData = [];
        usersData = [];
        filteredBeers = [];
        allRecommendationsData = [];

        $('achievementsGrid').innerHTML = '';
        $('achievementProgressText').textContent = '';
        $('achievementProgressBar').style.setProperty('--w', '0%');
        $('currentLevelDisplay').textContent = '-';
        ['userBeerCards', 'userDrinkCards', 'statLead', 'statTypeBars', 'statSenses', 'consShelf'].forEach((id) => {
            $(id).innerHTML = '';
        });
        $('userWelcomeMessage').textContent = ''; // a rang jelvényt is eltávolítja
        $('liveSearchInput').value = '';
        hideSearchSuggestions();
        community.reset();

        showView(guestView);
    }

    function switchToUserView() {
        showView(userView);

        // Az új felhasználó adatainak betöltéséig ne látszódjanak régi ajánlások
        allRecommendationsData = [];
        $('recommendationsList').innerHTML = '<div class="recap-spinner"></div>';

        initViewSettings();
        updateSettingsUI();
        openTab(userView, 'user-beers-content');
        // Felhasználónév nélkül nem lehet továbbmenni, addig semmit nem töltünk be
        if (getUserData()?.username) startUserSession();
        else community.askName(startUserSession);
    }

    function startUserSession() {
        if (navigator.onLine) {
            ['userBeerCards', 'userDrinkCards'].forEach(
                (id) => ($(id).innerHTML = '<div class="recap-spinner"></div>')
            );
        }
        const enterApp = () => {
            loadDashboard();
            setTimeout(checkPolicyUpdate, 1000);
            setTimeout(maybeShowLeaderboardAnnouncement, 1200);
        };
        // Az első belépéskor előbb az újdonságok, a kupakok és a többi ablak csak utána
        const { email } = getUserData();
        if (localStorage.getItem(tourSeenKey(email))) return enterApp();
        setTimeout(() => {
            if (getUserData()?.email !== email) return; // közben kilépett
            SorTour.open(() => {
                localStorage.setItem(tourSeenKey(email), 'true');
                syncSettingsToCloud(); // másik eszközön se jöjjön elő újra
                enterApp();
            });
        }, 500);
    }
    const tourSeenKey = (email) => `tour_seen_${email}`;
    $('openTourBtn').addEventListener('click', () => SorTour.open());

    function switchToAdminView() {
        showView(adminView);
        openTab(adminView, 'admin-dashboard-content');
        loadAdminData();
        updateSettingsUI();
    }

    // Világos/sötét váltáskor a grafikonokat az új színekkel kell újrarajzolni
    document.addEventListener('sorapp:mode', () => {
        if ($('user-stats-content').classList.contains('active')) updateMyStatistics();
        if (adminView.style.display === 'block') renderAdminCharts();
        redrawRecapCharts();
    });

    // A fülekhez tartozó adatokat csak megnyitáskor töltjük be
    const TAB_LOADERS = {
        'user-community-content': () => community.loadFeed(),
        'user-notices-content': () => community.loadNotices(),
        'user-account-content': () => community.loadFriends(),
        'user-ideas-content': loadUserIdeas,
        'user-recommendations-content': loadRecommendations,
        'user-consumption-content': loadConsBeerList,
        'user-leaderboard-content': loadLeaderboard,
        'user-stats-content': () => setTimeout(updateMyStatistics, 100), // a grafikonhoz már látszania kell a panelnek
        'admin-ideas-content': loadAllIdeasForAdmin,
        'admin-tickets-content': loadAdminTickets,
        'admin-moderation-content': loadModerationTasks,
        'admin-beers-content': loadAdminData
    };

    function openTab(view, paneId) {
        view.querySelectorAll('.main-tab-pane').forEach((pane) => pane.classList.toggle('active', pane.id === paneId));
        view.querySelectorAll('.nav-item').forEach((button) => {
            const isActive = button.dataset.tabContent === paneId;
            button.classList.toggle('active', isActive);
            button.toggleAttribute('aria-current', isActive);
            if (isActive) view.querySelector('.page-title').textContent = button.querySelector('.label').textContent;
        });
        view.querySelectorAll('[data-tab-link]').forEach((button) => {
            if (button.dataset.tabLink === paneId) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
        view.classList.remove('menu-open');

        if (view === userView) {
            const isHome = paneId === 'user-beers-content';
            $('userWelcomeMessage').hidden = !isHome; // a köszönés csak a Söreim oldal címe
            view.querySelector('.page-title').hidden = isHome;
            view.classList.toggle('dr', paneId === 'user-drinks-content'); // az italok saját színei
            const isCommunity = paneId === 'user-community-content'; // ott a megosztásaim számai látszanak
            $('communityFigures').hidden = !isCommunity;
            userHeader.querySelector('.fig').hidden = isCommunity;
        }
        TAB_LOADERS[paneId]?.();
    }

    function initTabs(view) {
        view.querySelectorAll('.nav-item').forEach((button) => {
            button.addEventListener('click', () => {
                openTab(view, button.dataset.tabContent);
                window.scrollTo(0, 0);
            });
        });
        // Az alsó sáv ugyanazokat a gombokat nyomja meg, mint az oldalsó menü
        view.querySelectorAll('[data-tab-link]').forEach((button) => {
            button.addEventListener('click', () => {
                view.querySelector(`.nav-item[data-tab-content="${button.dataset.tabLink}"]`).click();
            });
        });
        view.querySelector('[data-menu-open]').addEventListener('click', () => view.classList.add('menu-open'));
        view.querySelectorAll('[data-menu-close]').forEach((el) => {
            el.addEventListener('click', () => view.classList.remove('menu-open'));
        });
    }

    // ============================================================
    // SAJÁT ADATOK BETÖLTÉSE ÉS MENTÉSE
    // ============================================================

    // A söröknek és italoknak ugyanaz a logikája – csak ezekben térnek el
    const COLLECTIONS = {
        beer: {
            label: 'Sör',
            nameField: 'beerName',
            categoryField: 'type',
            percentageField: 'beerPercentage',
            fields: ['Name', 'Type', 'Location', 'Percentage', 'Look', 'Smell', 'Taste', 'Notes'],
            loadAction: 'GET_USER_BEERS',
            addAction: 'ADD_USER_BEER',
            editAction: 'EDIT_USER_BEER',
            tableBody: $('userBeerTableBody'),
            cards: $('userBeerCards'),
            sortSelect: $('userBeerSort'),
            pane: $('user-beers-content'),
            colspan: 10,
            emptyText: 'Még nem értékeltél egy sört sem. Koppints az Új gombra, és töltsd ki az elsőt.',
            limitText: 'sör. A Beállításokban növelheted, mennyi látsszon egyszerre.',
            loadError: 'Nem sikerült betölteni a söreidet.',
            addError: 'Nem sikerült a sört hozzáadni.',
            getItems: () => currentUserBeers,
            setItems: (items) => (currentUserBeers = items),
            reload: () => loadUserData()
        },
        drink: {
            label: 'Ital',
            nameField: 'drinkName',
            categoryField: 'styleName',
            percentageField: 'drinkPercentage',
            fields: ['Name', 'Category', 'Type', 'Location', 'Percentage', 'Look', 'Smell', 'Taste', 'Notes'],
            loadAction: 'GET_USER_DRINKS',
            addAction: 'ADD_USER_DRINK',
            editAction: 'EDIT_USER_DRINK',
            tableBody: $('userDrinkTableBody'),
            cards: $('userDrinkCards'),
            sortSelect: $('userDrinkSort'),
            pane: $('user-drinks-content'),
            colspan: 12,
            emptyText: 'Még nem értékeltél egy italt sem. Koppints az Új gombra, és töltsd ki az elsőt.',
            limitText: 'ital. A Beállításokban növelheted, mennyi látsszon egyszerre.',
            loadError: 'Nem sikerült betölteni az italaidat.',
            addError: 'Nem sikerült az italt hozzáadni.',
            getItems: () => currentUserDrinks,
            setItems: (items) => (currentUserDrinks = items),
            reload: () => loadUserDrinks()
        }
    };

    // Űrlapmező neve → API mező neve (Name → beerName, Percentage → drinkPercentage, Look → look)
    const apiFieldName = (kind, field) =>
        field === 'Name' || field === 'Percentage' ? `${kind}${field}` : field.toLowerCase();

    function readItemForm(kind, prefix) {
        const values = {};
        COLLECTIONS[kind].fields.forEach((field) => {
            const { value } = $(`${prefix}${field}`);
            values[apiFieldName(kind, field)] = field === 'Percentage' ? value || 0 : value;
        });
        values.details = rateForms[prefix].readDetails();
        return values;
    }

    // A frissen mentett tétel sorszáma: a listában kiemelve jelenik meg, és oda repül a pohár
    const newestIndex = { beer: -1, drink: -1 };

    // Egy lista letöltése, kirajzolása és a fejléc számainak frissítése
    async function fetchCollection(kind, { markNewest = false } = {}) {
        const collection = COLLECTIONS[kind];
        const items = await api(collection.loadAction);
        // originalIndex: a szerver ez alapján azonosítja a tételt rendezés és szűrés után is
        // styleName: a pontos fajta neve, ez látszik a listákban
        collection.setItems(
            items.map((item, originalIndex) => ({
                ...item,
                originalIndex,
                styleName: SorTypes.nameOf(kind, item)
            }))
        );
        // A korábban felvett saját típusok is választhatók legyenek
        items
            .filter(({ details }) => details?.like)
            .forEach((item) => SorTypes.addOwnType(kind, SorTypes.nameOf(kind, item), item.details.like));
        [kind, `edit${capitalize(kind)}`].forEach((prefix) => rateForms[prefix].refreshPicker());
        if (markNewest) newestIndex[kind] = items.length - 1;
        renderSortedCollection(kind);
        updateHeaderStats(kind);
    }

    // Minden, ami a sörök és italok együttes listájából számolódik
    async function refreshDerivedData() {
        await checkAchievements();
        renderAchievements();
        // Rejtett panelre fölösleges grafikont rajzolni: a fül megnyitásakor úgyis frissül
        if ($('user-stats-content').classList.contains('active')) updateMyStatistics();
    }

    async function reloadCollection(kind) {
        if (!navigator.onLine || !getUserData()) return;
        try {
            await fetchCollection(kind);
            await refreshDerivedData();
        } catch (error) {
            handleApiError(error, COLLECTIONS[kind].loadError);
        }
    }

    async function loadUserData() {
        await reloadCollection('beer');
        await loadConsumptionData();
    }
    const loadUserDrinks = () => reloadCollection('drink');

    // Belépés utáni első betöltés: minden lista párhuzamosan, az összesítés egyszer
    async function loadDashboard() {
        const userData = getUserData();
        if (!userData || !navigator.onLine) return;
        $('userWelcomeMessage').textContent = `Szia, ${userData.name}!`;
        updateHeaderBadge();
        updateStreakDisplay();
        loadRecommendations();
        try {
            // Előbb a felhőben tárolt eredmények kellenek, csak utána jöhet az új eredmények ellenőrzése
            await Promise.all([
                fetchCollection('beer'),
                fetchCollection('drink'),
                loadConsumptionData(),
                refreshUserData()
            ]);
            await refreshDerivedData();
        } catch (error) {
            handleApiError(error, COLLECTIONS.beer.loadError);
        }
    }

    // Széria, eredmények, rang, beállítások, megosztások és olvasatlan értesítések frissítése a felhőből
    let refreshedAt = 0;
    async function refreshUserData() {
        refreshedAt = Date.now();
        try {
            const { username, streak, achievements, badge, settings, unread, shares } = await api('REFRESH_USER_DATA');
            const userData = getUserData();
            if (!userData) return; // közben kijelentkezett
            patchUserData({ username, streak, achievements, badge, ...(settings && { settings }) });
            community.setAccount({ username, unread, shares });
            applyCloudSettings(settings, userData.email);
            updateStreakDisplay();
            updateHeaderBadge();
            renderAchievements();
            updateSettingsUI();
        } catch (error) {
            console.error('Hiba az adatok frissítésekor:', error);
        }
    }

    // Ha az app egy ideig a háttérben volt, visszatéréskor frissül az értesítések száma is
    const REFRESH_AFTER_MS = 5 * 60_000;
    document.addEventListener('visibilitychange', () => {
        const isInside = userView.style.display === 'block' && !userView.inert;
        if (document.hidden || !isInside || !navigator.onLine) return;
        if (Date.now() - refreshedAt > REFRESH_AFTER_MS) refreshUserData();
    });

    async function loadConsumptionData() {
        try {
            const data = await api('GET_CONSUMPTIONS');
            currentConsMap = data.map || {};
            currentConsEntries = data.entries || [];
        } catch {
            currentConsMap = {};
            currentConsEntries = [];
        }
    }

    // --- Értékelő űrlapok (rating.js) ---
    const scoreAverage = (item) => SorRating.scoreOf(item).total;

    function initRateForm(kind, prefix, openOther) {
        return SorRating.initForm({
            kind,
            prefix,
            form: $(`${prefix}Form`) || $(`add${capitalize(kind)}Form`),
            getUsedTypes: () =>
                labelsOf(rankedCounts(COLLECTIONS[kind].getItems(), (item) => SorTypes.nameOf(kind, item))),
            openOther
        });
    }

    // A keresett típus a másik űrlapon van: átvisszük oda, a már beírt névvel együtt
    const switchAddForm = (from, to) => (typeName) => {
        closeAddModal(from);
        openAddModal(to);
        $(`${to}Name`).value ||= $(`${from}Name`).value;
        rateForms[from].reset();
        rateForms[to].pick(typeName);
    };
    const rateForms = {
        beer: initRateForm('beer', 'beer', switchAddForm('beer', 'drink')),
        drink: initRateForm('drink', 'drink', switchAddForm('drink', 'beer')),
        editBeer: initRateForm('beer', 'editBeer'),
        editDrink: initRateForm('drink', 'editDrink')
    };

    // --- Új tétel hozzáadása: mentés után a csapoló jelenet tölti ki az italt ---
    async function celebrateNewItem(kind, values) {
        const { label, nameField, cards, loadError } = COLLECTIONS[kind];
        const loading = fetchCollection(kind, { markNewest: true }).catch((error) => handleApiError(error, loadError));
        await SorUi.pour(
            { name: values[nameField], avg: scoreAverage(values), look: SorUi.lookOf(values) },
            {
                // A jelenet takarásában a lista elejére lapozunk
                land() {
                    closeAddModal(kind);
                    $(`user${capitalize(kind)}ClearSearch`).click();
                    document.activeElement?.blur();
                    openTab(userView, `user-${kind}s-content`);
                    sortBy(kind, 'date', 'desc');
                    window.scrollTo(0, 0);
                },
                target: () => cards.querySelector('.new .gl')
            }
        );
        if (SorUi.prefersCalm()) showSuccess(`${label} sikeresen hozzáadva!`);
        await loading;
        newestIndex[kind] = -1;
        await refreshDerivedData();
        await refreshUserData();
    }

    const MISSING_TYPE = 'Válassz típust, vagy írd be a sajátod!';

    function initAddForm(kind) {
        const { addAction, addError } = COLLECTIONS[kind];
        const form = $(`add${capitalize(kind)}Form`);
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!requireOnline()) return;
            if (!rateForms[kind].complete()) return showError(MISSING_TYPE);
            const restore = showBusy(form.querySelector('.auth-btn'), 'Mentés folyamatban');
            try {
                const values = readItemForm(kind, kind);
                await api(addAction, values);
                rateForms[kind].reset();
                celebrateNewItem(kind, values);
            } catch (error) {
                handleApiError(error, addError);
            } finally {
                restore();
            }
        });
    }

    // --- Szerkesztés ---
    // A szerkesztett tétel; fromView: az adatlapról nyitották meg, mentés után oda térünk vissza
    const edited = { beer: null, drink: null };

    // detailed: a részletes szempontok akkor is nyitva legyenek, ha még nincsenek kitöltve
    // isTasting: új kóstolás kerül az előzményekbe, nem javítás
    function openEditModal(kind, index, { detailed, isTasting = false, fromView = false } = {}) {
        const { fields, getItems } = COLLECTIONS[kind];
        const item = getItems()[index];
        if (!item) return;
        const prefix = `edit${capitalize(kind)}`;
        $(`${prefix}Index`).value = index;
        fields.forEach((field) => {
            const isScore = ['Percentage', 'Look', 'Smell', 'Taste'].includes(field);
            $(`${prefix}${field}`).value = item[apiFieldName(kind, field)] || (isScore ? 0 : '');
        });
        rateForms[prefix].load(item, detailed === undefined ? {} : { detailed });
        $(`${prefix}Retaste`).checked = isTasting;
        edited[kind] = { item, fromView };
        renderEditChanges(kind);
        openModal(`${prefix}Modal`);
    }

    function closeEditModal(kind) {
        edited[kind] = null;
        closeModal(`edit${capitalize(kind)}Modal`);
        rateForms[`edit${capitalize(kind)}`].reset();
    }

    // Már mentés előtt látszik, mi kerül majd az előzmények közé
    function renderEditChanges(kind) {
        if (!edited[kind]) return;
        const prefix = `edit${capitalize(kind)}`;
        const form = $(`${prefix}Form`);
        const isTasting = $(`${prefix}Retaste`).checked;
        const before = edited[kind].item;
        const after = readItemForm(kind, prefix);
        const changes = SorHistory.changesOf(kind, before, after);
        const [oldScore, newScore] = [before, after].map((item) => formatNumber(SorRating.scoreOf(item).total, 1));

        form.querySelector('[data-retaste-info]').textContent = isTasting
            ? 'Új kóstolásként kerül az előzményekbe, a mai dátummal.'
            : 'Kapcsold be, ha újra megittad. Kikapcsolva csak javítás.';
        form.querySelector('.btn-text').textContent = isTasting ? 'Új kóstolás mentése' : 'Módosítások mentése';
        const box = form.querySelector('.edit-changes');
        const text = oldScore === newScore ? `A pontja marad ${newScore}.` : `Legutóbb ${oldScore}, most ${newScore}.`;
        box.innerHTML = `<p>${text}</p>${SorHistory.changesHtml(changes)}`;
        box.hidden = !isTasting && changes.length === 0;
    }

    const NOTHING_CHANGED = 'Nem változott semmi, ezért nem készült új változat.';

    function initEditForm(kind) {
        const { label, editAction, reload } = COLLECTIONS[kind];
        const prefix = `edit${capitalize(kind)}`;
        const form = $(`${prefix}Form`);
        ['input', 'change', 'click'].forEach((type) => form.addEventListener(type, () => renderEditChanges(kind)));
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!rateForms[prefix].complete()) return showError(MISSING_TYPE);
            const submitBtn = form.querySelector('.auth-btn');
            const index = parseInt($(`${prefix}Index`).value, 10);
            const isTasting = $(`${prefix}Retaste`).checked;
            const fromView = edited[kind]?.fromView;
            setLoading(submitBtn, true);
            try {
                const { isNewVersion = true, isShared } = await api(editAction, {
                    index,
                    ...readItemForm(kind, prefix),
                    how: isTasting ? 'taste' : 'fix'
                });
                community.forget();
                const saved = isTasting ? 'Az új kóstolás elmentve' : `${label} sikeresen módosítva`;
                if (!isNewVersion) showNotification(NOTHING_CHANGED);
                else showSuccess(isShared ? `${saved}, a közösségben is.` : `${saved}!`);
                closeEditModal(kind);
                await reload();
                if (fromView) openViewModal(kind, index, isNewVersion ? { tab: 'history', isNew: true } : {});
            } catch (error) {
                showError(error.message || 'Nem sikerült módosítani.');
            } finally {
                setLoading(submitBtn, false);
            }
        });
    }

    window.openEditBeerModal = (index) => openEditModal('beer', index);
    window.closeEditBeerModal = () => closeEditModal('beer');
    window.openEditDrinkModal = (index) => openEditModal('drink', index);
    window.closeEditDrinkModal = () => closeEditModal('drink');

    window.openAddModal = function (type) {
        rateForms[type].restoreMode();
        closeFabMenu();
        openModal(`add${capitalize(type)}Modal`);
    };
    window.closeAddModal = (type) => closeModal(`add${capitalize(type)}Modal`);

    // „Én is ittam”: más megosztásából a név, a típus és az adatok előre kitöltve, a pontokat én adom
    function rateSameDrink({ kind, name, item }) {
        const { percentageField } = COLLECTIONS[kind];
        const typeName = SorTypes.nameOf(kind, item);
        if (item.details?.like) SorTypes.addOwnType(kind, typeName, item.details.like);
        rateForms[kind].reset();
        openAddModal(kind);
        $(`${kind}Name`).value = name;
        if (item[percentageField]) $(`${kind}Percentage`).value = item[percentageField];
        if (kind === 'beer' && item.location) $('beerLocation').value = item.location; // sörnél ez a főzési hely
        rateForms[kind].pick(typeName);
    }

    // --- Teljes adatlap ---
    const viewGlass = {
        beer: SorUi.vessel(document.querySelector('#viewBeerModal [data-vessel]')),
        drink: SorUi.vessel(document.querySelector('#viewDrinkModal [data-vessel]'))
    };
    // A megnyitott tétel. versions: a változatai, ha már letöltődtek · opened: a megnézett régi változat sorszáma
    let viewed = null;
    const itemEntry = (kind, item) => ({ kind, item, name: item[COLLECTIONS[kind].nameField] });

    document.querySelectorAll('[data-view-action]').forEach((button) => {
        button.addEventListener('click', () => {
            const { kind, viewAction } = button.dataset;
            closeModal(`view${capitalize(kind)}Modal`);
            if (viewAction === 'delete') window[`deleteUser${capitalize(kind)}`](viewed.index);
            else if (viewAction === 'share') community.openOwn(kind, viewed.index);
            else openEditModal(kind, viewed.index, { isTasting: viewAction === 'taste', fromView: true });
        });
    });

    // Bármelyik másik értékeléssel összevethető, a legjobbak elöl
    function fillCompareSelect(kind, item) {
        const select = $(`view${capitalize(kind)}Compare`);
        const groups = [
            ['beer', 'Sörök'],
            ['drink', 'Italok']
        ].map(([other, label]) => {
            const options = [...COLLECTIONS[other].getItems()]
                .filter((candidate) => candidate !== item)
                .sort((a, b) => scoreAverage(b) - scoreAverage(a))
                .map((candidate) => {
                    const { name } = itemEntry(other, candidate);
                    const text = `${name}, ${formatNumber(scoreAverage(candidate), 1)}`;
                    return `<option value="${other}:${candidate.originalIndex}">${escapeHtml(text)}</option>`;
                });
            return options.length ? `<optgroup label="${label}">${options.join('')}</optgroup>` : '';
        });
        select.innerHTML = `<option value="">Nincs kiválasztva</option>${groups.join('')}`;
        select.closest('.input-group').hidden = !groups.some(Boolean);
    }

    function renderScores(kind, item) {
        const [otherKind, otherIndex] = $(`view${capitalize(kind)}Compare`).value.split(':');
        const other = otherKind && itemEntry(otherKind, COLLECTIONS[otherKind].getItems()[otherIndex]);
        const { name } = itemEntry(kind, item);
        $(`view${capitalize(kind)}Scores`).innerHTML = SorRating.sheetHtml(kind, item, name, other || null);
    }

    ['beer', 'drink'].forEach((kind) => {
        const Kind = capitalize(kind);
        $(`view${Kind}Compare`).addEventListener('change', () => {
            renderScores(kind, viewed.item);
        });
        $(`view${Kind}Scores`).addEventListener('click', ({ target }) => {
            if (!target.closest('[data-extend]')) return;
            closeModal(`view${Kind}Modal`);
            openEditModal(kind, viewed.index, { detailed: true, fromView: true });
        });
        $(`view${Kind}Modal`).addEventListener('click', ({ target }) => {
            const button = target.closest('[data-view-tab], [data-version], [data-restore]');
            if (!button) return;
            const { viewTab, version, restore } = button.dataset;
            if (viewTab === 'scores') showScores();
            else if (viewTab) openHistory();
            else if (version) toggleVersion(Number(version));
            else restoreVersion(viewed.versions[restore], button);
        });
    });

    function fillViewGlass(kind, item, score) {
        const look = SorUi.lookOf(item);
        viewGlass[kind](score, look);
        $(`view${capitalize(kind)}Modal`).querySelector('canvas').dataset.fruit = SorUi.LOOKS[look].fruit || '';
    }

    // --- Az adatlap két része: értékelés és előzmények ---
    const historyPane = (kind) => document.querySelector(`#view${capitalize(kind)}Modal [data-view-pane="history"]`);

    function showViewTab(kind, tab) {
        const modal = $(`view${capitalize(kind)}Modal`);
        modal.querySelectorAll('[data-view-tab]').forEach((button) => {
            button.setAttribute('aria-pressed', button.dataset.viewTab === tab);
        });
        modal.querySelectorAll('[data-view-pane]').forEach((pane) => (pane.hidden = pane.dataset.viewPane !== tab));
    }

    function showScores() {
        const { kind, item } = viewed;
        viewed.opened = null;
        showViewTab(kind, 'scores');
        fillViewGlass(kind, item, toNumber(item.avg));
    }

    // Az előzmények csak megnyitáskor töltődnek le. isNew: a mostani változat az imént készült
    async function openHistory({ isNew = false } = {}) {
        const current = viewed;
        const { kind, index, item } = current;
        showViewTab(kind, 'history');
        if (!item.history?.changes) current.versions = [{ at: item.date, how: 'first', item }];
        if (!current.versions) {
            if (!navigator.onLine) {
                showError('Az előzmények megnézéséhez internetkapcsolat kell.');
                return showScores();
            }
            historyPane(kind).innerHTML = '<p><span class="loading-dots">Előzmények betöltése</span></p>';
            try {
                current.versions = (await api('GET_ITEM_HISTORY', { kind, index })).versions;
            } catch (error) {
                if (viewed === current) showScores();
                return handleApiError(error, 'Nem sikerült betölteni az előzményeket.');
            }
            if (viewed !== current) return; // közben másik adatlap nyílt meg
        }
        renderHistory({ isNew });
    }

    function renderHistory({ isNew = false } = {}) {
        const { kind, versions, opened } = viewed;
        const pane = historyPane(kind);
        const scrolled = pane.querySelector('.sips')?.scrollLeft;
        pane.innerHTML = SorHistory.sectionHtml(kind, versions, { opened, isNew });
        const glasses = pane.querySelector('.sips');
        if (glasses) glasses.scrollLeft = scrolled ?? glasses.scrollWidth; // elsőre a legfrissebb kóstolás látszik
        const { item } = versions[opened ?? versions.length - 1];
        fillViewGlass(kind, item, SorRating.scoreOf(item).total);
    }

    function toggleVersion(index) {
        const isClosing = index === viewed.opened || index === viewed.versions.length - 1;
        viewed.opened = isClosing ? null : index;
        renderHistory();
        historyPane(viewed.kind)
            .querySelector('.old-version')
            ?.closest('li')
            .scrollIntoView({ block: 'nearest', behavior: SorUi.prefersCalm() ? 'auto' : 'smooth' });
    }

    // A mostani változat is megmarad az előzményekben
    async function restoreVersion(version, button) {
        if (!requireOnline()) return;
        const current = viewed;
        const { kind, index } = current;
        const { editAction, reload } = COLLECTIONS[kind];
        button.disabled = true;
        try {
            const { isNewVersion = true } = await api(editAction, { index, ...version.item, how: 'restore' });
            community.forget();
            if (isNewVersion) showSuccess(`Visszaállítva: ${SorHistory.formatDate(version.at)}`);
            else showNotification('Ez a változat megegyezik a mostanival.');
            await reload();
            const isStillOpen = $(`view${capitalize(kind)}Modal`).classList.contains('active');
            if (viewed === current && isStillOpen) openViewModal(kind, index, { tab: 'history', isNew: isNewVersion });
        } catch (error) {
            handleApiError(error, 'Nem sikerült visszaállítani.');
        } finally {
            button.disabled = false;
        }
    }

    function openViewModal(kind, index, { tab = 'scores', isNew = false } = {}) {
        const { nameField, percentageField, getItems } = COLLECTIONS[kind];
        const item = getItems()[index];
        if (!item) return;

        const prefix = `view${capitalize(kind)}`;
        const texts = {
            Name: item[nameField],
            Type: item.type || 'N/A',
            Location: item.location || '-',
            Percentage: item[percentageField] ? `${formatNumber(item[percentageField])}%` : '-',
            Date: formatDate(item.date, '-'),
            Total: formatNumber(item.totalScore || 0),
            Avg: formatNumber(item.avg, 2)
        };
        if (kind === 'drink') texts.Category = item.styleName || 'N/A';
        Object.entries(texts).forEach(([field, text]) => ($(`${prefix}${field}`).textContent = text));

        viewed = { kind, index, item, versions: null, opened: null };
        historyPane(kind).innerHTML = '';
        const changes = item.history?.changes;
        $(`${prefix}Modal`).querySelector('[data-view-tab="history"]').textContent =
            `Előzmények${changes ? ` (${changes})` : ''}`;
        if (tab === 'history') openHistory({ isNew });
        else showScores();
        fillCompareSelect(kind, item);
        renderScores(kind, item);

        const notes = String(item.notes || '').trim();
        $(`${prefix}Notes`).innerHTML = escapeHtml(notes).replace(/\n/g, '<br>');
        $(`${prefix}NotesSection`).style.display = notes ? 'block' : 'none';
        openModal(`${prefix}Modal`);
    }

    window.openViewBeerModal = (index) => openViewModal('beer', index);
    window.closeViewBeerModal = () => closeModal('viewBeerModal');
    window.openViewDrinkModal = (index) => openViewModal('drink', index);
    window.closeViewDrinkModal = () => closeModal('viewDrinkModal');

    // ============================================================
    // FEJLÉC
    // ============================================================

    function updateHeaderStats(kind) {
        const items = COLLECTIONS[kind].getItems();
        const [countId, avgId] =
            kind === 'beer' ? ['headerBeerCount', 'headerAvgScore'] : ['headerDrinkCount', 'headerDrinkAvgScore'];
        $(countId).textContent = items.length;
        $(avgId).textContent = items.length ? formatNumber(averageOf(items), 2) : '0,0';
    }

    function updateStreakDisplay() {
        const streak = getUserData()?.streak;
        if (!streak) return;
        $('headerStreakCount').textContent = streak.current;
        document.querySelector('.streak-container')?.classList.toggle('streak-inactive', !(streak.current > 0));
    }

    // Kikapcsolva a szerver mások elől is elrejti a rangot
    const showBadgeKey = (email) => `show_badge_${email}`;
    function isBadgeShown() {
        const userData = getUserData();
        return Boolean(userData) && localStorage.getItem(showBadgeKey(userData.email)) !== 'false';
    }
    const getShownBadge = () => (isBadgeShown() && getUserData().badge) || '';

    function updateHeaderBadge() {
        const badge = getShownBadge();
        const welcome = $('userWelcomeMessage');
        welcome.querySelector('.user-badge-display')?.remove();
        if (!badge) return;
        const badgeEl = document.createElement('span');
        badgeEl.className = 'user-badge-display';
        badgeEl.textContent = badge;
        welcome.appendChild(badgeEl);
    }

    const userHeader = $('userHeader');
    const headerToggleBtn = $('headerToggleBtn');

    function setHeaderCollapsed(collapsed) {
        userHeader.classList.toggle('manual-collapsed', collapsed);
        headerToggleBtn.classList.toggle('rotated', collapsed);
        localStorage.setItem('headerCollapsedPreference', collapsed);
    }

    headerToggleBtn.addEventListener('click', () => {
        setHeaderCollapsed(!userHeader.classList.contains('manual-collapsed'));
        syncSettingsToCloud();
    });
    if (localStorage.getItem('headerCollapsedPreference') === 'true') setHeaderCollapsed(true);

    // ============================================================
    // SAJÁT LISTÁK: KIRAJZOLÁS, RENDEZÉS, KERESÉS
    // ============================================================

    // Megosztó gomb: kitöltött, ha a teszt már kint van a közösségben
    function shareButton(kind, item, className) {
        const isOut = community.isShared(item);
        const label = isOut ? 'Megosztás, már kint van a közösségben' : 'Megosztás';
        return `<button type="button" class="${className} ${isOut ? 'is-out' : ''}" data-com="share" data-kind="${kind}" data-value="${item.originalIndex}" title="${label}" aria-label="${label}">${SorUi.icon('upload')}</button>`;
    }

    const actionButtons = (kind, item) => {
        const { originalIndex } = item;
        const Kind = capitalize(kind);
        return `
            ${shareButton(kind, item, 'icb')}
            <button type="button" class="icb view-btn" onclick="openView${Kind}Modal(${originalIndex})" title="Teljes adat" aria-label="Teljes adat">${SorUi.icon('eye')}</button>
            <button type="button" class="icb edit-btn" onclick="openEdit${Kind}Modal(${originalIndex})" title="Szerkesztés" aria-label="Szerkesztés">${SorUi.icon('edit')}</button>
            <button type="button" class="icb delete-btn-mini" onclick="deleteUser${Kind}(${originalIndex})" title="Törlés" aria-label="Törlés">${SorUi.icon('trash')}</button>`;
    };

    function rowHtml(kind, item) {
        const { nameField, percentageField } = COLLECTIONS[kind];
        const drinkCells = `<td>${escapeHtml(item.styleName)}</td><td>${escapeHtml(item.type)}</td>`;
        return `
            <tr class="${item.originalIndex === newestIndex[kind] ? 'new' : ''}">
                <td class="cell-nowrap">${formatDate(item.date, 'N/A')}</td>
                <td class="cell-name">${escapeHtml(item[nameField])}</td>
                ${kind === 'drink' ? drinkCells : ''}
                <td>${escapeHtml(item.location)}</td>
                <td>${item[percentageField] ? `${escapeHtml(formatNumber(item[percentageField]))}%` : '-'}</td>
                <td>${escapeHtml(formatNumber(item.look || 0))}</td>
                <td>${escapeHtml(formatNumber(item.smell || 0))}</td>
                <td>${escapeHtml(formatNumber(item.taste || 0))}</td>
                <td>${escapeHtml(formatNumber(item.totalScore || 0))}</td>
                <td class="average-cell">${formatNumber(scoreAverage(item), 2)}</td>
                <td class="action-buttons-cell">${actionButtons(kind, item)}</td>
            </tr>`;
    }

    // Az egész kártya kattintható, és a teljes adatlapot nyitja meg
    function cardHtml(kind, item) {
        const { nameField, categoryField, percentageField } = COLLECTIONS[kind];
        const look = SorUi.lookOf(item);
        const average = scoreAverage(item);
        const details = [
            item[categoryField],
            item[percentageField] ? `${formatNumber(item[percentageField])}%` : ''
        ].filter(Boolean);
        const tastings = item.history?.tastings;
        const place = [item.location || formatDate(item.date, ''), tastings > 1 ? `${tastings} kóstolás` : ''].filter(
            Boolean
        );
        const shared = community.isShared(item) ? '<br> <b>Kint a közösségben</b>' : '';
        return `
            <article class="brew ${item.originalIndex === newestIndex[kind] ? 'new' : ''}" style="--c: ${SorUi.tintOf(look)}">
                <button type="button" class="view-btn" onclick="openView${capitalize(kind)}Modal(${item.originalIndex})">${escapeHtml(item[nameField])}</button>
                <small>${escapeHtml(details.join(', '))}<br> ${escapeHtml(place.join(', '))}${shared}</small>
                <span class="num">${formatNumber(average, 1)}</span>
                ${SorUi.glass(average, look)}
                ${shareButton(kind, item, 'share')}
            </article>`;
    }

    function renderCollection(kind, items) {
        const { tableBody, cards, colspan, emptyText, limitText, getItems } = COLLECTIONS[kind];
        const isTable = getViewMode() === 'table';
        const limitSetting = localStorage.getItem('preferredListLimit') || '50';
        const limit = limitSetting === 'all' ? items.length : parseInt(limitSetting, 10);
        const inTable = (className, text) => `<tr><td colspan="${colspan}" class="${className}">${text}</td></tr>`;
        const inCards = (className, text) => `<p class="${className}">${text}</p>`;
        const wrap = isTable ? inTable : inCards;

        let html = items
            .slice(0, limit)
            .map((item) => (isTable ? rowHtml : cardHtml)(kind, item))
            .join('');
        if (items.length === 0) {
            html = wrap(
                isTable ? 'no-results' : 'empty',
                getItems().length ? 'Erre a keresésre nincs találat.' : emptyText
            );
        } else if (items.length > limit) {
            html += wrap('list-limit-info', `...és még ${items.length - limit} db ${limitText}`);
        }
        // Csak a látható nézetet rajzoljuk ki
        tableBody.innerHTML = isTable ? html : '';
        cards.innerHTML = isTable ? '' : html;
    }

    // --- Rendezés ---
    // Alapból a legújabb van elöl
    const NEWEST_FIRST = { column: 'date', direction: 'desc', dataType: 'date' };
    const currentSort = { beer: NEWEST_FIRST, drink: NEWEST_FIRST };

    const SORT_VALUE = {
        number: toNumber,
        date: (value) => parseBeerDate(value)?.getTime() ?? 0,
        string: (value) => String(value ?? '').toLowerCase()
    };

    function sortItems(kind, items) {
        const sort = currentSort[kind];
        const getValue = SORT_VALUE[sort.dataType] || SORT_VALUE.string;
        const sign = sort.direction === 'asc' ? 1 : -1;
        return [...items].sort((a, b) => {
            const valueA = getValue(a[sort.column]);
            const valueB = getValue(b[sort.column]);
            if (valueA === valueB) return sign * (a.originalIndex - b.originalIndex); // egyformáknál a rögzítés sorrendje
            return valueA < valueB ? -sign : sign;
        });
    }

    // A teljes lista az aktuális keresés és rendezés szerint
    function renderSortedCollection(kind) {
        renderCollection(kind, sortItems(kind, findMatches(kind, getSearchTerm(kind))));
    }

    function initTableSorting(kind) {
        const { pane, sortSelect } = COLLECTIONS[kind];
        const headers = pane.querySelectorAll('.sortable');
        const markSorted = () => {
            const { column, direction } = currentSort[kind];
            headers.forEach((header) => {
                header.classList.toggle('sort-asc', header.dataset.sort === column && direction === 'asc');
                header.classList.toggle('sort-desc', header.dataset.sort === column && direction === 'desc');
            });
            sortSelect.value = `${column}:${direction}`;
            if (!sortSelect.value) sortSelect.value = 'custom'; // olyan oszlop, ami a legördülőben nincs benne
        };
        headers.forEach((header) => {
            header.addEventListener('click', () => {
                const { sort: column, type: dataType } = header.dataset;
                const previous = currentSort[kind];
                const direction = previous.column === column && previous.direction === 'asc' ? 'desc' : 'asc';
                currentSort[kind] = { column, direction, dataType };
                markSorted();
                renderSortedCollection(kind);
            });
        });
        sortSelect.addEventListener('change', () => sortBy(kind, ...sortSelect.value.split(':')));
        markSorted();
    }

    // Rendezés kívülről: a táblázat fejlécét nyomja meg, amíg a kért irányba nem áll
    function sortBy(kind, column, direction) {
        const header = COLLECTIONS[kind].pane.querySelector(`.sortable[data-sort="${column}"]`);
        while (!header.classList.contains(`sort-${direction}`)) header.click();
    }

    // --- Keresés (saját listák és az admin lista is ezt használja) ---
    const matchesTerm = (item, fields, term) =>
        fields.some((field) =>
            String(item[field] ?? '')
                .toLowerCase()
                .includes(term)
        );

    const getSearchTerm = (kind) =>
        $(`user${capitalize(kind)}SearchInput`)
            .value.trim()
            .toLowerCase();

    function findMatches(kind, term) {
        const { nameField, categoryField, getItems } = COLLECTIONS[kind];
        if (!term) return getItems();
        return getItems().filter((item) =>
            matchesTerm(item, [nameField, categoryField, 'category', 'location', 'notes'], term)
        );
    }

    function highlightSearchTerm(text, searchTerm) {
        if (!searchTerm) return escapeHtml(text);
        const pattern = new RegExp(`(${searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        // A zárójeles minta miatt a találatok a páratlan indexekre kerülnek
        return String(text ?? '')
            .split(pattern)
            .map((part, i) => (i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part)))
            .join('');
    }

    // picture: ikon vagy pohár · score: csak az italoknál
    function suggestionHtml({ text, picture, details, score }, searchTerm, isSelected = false) {
        return `
            <div class="suggestion-item ${isSelected ? 'selected' : ''}" data-text="${escapeHtml(text)}">
                ${picture}
                <span class="suggestion-text">${highlightSearchTerm(text, searchTerm)}<small>${escapeHtml(details)}</small></span>
                ${score ? `<b>${score}</b>` : ''}
            </div>`;
    }

    const SUGGESTION_LIMIT = 5;

    // A keresőmező alatti lista: elöl, aminek a nevében van a keresett szöveg; egy név csak egyszer
    function itemSuggestionsHtml(kind, matches, term) {
        const { nameField, categoryField } = COLLECTIONS[kind];
        const nameMatches = (item) => matchesTerm(item, [nameField], term);
        const byName = new Map();
        [...matches.filter(nameMatches), ...matches.filter((item) => !nameMatches(item))].forEach((item) => {
            if (!byName.has(item[nameField])) byName.set(item[nameField], item);
        });
        const shown = [...byName.values()].slice(0, SUGGESTION_LIMIT);
        const rows = shown.map((item) => {
            const average = scoreAverage(item);
            return suggestionHtml(
                {
                    text: item[nameField],
                    picture: SorUi.glass(average, SorUi.lookOf(item), { still: true }),
                    details: [item[categoryField], item.location].filter(Boolean).join(', '),
                    score: formatNumber(average, 1)
                },
                term
            );
        });
        const rest = matches.length - shown.length;
        return rows.join('') + (rest > 0 ? `<p class="suggestion-more">Még ${rest} találat lent a listában</p>` : '');
    }

    function initUserSearch(kind) {
        const { getItems } = COLLECTIONS[kind];
        const prefix = `user${capitalize(kind)}`;
        const input = $(`${prefix}SearchInput`);
        const clearBtn = $(`${prefix}ClearSearch`);
        const suggestionsBox = $(`${prefix}Suggestions`);
        const infoBox = $(`${prefix}ResultsInfo`);

        const update = () => {
            const term = getSearchTerm(kind);
            const total = getItems().length;
            const matches = findMatches(kind, term);

            clearBtn.style.display = term ? 'grid' : 'none';
            infoBox.style.color = term && !matches.length ? 'var(--danger)' : '';
            if (!term) infoBox.textContent = '';
            else if (matches.length) infoBox.textContent = `${matches.length} találat ${total} tételből`;
            else infoBox.textContent = `Nincs találat erre: ${term}`;

            const hasSuggestions = Boolean(term) && matches.length > 0;
            if (hasSuggestions) suggestionsBox.innerHTML = itemSuggestionsHtml(kind, matches, term);
            suggestionsBox.style.display = hasSuggestions ? 'block' : 'none';
            renderSortedCollection(kind);
        };

        input.addEventListener('input', update);
        input.addEventListener('focus', () => {
            if (input.value.trim() && suggestionsBox.children.length) suggestionsBox.style.display = 'block';
        });
        input.addEventListener('blur', () => setTimeout(() => (suggestionsBox.style.display = 'none'), 200));
        clearBtn.addEventListener('click', () => {
            input.value = '';
            input.focus();
            update();
        });
        suggestionsBox.addEventListener('mousedown', (e) => {
            const item = e.target.closest('.suggestion-item');
            if (!item) return;
            e.preventDefault(); // a mező ne veszítse el a fókuszt
            input.value = item.dataset.text;
            update();
            suggestionsBox.style.display = 'none';
        });
    }

    // ============================================================
    // GRAFIKONOK
    // ============================================================

    const charts = {}; // canvas id → Chart példány

    function destroyChart(canvasId) {
        charts[canvasId]?.destroy();
        delete charts[canvasId];
    }

    // Az előző példányt mindig megsemmisíti, így nem halmozódnak a grafikonok a memóriában
    function drawChart(canvasId, { type, labels, dataset, options = {} }) {
        destroyChart(canvasId);
        if (typeof Chart === 'undefined') return;
        charts[canvasId] = new Chart($(canvasId).getContext('2d'), {
            type,
            data: { labels, datasets: [dataset] },
            options: { responsive: true, maintainAspectRatio: false, locale: 'hu-HU', ...options }
        });
    }

    // A grafikonok az oldal aktuális (világos vagy sötét) színeit használják
    const themeColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
    const CHART_COLORS = ['#ffb81c', '#cf2342', '#8fa0ff', '#5ec2b0', '#ee7a12', '#8b2f6b', '#a89284'];
    const CHART_BLUE = '#6f82ff';

    // A legnagyobb kategóriák, a maradék "Egyéb" néven összevonva
    function topWithOthers(entries, limit) {
        const top = entries.slice(0, limit);
        const others = sumBy(entries.slice(limit), ([, count]) => count);
        return others > 0 ? [...top, ['Egyéb', others]] : top;
    }

    const valuesOf = (entries) => entries.map(([, value]) => value);
    const sortedEntries = (counts) => Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1));

    const axisTicks = () => ({ color: themeColor('mut'), font: { family: 'Figtree', size: 13 } });
    const HIDDEN_LEGEND = { legend: { display: false } };
    const sideLegend = () => ({
        legend: {
            position: 'right',
            labels: { ...axisTicks(), color: themeColor('ink'), usePointStyle: true, padding: 14 }
        }
    });
    const gridAxis = (extra = {}) => ({
        grid: { color: themeColor('line') },
        border: { display: false },
        // nulláról induló tengelyen darabszám van: ott csak egész osztások kellenek
        ticks: { ...axisTicks(), maxTicksLimit: 6, precision: extra.beginAtZero ? 0 : undefined },
        ...extra
    });
    const plainAxis = (ticks = {}) => ({
        grid: { display: false },
        border: { display: false },
        ticks: { ...axisTicks(), ...ticks }
    });
    const radarAxis = () => ({
        min: 0,
        max: 10,
        angleLines: { color: themeColor('line') },
        grid: { color: themeColor('line') },
        pointLabels: { color: themeColor('ink'), font: { family: 'Figtree', size: 14, weight: 600 } },
        ticks: { ...axisTicks(), stepSize: 2, backdropColor: 'transparent' }
    });
    const doughnutDataset = (data) => ({
        data,
        backgroundColor: CHART_COLORS,
        borderColor: themeColor('soft'), // vékony hézag a szeletek között
        borderWidth: 3
    });
    const WEEKDAYS = ['Hét', 'Kedd', 'Sze', 'Csüt', 'Pén', 'Szo', 'Vas'];
    const monthLabel = (month) => new Date(`${month}-02`).toLocaleString('hu-HU', { year: 'numeric', month: 'short' });
    const lineStyle = (color) => ({
        borderColor: color,
        backgroundColor: `${color}33`,
        borderWidth: 4,
        pointRadius: 5,
        pointHoverRadius: 8,
        pointBackgroundColor: color,
        fill: true,
        tension: 0.35
    });

    // ============================================================
    // SAJÁT STATISZTIKÁK
    // ============================================================

    window.switchStatsSubTab = function (tabName) {
        document.querySelectorAll('.stats-sub-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.statsTab === tabName);
        });
        document.querySelectorAll('.stats-sub-pane').forEach((pane) => {
            pane.classList.toggle('active', pane.id === `stats-sub-${tabName}`);
        });
        if (tabName === 'consumption') setTimeout(renderConsumptionStats, 50);
    };

    function getScopedItems(scope) {
        if (scope === 'beer') return [...currentUserBeers];
        if (scope === 'drink') return [...currentUserDrinks];
        return [...currentUserBeers, ...currentUserDrinks];
    }

    const kindOf = (item) => (item.beerName != null ? 'beer' : 'drink');

    const maxBy = (items, getValue) =>
        items.reduce((best, item) => (best === null || getValue(item) > getValue(best) ? item : best), null);

    function updateMyStatistics() {
        const items = getScopedItems($('statsScopeFilter').value);
        const setText = (id, text) => ($(id).textContent = text);

        const withAbv = items.filter((item) => itemAbv(item) > 0);
        const averageAbv = withAbv.length ? sumBy(withAbv, itemAbv) / withAbv.length : 0;
        const average = averageOf(items);

        setText('statTotalCount', items.length);
        setText('statTotalAvg', formatNumber(average, 2));
        setText('statAvgAbv', `${formatNumber(averageAbv, 1)}%`);
        renderStatHighlights(items);
        if (items.length === 0) return;

        const strongest = maxBy(withAbv, itemAbv);
        const weakest = maxBy(withAbv, (item) => -itemAbv(item));
        setText('statStrongest', strongest ? itemName(strongest) : '-');
        setText('statStrongestVal', `${formatNumber(strongest ? itemAbv(strongest) : 0)}%`);
        setText('statWeakest', weakest ? itemName(weakest) : '-');
        setText('statWeakestVal', `${formatNumber(weakest ? itemAbv(weakest) : 0)}%`);

        const [topLocation, topLocationCount] =
            rankedCounts(
                items.filter((item) => item.location),
                (item) => item.location
            )[0] || [];
        setText('statTopLocation', topLocation || '-');
        setText('statTopLocationCount', topLocation ? `${topLocationCount} db` : '');

        const best = maxBy(items, (item) => toNumber(item.avg));
        setText('statHighScoreName', itemName(best));
        setText('statHighScoreVal', `${formatNumber(best.avg, 1)} pont`);

        const bestLook = maxBy(items, (item) => toNumber(item.look));
        const bestTaste = maxBy(items, (item) => toNumber(item.taste));
        setText('statBestLook', `${itemName(bestLook)} (${formatNumber(bestLook.look)})`);
        setText('statBestTaste', `${itemName(bestTaste)} (${formatNumber(bestTaste.taste)})`);

        renderMyStatsCharts(items, average, averageAbv);
        renderTasteProfile(items);
    }

    // A részletes értékelésekből: kedvelt ízek és jegyek, toplista típusonként
    function renderTasteProfile(items) {
        const entries = items.map((item) => itemEntry(kindOf(item), item));
        const { average, tastes, aromas } = SorRating.tasteInsights(entries);
        const hint = 'Értékelj legalább két italt részletes módban, ízprofillal, és itt megjelenik.';
        $('statTastesInfo').textContent = tastes.length
            ? `Eltérés a ${formatNumber(average, 2)} pontos átlagodtól, ha az adott íz erősen érződik.`
            : hint;
        $('statTastes').innerHTML = tastes.map(SorRating.tasteBarHtml).join('');
        $('statAromas').innerHTML = aromas
            .map(([name, count]) => `<span>${escapeHtml(name)}${count > 1 ? ` <b>${count}×</b>` : ''}</span>`)
            .join('');
        $('statAromasInfo').textContent = aromas.length ? '' : 'A legalább 8 pontos italaid ízjegyei kerülnek ide.';

        const select = $('statTopSelect');
        const groups = labelsOf(rankedCounts(items, statGroupOf));
        const selected = groups.includes(select.value) ? select.value : groups[0];
        select.innerHTML = groups.map((name) => `<option>${escapeHtml(name)}</option>`).join('');
        select.value = selected;
        $('statTopList').innerHTML = SorRating.topListHtml(
            entries.filter(({ item }) => statGroupOf(item) === selected)
        );
    }
    $('statTopSelect').addEventListener('change', () =>
        renderTasteProfile(getScopedItems($('statsScopeFilter').value))
    );

    // Egy vízszintes sáv: felirat, kitöltés (0–1), érték
    const barRow = ({ label, fill, value, color = '#ffb81c' }, i) => `
        <div class="hb"><span title="${escapeHtml(label)}">${escapeHtml(label)}</span>
            <div class="tube"><i style="--w: ${fill * 100}%; --c: ${color}; --i: ${i}"></i></div><b>${value}</b></div>`;

    // Ennyi típusnál csoportonként van értelme összesíteni (pl. „IPA és pale ale”)
    const statGroupOf = (item) => SorTypes.groupOf(kindOf(item), item);

    // Kiemelt mondat a kedvenc típusról, átlagpont típusonként, és a három érzék pohara
    function renderStatHighlights(items) {
        const typeOf = statGroupOf;
        const types = rankedCounts(items, typeOf).map(([name, count]) => {
            const ofType = items.filter((item) => typeOf(item) === name);
            return { name, count, average: averageOf(ofType), look: SorUi.lookOf(ofType[0]) };
        });
        // Kevés kóstolásból még nem lehet kedvenc, ha van gyakoribb típus is
        const favorite = maxBy(
            types.filter(({ count }) => count >= Math.min(3, types[0].count)),
            ({ average }) => average
        );
        $('statLead').innerHTML = favorite
            ? `<h2>A kedvenced: ${escapeHtml(favorite.name)}, átlagosan ${formatNumber(favorite.average, 1)} pont.</h2>
               ${SorUi.glass(favorite.average, favorite.look)}`
            : '<h2>Értékeld az első italod, és itt megjelenik az ízlésed.</h2>';
        $('statTypeBars').innerHTML = types
            .slice(0, 7)
            .sort((a, b) => b.average - a.average)
            .map(({ name, average, look }) => ({
                label: name,
                fill: average / 10,
                value: formatNumber(average, 1),
                color: SorUi.tintOf(look)
            }))
            .map(barRow)
            .join('');

        const mainLook = types.length ? types[0].look : 'Lager';
        $('statSenses').innerHTML = SENSES.map(({ field, label }) => {
            const average = items.length ? sumBy(items, (item) => toNumber(item[field])) / items.length : 0;
            return `<div>${SorUi.glass(average, mainLook, { form: 'pint' })}<b>${formatNumber(average, 1)}</b>${label}</div>`;
        }).join('');
    }

    const SENSES = [
        { field: 'look', label: 'Külalak' },
        { field: 'smell', label: 'Illat' },
        { field: 'taste', label: 'Íz' }
    ];

    function renderMyStatsCharts(items, average, averageAbv) {
        const categories = topWithOthers(rankedCounts(items, statGroupOf), 6);
        drawChart('statCategoryChart', {
            type: 'doughnut',
            labels: labelsOf(categories),
            dataset: doughnutDataset(valuesOf(categories)),
            options: { cutout: '58%', plugins: sideLegend() }
        });

        const dates = items.map((item) => parseBeerDate(item.date)).filter(Boolean);
        const months = sortedEntries(countBy(dates, (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`));
        drawChart('statActivityChart', {
            type: 'line',
            labels: labelsOf(months).map(monthLabel),
            dataset: { label: 'Kóstolás', data: valuesOf(months), ...lineStyle('#ffb81c') },
            options: { scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis() }, plugins: HIDDEN_LEGEND }
        });

        const dayCounts = Array(7).fill(0); // hétfőtől vasárnapig
        dates.forEach((date) => dayCounts[(date.getDay() + 6) % 7]++);
        drawChart('statDayChart', {
            type: 'bar',
            labels: WEEKDAYS,
            dataset: { label: 'Kóstolás', data: dayCounts, backgroundColor: '#ffb81c', borderRadius: 10 },
            options: { scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis() }, plugins: HIDDEN_LEGEND }
        });

        const averageField = (field) => sumBy(items, (item) => toNumber(item[field])) / items.length;
        drawChart('statRadarChart', {
            type: 'radar',
            labels: [...SENSES.map(({ label }) => label), 'Alkohol', 'Összhatás'],
            dataset: {
                label: 'Átlagos értékelésed',
                data: [...SENSES.map(({ field }) => averageField(field)), Math.min(averageAbv, 10), average].map(
                    (value) => Number(value.toFixed(2))
                ),
                ...lineStyle(CHART_BLUE)
            },
            options: { scales: { r: radarAxis() }, plugins: HIDDEN_LEGEND }
        });
    }

    // 1 egység = 10 g tiszta alkohol (1 dl = 100 ml, az alkohol sűrűsége 0,789 g/ml)
    const alcoholUnits = ({ totalDl, abv }) => (totalDl * abv * 0.789) / 10;

    function renderConsumptionStats() {
        const entries = currentConsEntries;
        $('statConsGlasses').textContent = sumBy(entries, (entry) => entry.qty);
        $('statConsDl').textContent = sumBy(entries, (entry) => entry.totalDl);
        $('statConsUnits').textContent = formatNumber(sumBy(entries, alcoholUnits), 1);

        ['statConsTopChart', 'statConsTrendChart', 'statConsScatterChart'].forEach(destroyChart);
        if (entries.length === 0) return;

        const beersById = new Map(currentUserBeers.map((beer) => [beer.id, beer]));
        const consumptions = Object.entries(currentConsMap);

        // Top 5 leggyakrabban ivott sör
        const glassesByBeer = {};
        consumptions.forEach(([beerId, { count }]) => {
            const name = beersById.get(beerId)?.beerName || beerId.split('-')[1] || 'Ismeretlen';
            glassesByBeer[name] = (glassesByBeer[name] || 0) + count;
        });
        const top5 = Object.entries(glassesByBeer)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5);
        if (top5.length > 0) {
            drawChart('statConsTopChart', {
                type: 'bar',
                labels: labelsOf(top5),
                dataset: {
                    label: 'Pohár',
                    data: valuesOf(top5),
                    backgroundColor: '#ffb81c',
                    borderRadius: 10
                },
                options: {
                    indexAxis: 'y',
                    scales: { x: gridAxis({ beginAtZero: true }), y: plainAxis() },
                    plugins: HIDDEN_LEGEND
                }
            });
        }

        // Heti trend
        const dlByWeek = {};
        entries.forEach((entry) => {
            const date = parseBeerDate(entry.date);
            if (!date) return;
            const key = `${date.getFullYear()}-W${pad2(weekOfYear(date))}`;
            dlByWeek[key] = (dlByWeek[key] || 0) + entry.totalDl;
        });
        const weeks = sortedEntries(dlByWeek);
        if (weeks.length > 0) {
            drawChart('statConsTrendChart', {
                type: 'line',
                labels: labelsOf(weeks).map((week) => `${Number(week.split('-W')[1])}. hét`),
                dataset: { label: 'dl', data: valuesOf(weeks), ...lineStyle('#ee7a12') },
                options: {
                    scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis({ maxTicksLimit: 8 }) },
                    plugins: HIDDEN_LEGEND
                }
            });
        }

        // Értékelés és fogyasztás összevetése
        const points = consumptions
            .filter(([beerId]) => beersById.has(beerId))
            .map(([beerId, { count }]) => {
                const beer = beersById.get(beerId);
                return { x: toNumber(beer.avg), y: count, label: beer.beerName };
            });
        if (points.length > 0) {
            const axisTitle = (text) => ({ display: true, text, color: themeColor('mut') });
            drawChart('statConsScatterChart', {
                type: 'scatter',
                dataset: {
                    label: 'Sörök',
                    data: points,
                    backgroundColor: '#ffb81cb3',
                    pointRadius: 8,
                    pointHoverRadius: 11
                },
                options: {
                    scales: {
                        x: gridAxis({ title: axisTitle('Átlagpont') }),
                        y: gridAxis({ title: axisTitle('Poharak száma'), beginAtZero: true })
                    },
                    plugins: {
                        ...HIDDEN_LEGEND,
                        tooltip: {
                            callbacks: {
                                label: ({ raw }) => `${raw.label}: ${formatNumber(raw.x)} pont, ${raw.y} pohár`
                            }
                        }
                    }
                }
            });
        }
    }

    // ============================================================
    // ADMIN: SÖRLISTA, KERESŐ, STATISZTIKA
    // ============================================================

    const RATER_NAMES = { admin1: 'Gabz', admin2: 'Lajos' };
    const RATER_KEYS = { gabz: 'admin1', lajos: 'admin2' }; // fül neve → értékelő azonosítója
    const beersOfTab = (tab) =>
        RATER_KEYS[tab] ? beersData.filter((beer) => beer.ratedBy === RATER_KEYS[tab]) : beersData;

    function loadAdminData() {
        $('userCount').textContent = usersData.length;
        $('beerCount').textContent = beersData.length;
        applyAdminSearch();
        renderAdminCharts();
    }

    const liveSearchInput = $('liveSearchInput');
    const clearSearchBtn = $('clearSearch');
    const searchSuggestions = $('searchSuggestions');
    const searchResultsInfo = $('searchResultsInfo');
    let selectedSuggestionIndex = -1;

    function applyAdminSearch() {
        const searchTerm = liveSearchInput.value.trim();
        const term = searchTerm.toLowerCase();
        clearSearchBtn.style.display = term ? 'grid' : 'none';

        filteredBeers = beersData;
        if (term) {
            const nameMatches = (beer) => matchesTerm(beer, ['beerName'], term);
            filteredBeers = beersData
                .filter((beer) => matchesTerm(beer, ['beerName', 'type', 'location', 'ratedBy'], term))
                .sort((a, b) => nameMatches(b) - nameMatches(a)); // név szerinti találat előre
        }

        renderBeerTable(searchTerm);
        updateIndexedAverage();

        const total = beersData.length;
        const found = filteredBeers.length;
        if (!term) searchResultsInfo.textContent = `${total} sör összesen`;
        else if (!found) searchResultsInfo.textContent = `Nincs találat erre: ${searchTerm}`;
        else searchResultsInfo.textContent = `${found} találat ${total} sörből`;
        searchResultsInfo.style.color = term && !found ? 'var(--danger)' : '';
    }

    function renderBeerTable(searchTerm) {
        const emptyText = searchTerm
            ? `Nincs ilyen sör: ${escapeHtml(searchTerm)}`
            : 'Nincsenek sörök az adatbázisban.';
        $('beerTableBody').innerHTML =
            filteredBeers
                .map(
                    (beer) => `
                <tr>
                    <td class="cell-nowrap">${formatDate(beer.date, 'N/A')}</td>
                    <td class="cell-name">${escapeHtml(beer.beerName)}</td>
                    <td>${escapeHtml(beer.location)}</td>
                    <td>${escapeHtml(formatNumber(beer.beerPercentage || 0))}%</td>
                    <td>${escapeHtml(formatNumber(beer.look || 0))}</td>
                    <td>${escapeHtml(formatNumber(beer.smell || 0))}</td>
                    <td>${escapeHtml(formatNumber(beer.taste || 0))}</td>
                    <td>${escapeHtml(formatNumber(beer.totalScore || 0))}</td>
                    <td class="average-cell">${formatNumber(beer.avg, 2)}</td>
                    <td>${escapeHtml(RATER_NAMES[beer.ratedBy] || beer.ratedBy)}</td>
                </tr>`
                )
                .join('') || `<tr><td colspan="10" class="no-results">${emptyText}</td></tr>`;
    }

    function updateIndexedAverage() {
        const rated = (filteredBeers.length ? filteredBeers : beersData).filter((beer) => toNumber(beer.avg) > 0);
        $('indexedAverage').textContent = rated.length ? formatNumber(averageOf(rated), 2) : 0;
    }

    const ADMIN_SUGGESTION_TYPES = [
        ['beerName', 'beer', 'Sör neve'],
        ['type', 'drink', 'Típus'],
        ['location', 'pin', 'Hely'],
        ['ratedBy', 'user', 'Értékelő']
    ];

    function showSearchSuggestions() {
        const searchTerm = liveSearchInput.value.trim();
        const term = searchTerm.toLowerCase();
        const suggestions = new Map();
        if (term) {
            beersData.forEach((beer) => {
                ADMIN_SUGGESTION_TYPES.forEach(([field, icon, details]) => {
                    const text = beer[field];
                    if (!suggestions.has(text) && matchesTerm(beer, [field], term)) {
                        suggestions.set(text, { text, picture: SorUi.icon(icon), details });
                    }
                });
            });
        }
        if (suggestions.size === 0) return hideSearchSuggestions();

        searchSuggestions.innerHTML = [...suggestions.values()]
            .slice(0, 6)
            .map((suggestion, i) => suggestionHtml(suggestion, searchTerm, i === selectedSuggestionIndex))
            .join('');
        searchSuggestions.style.display = 'block';
    }

    function hideSearchSuggestions() {
        searchSuggestions.style.display = 'none';
        selectedSuggestionIndex = -1;
    }

    function setAdminSearch(text) {
        liveSearchInput.value = text;
        applyAdminSearch();
        hideSearchSuggestions();
        liveSearchInput.focus();
    }

    function initAdminSearch() {
        liveSearchInput.addEventListener('input', () => {
            applyAdminSearch();
            showSearchSuggestions();
        });
        liveSearchInput.addEventListener('focus', showSearchSuggestions);
        liveSearchInput.addEventListener('blur', () => setTimeout(hideSearchSuggestions, 150));
        clearSearchBtn.addEventListener('click', () => setAdminSearch(''));
        searchSuggestions.addEventListener('mousedown', (e) => {
            const item = e.target.closest('.suggestion-item');
            if (!item) return;
            e.preventDefault();
            setAdminSearch(item.dataset.text);
        });
        liveSearchInput.addEventListener('keydown', (e) => {
            const items = [...searchSuggestions.querySelectorAll('.suggestion-item')];
            if (e.key === 'Escape') {
                hideSearchSuggestions();
                liveSearchInput.blur();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                const selected = items[selectedSuggestionIndex];
                if (selected) setAdminSearch(selected.dataset.text);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                selectedSuggestionIndex = Math.max(-1, Math.min(selectedSuggestionIndex + step, items.length - 1));
                items.forEach((item, i) => item.classList.toggle('selected', i === selectedSuggestionIndex));
            }
        });
    }

    // --- Admin statisztikák (Közös / Gabz / Lajos) ---
    const ADMIN_TAB_LABELS = { common: 'Közös', gabz: 'Gabz', lajos: 'Lajos' };

    function renderAdminCharts() {
        Object.entries(ADMIN_TAB_LABELS).forEach(([tab, label]) => {
            const beers = beersOfTab(tab);
            renderAdminKpis(tab, beers);
            renderTypeChart(`${tab}-type-chart`, `Sörök típus szerint (${label})`, beers);
            renderScoreDistributionChart(`${tab}-score-dist-chart`, `Pontszámok eloszlása (${label})`, beers);
        });
        renderMonthlyAverageChart('common-monthly-avg-chart', 'Havi átlagpontszám alakulása (Közös)', beersData);
    }

    function renderAdminKpis(tab, beers) {
        if (beers.length === 0) return;
        const score = (beer) => toNumber(beer.totalScore);
        const best = maxBy(beers, score);
        $(`${tab}-best-beer`).textContent = `${best.beerName} (${formatNumber(best.totalScore)} pont)`;
        $(`${tab}-fav-type`).textContent = rankedCounts(beers, (beer) => beer.type)[0][0];
        if (tab === 'common') {
            $('common-fav-location').textContent = rankedCounts(beers, (beer) => beer.location)[0][0];
        } else {
            $(`${tab}-avg-score`).textContent = `${formatNumber(sumBy(beers, score) / beers.length, 2)} pont`;
        }
    }

    const chartTitle = (text) => ({
        title: { display: true, text, color: themeColor('ink'), font: { family: 'Gabarito', size: 19, weight: 700 } }
    });

    function renderTypeChart(canvasId, title, beers) {
        const types = countBy(beers, (beer) => beer.type || 'Ismeretlen');
        drawChart(canvasId, {
            type: 'doughnut',
            labels: Object.keys(types),
            dataset: { label: 'Sörök száma', ...doughnutDataset(Object.values(types)) },
            options: { cutout: '58%', plugins: { ...sideLegend(), ...chartTitle(title) } }
        });
    }

    function renderScoreDistributionChart(canvasId, title, beers) {
        const scores = Object.entries(countBy(beers, (beer) => beer.totalScore || 0)).sort((a, b) => a[0] - b[0]);
        drawChart(canvasId, {
            type: 'bar',
            labels: labelsOf(scores),
            dataset: {
                label: 'Értékelések száma',
                data: valuesOf(scores),
                backgroundColor: '#ffb81c',
                borderRadius: 8
            },
            options: {
                scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis() },
                plugins: { ...HIDDEN_LEGEND, ...chartTitle(title) }
            }
        });
    }

    function renderMonthlyAverageChart(canvasId, title, beers) {
        const scoresByMonth = {};
        beers.forEach((beer) => {
            const date = parseBeerDate(beer.date);
            if (!date) return;
            const month = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
            (scoresByMonth[month] ||= []).push(toNumber(beer.totalScore));
        });
        const months = sortedEntries(scoresByMonth);
        drawChart(canvasId, {
            type: 'line',
            labels: labelsOf(months).map(monthLabel),
            dataset: {
                label: 'Átlagpontszám',
                data: valuesOf(months).map((scores) => sumBy(scores, (score) => score) / scores.length),
                ...lineStyle('#ee7a12')
            },
            options: { scales: { y: gridAxis(), x: plainAxis() }, plugins: { ...HIDDEN_LEGEND, ...chartTitle(title) } }
        });
    }

    function initAdminStatTabs() {
        const container = $('statTabButtons');
        container.addEventListener('click', (e) => {
            const button = e.target.closest('.stat-tab-btn');
            if (!button) return;
            container.querySelectorAll('.stat-tab-btn').forEach((b) => b.classList.toggle('active', b === button));
            document.querySelectorAll('.stat-pane').forEach((pane) => {
                pane.classList.toggle('active', pane.id === `${button.dataset.tab}-stats`);
            });
        });
    }

    // ============================================================
    // VISSZATEKINTŐ (RECAP) – közös a felhasználói és az admin oldalon
    // ============================================================

    const RECAP_PERIODS = {
        weekly: { name: 'Heti', goBack: (date) => date.setDate(date.getDate() - 7) },
        monthly: { name: 'Havi', goBack: (date) => date.setMonth(date.getMonth() - 1) },
        quarterly: { name: 'Negyedéves', goBack: (date) => date.setMonth(date.getMonth() - 3) },
        yearly: { name: 'Éves', goBack: (date) => date.setFullYear(date.getFullYear() - 1) }
    };
    const RECAP_SCOPES = {
        beer: { label: 'Sörök', emptyText: 'Még nem értékeltél söröket.' },
        drink: { label: 'Italok', emptyText: 'Még nem értékeltél italokat.' },
        all: { label: 'Sörök és italok', emptyText: 'Még nincs egyetlen értékelésed sem.' }
    };

    let currentRecapScope = 'beer';
    let currentAdminRecapView = 'common';
    let lastRecap = null; // { beers, title, data } – a story mód és a grafikonok ebből dolgoznak

    function filterByPeriod(items, period) {
        const now = new Date();
        const start = new Date();
        RECAP_PERIODS[period].goBack(start);
        return items.filter((item) => {
            const date = parseBeerDate(item.date);
            return date && date >= start && date <= now;
        });
    }

    // Spinner, majd (rövid késleltetéssel) a kész visszatekintő vagy a magyarázó szöveg
    function generateRecap(container, { items, period, title, scopeLabel, noItemsText, noActivityText, onDone }) {
        const showText = (text) => (container.innerHTML = `<p class="empty">${text}</p>`);
        container.innerHTML = '<div class="recap-spinner"></div>';
        setTimeout(() => {
            try {
                const filtered = filterByPeriod(items, period);
                if (noItemsText && items.length === 0) showText(noItemsText);
                else if (filtered.length === 0) showText(noActivityText);
                else renderRecapDashboard(filtered, container, title, scopeLabel);
            } catch (error) {
                console.error('Hiba a visszatekintő készítésekor:', error);
                showText('Hiba történt, próbáld újra.');
            } finally {
                onDone?.();
            }
        }, 500);
    }

    const activateButton = (container, selector, button) =>
        container.querySelectorAll(selector).forEach((b) => b.classList.toggle('active', b === button));

    function initUserRecap() {
        const controls = $('recapControls');
        const scopes = $('recapScope');

        controls.addEventListener('click', (e) => {
            const button = e.target.closest('.recap-btn');
            if (!button) return;
            activateButton(controls, '.recap-btn', button);
            const { period } = button.dataset;
            const scope = RECAP_SCOPES[currentRecapScope];
            generateRecap($('recapResultsContainer'), {
                items: getScopedItems(currentRecapScope),
                period,
                title: RECAP_PERIODS[period].name,
                scopeLabel: scope.label,
                noItemsText: scope.emptyText,
                noActivityText: 'Ebben az időszakban nem volt aktivitás.'
            });
        });

        // Sör / Ital / Mind – újrarajzolja az aktív időszakot
        scopes.addEventListener('click', (e) => {
            const button = e.target.closest('.recap-scope-btn');
            if (!button) return;
            currentRecapScope = button.dataset.scope;
            activateButton(scopes, '.recap-scope-btn', button);
            controls.querySelector('.recap-btn.active')?.click();
        });
    }

    function initAdminRecap() {
        const tabs = $('adminRecapTabButtons');
        const results = $('adminRecapResultsContainer');

        tabs.addEventListener('click', (e) => {
            const button = e.target.closest('.stat-tab-btn');
            if (!button) return;
            currentAdminRecapView = button.dataset.tab;
            activateButton(tabs, '.stat-tab-btn', button);
            results.innerHTML = '<p class="empty">Válassz egy időszakot a kezdéshez.</p>';
        });

        $('adminRecapControls').addEventListener('click', (e) => {
            const button = e.target.closest('.recap-btn');
            if (!button) return;
            const { period } = button.dataset;
            activateButton($('adminRecapControls'), '.recap-btn', button);
            button.classList.add('loading');
            generateRecap(results, {
                items: beersOfTab(currentAdminRecapView),
                period,
                title: `${ADMIN_TAB_LABELS[currentAdminRecapView]} ${RECAP_PERIODS[period].name.toLowerCase()}`,
                noActivityText: 'Nincs adat erre az időszakra.',
                onDone: () => button.classList.remove('loading')
            });
        });
    }

    // Sörnél a "type" a stílus (pl. IPA), italnál a pontos fajta (a "type" ott csak alkoholos / nem alkoholos)
    function recapItemStyle(item) {
        const isDrink = !item.beerName && (item.drinkName != null || item.category != null);
        const style = isDrink ? item.styleName || item.category || item.type : item.type || item.category;
        return String(style || '').trim() || 'Egyéb';
    }

    // Péntektől vasárnapig számít hétvégének
    const isWeekend = (date) => [0, 5, 6].includes(date.getDay());

    // --- Adatmotor: minden mutató kiszámítása a nyers tételekből ---

    // Csoportosítás név szerint: darabszám, átlagpont, részarány
    function aggregateBy(items, field) {
        const groups = {};
        items.forEach((item) => {
            const group = (groups[item[field]] ||= { name: item[field], count: 0, total: 0 });
            group.count++;
            group.total += item.avg;
        });
        return Object.values(groups)
            .map(({ name, count, total }) => ({ name, count, avg: total / count, pct: (count / items.length) * 100 }))
            .sort((a, b) => b.count - a.count);
    }

    const dayKey = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    const MONTH_NAMES = ['jan', 'feb', 'már', 'ápr', 'máj', 'jún', 'júl', 'aug', 'sze', 'okt', 'nov', 'dec'];

    // Az idővonal felbontása (nap / hét / hónap) az időszak hosszától függ
    const TIMELINE_STEPS = {
        day: (d) => [dayKey(d), `${d.getMonth() + 1}.${d.getDate()}`],
        week: (d) => [`${d.getFullYear()}-W${pad2(weekOfYear(d))}`, `${weekOfYear(d)}. hét`],
        month: (d) => [
            `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`,
            `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`
        ]
    };

    function buildTimeline(dates, spanDays) {
        const describe = TIMELINE_STEPS[spanDays <= 31 ? 'day' : spanDays <= 130 ? 'week' : 'month'];
        const steps = {};
        dates.forEach((date) => {
            const [key, label] = describe(date);
            (steps[key] ||= { key, label, count: 0 }).count++;
        });
        return Object.values(steps).sort((a, b) => (a.key < b.key ? -1 : 1));
    }

    function longestDayStreak(sortedDayKeys) {
        let longest = 0;
        let current = 0;
        let previous = null;
        sortedDayKeys.forEach((key) => {
            const day = Date.parse(`${key}T00:00:00Z`) / 86400000;
            current = previous !== null && day - previous === 1 ? current + 1 : 1;
            longest = Math.max(longest, current);
            previous = day;
        });
        return longest;
    }

    function buildInsights({
        avgScore,
        count,
        weekend,
        weekday,
        avgHour,
        hasDates,
        topTypes,
        longestStreak,
        strongest
    }) {
        const insights = [];
        const add = (text) => insights.push(text);

        if (avgScore >= 8) add('Igazi ínyenc vagy, magas az átlagpontod.');
        else if (avgScore > 0 && avgScore <= 4 && count >= 3) add('Szigorú kritikus vagy.');

        if (weekend > weekday) add('Hétvégi harcos vagy.');
        else if (weekday > weekend) add('A hétköznapok sem állítanak meg.');

        if (hasDates) {
            if (avgHour >= 22 || avgHour < 4) add('Éjszakai bagoly vagy.');
            else if (avgHour < 12) add('Reggeli korhely vagy.');
            else if (avgHour >= 18) add('Esti ínyenc vagy.');
        }

        if (topTypes.length >= 5) add(`Felfedező vagy, ${topTypes.length} különböző stílussal.`);
        else if (topTypes[0]?.pct >= 60) add(`Hűséges típus: a kedvenc stílusod ${topTypes[0].name}.`);

        if (longestStreak >= 3) add(`${longestStreak} napos sorozat!`);
        if (strongest?.abv >= 8) add(`Nem félsz az erőstől: ${formatNumber(Math.round(strongest.abv * 10) / 10)}%.`);
        return insights;
    }

    function buildRecapData(beers) {
        const items = beers.map((beer) => ({
            name: itemName(beer) || 'Ismeretlen',
            type: recapItemStyle(beer),
            glass: SorUi.lookOf(beer), // milyen pohárban jelenik meg
            location: beer.location || 'Ismeretlen',
            abv: itemAbv(beer),
            look: toNumber(beer.look),
            smell: toNumber(beer.smell),
            taste: toNumber(beer.taste),
            total: toNumber(beer.totalScore),
            avg: toNumber(beer.avg),
            ratedBy: beer.ratedBy || null,
            date: parseBeerDate(beer.date)
        }));
        const count = items.length;
        const average = (list, field) => (list.length ? sumBy(list, (item) => item[field]) / list.length : 0);

        const byAvg = [...items].sort((a, b) => b.avg - a.avg || b.total - a.total);
        const byAbv = items.filter((item) => item.abv > 0).sort((a, b) => b.abv - a.abv);
        const topTypes = aggregateBy(items, 'type');
        const topLocations = aggregateBy(items, 'location');

        const scoreBins = Array(10).fill(0); // 1–10 pont
        items.forEach((item) => scoreBins[Math.max(1, Math.min(10, Math.round(item.avg))) - 1]++);

        const dates = items
            .map((item) => item.date)
            .filter(Boolean)
            .sort((a, b) => a - b);
        const firstDate = dates[0] || null;
        const lastDate = dates[dates.length - 1] || null;
        const dow = Array(7).fill(0); // hétfőtől
        const hours = Array(24).fill(0);
        dates.forEach((date) => {
            dow[(date.getDay() + 6) % 7]++;
            hours[date.getHours()]++;
        });
        const weekend = dates.filter(isWeekend).length;
        const weekday = dates.length - weekend;
        const avgHour = dates.length ? Math.round(sumBy(dates, (date) => date.getHours()) / dates.length) : 18;

        const itemsPerDay = countBy(dates, dayKey);
        const activeDayKeys = Object.keys(itemsPerDay).sort();
        const biggestDayKey = maxBy(activeDayKeys, (key) => itemsPerDay[key]);
        const longestStreak = longestDayStreak(activeDayKeys);
        const avgScore = average(items, 'avg');

        return {
            count,
            avgScore,
            avgAbv: average(byAbv, 'abv'),
            estLiters: count * 0.5,
            uniqueTypes: topTypes.length,
            uniqueLocations: topLocations.length,
            activeDays: activeDayKeys.length,
            longestStreak,
            topBeers: byAvg.slice(0, 8),
            topTypes,
            topLocations,
            scoreBins,
            dow,
            hours,
            timeline: buildTimeline(dates, dates.length ? Math.round((lastDate - firstDate) / 86400000) : 0),
            sensory: { look: average(items, 'look'), smell: average(items, 'smell'), taste: average(items, 'taste') },
            records: {
                best: byAvg[0],
                worst: byAvg[count - 1],
                strongest: byAbv[0],
                weakest: byAbv[byAbv.length - 1],
                bestLook: maxBy(items, (item) => item.look),
                bestTaste: maxBy(items, (item) => item.taste),
                biggestDay: biggestDayKey && { date: biggestDayKey, count: itemsPerDay[biggestDayKey] }
            },
            raters: countBy(
                items.filter((item) => item.ratedBy),
                (item) => item.ratedBy
            ),
            insights: buildInsights({
                avgScore,
                count,
                weekend,
                weekday,
                avgHour,
                hasDates: dates.length > 0,
                topTypes,
                longestStreak,
                strongest: byAbv[0]
            }),
            firstDate,
            lastDate
        };
    }

    // --- Dashboard kirajzolása ---
    // Egy sor a ranglistákban: pohár, név, részletek, érték
    const topItemHtml = ({ name, look, score, details, value }) => `
        <div class="top-item">${SorUi.glass(score, look, { still: true })}
            <div><strong>${escapeHtml(name)}</strong><small>${escapeHtml(details)}</small></div><b>${value}</b></div>`;

    function renderRecapDashboard(beers, container, periodName, scopeLabel = 'Sörök') {
        // A lecserélt vásznakhoz tartozó régi grafikonok megszüntetése
        Object.keys(RECAP_CHARTS).forEach(destroyChart);

        const R = buildRecapData(beers);
        lastRecap = { beers, title: periodName, data: R };

        const one = (n) => formatNumber(n, 1);
        const formatDay = (date) => date.toLocaleDateString('hu-HU');
        const range = R.firstDate ? `${formatDay(R.firstDate)} – ${formatDay(R.lastDate)}` : '';
        const [best] = R.topBeers;
        const panel = (title, content, className = '') =>
            `<section class="panel ${className}"><h3>${title}</h3>${content || '<p class="empty">Nincs adat.</p>'}</section>`;
        const chartPanel = (title, canvasId, className) =>
            panel(title, `<div class="chart-container"><canvas id="${canvasId}"></canvas></div>`, className);

        const kpis = [
            [R.count, 'kóstolás'],
            [formatNumber(R.avgScore, 2), 'átlagpont'],
            [`${one(R.estLiters)} l`, 'becsült mennyiség'],
            [R.uniqueTypes, 'stílus'],
            [R.uniqueLocations, 'helyszín'],
            [`${one(R.avgAbv)}%`, 'átlagos alkohol'],
            [R.activeDays, 'aktív nap'],
            [R.longestStreak, 'napos sorozat']
        ]
            .map(([value, label]) => `<div class="kpi-card"><b data-count>${value}</b><span>${label}</span></div>`)
            .join('');

        const topBeers = R.topBeers
            .map((beer) =>
                topItemHtml({
                    name: beer.name,
                    look: beer.glass,
                    score: beer.avg,
                    details: [beer.type, beer.abv > 0 && `${one(beer.abv)}%`, beer.location].filter(Boolean).join(', '),
                    value: one(beer.avg)
                })
            )
            .join('');
        const countBars = (groups, limit) =>
            groups
                .slice(0, limit)
                .map(({ name, count, avg }) => ({
                    label: name,
                    fill: count / groups[0].count,
                    value: `${count}<small>${one(avg)} pont</small>`
                }))
                .map(barRow)
                .join('');

        const { records } = R;
        const facts = [
            ['Legjobb', records.best, one(records.best.avg)],
            ['Leggyengébb', records.worst, one(records.worst.avg)],
            ['Legerősebb', records.strongest, `${one(records.strongest?.abv)}%`],
            ['Leglágyabb', records.weakest, `${one(records.weakest?.abv)}%`],
            ['Legszebb', records.bestLook, one(records.bestLook.look)],
            ['Legízletesebb', records.bestTaste, one(records.bestTaste.taste)]
        ].filter(([, item]) => item);
        if (records.biggestDay) {
            const { date, count } = records.biggestDay;
            facts.push(['Legaktívabb nap', { name: formatDay(new Date(`${date}T12:00`)) }, `${count} db`]);
        }
        const recordsHtml = facts
            .map(
                ([label, { name }, value]) =>
                    `<div class="record"><div><small>${label}</small><strong>${escapeHtml(name)}</strong></div><b>${value}</b></div>`
            )
            .join('');

        const raters = Object.entries(R.raters);
        const ratersHtml = raters
            .map(([rater, count]) => ({ label: RATER_NAMES[rater] || rater, fill: count / R.count, value: count }))
            .map(barRow)
            .join('');
        const insightsHtml = R.insights.map((text) => `<li>${escapeHtml(text)}</li>`).join('');

        container.innerHTML = `
            <section class="lead recap-lead">
                <div>
                    <h2>${escapeHtml(periodName)} visszatekintő</h2>
                    <p>${escapeHtml(scopeLabel)}${range ? `, ${range}` : ''}</p>
                    <div class="row">
                        <button type="button" class="btn" onclick="openRecapStory()">${SorUi.icon('play')}Story mód</button>
                        <button type="button" class="btn g" onclick="downloadRecapCard()">${SorUi.icon('download')}Kép mentése</button>
                    </div>
                </div>
                ${SorUi.glass(best.avg, best.glass)}
            </section>
            <div class="kpi-grid recap-kpis">${kpis}</div>
            <div class="panels">
                ${panel('A legjobbjaid', topBeers)}
                ${panel('Stílusok', countBars(R.topTypes, 8))}
                ${panel('Törzshelyeid', countBars(R.topLocations, 6))}
                ${panel('Rekordok', recordsHtml)}
                ${raters.length > 1 ? panel('Ki értékelte?', ratersHtml, 'wide') : ''}
                ${chartPanel('Aktivitás az időszakban', 'recapChartTimeline', 'wide')}
                ${chartPanel('Milyen pontokat adtál?', 'recapChartScores')}
                ${chartPanel('Stílusok aránya', 'recapChartTypes')}
                ${chartPanel('Mely napokon?', 'recapChartDow')}
                ${chartPanel('Mely órákban?', 'recapChartHours')}
                ${chartPanel('Érzékszervi profil', 'recapChartSensory')}
                ${insightsHtml ? panel('Rólad árulkodik', `<ul class="insights">${insightsHtml}</ul>`) : ''}
            </div>
            ${shareCardHtml(R, periodName, range)}`;

        setupRecapReveal(container, R);
    }

    // Letölthető kártya. Csak sima színeket használ, mert a képmentő (html2canvas) mást nem ismer
    function shareCardHtml(
        { count, avgScore, estLiters, topBeers, topTypes, topLocations, records, ...R },
        periodName,
        range
    ) {
        const [best] = topBeers;
        const rows = [
            ['Kedvenc', `${best.name}, ${formatNumber(best.avg, 1)}`],
            ['Top stílus', topTypes[0].name],
            ['Törzshely', topLocations[0].name],
            records.strongest && ['Legerősebb', `${formatNumber(records.strongest.abv, 1)}%`]
        ].filter(Boolean);
        return `
            <div class="share-card" id="recapShareCard">
                <div class="share-head"><b>${escapeHtml(periodName)} visszatekintő</b><span>${range}</span></div>
                <div class="share-main">
                    <div class="share-nums">
                        <div><b>${count}</b>kóstolás</div>
                        <div><b>${formatNumber(avgScore, 2)}</b>átlagpont</div>
                        <div><b>${formatNumber(estLiters, 1)} l</b>becsült mennyiség</div>
                    </div>
                    ${SorUi.glass(best.avg, best.glass, { flat: true })}
                </div>
                ${rows.map(([label, value]) => `<div class="share-row"><span>${label}</span><b>${escapeHtml(value)}</b></div>`).join('')}
                <div class="share-foot"><span>${R.uniqueTypes} stílus, ${R.uniqueLocations} helyszín, ${R.activeDays} aktív nap</span><b>Italapp</b></div>
            </div>`;
    }

    // --- Grafikonok (csak akkor épülnek fel, amikor a felhasználó odagörget) ---
    const recapBarChart = (labels, data, color = '#ffb81c') => ({
        type: 'bar',
        labels,
        dataset: { label: 'Kóstolás', data, backgroundColor: color, borderRadius: 8 },
        options: {
            scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis({ maxRotation: 0 }) },
            plugins: HIDDEN_LEGEND
        }
    });

    const RECAP_CHARTS = {
        recapChartTimeline: ({ timeline }) => ({
            type: 'line',
            labels: timeline.map((step) => step.label),
            dataset: { label: 'Kóstolás', data: timeline.map((step) => step.count), ...lineStyle('#ffb81c') },
            options: {
                scales: { y: gridAxis({ beginAtZero: true }), x: plainAxis({ maxRotation: 0 }) },
                plugins: HIDDEN_LEGEND
            }
        }),
        recapChartScores: ({ scoreBins }) =>
            recapBarChart(
                scoreBins.map((_, i) => i + 1),
                scoreBins
            ),
        recapChartTypes: ({ topTypes }) => {
            const types = topWithOthers(
                topTypes.map(({ name, count }) => [name, count]),
                6
            );
            return {
                type: 'doughnut',
                labels: labelsOf(types),
                dataset: doughnutDataset(valuesOf(types)),
                options: { cutout: '58%', plugins: sideLegend() }
            };
        },
        recapChartDow: ({ dow }) => recapBarChart(WEEKDAYS, dow, '#ee7a12'),
        recapChartHours: ({ hours }) =>
            recapBarChart(
                hours.map((_, i) => i),
                hours,
                CHART_BLUE
            ),
        recapChartSensory: ({ sensory }) => ({
            type: 'radar',
            labels: SENSES.map(({ label }) => label),
            dataset: {
                label: 'Átlag',
                data: SENSES.map(({ field }) => Number(sensory[field].toFixed(2))),
                ...lineStyle(CHART_BLUE)
            },
            options: { scales: { r: radarAxis() }, plugins: HIDDEN_LEGEND }
        })
    };

    function buildRecapChart(canvasId, recap) {
        if (!$(canvasId) || charts[canvasId]) return;
        drawChart(canvasId, RECAP_CHARTS[canvasId](recap));
    }

    // Világos/sötét váltáskor a már látható grafikonok új színekkel
    function redrawRecapCharts() {
        Object.keys(RECAP_CHARTS)
            .filter((canvasId) => charts[canvasId])
            .forEach((canvasId) => {
                destroyChart(canvasId);
                buildRecapChart(canvasId, lastRecap.data);
            });
    }

    // --- Görgetésre megjelenő kártyák, felpörgő számok ---
    let recapObserver = null;

    function setupRecapReveal(container, recap) {
        recapObserver?.disconnect();

        const targets = [...container.querySelectorAll('.lead, .kpi-card, .panel')];

        const reveal = (el) => {
            if (el.classList.contains('in')) return;
            el.classList.add('in');
            el.querySelectorAll('[data-count]').forEach(countUp);
            const canvas = el.querySelector('canvas');
            if (canvas) buildRecapChart(canvas.id, recap);
        };

        if (SorUi.prefersCalm()) {
            targets.forEach(reveal);
            return;
        }

        targets.forEach((el) => el.classList.add('recap-reveal'));
        container.querySelectorAll('.kpi-card').forEach((el, i) => (el.style.transitionDelay = `${i * 55}ms`));

        recapObserver = new IntersectionObserver(
            (entries, observer) => {
                entries.forEach(({ isIntersecting, target }) => {
                    if (!isIntersecting) return;
                    reveal(target);
                    observer.unobserve(target);
                });
            },
            { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
        );
        targets.forEach((el) => recapObserver.observe(el));

        // Biztonsági háló: ha az observer nem jelezne, 2,8 mp után minden megjelenik
        setTimeout(() => targets.filter((el) => el.isConnected).forEach(reveal), 2800);
    }

    // Szám felpörgetése 0-ról a végértékre ("7,25", "12 l", "5,3%")
    function countUp(el) {
        const finalText = el.textContent.trim();
        const match = finalText.match(/^(\d+(?:,(\d+))?)(.*)$/);
        if (!match || SorUi.prefersCalm()) return;
        const [, number, decimals = '', suffix] = match;
        const startTime = performance.now();

        const step = (now) => {
            const progress = Math.min(1, Math.max(0, (now - startTime) / 900));
            const eased = 1 - (1 - progress) ** 3;
            el.textContent =
                progress < 1 ? formatNumber(toNumber(number) * eased, decimals.length) + suffix : finalText;
            if (progress < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    // --- Kép mentése (megosztókártya és story) ---
    async function saveElementAsImage(element, fileName, backgroundColor) {
        if (typeof html2canvas === 'undefined') return showError('A képmentő könyvtár nem töltött be.');
        try {
            const canvas = await html2canvas(element, {
                backgroundColor,
                scale: 2,
                useCORS: true,
                // a másolatban újraindulnának a beúszó animációk, és üres lenne a kép
                onclone: (copy) => {
                    const still = copy.createElement('style');
                    still.textContent =
                        '*, ::before, ::after { animation: none !important; transition: none !important; }';
                    copy.head.append(still);
                }
            });
            const link = document.createElement('a');
            link.download = fileName;
            link.href = canvas.toDataURL('image/png');
            link.click();
            showSuccess('Kép elmentve!');
        } catch (error) {
            console.error(error);
            showError('Nem sikerült a kép mentése.');
        }
    }

    window.downloadRecapCard = () => saveElementAsImage($('recapShareCard'), 'sor-visszatekinto.png', null);

    window.downloadRecap = async function () {
        const story = $('storyContainer');
        // A kezelőgombok ne kerüljenek rá a képre
        const controls = story.querySelectorAll(
            '.story-actions, .story-nav-left, .story-nav-right, .story-fullscreen-btn'
        );
        controls.forEach((el) => (el.style.display = 'none'));
        await saveElementAsImage(story, `sor-recap-${new Date().getFullYear()}.png`, null);
        controls.forEach((el) => (el.style.display = ''));
    };

    // --- Story mód: 10 automatikusan lapozó dia ---
    const STORY_SLIDES = 10;
    let currentSlide = 0;
    let storyInterval = null;

    window.openRecapStory = function () {
        if (!lastRecap) return showError('Nincs adat a story módhoz.');
        closeRecapStory();
        const overlay = document.createElement('div');
        overlay.id = 'recapStoryOverlay';
        overlay.innerHTML = `
            ${storyHtml(calculateStoryStats(lastRecap.beers), lastRecap.title)}
            <button type="button" class="icb story-close" onclick="closeRecapStory()" aria-label="Bezárás">${SorUi.icon('x')}</button>`;
        document.body.appendChild(overlay);
        document.addEventListener('keydown', handleStoryKeys);
        startStory(0);
    };

    window.closeRecapStory = function () {
        clearInterval(storyInterval);
        if (isFullscreen()) document.exitFullscreen?.();
        document.body.appendChild(beerCursor); // teljes képernyőn a story-ba került
        $('recapStoryOverlay')?.remove();
        document.removeEventListener('keydown', handleStoryKeys);
    };

    function handleStoryKeys({ key }) {
        if (key === 'Escape') closeRecapStory();
        else if (key === 'ArrowRight') nextSlide();
        else if (key === 'ArrowLeft') prevSlide();
    }

    window.startStory = (index) => showSlide(index);
    window.nextSlide = () => showSlide(currentSlide + 1);
    window.prevSlide = () => showSlide(currentSlide - 1);

    function showSlide(index) {
        if (index < 0 || index >= STORY_SLIDES) return;
        currentSlide = index;
        document.querySelectorAll('.story-slide').forEach((slide, i) => slide.classList.toggle('active', i === index));

        let activeFill;
        document.querySelectorAll('.story-progress-bar').forEach((bar, i) => {
            bar.classList.toggle('active', i === index);
            bar.classList.toggle('completed', i < index);
            const fill = bar.querySelector('.story-progress-fill');
            fill.style.width = i < index ? '100%' : '0%';
            if (i === index) activeFill = fill;
        });

        // 4 másodperc diánként; az utolsó nem lapoz tovább
        clearInterval(storyInterval);
        let progress = 0;
        storyInterval = setInterval(() => {
            activeFill.style.width = `${++progress}%`;
            if (progress < 100) return;
            clearInterval(storyInterval);
            showSlide(index + 1);
        }, 40);
    }

    const isFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);

    window.toggleFullscreen = function () {
        const story = $('storyContainer');
        if (isFullscreen()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
        else (story.requestFullscreen || story.webkitRequestFullscreen)?.call(story);
    };

    // A kurzor csak akkor látszik teljes képernyőn, ha a kinagyított elemen belül van
    function handleFullscreenChange() {
        const button = document.querySelector('.story-fullscreen-btn');
        if (button) button.innerHTML = SorUi.icon(isFullscreen() ? 'x' : 'expand');
        ((isFullscreen() && $('storyContainer')) || document.body).appendChild(beerCursor);
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    function calculateStoryStats(beers) {
        const count = beers.length;
        const average = (field) => sumBy(beers, (beer) => toNumber(beer[field])) / count;
        const describe = (beer) => ({
            name: itemName(beer),
            score: toNumber(beer.avg),
            abv: itemAbv(beer),
            look: SorUi.lookOf(beer)
        });

        const byScore = [...beers].sort((a, b) => toNumber(b.totalScore) - toNumber(a.totalScore));
        const dates = beers.map((beer) => parseBeerDate(beer.date)).filter(Boolean);
        const weekend = dates.filter(isWeekend).length;
        const avgHour = dates.length ? Math.floor(sumBy(dates, (date) => date.getHours()) / dates.length) : 18;

        let timeLabel = 'Délutáni lazító';
        if (avgHour < 12) timeLabel = 'Reggeli korhely';
        else if (avgHour >= 22) timeLabel = 'Éjszakai bagoly';
        else if (avgHour >= 18) timeLabel = 'Esti ínyenc';

        return {
            count,
            avg: average('avg'),
            estLiters: count * 0.5,
            top: byScore.slice(0, 3).map(describe),
            best: describe(byScore[0]),
            worst: describe(byScore[count - 1]),
            strongest: describe(maxBy(beers, itemAbv)),
            favType: rankedCounts(beers, recapItemStyle)[0][0],
            favPlace: rankedCounts(beers, (beer) => beer.location || 'Ismeretlen')[0][0],
            timing: { weekend, weekday: dates.length - weekend, avgHour, label: timeLabel },
            senses: SENSES.map(({ field, label }) => ({ label, value: average(field) }))
        };
    }

    /* A diák [háttérszín, betűszín, tartalom] hármasok. Itt is csak sima színek lehetnek,
       mert az utolsó dia képként menthető (lásd a megosztókártyát). */
    function storySlides(data, periodName) {
        const one = (n) => formatNumber(n, 1);
        const { weekend, weekday, avgHour, label } = data.timing;
        const dayShare = (days) => (weekend + weekday > 0 ? (days / (weekend + weekday)) * 100 : 50);
        const glass = ({ score, look }) => SorUi.glass(score, look, { flat: true });
        const three = (columns) => `<div class="story-three">${columns.join('')}</div>`;
        const [DARK, CREAM] = ['#26120a', '#ffefd2'];

        return [
            [
                '#ffbf1f',
                DARK,
                `<h3>${escapeHtml(periodName)} visszatekintő</h3>${three(data.top.map((beer) => `<div>${glass(beer)}</div>`))}<p>Nézzük, mi minden került a poharadba.</p>`
            ],
            [
                '#2a3bff',
                '#ffffff',
                `<h3>Nem voltál szomjas!</h3><div class="story-big-number">${data.count}</div><p>tételt kóstoltál, ez nagyjából <b>${one(data.estLiters)} liter</b>.</p>`
            ],
            [
                '#cf2342',
                '#ffffff',
                `<h3>A legerősebb, amit ittál</h3><div class="story-big-number">${formatNumber(data.strongest.abv)}%</div><p>${escapeHtml(data.strongest.name)}</p>`
            ],
            [
                '#f3dcb2',
                DARK,
                `<h3>A törzshelyed</h3><div class="story-name">${escapeHtml(data.favPlace)}</div><p>Itt kóstoltál a legtöbbször.</p>`
            ],
            [
                '#3a1609',
                CREAM,
                `<h3>Mikor ittál?</h3>
                <div class="story-vs">
                    <div><b>${weekday}</b><i style="height: ${dayShare(weekday)}%; background: #ffbf1f"></i>Hétköznap</div>
                    <div><b>${weekend}</b><i style="height: ${dayShare(weekend)}%; background: #ff7a5c"></i>Hétvége</div>
                </div>
                <p>${weekend > weekday ? 'Igazi hétvégi harcos vagy!' : 'A munkanapok sem akadályoztak!'}</p>`
            ],
            [
                '#ff7a5c',
                DARK,
                `<h3>${label}</h3><div class="story-big-number">${avgHour}:00</div><p>Átlagosan ekkor kóstolsz.</p>`
            ],
            [
                '#5ec2b0',
                DARK,
                `<h3>Mire adsz sok pontot?</h3>${three(data.senses.map(({ label: sense, value }) => `<div>${SorUi.glass(value, data.best.look, { flat: true, form: 'pint' })}<b>${one(value)}</b>${sense}</div>`))}<p>Átlagok 0 és 10 között.</p>`
            ],
            [
                '#5e2a12',
                CREAM,
                `<h3>Ezt nem szeretted</h3>${glass(data.worst)}<div class="story-name">${escapeHtml(data.worst.name)}</div><p>${one(data.worst.score)} pont. Reméljük, azóta ittál jobbat!</p>`
            ],
            [
                '#ffbf1f',
                DARK,
                `<h3>És a győztes:</h3>${glass(data.best)}<div class="story-name">${escapeHtml(data.best.name)}</div><p>${one(data.best.score)} ponttal.</p>`
            ],
            [
                '#3a1609',
                CREAM,
                `<h3>Összegzés</h3>
                ${three(data.top.map((beer) => `<div>${glass(beer)}<b>${one(beer.score)}</b>${escapeHtml(beer.name)}</div>`))}
                <div class="story-summary" id="captureTarget">
                    ${[
                        ['Mennyiség', `${data.count} db`],
                        ['Átlag', formatNumber(data.avg, 2)],
                        ['Top hely', data.favPlace],
                        ['Top típus', data.favType]
                    ]
                        .map(([name, value]) => `<div><span>${name}</span><b>${escapeHtml(value)}</b></div>`)
                        .join('')}
                </div>
                <div class="story-actions">
                    <button type="button" onclick="startStory(0)">${SorUi.icon('refresh')}Újra</button>
                    <button type="button" onclick="downloadRecap()">${SorUi.icon('download')}Kép mentése</button>
                </div>`
            ]
        ];
    }

    const storyHtml = (data, periodName) => `
        <div class="recap-story-container" id="storyContainer">
            <div class="story-progress-container">
                ${'<div class="story-progress-bar"><div class="story-progress-fill"></div></div>'.repeat(STORY_SLIDES)}
            </div>
            <button type="button" class="story-nav-left" onclick="prevSlide()" aria-label="Előző dia"></button>
            <button type="button" class="story-nav-right" onclick="nextSlide()" aria-label="Következő dia"></button>
            <button type="button" class="icb story-fullscreen-btn" onclick="toggleFullscreen()" aria-label="Teljes képernyő">${SorUi.icon('expand')}</button>
            ${storySlides(data, periodName)
                .map(
                    ([background, color, content], i) =>
                        `<div class="story-slide ${color === '#26120a' ? '' : 'on-dark'}" id="slide-${i}" style="background: ${background}; color: ${color}">${content}</div>`
                )
                .join('')}
        </div>`;

    // ============================================================
    // LEBEGŐ (+) GOMB, SEGÍTSÉG, DOKUMENTUMOK
    // ============================================================

    const fabContainer = $('fabContainer');
    function toggleFabMenu(isOpen) {
        fabContainer.classList.toggle('active', isOpen);
        $('fabMainBtn').setAttribute('aria-expanded', isOpen);
    }
    const closeFabMenu = () => toggleFabMenu(false);

    $('fabMainBtn').addEventListener('click', () => toggleFabMenu(!fabContainer.classList.contains('active')));
    document.addEventListener('click', (e) => {
        if (!fabContainer.contains(e.target)) closeFabMenu();
    });

    window.openSupportModal = function () {
        const userData = getUserData();
        $('supportName').value = userData?.name || '';
        $('supportEmail').value = userData?.email || '';
        $('supportEmailGroup').hidden = Boolean(userData); // belépve már ismerjük a címet
        closeFabMenu();
        openModal('supportModal');
    };
    window.closeSupportModal = function () {
        closeModal('supportModal');
        $('supportForm').reset();
    };
    $('guestSupportBtn').addEventListener('click', openSupportModal);

    $('supportForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const restore = showBusy(e.target.querySelector('.auth-btn'), 'Küldés folyamatban');
        try {
            // Token nélkül megy, mert vendégek is írhatnak
            await api(
                'SUBMIT_SUPPORT_TICKET',
                {
                    name: $('supportName').value,
                    email: getUserData()?.email || $('supportEmail').value,
                    subject: $('supportSubject').value,
                    message: $('supportMessage').value
                },
                { auth: false }
            );
            showSuccess('Üzeneted elküldve! Hamarosan válaszolunk.');
            closeSupportModal();
        } catch (error) {
            showError(error.message || 'Nem sikerült elküldeni az üzenetet.');
        } finally {
            restore();
        }
    });

    // --- ÁSZF / Adatvédelem megjelenítő ---
    window.openDocumentModal = function (url, title) {
        const frame = $('documentFrame');
        const loader = $('docLoader');
        $('documentTitle').textContent = title;
        loader.style.display = 'block';
        frame.onload = () => (loader.style.display = 'none');
        frame.src = url;
        openModal('documentModal');
    };
    window.closeDocumentModal = function () {
        closeModal('documentModal');
        setTimeout(() => ($('documentFrame').src = 'about:blank'), 300); // ne villanjon bezárás közben
    };

    // ============================================================
    // TOPLISTA ÉS PUBLIKUS PROFILOK
    // ============================================================

    const PODIUM_LOOKS = ['Lager', 'IPA', 'Ale']; // a dobogós korsók színe
    const MIN_RATINGS_FOR_AVG = 3; // ennél kevesebb értékeléssel átlag szerint hátra kerül

    // value: a rangsor alapja (a sávok hosszát is ez adja), unit: a szám melletti felirat
    const LEADERBOARD_SORTS = {
        total: {
            compare: (a, b) => b.totalCount - a.totalCount || b.avgScore - a.avgScore,
            value: (user) => user.totalCount,
            unit: () => 'értékelés'
        },
        avg: {
            compare: (a, b) =>
                (b.totalCount >= MIN_RATINGS_FOR_AVG) - (a.totalCount >= MIN_RATINGS_FOR_AVG) ||
                b.avgScore - a.avgScore ||
                b.totalCount - a.totalCount,
            value: (user) => Number(Number(user.avgScore).toFixed(2)),
            unit: (user) => `${user.totalCount} értékelésből`
        },
        streak: {
            compare: (a, b) =>
                b.longestStreak - a.longestStreak || b.currentStreak - a.currentStreak || b.totalCount - a.totalCount,
            value: (user) => user.longestStreak,
            unit: () => 'hetes széria'
        },
        achievements: {
            compare: (a, b) => b.achievementCount - a.achievementCount || b.totalCount - a.totalCount,
            value: (user) => user.achievementCount,
            unit: () => 'kupak'
        }
    };

    let leaderboardData = [];

    const publicProfileKey = (email) => `public_profile_optin_${email}`;
    const nameInitial = (name) => (name || '?').charAt(0).toUpperCase();

    // Alapértelmezés szerint mindenki rejtett (opt-in)
    function isMyProfilePublic() {
        const userData = getUserData();
        return Boolean(userData) && localStorage.getItem(publicProfileKey(userData.email)) === 'true';
    }

    // Megvárható, hogy a szinkron után már a szerver is az új állapotot lássa
    async function setPublicProfileOptIn(enabled, silent = false) {
        const userData = getUserData();
        if (!userData) return;
        localStorage.setItem(publicProfileKey(userData.email), enabled);
        $('publicProfileToggle').checked = enabled;
        if (!silent) {
            showSuccess(
                enabled
                    ? 'Nyilvános profil bekapcsolva! Mostantól szerepelsz a toplistán.'
                    : 'Nyilvános profil kikapcsolva. Lekerültél a toplistáról.'
            );
        }
        renderLeaderboard();
        await syncSettingsToCloud();
    }

    async function loadLeaderboard() {
        $('leaderboardPodium').innerHTML = '';
        $('leaderboardList').innerHTML = '<div class="recap-spinner"></div>';
        try {
            const result = await api('GET_LEADERBOARD');
            leaderboardData = result.leaderboard || [];
            renderLeaderboard();
        } catch (error) {
            console.error('Toplista betöltési hiba:', error);
            const message = error.message || 'Nem sikerült betölteni a toplistát.';
            $('leaderboardList').innerHTML = `<p class="empty">${escapeHtml(message)}</p>`;
        }
    }

    function renderLeaderboard() {
        const { compare, value, unit } =
            LEADERBOARD_SORTS[$('leaderboardSortSelector').value] || LEADERBOARD_SORTS.total;
        const sorted = [...leaderboardData].sort(compare);
        const highest = Math.max(1, ...sorted.map(value));
        const displayName = (user) => escapeHtml(user.name) + (user.isMe ? ' (Te)' : '');
        const cardAttributes = (user) =>
            `type="button" onclick="openPublicProfile(${toJsArg(user.publicId)})" title="Profil megtekintése"`;

        $('leaderboardPrivacyNote').style.display = isMyProfilePublic() ? 'none' : 'flex';

        $('leaderboardPodium').innerHTML = sorted
            .slice(0, 3)
            .map(
                (user, i) => `
            <button class="podium-spot podium-rank-${i + 1} ${user.isMe ? 'is-me' : ''}" ${cardAttributes(user)}>
                <div class="num">${formatNumber(value(user))}<small>${unit(user)}</small></div>
                ${SorUi.glass(9.6, PODIUM_LOOKS[i])}
                <h3>${displayName(user)}</h3>
                <p>${i + 1}. hely${user.badge ? `, ${escapeHtml(user.badge)}` : ''}</p>
            </button>`
            )
            .join('');

        if (sorted.length === 0) {
            $('leaderboardList').innerHTML =
                '<p class="empty">Még senki sem szerepel a toplistán. Értékelj egy sört, és tiéd lehet az első hely!</p>';
            return;
        }
        $('leaderboardList').innerHTML = sorted
            .slice(3)
            .map(
                (user, i) => `
            <button class="lb-row ${user.isMe ? 'is-me' : ''}" ${cardAttributes(user)}>
                <span class="lb-rank">${i + 4}.</span>
                <span class="lb-name">${displayName(user)}${user.badge ? `<small>${escapeHtml(user.badge)}</small>` : ''}</span>
                <span class="tube"><i style="--w: ${(value(user) / highest) * 100}%; --i: ${i}"></i></span>
                <span class="lb-metric">${formatNumber(value(user))}<small>${unit(user)}</small></span>
            </button>`
            )
            .join('');
    }

    function publicProfileHtml({ stats, topBeers, topDrinks, isMe, isPublic }) {
        const stat = (value, label) => `<div class="kpi-card"><b>${value}</b><span>${label}</span></div>`;
        const fact = (label, value) =>
            value ? `<p class="pp-fact">${label}: <strong>${escapeHtml(value)}</strong></p>` : '';
        const topList = (items, lookOfType, emptyText) =>
            (items || [])
                .map((item) =>
                    topItemHtml({
                        name: item.name,
                        look: lookOfType(item.like || item.type),
                        score: item.avg,
                        details: item.type,
                        value: formatNumber(item.avg, 1)
                    })
                )
                .join('') || `<p class="pp-fact">${emptyText}</p>`;

        return `
            ${isMe && !isPublic ? `<div class="notice">${SorUi.icon('lock')}<span>A profilod most rejtett, ezt az előnézetet csak te látod.</span></div>` : ''}
            <div class="kpi-grid three">
                ${stat(stats.totalCount, 'értékelés')}
                ${stat(formatNumber(stats.avgScore, 2), 'átlagpont')}
                ${stat(stats.currentStreak, 'hetes széria')}
                ${stat(stats.achievementCount, 'kupak')}
                ${stat(stats.beerCount, 'sör')}
                ${stat(stats.drinkCount, 'ital')}
            </div>
            ${fact('Kedvenc típus', stats.favType)}
            ${fact('Kedvenc hely', stats.favLocation)}
            ${fact('Első értékelés', stats.firstDate)}
            <h3>Top sörök</h3>
            ${topList(topBeers, SorUi.beerLook, 'Még nincs értékelt sör.')}
            <h3>Top italok</h3>
            ${topList(topDrinks, SorUi.drinkLook, 'Még nincs értékelt ital.')}`;
    }

    window.openPublicProfile = async function (publicId) {
        const body = $('publicProfileBody');
        $('publicProfileName').textContent = 'Betöltés...';
        $('publicProfileBadge').textContent = '';
        $('publicProfileAvatar').textContent = '';
        body.innerHTML = '<div class="recap-spinner"></div>';
        openModal('publicProfileModal');
        try {
            const profile = await api('GET_PUBLIC_PROFILE', { publicId });
            $('publicProfileName').textContent = profile.name + (profile.isMe ? ' (Te)' : '');
            $('publicProfileBadge').textContent = profile.badge || '';
            $('publicProfileAvatar').textContent = nameInitial(profile.name);
            body.innerHTML = publicProfileHtml(profile);
        } catch (error) {
            $('publicProfileName').textContent = 'Hoppá!';
            body.innerHTML = `<p class="empty">${escapeHtml(error.message || 'A profil nem érhető el.')}</p>`;
        }
    };
    window.closePublicProfileModal = () => closeModal('publicProfileModal');
    closeOnBackdropClick('publicProfileModal', closePublicProfileModal);

    $('leaderboardSortSelector').addEventListener('change', renderLeaderboard);
    $('refreshLeaderboardBtn').addEventListener('click', loadLeaderboard);
    $('publicProfileToggle').addEventListener('change', (e) => setPublicProfileOptIn(e.target.checked));
    $('enablePublicProfileBtn').addEventListener('click', async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        await setPublicProfileOptIn(true);
        button.disabled = false;
        loadLeaderboard();
    });

    // --- Egyszeri bejelentő a toplistáról ---
    function maybeShowLeaderboardAnnouncement() {
        const userData = getUserData();
        if (!userData) return;
        const seenKey = `seen_leaderboard_announce_${userData.email}`;
        if (localStorage.getItem(seenKey)) return;
        localStorage.setItem(seenKey, 'true');
        if (isMyProfilePublic()) return; // másik eszközön már bekapcsolta

        openModal('featureAnnouncementModal');
        setTimeout(() => {
            [0.3, 0.7].forEach((x) =>
                fireConfetti({ particleCount: 60, spread: 75, origin: { x, y: 0.45 }, zIndex: 10050 })
            );
        }, 500);
    }

    window.dismissLeaderboardFeature = () => closeModal('featureAnnouncementModal');
    window.acceptLeaderboardFeature = async function () {
        dismissLeaderboardFeature();
        showSuccess('Nyilvános profil bekapcsolva! Irány a Toplista!');
        fireConfetti({ particleCount: 120, spread: 100, origin: { y: 0.6 }, zIndex: 10050 });
        await setPublicProfileOptIn(true, true); // megvárjuk, hogy a listán már szerepeljen
        document.querySelector('.nav-item[data-tab-content="user-leaderboard-content"]')?.click();
    };

    // ============================================================
    // ÖTLETLÁDA
    // ============================================================

    const IDEA_DONE = 'Megcsinálva';
    let ownPendingIdeas = []; // törléshez: a szerver a saját függő ötletek sorszámát várja

    async function handleIdeaSubmit(e) {
        e.preventDefault();
        const restore = showBusy(e.target.querySelector('.auth-btn'), 'Küldés folyamatban');
        try {
            const result = await api('SUBMIT_IDEA', {
                ideaText: $('ideaText').value,
                isAnonymous: $('ideaAnonymous').checked
            });
            showSuccess(result.message || 'Ötlet sikeresen beküldve! Köszi!');
            $('ideaText').value = '';
            loadUserIdeas();
        } catch (error) {
            showError(error.message || 'Hiba történt.');
        } finally {
            restore();
        }
    }

    async function loadUserIdeas() {
        const pendingList = $('pendingIdeasList');
        pendingList.innerHTML = '<div class="recap-spinner"></div>';
        try {
            const ideas = await api('GET_ALL_IDEAS');
            const doneIdeas = ideas.filter((idea) => idea.status === IDEA_DONE);
            const pendingIdeas = ideas.filter((idea) => idea.status !== IDEA_DONE);
            ownPendingIdeas = pendingIdeas.filter((idea) => idea.isMine).sort((a, b) => a.index - b.index);

            $('hallOfFameList').innerHTML =
                doneIdeas.map(doneIdeaHtml).join('') ||
                '<p class="empty">Még üres a dicsőségfal. Küldj be egy jó ötletet!</p>';
            pendingList.innerHTML =
                pendingIdeas.map(pendingIdeaHtml).join('') ||
                (ideas.length ? '' : '<p class="empty">Még nincsenek ötletek. Légy te az első!</p>');
        } catch (error) {
            console.error('Hiba az ötletek betöltésekor:', error);
            pendingList.innerHTML = '<p class="error">Hiba a betöltéskor.</p>';
        }
    }

    // Beküldő neve után: a rangja, és hogy a barátom-e
    const submitterTags = ({ badge, isFriend }) =>
        (badge ? `<span class="fame-badge">${escapeHtml(badge)}</span>` : '') +
        (isFriend ? '<span class="mate">Barát</span>' : '');

    const ideaDate = ({ date }) => parseBeerDate(date)?.toLocaleDateString('hu-HU') || escapeHtml(date);

    const doneIdeaHtml = (idea) => `
        <article class="fame-card">
            <p class="fame-idea">${escapeHtml(idea.idea)}</p>
            <p class="fame-name">${escapeHtml(idea.submitter)}${submitterTags(idea)}<br>${ideaDate(idea)}</p>
        </article>`;

    // Szavazógomb + számláló (ötleteknél és ajánlásoknál is)
    const voteHtml = (type, index, { hasVoted, voteCount }) => `
        <div class="vote-container">
            <button type="button" class="vote-btn ${hasVoted ? 'active' : ''}" onclick="handleVote('${type}', ${index}, this)" aria-label="Szavazok rá">${SorUi.icon('vote')}</button>
            <span class="vote-count">${escapeHtml(voteCount)}</span>
        </div>`;

    // Kis kerek ikongomb a kártyákon (törlés, szerkesztés, jelentés)
    const iconButton = (className, icon, label, onclick) =>
        `<button type="button" class="icb ${className}" onclick="${onclick}" title="${label}" aria-label="${label}">${SorUi.icon(icon)}</button>`;

    // A sajátomat törölhetem, másét jelenthetem
    function pendingIdeaHtml(idea) {
        const actionBtn = idea.isMine
            ? iconButton('delete-idea-btn', 'trash', 'Törlés', `deleteUserIdea(${ownPendingIdeas.indexOf(idea)})`)
            : iconButton(
                  'report-idea-btn',
                  'flag',
                  'Jelentés',
                  `openReportModal('Ötlet', ${idea.index}, ${toJsArg(idea.idea)})`
              );
        return `
            <article class="pending-idea-card">
                ${voteHtml('idea', idea.index, idea)}
                <div class="pending-content">
                    <h4>${escapeHtml(idea.idea)}</h4>
                    <p>${escapeHtml(idea.submitter)}${submitterTags(idea)}, ${ideaDate(idea)}<br>${escapeHtml(idea.status)}</p>
                </div>
                ${actionBtn}
            </article>`;
    }

    async function loadAllIdeasForAdmin() {
        const tableBody = $('adminIdeasTableBody');
        tableBody.innerHTML = '<tr><td colspan="5" class="no-results">Betöltés...</td></tr>';
        try {
            const ideas = await api('GET_ALL_IDEAS');
            tableBody.innerHTML =
                ideas
                    .map((idea) => {
                        const isDone = idea.status === IDEA_DONE;
                        return `
                    <tr>
                        <td class="cell-nowrap">${ideaDate(idea)}</td>
                        <td>${escapeHtml(idea.submitter)}<br><small>${escapeHtml(idea.email)}</small></td>
                        <td>${escapeHtml(idea.idea)}</td>
                        <td><span class="status" style="--c: ${isDone ? '#6aa329' : '#ffb81c'}">${escapeHtml(idea.status)}</span></td>
                        <td>${isDone ? '' : `<button type="button" class="btn sm mark-done-btn" onclick="markIdeaAsDone(${idea.index})">Kész</button>`}</td>
                    </tr>`;
                    })
                    .join('') || '<tr><td colspan="5" class="no-results">Nincsenek beküldött ötletek.</td></tr>';
        } catch (error) {
            console.error('Hiba az ötletek betöltésekor:', error);
            tableBody.innerHTML = '<tr><td colspan="5" class="no-results">Hiba a betöltéskor.</td></tr>';
            showError('Hiba az admin lista betöltésekor.');
        }
    }
    window.loadAllIdeasForAdmin = loadAllIdeasForAdmin;

    window.markIdeaAsDone = async function (index) {
        const question = "Biztosan megjelölöd ezt az ötletet 'Megcsinálva' státusszal? Ezzel kikerül a Dicsőségfalra!";
        if (!confirm(question)) return;
        try {
            await api('UPDATE_IDEA_STATUS', { index, newStatus: IDEA_DONE });
            showSuccess('Státusz frissítve! Irány a dicsőségfal!');
            loadAllIdeasForAdmin();
        } catch (error) {
            showError(error.message || 'Hiba a mentéskor.');
        }
    };

    // --- Szavazás: a felület azonnal vált, hiba esetén visszaáll ---
    window.handleVote = async function (type, index, button) {
        const counter = button.nextElementSibling;
        const previousCount = parseInt(counter.textContent, 10) || 0;
        const isUpvote = !button.classList.contains('active');

        button.classList.toggle('active', isUpvote);
        counter.textContent = Math.max(0, previousCount + (isUpvote ? 1 : -1));
        if (isUpvote) {
            const rect = button.getBoundingClientRect();
            fireConfetti({
                particleCount: 20,
                spread: 40,
                origin: {
                    x: (rect.left + rect.width / 2) / window.innerWidth,
                    y: (rect.top + rect.height / 2) / window.innerHeight
                },
                colors: ['#ff7a5c', '#ffbf1f'],
                disableForReducedMotion: true,
                scalar: 0.6
            });
        }

        try {
            await api('VOTE_CONTENT', { type, index, isUpvote });
        } catch (error) {
            console.error('Hiba a szavazáskor:', error);
            showError('Nem sikerült elmenteni a szavazatot.');
            counter.textContent = previousCount;
            button.classList.toggle('active', !isUpvote);
        }
    };

    // --- Tartalom jelentése ---
    window.openReportModal = function (type, contentId, contentName) {
        $('reportType').value = type;
        $('reportContentId').value = contentId;
        $('reportTargetName').textContent = contentName || `#${contentId}`;
        openModal('reportModal', false);
    };
    window.closeReportModal = function () {
        closeModal('reportModal');
        $('reportForm').reset();
    };

    $('reportForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const button = e.target.querySelector('.auth-btn');
        setLoading(button, true);
        try {
            await api('REPORT_CONTENT', {
                type: $('reportType').value,
                contentId: $('reportContentId').value,
                reason: `${$('reportReason').value} ${$('reportDetails').value}`
            });
            showSuccess('Jelentés sikeresen elküldve!');
            closeReportModal();
        } catch (error) {
            showError(error.message || 'Hiba a küldéskor.');
        } finally {
            setLoading(button, false);
        }
    });

    // ============================================================
    // EREDMÉNYEK (ACHIEVEMENTEK) ÉS RANGOK
    // ============================================================

    const SPIRITS = ['Pálinka', 'Whisky', 'Vodka', 'Rum', 'Gin', 'Likőr', 'Tequila', 'Brandy'];
    const countTypes = (pattern) => (beers) => beers.filter((beer) => pattern.test(beer.type || '')).length;
    const countCategories =
        (...categories) =>
        (beers, drinks) =>
            drinks.filter((drink) => categories.includes(drink.category)).length;
    const countAll = (matches) => (beers, drinks) => [...beers, ...drinks].filter(matches).length;
    const overallAverage = (beers, drinks) => averageOf([...beers, ...drinks]);
    const hasEnoughRatings = (beers, drinks) => beers.length + drinks.length > 5;

    // Az eredmény akkor jár, ha a progress eléri a targetet – kivéve, ahol saját isUnlocked feltétel van.
    // cap: a kupakra nyomott rövid felirat; color: a kupak színe (alapból sörsárga)
    const DRINK_CAP = '#ff7a5c';
    const TOTAL_CAP = '#8fa0ff';
    const ACHIEVEMENTS = [
        // Mennyiség
        ...[
            ['cnt_1', 'Első korty', 1],
            ['cnt_5', 'Bemelegítés', 5],
            ['cnt_10', 'Amatőr', 10],
            ['cnt_25', 'Rendszeres', 25],
            ['cnt_50', 'Profi', 50],
            ['cnt_100', 'Sörmester', 100]
        ].map(([id, title, target]) => ({
            id,
            cap: String(target),
            title,
            target,
            desc: `Értékelj ${target} sört`,
            progress: (beers) => beers.length
        })),
        ...[
            ['drk_1', 'Kóstoló', 1],
            ['drk_10', 'Mixer', 10],
            ['drk_50', 'Sommelier', 50]
        ].map(([id, title, target]) => ({
            id,
            cap: String(target),
            color: DRINK_CAP,
            title,
            target,
            desc: `Értékelj ${target} italt`,
            progress: (beers, drinks) => drinks.length
        })),
        ...[
            ['total_10', 'Kezdő I.', 10, 'Összesen 10 értékelés (sör és ital)'],
            ['total_50', 'Haladó II.', 50, 'Összesen 50 értékelés'],
            ['total_200', 'Legenda', 200, 'Összesen 200 értékelés']
        ].map(([id, title, target, desc]) => ({
            id,
            cap: String(target),
            color: TOTAL_CAP,
            title,
            target,
            desc,
            progress: (beers, drinks) => beers.length + drinks.length
        })),

        // Pontszámok
        {
            id: 'score_max',
            cap: '10',
            title: 'Mennyei',
            desc: 'Adj 10 pontot valamire',
            target: 1,
            progress: countAll((item) => toNumber(item.avg) >= 10)
        },
        {
            id: 'score_min',
            cap: '<2',
            title: 'Moslék',
            desc: 'Adj 2 pont alatt valamire',
            target: 1,
            progress: countAll((item) => toNumber(item.avg) > 0 && toNumber(item.avg) < 2)
        },
        {
            id: 'score_perf_look',
            cap: 'Szép',
            title: 'Szépkilátás',
            desc: '10-es külalak',
            target: 1,
            progress: countAll((item) => toNumber(item.look) === 10)
        },
        {
            id: 'score_perf_smell',
            cap: 'Illat',
            title: 'Illatfelhő',
            desc: '10-es illat',
            target: 1,
            progress: countAll((item) => toNumber(item.smell) === 10)
        },
        {
            id: 'score_perf_taste',
            cap: 'Íz',
            title: 'Ízorgia',
            desc: '10-es íz',
            target: 1,
            progress: countAll((item) => toNumber(item.taste) === 10)
        },
        {
            id: 'avg_high',
            cap: '8+',
            title: 'Szigorú',
            desc: 'Az átlagod 8 felett van, legalább 6 értékelésből',
            target: 8,
            unit: 'pont',
            progress: overallAverage,
            isUnlocked: (beers, drinks) => hasEnoughRatings(beers, drinks) && overallAverage(beers, drinks) > 8
        },
        {
            id: 'avg_low',
            cap: '4−',
            title: 'Kritikus',
            desc: 'Az átlagod 4 alatt van, legalább 6 értékelésből',
            target: 4,
            unit: 'pont',
            lowerIsBetter: true, // itt nincs értelme százalékos sávnak
            progress: overallAverage,
            isUnlocked: (beers, drinks) => hasEnoughRatings(beers, drinks) && overallAverage(beers, drinks) < 4
        },
        {
            id: 'precision',
            cap: '7,5',
            title: 'Tizedes',
            desc: 'Legyen egy tört átlagod, például 7,5',
            target: 1,
            progress: countAll((item) => toNumber(item.avg) % 1 !== 0)
        },

        // Típusok
        {
            id: 'type_ipa',
            cap: 'IPA',
            title: 'Komlófej',
            desc: '3 IPA típusú sör',
            target: 3,
            progress: countTypes(/ipa/i)
        },
        {
            id: 'type_lager',
            cap: 'Láger',
            title: 'Klasszikus',
            desc: '5 lager vagy pilsner',
            target: 5,
            progress: countTypes(/lager|pils|helles|kölsch/i)
        },
        {
            id: 'type_stout',
            cap: 'Stout',
            title: 'Feketeöves',
            desc: '3 stout vagy porter',
            target: 3,
            progress: countTypes(/stout|porter|barna/i)
        },
        {
            id: 'type_fruit',
            cap: 'Meggy',
            title: 'Gyümölcsös',
            desc: '3 gyümölcsös sör',
            target: 3,
            progress: countTypes(/gyüm|meggy|málna/i)
        },
        {
            id: 'type_biza',
            cap: 'Búza',
            title: 'Búzamező',
            desc: '3 búzasör',
            target: 3,
            progress: countTypes(/búza|wheat|weiss|weizen|witbier/i)
        },
        {
            id: 'cat_wine',
            cap: 'Bor',
            color: DRINK_CAP,
            title: 'Borász',
            desc: '3 bor',
            target: 3,
            progress: countCategories('Bor')
        },
        {
            id: 'cat_spirit',
            cap: 'Rövid',
            color: DRINK_CAP,
            title: 'Rövid',
            desc: '5 tömény, például pálinka vagy whisky',
            target: 5,
            progress: countCategories(...SPIRITS)
        },
        {
            id: 'type_cocktail',
            cap: 'Mix',
            color: DRINK_CAP,
            title: 'Koktélkirály',
            desc: '3 koktél',
            target: 3,
            progress: countCategories('Koktél')
        },
        {
            id: 'type_champagne',
            cap: 'Pezsgő',
            color: DRINK_CAP,
            title: 'Pezsgő pillanat',
            desc: '3 pezsgő',
            target: 3,
            progress: countCategories('Pezsgő')
        },
        {
            id: 'type_alcohol_free',
            cap: '0%',
            color: DRINK_CAP,
            title: 'Józan élet',
            desc: '3 alkoholmentes tétel',
            target: 3,
            progress: countAll((item) => /nem alkoholos|alkoholmentes/i.test(item.type))
        }
    ];

    const LEVELS = [
        { name: 'Kezdő', min: 0 },
        { name: 'Lelkes', min: 5 },
        { name: 'Haladó', min: 10 },
        { name: 'Ínyenc', min: 20 },
        { name: 'Szakértő', min: 35 },
        { name: 'Mester', min: 50 },
        { name: 'Legenda', min: 75 }
    ];

    const isAchievementReached = ({ isUnlocked, progress, target }) =>
        isUnlocked
            ? isUnlocked(currentUserBeers, currentUserDrinks)
            : progress(currentUserBeers, currentUserDrinks) >= target;

    // Az eredményeket a szerver számolja és tárolja. A helyi számítás csak azt dönti el, érdemes-e szólni neki.
    async function checkAchievements() {
        const getUnlockedIds = () => new Set((getUserData()?.achievements?.unlocked || []).map(({ id }) => id));
        if (!getUserData()) return;
        const unlockedIds = getUnlockedIds();
        if (!ACHIEVEMENTS.some((achi) => !unlockedIds.has(achi.id) && isAchievementReached(achi))) return;

        try {
            const { achievements } = await api('UPDATE_ACHIEVEMENTS');
            const knownIds = getUnlockedIds();
            const newIds = new Set(achievements.unlocked.map(({ id }) => id).filter((id) => !knownIds.has(id)));
            patchUserData({ achievements });
            ACHIEVEMENTS.filter(({ id }) => newIds.has(id)).forEach(showAchievementToast);
        } catch (error) {
            console.error('Hiba az eredmények mentésekor:', error);
        }
    }

    // A titkos eredményhez az easter_egg.js is ezt hívja
    window.saveAchievementsToCloud = async function (achievements, badge) {
        try {
            const saved = await api('UPDATE_ACHIEVEMENTS', { achievements, badge });
            patchUserData({ achievements: saved.achievements, badge: saved.badge });
        } catch (error) {
            console.error('Hiba az eredmények mentésekor:', error);
        }
    };

    function renderAchievements() {
        const { achievements, badge } = getUserData() || {};
        const unlocked = achievements?.unlocked || [];
        const unlockDates = new Map(unlocked.map(({ id, date }) => [id, date]));

        const levelIndex = LEVELS.findLastIndex((level) => unlocked.length >= level.min);
        const level = LEVELS[levelIndex];
        renderLevelProgress(unlocked.length, level, LEVELS[levelIndex + 1]);

        $('achievementsGrid').innerHTML = ACHIEVEMENTS.map((achi) =>
            achievementHtml(achi, unlockDates.has(achi.id), unlockDates.get(achi.id))
        ).join('');
        updateBadgeSelector(LEVELS.slice(0, levelIndex + 1), badge);
    }
    window.renderAchievements = renderAchievements;

    function renderLevelProgress(count, level, nextLevel) {
        $('currentLevelDisplay').textContent = level.name;
        const progress = nextLevel ? (count - level.min) / (nextLevel.min - level.min) : 1;
        $('achievementProgressBar').style.setProperty('--w', `${Math.max(6, progress * 100)}%`); // a habcsík üresen is látsszon
        $('achievementProgressText').textContent = nextLevel
            ? `${count} kupakod van, még ${nextLevel.min - count} kell a következő ranghoz: ${nextLevel.name}`
            : `${count} kupakod van, elérted a legmagasabb rangot!`;
    }

    // Kupak: koppintásra megfordul, és a hátoldalán ott a feltétel
    function achievementHtml(achi, isUnlocked, date) {
        const { cap, color, title, desc, target, unit, lowerIsBetter } = achi;
        const current = isUnlocked ? target : achi.progress(currentUserBeers, currentUserDrinks);
        const progress = lowerIsBetter ? 0 : Math.min(1, current / target);
        let status = '';
        if (isUnlocked) status = date ? escapeHtml(date) : 'Megvan';
        else if (target > 1)
            status = `${unit ? `${formatNumber(current, 1)} ${unit}` : `${Math.min(current, target)} / ${target}`}`;
        return `
            <button type="button" class="achi-card ${isUnlocked ? 'unlocked' : ''}" data-achievement="${achi.id}" aria-pressed="false">
                <span class="achi-flip">
                    ${SorUi.cap(cap, { unlocked: isUnlocked, progress, color })}
                    <span class="achi-back">${desc}</span>
                </span>
                ${title}${status ? `<small>${status}</small>` : ''}
            </button>`;
    }

    $('achievementsGrid').addEventListener('click', (e) => {
        const card = e.target.closest('[data-achievement]');
        if (card) card.setAttribute('aria-pressed', card.getAttribute('aria-pressed') !== 'true');
    });

    // Csak a már elért rangok közül lehet választani
    function updateBadgeSelector(reachedLevels, currentBadge) {
        $('userBadgeSelector').innerHTML =
            '<option value="">Nincs</option>' +
            reachedLevels
                .map(
                    ({ name }) => `<option value="${name}" ${name === currentBadge ? 'selected' : ''}>${name}</option>`
                )
                .join('');
    }

    $('userBadgeSelector').addEventListener('change', async (e) => {
        const badge = e.target.value;
        try {
            const saved = await api('UPDATE_ACHIEVEMENTS', { badge });
            patchUserData({ achievements: saved.achievements, badge: saved.badge });
            showSuccess('Rang sikeresen beállítva!');
        } catch (error) {
            handleApiError(error, 'Nem sikerült a rang mentése.');
        }
        updateHeaderBadge();
        renderAchievements();
    });

    function showAchievementToast({ cap, color, title, desc }) {
        const content = `${SorUi.cap(cap, { unlocked: true, color })}<span>Új kupak: <b>${title}</b><br>${desc}</span>`;
        const toast = showToast(content, { type: 'achievement', duration: 4500 });
        const { left, top, width } = toast.getBoundingClientRect();
        SorUi.burst({ x: left + width / 2, y: top, amount: 16, reach: 0.6 });
    }

    // ============================================================
    // AJÁNLÁSOK
    // ============================================================

    const REC_CATEGORIES = {
        Sör: [
            'IPA',
            'Pale ale',
            'Lager',
            'Pilsner',
            'Stout',
            'Porter',
            'Búza',
            'Sour',
            'Gyümölcsös',
            'Ale',
            'Belga',
            'Alkoholmentes',
            'Egyéb'
        ],
        Ital: SorTypes.categories()
    };
    const recCategoryOptions = (type) =>
        (REC_CATEGORIES[type] || []).map((category) => `<option value="${category}">${category}</option>`).join('');

    window.updateRecCategoryOptions = () => ($('recCategory').innerHTML = recCategoryOptions($('recItemType').value));

    // Paraméter nélkül új ajánlás, indexszel szerkesztés
    window.openRecModal = function (editIndex = -1) {
        closeFabMenu();
        const isNew = editIndex === -1;
        const rec = allRecommendationsData.find((item) => item.originalIndex === editIndex);
        if (!isNew && !rec) return;

        $('addRecForm').reset();
        $('recEditIndex').value = editIndex;
        $('recModalTitle').textContent = isNew ? 'Mit ajánlasz?' : 'Ajánlás szerkesztése';
        $('recSubmitBtnText').textContent = isNew ? 'Beküldöm az ajánlást' : 'Módosítás mentése';
        if (!isNew) {
            $('recItemName').value = rec.itemName;
            $('recItemType').value = rec.type;
            $('recDescription').value = rec.description;
            $('recAnonymous').checked = rec.isAnon;
        }
        updateRecCategoryOptions();
        if (!isNew) $('recCategory').value = rec.category;
        openModal('addRecModal');
    };
    window.closeRecModal = () => closeModal('addRecModal');

    $('addRecForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const originalIndex = parseInt($('recEditIndex').value, 10);
        const isNew = originalIndex === -1;
        const restore = showBusy(e.target.querySelector('.auth-btn'), 'Küldés folyamatban');
        try {
            await api(isNew ? 'ADD_RECOMMENDATION' : 'EDIT_RECOMMENDATION', {
                itemName: $('recItemName').value,
                itemType: $('recItemType').value,
                category: $('recCategory').value,
                description: $('recDescription').value,
                isAnonymous: $('recAnonymous').checked,
                ...(!isNew && { originalIndex })
            });
            showSuccess(isNew ? 'Ajánlás sikeresen beküldve!' : 'Sikeres módosítás!');
            closeRecModal();
            loadRecommendations();
        } catch (error) {
            showError(error.message || 'Hiba történt.');
        } finally {
            restore();
        }
    });

    async function loadRecommendations() {
        const container = $('recommendationsList');
        container.innerHTML = '<div class="recap-spinner"></div>';
        try {
            allRecommendationsData = (await api('GET_RECOMMENDATIONS')) || [];
            applyRecFilters();
        } catch (error) {
            console.error('Hiba az ajánlások betöltésekor:', error);
            container.innerHTML = '<p class="error">Hiba a betöltéskor.</p>';
        }
    }

    function applyRecFilters() {
        const type = $('filterRecType').value;
        const category = $('filterRecCategory').value;
        const onlyMine = $('filterMyRecs').checked;
        $('recommendationsList').innerHTML =
            allRecommendationsData
                .filter(
                    (rec) =>
                        (type === 'all' || rec.type === type) &&
                        (category === 'all' || rec.category === category) &&
                        (!onlyMine || rec.isMine)
                )
                .map(recommendationHtml)
                .join('') || '<p class="empty">Nincs ilyen ajánlás.</p>';
    }

    function recommendationHtml(rec) {
        const index = rec.originalIndex;
        const look = rec.type === 'Sör' ? SorUi.beerLook(rec.category) : SorUi.drinkLook(rec.category);
        const actionBtns = rec.isMine
            ? iconButton('edit-rec-btn', 'edit', 'Szerkesztés', `openRecModal(${index})`) +
              iconButton('delete-rec-btn', 'trash', 'Törlés', `deleteUserRecommendation(${index})`)
            : iconButton(
                  'report-btn',
                  'flag',
                  'Jelentés',
                  `openReportModal('Ajánlás', ${index}, ${toJsArg(rec.itemName)})`
              );

        return `
            <article class="rec-card" style="--c: ${SorUi.tintOf(look)}">
                ${voteHtml('recommendation', index, rec)}
                <div>
                    <h3>${escapeHtml(rec.itemName)}</h3>
                    <p class="rec-kind">${escapeHtml(rec.type)}, ${escapeHtml(rec.category)}</p>
                    <p class="rec-desc">${escapeHtml(rec.description)}</p>
                </div>
                ${SorUi.glass(8, look, { still: true })}
                <footer class="rec-foot">
                    <div><b>${escapeHtml(rec.submitter)}</b> ${rec.isAnon ? '' : submitterTags(rec)}<time>${escapeHtml(rec.date)}${rec.isEdited ? ', módosítva' : ''}</time></div>
                    ${actionBtns}
                </footer>
            </article>`;
    }

    $('filterRecType').addEventListener('change', (e) => {
        $('filterRecCategory').innerHTML =
            `<option value="all">Összes kategória</option>${recCategoryOptions(e.target.value)}`;
        applyRecFilters();
    });
    $('filterRecCategory').addEventListener('change', applyRecFilters);
    $('filterMyRecs').addEventListener('change', applyRecFilters);

    // ============================================================
    // TÖRLÉS MEGERŐSÍTÉSSEL (sör, ital, ötlet, ajánlás)
    // ============================================================

    // Egy törlő ablak: open(index) megnyitja, close() bezárja, confirm() töröl
    function createDeleteDialog(
        name,
        { action, indexField = 'index', findItem, texts, successText, errorText, reload }
    ) {
        const modalId = `delete${name}Modal`;
        const input = $(`delete${name}ConfirmInput`);
        const button = $(`finalDelete${name}Btn`);
        const buttonText = button.textContent;
        let pendingIndex = null;

        const close = () => {
            closeModal(modalId);
            pendingIndex = null;
        };
        return {
            open(index) {
                const item = findItem(index);
                if (!item) return;
                pendingIndex = index;
                Object.entries(texts(item)).forEach(
                    ([suffix, text]) => ($(`delete${name}${suffix}`).textContent = text)
                );
                requireTypedConfirmation(input, button, isDeleteConfirmed);
                openModal(modalId, false);
            },
            close,
            async confirm() {
                if (!isDeleteConfirmed(input.value) || pendingIndex === null) return;
                button.textContent = 'Törlés folyamatban...';
                button.disabled = true;
                try {
                    await api(action, { [indexField]: pendingIndex });
                    showSuccess(successText);
                    close();
                    reload();
                } catch (error) {
                    handleApiError(error, errorText);
                } finally {
                    button.textContent = buttonText;
                    button.disabled = false;
                }
            }
        };
    }

    const collectionDeleteDialog = (kind) => {
        const { nameField, categoryField, getItems, reload } = COLLECTIONS[kind];
        const isBeer = kind === 'beer';
        return createDeleteDialog(capitalize(kind), {
            action: `DELETE_USER_${kind.toUpperCase()}`,
            findItem: (index) => getItems()[index],
            texts: (item) => ({
                Name: item[nameField],
                Details: `${item[categoryField]}, ${item.location}, átlag: ${formatNumber(item.avg)}${community.isShared(item) ? '. A közösségből is eltűnik.' : ''}`
            }),
            successText: `${isBeer ? 'Sör' : 'Ital'} sikeresen törölve!`,
            errorText: `Nem sikerült törölni ${isBeer ? 'a sört' : 'az italt'}.`,
            reload() {
                community.forget();
                reload();
            }
        });
    };

    const deleteDialogs = {
        Beer: collectionDeleteDialog('beer'),
        Drink: collectionDeleteDialog('drink'),
        Idea: createDeleteDialog('Idea', {
            action: 'DELETE_USER_IDEA',
            findItem: (index) => ownPendingIdeas[index],
            texts: ({ idea }) => ({ Text: idea }),
            successText: 'Ötlet sikeresen törölve!',
            errorText: 'Nem sikerült törölni az ötletet.',
            reload: loadUserIdeas
        }),
        Rec: createDeleteDialog('Rec', {
            action: 'DELETE_USER_RECOMMENDATION',
            indexField: 'originalIndex',
            findItem: (index) => allRecommendationsData.find((rec) => rec.originalIndex === index),
            texts: (rec) => ({
                Name: rec.itemName,
                Details: `${rec.type}, ${rec.category}`,
                Desc: rec.description
            }),
            successText: 'Ajánlás sikeresen törölve!',
            errorText: 'Nem sikerült törölni az ajánlást.',
            reload: loadRecommendations
        })
    };

    // A HTML gombok ezeken a neveken hívják: closeDeleteBeerModal(), confirmDeleteBeer() stb.
    Object.entries(deleteDialogs).forEach(([name, dialog]) => {
        window[`closeDelete${name}Modal`] = dialog.close;
        window[`confirmDelete${name}`] = dialog.confirm;
    });
    window.deleteUserBeer = deleteDialogs.Beer.open;
    window.deleteUserDrink = deleteDialogs.Drink.open;
    window.deleteUserIdea = deleteDialogs.Idea.open;
    window.deleteUserRecommendation = deleteDialogs.Rec.open;

    // ============================================================
    // MIT IGYAK MA? (RULETT)
    // ============================================================

    let isSpinning = false;
    let currentPool = []; // a szűrőknek megfelelő tételek

    const pickerSelects = document.querySelectorAll('.picker-filter-grid select');

    function hideWinnerDetails() {
        Object.assign($('winnerDetails').style, { opacity: '0', height: '0' });
    }

    window.openRandomPickerModal = function () {
        closeFabMenu();
        $('rouletteGlass').innerHTML = SorUi.glass(0, 'Lager');
        $('rouletteText').textContent = 'Pörgess egyet!';
        $('rouletteText').className = 'roulette-text';
        hideWinnerDetails();
        $('pickerTypeFilter').value = 'all';
        $('pickerScoreFilter').value = '0';
        populatePickerFilters();
        updateRouletteStats();
        openModal('randomPickerModal', false);
    };
    window.closeRandomPickerModal = function () {
        if (!isSpinning) closeModal('randomPickerModal');
    };

    // Sörnél a "type", italnál a "category" a fajta
    function getPickerItems() {
        const type = $('pickerTypeFilter').value;
        const beers = currentUserBeers.map((beer) => ({ ...beer, _source: 'Sör', _cat: beer.type }));
        const drinks = currentUserDrinks.map((drink) => ({ ...drink, _source: 'Ital', _cat: drink.category }));
        return [...(type === 'drink' ? [] : beers), ...(type === 'beer' ? [] : drinks)];
    }

    function populatePickerFilters() {
        const fillSelect = (select, defaultText, values) => {
            const previous = select.value;
            const unique = [...new Set(values.filter(Boolean).map(String))].sort();
            select.innerHTML =
                `<option value="all">${defaultText}</option>` +
                unique.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join('');
            select.value = unique.includes(previous) ? previous : 'all';
        };
        const items = getPickerItems();
        fillSelect(
            $('pickerCategoryFilter'),
            'Bármilyen fajta',
            items.map((item) => item._cat)
        );
        fillSelect(
            $('pickerLocationFilter'),
            'Bárhonnan',
            items.map((item) => item.location)
        );
    }

    window.handlePickerTypeChange = function () {
        $('pickerCategoryFilter').value = 'all'; // a sörfajták italnál nem érvényesek
        populatePickerFilters();
        updateRouletteStats();
    };

    window.updateRouletteStats = function () {
        const minScore = parseFloat($('pickerScoreFilter').value);
        const category = $('pickerCategoryFilter').value;
        const location = $('pickerLocationFilter').value;

        currentPool = getPickerItems().filter(
            (item) =>
                toNumber(item.avg) >= minScore &&
                (category === 'all' || String(item._cat) === category) &&
                (location === 'all' || String(item.location) === location)
        );

        const hasItems = currentPool.length > 0;
        const spinBtn = $('spinBtn');
        $('poolCountDisplay').textContent = `${currentPool.length} db`;
        $('poolAvgDisplay').textContent = hasItems ? formatNumber(averageOf(currentPool), 2) : '0,0';
        spinBtn.disabled = !hasItems;
        spinBtn.textContent = hasItems ? 'Pörgetés' : 'Nincs ilyen italod';
    };

    window.startRoulette = function () {
        if (isSpinning || currentPool.length === 0) return;
        isSpinning = true;
        $('spinBtn').disabled = true;
        $('spinBtn').textContent = 'Pörög...';
        pickerSelects.forEach((select) => (select.disabled = true));
        $('rouletteText').className = 'roulette-text blur';
        hideWinnerDetails();

        let spinsLeft = 30 + Math.floor(Math.random() * 10);
        let delay = 50;
        const spin = () => {
            const item = currentPool[Math.floor(Math.random() * currentPool.length)];
            $('rouletteText').textContent = itemName(item);
            $('rouletteGlass').innerHTML = SorUi.glass(item.avg, SorUi.lookOf(item));
            if (--spinsLeft <= 0) return showWinner(item);
            // A végéhez közeledve egyre jobban lassul
            if (spinsLeft < 5) delay += 100;
            else if (spinsLeft < 10) delay += 40;
            else if (spinsLeft < 20) delay += 10;
            setTimeout(spin, delay);
        };
        spin();
    };

    function showWinner(item) {
        $('rouletteText').className = 'roulette-text winner';
        $('winnerType').textContent = [item._source, item._cat].filter(Boolean).join(', ');
        $('winnerScore').textContent = `${formatNumber(item.avg, 1)} pont`;
        $('winnerLoc').textContent = item.location || 'Ismeretlen hely';
        Object.assign($('winnerDetails').style, { opacity: '1', height: 'auto' });
        const { left, top, width } = $('rouletteGlass').getBoundingClientRect();
        SorUi.burst({ x: left + width / 2, y: top + 60, fruit: SorUi.LOOKS[SorUi.lookOf(item)].fruit });

        isSpinning = false;
        $('spinBtn').disabled = false;
        $('spinBtn').textContent = 'Újra pörgetem';
        pickerSelects.forEach((select) => (select.disabled = false));
    }

    // ============================================================
    // FOGYASZTÁSI NAPLÓ
    // ============================================================

    let consSelectedBeer = null;
    let consQty = 1;

    async function loadConsBeerList() {
        await loadConsumptionData();
        $('consBeerList').innerHTML =
            currentUserBeers
                .map((beer) => {
                    const abv = formatNumber(beer.beerPercentage || 0);
                    return `
                <button type="button" class="cons-row" data-id="${escapeHtml(beer.id)}">
                    ${SorUi.glass(beer.avg, SorUi.lookOf(beer), { still: true })}
                    <span>
                        <span class="cons-name">${escapeHtml(beer.beerName)}</span><br>
                        <span class="cons-meta">${escapeHtml(beer.type)}, ${escapeHtml(abv)}%, ${formatNumber(beer.avg, 1)} pont</span>
                    </span>
                    <span class="cons-stats"><span class="cons-count"></span><br><span class="cons-dl"></span></span>
                </button>`;
                })
                .join('') || '<p class="empty">Még nincsenek értékelt söreid.</p>';
        updateConsRows();
        renderConsToday();
        filterConsList();
    }

    // Mai összesítő a naplóbejegyzésekből (a szerver UTC időt tárol)
    function renderConsToday() {
        const today = new Date().toDateString();
        const entries = currentConsEntries.filter(
            ({ date }) => new Date(`${String(date).replace(' ', 'T')}Z`).toDateString() === today
        );
        $('consTodayGlasses').textContent = sumBy(entries, (entry) => entry.qty);
        $('consTodayDl').textContent = sumBy(entries, (entry) => entry.totalDl);
        $('consTodayUnits').textContent = formatNumber(sumBy(entries, alcoholUnits), 1);

        // Polc a mai poharakkal; nagyon sok pohárnál csak az utolsó 24 látszik
        const looks = entries.flatMap(({ beerId, beerName, qty }) => {
            const beer = currentUserBeers.find(({ id }) => id === beerId) || { beerName: beerName || '' };
            return Array(Number(qty) || 0).fill(SorUi.lookOf(beer));
        });
        $('consShelf').innerHTML =
            looks
                .slice(-24)
                .map((look) => SorUi.glass(9, look, { still: true }))
                .join('') || '<p>Ma még üres a polc.</p>';
    }

    const getConsRows = () => $('consBeerList').querySelectorAll('.cons-row');

    // Hány pohár és hány dl ment le az egyes sörökből
    function updateConsRows() {
        getConsRows().forEach((row) => {
            const { count, totalDl } = currentConsMap[row.dataset.id] || { count: 0, totalDl: 0 };
            row.querySelector('.cons-count').textContent = count ? `${count} pohár` : '';
            row.querySelector('.cons-dl').textContent = totalDl > 0 ? `${totalDl} dl` : '';
            row.classList.toggle('selected', row.dataset.id === String(consSelectedBeer?.id));
        });
    }

    $('consBeerList').addEventListener('click', (e) => {
        const row = e.target.closest('.cons-row');
        if (!row) return;
        consSelectedBeer = currentUserBeers.find((beer) => String(beer.id) === row.dataset.id);
        getConsRows().forEach((r) => r.classList.toggle('selected', r === row));
        $('consSelName').textContent = consSelectedBeer.beerName;
        $('consSelectedPanel').style.display = 'block';
        consUpdateTotal();
        $('consSelName').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    const getGlassSize = () => parseInt($('consVolSelect').value, 10);

    function setConsQty(quantity) {
        consQty = Math.max(1, Math.min(10, quantity));
        $('consQtyVal').textContent = consQty;
        consUpdateTotal();
    }
    window.consChangeQty = (change) => setConsQty(consQty + change);
    window.consUpdateTotal = () => ($('consTotalVol').textContent = `= ${getGlassSize() * consQty} dl`);

    window.consLogEntry = async function () {
        if (!consSelectedBeer) return;
        const button = document.querySelector('#consSelectedPanel .auth-btn');
        const { id, beerName, beerPercentage } = consSelectedBeer;
        const qty = consQty;
        const dlPerGlass = getGlassSize();
        const totalDl = dlPerGlass * qty;

        setLoading(button, true);
        try {
            const entry = { beerName, beerId: id, qty, dlPerGlass, totalDl, abv: toNumber(beerPercentage) };
            await api('ADD_CONSUMPTION', entry);

            // A helyi napló is frissül, így a statisztika újratöltés nélkül pontos
            currentConsEntries.push({ ...entry, date: new Date().toISOString().replace('T', ' ').slice(0, 19) });
            renderConsToday();

            const previous = currentConsMap[id] || { count: 0, totalDl: 0 };
            currentConsMap[id] = { count: previous.count + qty, totalDl: previous.totalDl + totalDl };
            updateConsRows();
            setConsQty(1);
            showSuccess('Fogyasztás rögzítve!');
        } catch (error) {
            console.error('Hiba a fogyasztás rögzítésekor:', error);
            showError('Hiba a rögzítésnél, próbáld újra.');
        } finally {
            setLoading(button, false);
        }
    };

    window.filterConsList = function () {
        const term = $('consSearchInput').value.toLowerCase();
        getConsRows().forEach((row) => {
            const matches = row.querySelector('.cons-name').textContent.toLowerCase().includes(term);
            row.style.display = matches ? '' : 'none';
        });
    };

    // ============================================================
    // BEÁLLÍTÁSOK
    // ============================================================

    const cursorToggles = [$('userCursorToggle'), $('adminCursorToggle')];

    // A kurzor beállítása felhasználónként tárolódik; vendégként nincs kulcs
    function getCursorPrefKey() {
        if (adminView.style.display === 'block') return 'cursor_pref_admin_user';
        const userData = getUserData();
        return userData && userView.style.display === 'block' ? `cursor_pref_${userData.email}` : null;
    }

    function applyCursorPreference() {
        const key = getCursorPrefKey();
        if (!key) return;
        const isActive = localStorage.getItem(key) !== 'false'; // alapértelmezés: bekapcsolva
        document.body.classList.toggle('custom-cursor-active', isActive);
        cursorToggles.forEach((toggle) => (toggle.checked = isActive));
    }

    cursorToggles.forEach((toggle) => {
        toggle.addEventListener('change', () => {
            const key = getCursorPrefKey();
            if (!key) return;
            localStorage.setItem(key, toggle.checked);
            applyCursorPreference();
            syncSettingsToCloud();
            showSuccess(toggle.checked ? 'Sör kurzor bekapcsolva!' : 'Sör kurzor kikapcsolva.');
        });
    });

    function updateSettingsUI() {
        applyCursorPreference();
        const userData = getUserData();
        if (!userData) return;
        user2FAToggle.checked = userData.has2FA === true;
        $('publicProfileToggle').checked = isMyProfilePublic();
        $('showBadgeToggle').checked = isBadgeShown();
        $('userBadgeSelector').disabled = !isBadgeShown();
        updateGoogleLinkBox(userData.isGoogleLinked);
    }

    $('showBadgeToggle').addEventListener('change', async ({ target }) => {
        const userData = getUserData();
        if (!userData) return;
        localStorage.setItem(showBadgeKey(userData.email), target.checked);
        updateSettingsUI();
        updateHeaderBadge();
        showSuccess(
            target.checked ? 'Újra látszik a rangod a neved mellett.' : 'Mostantól senki nem látja a rangodat.'
        );
        await syncSettingsToCloud();
        community.forget();
    });

    function updateGoogleLinkBox(isLinked) {
        const box = $('googleLinkBtn');
        if (isLinked) {
            box.dataset.state = 'linked';
            box.innerHTML = `
                <div class="google-linked">
                    ${SorUi.icon('check')} Összekötve
                    <button type="button" class="btn g sm" onclick="unlinkGoogleAccount()">Leválasztás</button>
                </div>`;
            return;
        }
        // A Google gombot csak egyszer kell kirajzolni
        if (typeof google === 'undefined' || box.dataset.state === 'unlinked') return;
        box.dataset.state = 'unlinked';
        box.innerHTML = '';
        google.accounts.id.renderButton(box, {
            theme: 'filled_black',
            size: 'medium',
            text: 'continue_with',
            width: '250'
        });
    }

    // --- Nézet mód és lista limit ---
    const viewModeSelector = $('viewModeSelector');
    const listLimitSelector = $('listLimitSelector');
    const selectedText = (select) => select.options[select.selectedIndex].text;

    const viewButtons = document.querySelectorAll('[data-view]'); // ugyanez a választó a listák fölött

    // Régi beállításnál ("auto") és ismeretlen értéknél a kártyák jelennek meg
    function getViewMode() {
        const mode = localStorage.getItem('preferredViewMode');
        return ['cards', 'list', 'table'].includes(mode) ? mode : 'cards';
    }

    function rerenderLoadedCollections() {
        Object.keys(COLLECTIONS)
            .filter((kind) => COLLECTIONS[kind].cards.innerHTML || COLLECTIONS[kind].tableBody.innerHTML)
            .forEach(renderSortedCollection);
    }

    function initViewSettings() {
        const mode = getViewMode();
        viewModeSelector.value = mode;
        listLimitSelector.value = localStorage.getItem('preferredListLimit') || '50';
        document.body.classList.toggle('view-list', mode === 'list');
        document.body.classList.toggle('view-table', mode === 'table');
        viewButtons.forEach((button) => button.setAttribute('aria-pressed', button.dataset.view === mode));
    }

    function setViewMode(mode) {
        localStorage.setItem('preferredViewMode', mode);
        SorUi.morph(() => {
            initViewSettings();
            rerenderLoadedCollections();
        });
        syncSettingsToCloud();
    }

    viewButtons.forEach((button) => button.addEventListener('click', () => setViewMode(button.dataset.view)));
    viewModeSelector.addEventListener('change', () => {
        setViewMode(viewModeSelector.value);
        showSuccess(`Nézet átállítva: ${selectedText(viewModeSelector)}`);
    });
    $('lightModeToggle').addEventListener('change', SorUi.toggleMode);
    document.addEventListener('sorapp:mode', ({ detail }) => detail.isPicked && syncSettingsToCloud());

    listLimitSelector.addEventListener('change', () => {
        localStorage.setItem('preferredListLimit', listLimitSelector.value);
        rerenderLoadedCollections();
        syncSettingsToCloud();
        showSuccess(`Limit frissítve: ${selectedText(listLimitSelector)}`);
    });

    // --- Szinkronizálás a felhővel ---
    async function syncSettingsToCloud() {
        const userData = getUserData();
        if (!userData || userData.isAdmin) return;
        try {
            await api('SAVE_SETTINGS', {
                settings: {
                    cursorActive: localStorage.getItem(`cursor_pref_${userData.email}`) !== 'false',
                    mode: SorUi.getMode(),
                    viewMode: getViewMode(),
                    listLimit: localStorage.getItem('preferredListLimit') || '50',
                    headerCollapsed: localStorage.getItem('headerCollapsedPreference') === 'true',
                    publicProfileOptIn: isMyProfilePublic(),
                    showBadge: isBadgeShown(),
                    tourSeen: Boolean(localStorage.getItem(tourSeenKey(userData.email)))
                }
            });
        } catch (error) {
            console.warn('Nem sikerült menteni a beállításokat:', error);
        }
    }

    // Csak letölt és alkalmaz, visszaküldeni nem kell
    function applyCloudSettings(settings, email) {
        if (!settings) return;
        const { cursorActive, mode, viewMode, listLimit, headerCollapsed, publicProfileOptIn, showBadge, tourSeen } =
            settings;
        const isTrue = (value) => value === true || value === 'true';

        if (cursorActive !== undefined) localStorage.setItem(`cursor_pref_${email}`, isTrue(cursorActive));
        if (publicProfileOptIn !== undefined) {
            localStorage.setItem(publicProfileKey(email), isTrue(publicProfileOptIn));
        }
        if (isTrue(tourSeen)) localStorage.setItem(tourSeenKey(email), 'true');
        if (showBadge !== undefined) localStorage.setItem(showBadgeKey(email), isTrue(showBadge));
        if (mode && mode !== SorUi.getMode()) SorUi.setMode(mode);
        if (headerCollapsed !== undefined) setHeaderCollapsed(isTrue(headerCollapsed));
        const shownSettings = () => `${getViewMode()} ${localStorage.getItem('preferredListLimit')}`;
        const previous = shownSettings();
        if (viewMode) localStorage.setItem('preferredViewMode', viewMode);
        if (listLimit) localStorage.setItem('preferredListLimit', listLimit);
        initViewSettings();
        if (shownSettings() !== previous) rerenderLoadedCollections();
        applyCursorPreference();
    }

    // --- Adatvédelmi frissítés: új verziónál elég a kulcsot átírni ---
    const POLICY_KEY = 'policy_accepted_2026_community';

    function checkPolicyUpdate() {
        if (!localStorage.getItem(POLICY_KEY)) openModal('policyUpdateModal');
    }
    window.acceptPolicyUpdate = function () {
        localStorage.setItem(POLICY_KEY, 'true');
        closeModal('policyUpdateModal');
        showSuccess('Köszönjük! Jó kóstolást!');
    };

    // ============================================================
    // GYORSBILLENTYŰK
    // ============================================================

    const HOTKEY_ACTIONS = {
        beer: () => openAddModal('beer'),
        drink: () => openAddModal('drink'),
        rec: () => openRecModal(),
        roulette: () => openRandomPickerModal(),
        support: () => openSupportModal()
    };
    const DEFAULT_HOTKEYS = { beer: 'b', drink: 'd', rec: 'r', roulette: 'g', support: 's' };
    const IGNORED_KEYS = ['Control', 'Alt', 'Shift', 'Meta', 'Tab', 'CapsLock'];

    let currentHotkeys = loadHotkeys();
    let capturingAction = null;

    function loadHotkeys() {
        try {
            return JSON.parse(localStorage.getItem('fabHotkeys')) || { ...DEFAULT_HOTKEYS };
        } catch {
            return { ...DEFAULT_HOTKEYS };
        }
    }

    function saveHotkeys() {
        localStorage.setItem('fabHotkeys', JSON.stringify(currentHotkeys));
        renderHotkeys();
    }

    // Jelvények a FAB menüben és a beállítások listájában
    function renderHotkeys() {
        Object.keys(HOTKEY_ACTIONS).forEach((action) => {
            const key = currentHotkeys[action] || '';
            const label = key.length === 1 ? key.toUpperCase() : key;
            const badge = document.querySelector(`.fab-option[data-action="${action}"] .hotkey-badge`);
            if (badge) {
                badge.textContent = label;
                badge.classList.toggle('visible', Boolean(key));
            }
            const display = $(`hotkey-display-${action}`);
            display.textContent = label || '—';
            display.classList.toggle('hotkey-empty', !key);
        });
    }

    function setCapturing(action) {
        capturingAction = action;
        document.querySelectorAll('.hotkey-capture-btn').forEach((button) => {
            const isCapturing = button.dataset.action === action;
            button.textContent = isCapturing ? 'Nyomj egy gombot' : 'Módosítás';
            button.classList.toggle('capturing', isCapturing);
        });
    }

    window.startHotkeyCapture = setCapturing;
    window.clearHotkey = function (action) {
        currentHotkeys[action] = null;
        saveHotkeys();
    };
    window.resetHotkeys = function () {
        currentHotkeys = { ...DEFAULT_HOTKEYS };
        saveHotkeys();
    };
    window.toggleHotkeySection = function () {
        const content = $('hotkeyContent');
        const isOpen = content.style.display === 'block';
        content.style.display = isOpen ? 'none' : 'block';
        $('hotkeyArrow').closest('button').setAttribute('aria-expanded', !isOpen);
    };

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (capturingAction) return setCapturing(null);
            // A legfelső ablak bezárása, ha van rajta X gomb
            const openModals = document.querySelectorAll('.modal-overlay.active');
            [...openModals].at(-1)?.querySelector('.dh > .icb:not(.back)')?.click();
            closeFabMenu();
            userView.classList.remove('menu-open');
            adminView.classList.remove('menu-open');
            return;
        }
        const key = e.key.toLowerCase();

        if (capturingAction) {
            if (IGNORED_KEYS.includes(e.key)) return;
            e.preventDefault();
            // Egy billentyű csak egy művelethez tartozhat
            Object.keys(currentHotkeys).forEach((action) => {
                if (currentHotkeys[action] === key) currentHotkeys[action] = null;
            });
            currentHotkeys[capturingAction] = key;
            saveHotkeys();
            setCapturing(null);
            return;
        }

        // Vendégként, gépelés közben és böngésző-kombinációknál (pl. Ctrl+R) nem működnek
        if (guestView.style.display !== 'none' || userView.inert || e.ctrlKey || e.metaKey || e.altKey) return;
        if (document.activeElement?.closest('input, textarea, select, [contenteditable]')) return;
        if (document.querySelector('.modal-overlay.active')) return; // nyitott ablak fölé ne nyíljon másik

        const action = Object.keys(HOTKEY_ACTIONS).find((id) => currentHotkeys[id] === key);
        if (!action) return;
        e.preventDefault();
        HOTKEY_ACTIONS[action]();
    });

    // ============================================================
    // IMPORT / EXPORT
    // ============================================================

    const UNRECOGNIZED_EXCEL =
        "Nem találtam felismerhető adatot az Excelben. Használj 'Sör neve' vagy 'Ital neve' oszlopokat.";

    // A részletes értékelés olvasható szövegként kerül az Excelbe („Pörköltség: 9; Krémesség: 8”), így vissza is tölthető
    const scoresToText = (scores) =>
        Object.entries(scores || {})
            .map(([name, score]) => `${name}: ${score}`)
            .join('; ');
    const textToScores = (text) =>
        Object.fromEntries(
            [...String(text ?? '').matchAll(/([^:;]+):\s*([\d.,]+)/g)].map(([, name, score]) => [
                name.trim(),
                toNumber(score)
            ])
        );
    const DETAIL_COLUMNS = [
        ['Korty', ({ details }) => details?.mouthfeel ?? ''],
        ['Összhatás', ({ details }) => details?.overall ?? ''],
        ['Saját szempontok', ({ details }) => scoresToText(details?.aspects)],
        ['Ízprofil', ({ details }) => scoresToText(details?.profile)],
        ['Ízjegyek', ({ details }) => (details?.aromas || []).join(', ')],
        ['Hasonló típus', ({ details }) => details?.like || '']
    ];

    // Excel export: munkalap → [fejléc, érték] oszlopok
    const scoreColumns = (percentageField) => [
        ['Külalak', (item) => item.look || 0],
        ['Illat', (item) => item.smell || 0],
        ['Íz', (item) => item.taste || 0],
        ['Alkohol %', (item) => item[percentageField] || 0],
        ['Összpontszám', (item) => item.totalScore || 0],
        ['Átlag', (item) => item.avg || 0],
        ['Jegyzet', (item) => item.notes || ''],
        ...DETAIL_COLUMNS
    ];
    const EXPORT_COLUMNS = {
        beer: [
            ['Dátum', (beer) => formatDate(beer.date, '')],
            ['Sör neve', (beer) => beer.beerName || ''],
            ['Főzési hely', (beer) => beer.location || ''],
            ['Típus', (beer) => beer.type || ''],
            ...scoreColumns('beerPercentage')
        ],
        drink: [
            ['Dátum', (drink) => formatDate(drink.date, '')],
            ['Ital neve', (drink) => drink.drinkName || ''],
            ['Kategória', (drink) => drink.category || ''],
            ['Fajta', (drink) => drink.styleName || ''],
            ['Típus', (drink) => drink.type || ''],
            ['Hely', (drink) => drink.location || ''],
            ...scoreColumns('drinkPercentage')
        ]
    };

    const hasNothingToExport = () => currentUserBeers.length === 0 && currentUserDrinks.length === 0;

    // rows: { munkalap neve: sorok tömbje }
    function writeWorkbook(sheets, fileName) {
        const workbook = XLSX.utils.book_new();
        Object.entries(sheets).forEach(([sheetName, rows]) => {
            XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
        });
        XLSX.writeFile(workbook, fileName);
    }

    // A tételek a teljes előzményeikkel. A listákban csak a változatok száma van meg, ezért le kell tölteni őket.
    async function loadItemsWithHistory() {
        const items = [currentUserBeers, currentUserDrinks];
        const isEdited = ({ history }) => history?.changes > 0;
        const { beers, drinks } = items.flat().some(isEdited)
            ? await api('GET_ALL_HISTORY')
            : { beers: [], drinks: [] };
        return items.map((list, i) =>
            list.map((item, index) => ({ ...item, history: [beers, drinks][i][index] || undefined }))
        );
    }

    // Hamis, ha az előzmények nem kerülhettek bele (pl. nincs internet)
    async function exportAsJson(fileName) {
        const items = await loadItemsWithHistory().catch((error) => {
            console.warn('Az előzmények nem tölthetők le:', error);
            return null;
        });
        const [beers, drinks] = items || [currentUserBeers, currentUserDrinks];
        const data = {
            version: '1.0',
            timestamp: new Date().toISOString(),
            user: getUserData()?.name || 'Ismeretlen',
            beers,
            drinks
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return Boolean(items);
    }

    function exportAsExcel(fileName) {
        const toRows = (kind, items) => [
            EXPORT_COLUMNS[kind].map(([header]) => header),
            ...items.map((item) => EXPORT_COLUMNS[kind].map(([, getValue]) => getValue(item)))
        ];
        writeWorkbook(
            {
                ...(currentUserBeers.length && { Sörök: toRows('beer', currentUserBeers) }),
                ...(currentUserDrinks.length && { Italok: toRows('drink', currentUserDrinks) })
            },
            fileName
        );
    }

    window.openExportModal = function () {
        if (hasNothingToExport()) return showError('Nincs mit exportálni! Előbb tölts fel adatokat.');
        openModal('exportModal');
    };
    window.closeExportModal = () => closeModal('exportModal');
    closeOnBackdropClick('exportModal', closeExportModal);

    window.confirmExport = function (format) {
        closeExportModal();
        const fileName = `sor_tabla_backup_${new Date().toISOString().slice(0, 10)}.${format}`;
        // Rövid késleltetés, hogy látszódjon az ablak bezáródása
        setTimeout(async () => {
            if (format === 'json') {
                if (await exportAsJson(fileName)) showSuccess('JSON biztonsági mentés letöltve!');
                else showNotification('JSON mentés letöltve, de az előzmények most nem kerültek bele.');
            } else {
                exportAsExcel(fileName);
                showSuccess('Excel biztonsági mentés letöltve!');
            }
        }, 300);
    };

    // Excel import: API mező → elfogadott oszlopnevek (kis- és nagybetű nem számít)
    const COMMON_IMPORT_COLUMNS = {
        location: ['Hely', 'Főzési hely', 'Location', 'Hol'],
        type: ['Típus', 'Type', 'Jelleg'],
        look: ['Külalak', 'Look', 'Megjelenés'],
        smell: ['Illat', 'Smell'],
        taste: ['Íz', 'Taste'],
        notes: ['Jegyzet', 'Notes', 'Megjegyzés'],
        date: ['Dátum', 'Date', 'Időpont']
    };
    const ABV_COLUMNS = ['Alkohol %', 'Alkohol', 'ABV', 'Százalék'];
    const IMPORT_COLUMNS = {
        beer: {
            ...COMMON_IMPORT_COLUMNS,
            beerName: ['Sör neve', 'Beer Name', 'Név', 'Sör'],
            beerPercentage: ABV_COLUMNS
        },
        drink: {
            ...COMMON_IMPORT_COLUMNS,
            drinkName: ['Ital neve', 'Drink Name', 'Név', 'Ital'],
            category: ['Kategória', 'Category', 'Fajta'],
            drinkPercentage: ABV_COLUMNS
        }
    };
    const NUMERIC_IMPORT_FIELDS = ['look', 'smell', 'taste', 'beerPercentage', 'drinkPercentage'];

    function mapImportedRow(row, kind) {
        const cells = Object.fromEntries(
            Object.entries(row).map(([header, value]) => [header.toLowerCase().trim(), value])
        );
        const item = Object.fromEntries(
            Object.entries(IMPORT_COLUMNS[kind]).map(([field, headers]) => {
                const header = headers.find((name) => cells[name.toLowerCase()] !== undefined);
                const value = header ? cells[header.toLowerCase()] : '';
                return [field, value || (NUMERIC_IMPORT_FIELDS.includes(field) ? 0 : value)];
            })
        );
        const style = kind === 'drink' && cells.fajta !== item.category ? cells.fajta : '';
        item.details = {
            style,
            like: cells['hasonló típus'],
            mouthfeel: cells.korty,
            overall: cells['összhatás'],
            aspects: textToScores(cells['saját szempontok']),
            profile: textToScores(cells['ízprofil']),
            aromas: String(cells['ízjegyek'] ?? '').split(',')
        };
        return item;
    }

    async function readExcelFile(file) {
        const { SheetNames, Sheets } = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const rowsOf = (sheetName) => (sheetName ? XLSX.utils.sheet_to_json(Sheets[sheetName]) : []);
        const beerSheet = SheetNames.find((name) => /sör|beer/i.test(name));
        const drinkSheet = SheetNames.find((name) => /ital|drink/i.test(name));

        let beerRows = rowsOf(beerSheet);
        let drinkRows = rowsOf(drinkSheet);
        if (!beerSheet && !drinkSheet) {
            // Nincs felismerhető nevű munkalap: az elsőn az oszlopnevek döntenek
            const hasColumn = (row, word) => Object.keys(row).some((header) => header.toLowerCase().includes(word));
            const rows = rowsOf(SheetNames[0]);
            beerRows = rows.filter((row) => hasColumn(row, 'sör'));
            drinkRows = rows.filter((row) => !hasColumn(row, 'sör') && hasColumn(row, 'ital'));
        }
        if (beerRows.length === 0 && drinkRows.length === 0) throw new Error(UNRECOGNIZED_EXCEL);
        return {
            beers: beerRows.map((row) => mapImportedRow(row, 'beer')),
            drinks: drinkRows.map((row) => mapImportedRow(row, 'drink'))
        };
    }

    async function readJsonFile(file) {
        const { beers, drinks } = JSON.parse(await file.text());
        if (!beers && !drinks) throw new Error('Hibás JSON formátum!');
        return { beers: beers || [], drinks: drinks || [] };
    }

    window.handleImportFile = async function (input) {
        const file = input.files[0];
        if (!file) return;
        const isExcel = /\.xlsx?$/i.test(file.name);
        try {
            if (!isExcel && !/\.json$/i.test(file.name)) {
                showError('Nem támogatott fájlformátum! Csak .json vagy .xlsx.');
                return;
            }
            const { beers, drinks } = await (isExcel ? readExcelFile(file) : readJsonFile(file));
            const source = isExcel ? 'az Excelben' : 'a JSON-ben';
            const question = `Találtam ${beers.length} sört és ${drinks.length} italt ${source}.\nSzeretnéd importálni őket?`;
            if (confirm(question)) await importUserData(beers, drinks);
        } catch (error) {
            console.error('Hiba az importáláskor:', error);
            showError(`Hiba ${isExcel ? 'az Excel feldolgozásakor' : 'a JSON beolvasásakor'}: ${error.message}`);
        } finally {
            input.value = ''; // ugyanaz a fájl újra kiválasztható legyen
        }
    };

    async function importUserData(beers, drinks) {
        const button = document.querySelector('button[onclick*="importFileInput"]');
        const originalHtml = button.innerHTML;
        button.textContent = 'Feltöltés...';
        button.disabled = true;
        try {
            const result = await api('IMPORT_USER_DATA', { beers, drinks });
            showSuccess(result.message);
            await loadUserData();
            await loadUserDrinks();
        } catch (error) {
            handleApiError(error, 'Nem sikerült az importálás.');
        } finally {
            button.innerHTML = originalHtml;
            button.disabled = false;
        }
    }

    window.openTutorialModal = () => openModal('tutorialModal');
    window.closeTutorialModal = () => closeModal('tutorialModal');
    closeOnBackdropClick('tutorialModal', closeTutorialModal);

    window.downloadExcelTemplate = function () {
        const scores = ['Külalak', 'Illat', 'Íz', 'Alkohol %', 'Dátum', 'Jegyzet'];
        const beerNote = 'Ez csak egy példa sor, törölheted.';
        writeWorkbook(
            {
                Sörök: [
                    ['Sör neve', 'Típus', 'Hely', ...scores],
                    ['Minta Sör', 'IPA', 'Kocsma', 8, 7, 9, 6.5, '2024.01.01', beerNote]
                ],
                Italok: [
                    ['Ital neve', 'Kategória', 'Típus', 'Hely', ...scores],
                    ['Minta Whisky', 'Whisky', 'Rövid', 'Otthon', 9, 8, 10, 40, '2024.01.01', 'Példa adat.']
                ]
            },
            'Sor_Tabla_Sablon.xlsx'
        );
        showSuccess('Sablon letöltve! Töltsd ki és importáld vissza.');
        closeTutorialModal();
    };

    // ============================================================
    // PWA TELEPÍTÉS
    // ============================================================

    const installContainer = $('pwaInstallContainer');
    let deferredInstallPrompt = null;

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault(); // saját gombot mutatunk a beállításokban
        deferredInstallPrompt = e;
        installContainer.style.display = 'flex';
    });
    $('installPwaSettingsBtn').addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        const prompt = deferredInstallPrompt;
        deferredInstallPrompt = null; // csak egyszer használható
        prompt.prompt();
        const { outcome } = await prompt.userChoice;
        if (outcome === 'accepted') installContainer.style.display = 'none';
    });
    window.addEventListener('appinstalled', () => {
        installContainer.style.display = 'none';
        showSuccess('Az alkalmazás sikeresen telepítve!');
    });

    // ============================================================
    // ADMIN: HIBAJEGYEK ÉS MODERÁCIÓ
    // ============================================================

    const STATUS_COLORS = { Új: '#e0492f', Folyamatban: '#ffb81c', Megoldva: '#6aa329' };

    let allTickets = [];
    let ticketFilter = 'all';

    async function loadAdminTickets() {
        const grid = $('ticketsGrid');
        grid.innerHTML = '<div class="recap-spinner"></div>';
        try {
            allTickets = await api('GET_SUPPORT_TICKETS');
            renderTickets();
        } catch (error) {
            console.error('Hiba a jegyek betöltésekor:', error);
            grid.innerHTML = '<p class="no-results">Hiba történt a jegyek betöltésekor.</p>';
        }
    }
    window.loadAdminTickets = loadAdminTickets;

    window.filterTickets = function (status) {
        ticketFilter = status;
        document.querySelectorAll('.filter-chip').forEach((chip) => {
            chip.classList.toggle('active', chip.dataset.status === status);
        });
        renderTickets();
    };

    function renderTickets() {
        $('ticketsGrid').innerHTML =
            allTickets
                .filter((ticket) => ticketFilter === 'all' || ticket.status === ticketFilter)
                .map(ticketHtml)
                .join('') || '<p class="no-results">Nincs megjeleníthető hibajegy.</p>';
    }

    function ticketHtml(ticket) {
        const email = escapeHtml(ticket.email);
        const replySubject = encodeURIComponent(`Válasz: ${ticket.subject}`);
        return `
            <article class="ticket-card">
                <div class="ticket-header">
                    <span>#${ticket.originalIndex}</span>
                    <span>${escapeHtml(ticket.date)}</span>
                    <span class="status" style="--c: ${STATUS_COLORS[ticket.status] || '#6f82ff'}">${escapeHtml(ticket.status)}</span>
                </div>
                <h3>${escapeHtml(ticket.subject)}</h3>
                <p><strong>${escapeHtml(ticket.name)}</strong> <a href="mailto:${email}">${email}</a></p>
                <p>${escapeHtml(ticket.message).replace(/\n/g, '<br>')}</p>
                <div class="ticket-actions">
                    <select class="fld ticket-status-select" aria-label="Státusz módosítása" onchange="updateTicketStatus(${ticket.originalIndex}, this.value)">
                        <option value="" disabled selected>Státusz módosítása</option>
                        <option value="Új">Vissza: Új</option>
                        <option value="Folyamatban">Folyamatban</option>
                        <option value="Megoldva">Megoldva</option>
                    </select>
                    <a href="mailto:${email}?subject=${replySubject}" class="btn g sm">${SorUi.icon('mail')}Válasz</a>
                </div>
            </article>`;
    }

    window.updateTicketStatus = async function (originalIndex, newStatus) {
        try {
            await api('UPDATE_TICKET_STATUS', { originalIndex, newStatus });
            showSuccess(`Státusz frissítve: ${newStatus}`);
            const ticket = allTickets.find((item) => item.originalIndex === originalIndex);
            if (ticket) ticket.status = newStatus;
        } catch (error) {
            console.error('Hiba a jegy mentésekor:', error);
            showError(error.message || 'Hiba a mentéskor.');
        }
        renderTickets();
    };

    // --- Bejelentett tartalmak ---
    async function loadModerationTasks() {
        const list = $('moderationList');
        list.innerHTML = '<div class="recap-spinner"></div>';
        try {
            const reports = await api('GET_MODERATION_TASKS');
            list.innerHTML = reports.map(reportHtml).join('') || '<p class="no-results">Nincs nyitott jelentés.</p>';
        } catch (error) {
            console.error('Hiba a jelentések betöltésekor:', error);
            list.innerHTML = '<p class="error">Hiba a betöltéskor.</p>';
        }
    }
    window.loadModerationTasks = loadModerationTasks;

    const reportHtml = (report) => `
        <article class="ticket-card" id="report-card-${report.index}">
            <div class="ticket-header">
                <span>${escapeHtml(report.date)}</span>
                <span class="status" style="--c: #e0492f">${escapeHtml(report.type)}</span>
            </div>
            <h3>${escapeHtml(report.reportedUser)}</h3>
            <p>${escapeHtml(report.content)}</p>
            <p>Ok: <strong>${escapeHtml(report.reason)}</strong></p>
            <div class="ticket-actions">
                <button type="button" class="btn g sm" onclick="dismissReport(${report.index})">Elvetés</button>
                ${report.type === 'Megosztás' ? `<button type="button" class="btn g sm" onclick="removeShare(${report.index})">Levétel a közösségből</button>` : ''}
                <button type="button" class="btn danger sm" onclick="warnUser(${toJsArg(report.reportedUser)}, ${report.index})">Figyelmeztetés</button>
            </div>
        </article>`;

    // Jelentés lezárása: a kártya elhalványul, siker esetén eltűnik
    async function resolveReport(reportIndex, action, payload) {
        const card = $(`report-card-${reportIndex}`);
        if (card) card.style.opacity = '0.3';
        try {
            const result = await api(action, payload);
            card?.remove();
            if ($('moderationList').children.length === 0) {
                $('moderationList').innerHTML = '<p class="no-results">Nincs több jelentés.</p>';
            }
            return result;
        } catch (error) {
            if (card) card.style.opacity = '1';
            console.error('Hiba a jelentés lezárásakor:', error);
            showError(error.message || 'Hiba történt.');
            return null;
        }
    }

    window.dismissReport = async function (reportIndex) {
        if (!confirm('Biztosan elveted a jelentést?')) return;
        const result = await resolveReport(reportIndex, 'UPDATE_TICKET_STATUS', {
            originalIndex: reportIndex,
            newStatus: 'Lezárva (Elvetve)'
        });
        if (result) showSuccess('Jelentés elvetve.');
    };

    window.removeShare = async function (reportIndex) {
        if (!confirm('Biztosan leveszed ezt a megosztást? A felhasználó értesítést kap róla.')) return;
        const result = await resolveReport(reportIndex, 'REMOVE_SHARE', { reportIndex });
        if (result) showSuccess('A megosztás lekerült a közösségből.');
    };

    window.warnUser = async function (targetEmail, reportIndex) {
        if (!confirm(`Biztosan figyelmeztetést adsz neki: ${targetEmail}?`)) return;
        const result = await resolveReport(reportIndex, 'WARN_USER', { targetEmail, reportIndex });
        if (result) alert(result.message);
    };

    // --- Rejtett admin belépés: 5 gyors kattintás a nyitóoldal korsójára ---
    const closeAdminModal = () => closeModal('adminModal');
    let secretClicks = 0;
    let secretClickTimer;

    $('secretAdminTrigger').addEventListener('click', (e) => {
        if (!isCursorActive()) createBeerBubbles(e.clientX, e.clientY); // aktív kurzornál már a globális figyelő buborékol
        clearTimeout(secretClickTimer);
        if (++secretClicks >= 5) {
            secretClicks = 0;
            openModal('adminModal');
            return;
        }
        secretClickTimer = setTimeout(() => (secretClicks = 0), 1000);
    });
    $('modalClose').addEventListener('click', closeAdminModal);
    closeOnBackdropClick('adminModal', closeAdminModal);

    // ============================================================
    // KÖZÖSSÉG (community.js)
    // ============================================================

    const community = SorCommunity.init({
        api,
        getUserData,
        patchUserData,
        handleApiError,
        requireOnline,
        showSuccess,
        showBusy,
        openModal,
        closeModal,
        closeMenu: closeFabMenu,
        openPage(paneId) {
            openTab(userView, paneId);
            window.scrollTo(0, 0);
        },
        openReport: openReportModal,
        openSupport: openSupportModal,
        openTerms: () => openDocumentModal('aszf.html', 'Általános Szerződési Feltételek'),
        rateSameDrink,
        getShownBadge,
        getItems: (kind) => COLLECTIONS[kind].getItems(),
        redrawLists: () =>
            Object.keys(COLLECTIONS)
                .filter((kind) => COLLECTIONS[kind].getItems().length)
                .forEach(renderSortedCollection),
        achievementName: (id) => ACHIEVEMENTS.find((achievement) => achievement.id === id)?.title,
        logOut
    });

    // ============================================================
    // INDÍTÁS: ESEMÉNYKEZELŐK EGYSZERI BEKÖTÉSE
    // ============================================================

    Object.entries({
        adminForm: handleAdminLogin,
        loginForm: handleGuestLogin,
        verify2FALoginForm: handle2FALogin,
        registerForm: handleGuestRegister,
        forgotPasswordForm: handleForgotPassword,
        changePasswordForm: handleChangePassword,
        submitIdeaForm: handleIdeaSubmit
    }).forEach(([formId, handler]) => $(formId).addEventListener('submit', handler));

    // A belépés azonnal megszűnik, a felület az átúszás közepén vált
    function logOut() {
        localStorage.removeItem('userToken');
        localStorage.removeItem('userData');
        SorUi.wipe(switchToGuestView);
    }
    $('logoutBtn').addEventListener('click', logOut);
    $('userLogoutBtn').addEventListener('click', logOut);
    $('refreshBtn').addEventListener('click', loadAdminData);
    $('deleteUserBtn').addEventListener('click', openDeleteAccountModal);
    $('statsScopeFilter').addEventListener('change', updateMyStatistics);

    initTabs(userView);
    initTabs(adminView);
    Object.keys(COLLECTIONS).forEach((kind) => {
        initAddForm(kind);
        initEditForm(kind);
        initTableSorting(kind);
        initUserSearch(kind);
    });
    initUserRecap();
    initAdminRecap();
    initAdminSearch();
    initAdminStatTabs();
    SorUi.initTilt(document.body, '.brew');
    ['Beer', 'Drink'].forEach((kind) => closeOnBackdropClick(`view${kind}Modal`, window[`closeView${kind}Modal`]));
    closeOnBackdropClick('shareModal', () => closeModal('shareModal'));

    renderHotkeys();
    localStorage.removeItem('userTheme'); // a régi színválasztó mentése már nem kell
});
