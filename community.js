/* ============================================================
   SÖRAPP – közösség (window.SorCommunity)
   Megosztott tesztek, barátok, értesítések, a megosztás ablaka
   és a felhasználónév. A képkártyákat a share.js rajzolja,
   a szerverhívást, az üzeneteket és a lapváltást a js.js adja.
   ============================================================ */
window.SorCommunity = (() => {
    'use strict';

    const { glass, icon, formatScore, plainText, tintOf, LOOKS } = SorUi;
    const { shows, partsOf, typeName, totalOf, lookOf, isDeep, inkOn } = SorShare;

    const $ = (id) => document.getElementById(id);
    const all = (selector, root = document) => [...root.querySelectorAll(selector)];
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const press = (buttons, isOn) => buttons.forEach((el) => el.setAttribute('aria-pressed', isOn(el)));
    const sum = (list, valueOf) => list.reduce((total, entry) => total + valueOf(entry), 0);
    const hoursSince = (date) => Math.max(0, Date.now() - new Date(date)) / 3_600_000;

    const FEED_PANE = 'user-community-content';
    const ACCOUNT_PANE = 'user-account-content';
    const PAGE = 24; // ennyi kártya rajzolódik ki egyszerre
    const FRESH_MS = 60_000; // ennyi ideig nem kérjük le újra a megosztásokat

    let app; // a js.js-től kapott függvények

    // ============================================================
    // ÁLLAPOT
    // ============================================================

    const NO_FILTERS = { find: '', kind: '', order: 'mix', scope: '', person: null };
    const filters = { ...NO_FILTERS, isFolded: false };
    const friends = new Map(); // azonosító → { id, name, badge, state }; state: friend, sent (én jelöltem), asked (ő jelölt)
    let posts = [];
    let shares = {}; // a saját megosztásaim: teszt azonosítója → { id, shown }
    let notices = [];
    let noticeKind = '';
    let loadedAt = 0;
    let limit = PAGE;
    let newId = ''; // az imént kitett megosztás kiemelve jelenik meg
    let opening = null; // ezekkel a szűrőkkel nyílik meg legközelebb a Közösség oldal
    let isLoading = false;

    const myName = () => app.getUserData()?.username || '';
    const isOpen = (paneId) => $(paneId).classList.contains('active');
    const friendState = ({ id }) => friends.get(id)?.state || '';
    const isFriend = (person) => friendState(person) === 'friend';
    const nameOf = ({ beerName, drinkName }) => beerName || drinkName || 'Névtelen';

    // Hiba kiírása; akinek még nincs felhasználóneve, az a névválasztót kapja
    function reportError(error, fallback) {
        if (error.details?.needsUsername) return askName();
        return app.handleApiError(error, fallback);
    }

    // Szerverhívás gombnyomásra: közben a gomb nem nyomható. Hibánál undefined az eredmény.
    async function request(button, action, payload, fallback) {
        if (!app.requireOnline()) return undefined;
        if (button) button.disabled = true;
        try {
            return await app.api(action, payload);
        } catch (error) {
            reportError(error, fallback);
            return undefined;
        } finally {
            if (button) button.disabled = false;
        }
    }

    function ageText(date) {
        const hours = hoursSince(date);
        if (hours < 0.03) return 'most';
        if (hours < 0.98) return `${Math.max(2, Math.round(hours * 60))} perce`;
        if (hours < 24) return `${Math.round(hours)} órája`;
        if (hours < 48) return 'tegnap';
        return hours < 24 * 31 ? `${Math.floor(hours / 24)} napja` : new Date(date).toLocaleDateString('hu-HU');
    }

    // ============================================================
    // EGY MEGOSZTOTT TESZT
    // ============================================================

    const mug = (entry) => {
        const look = lookOf(entry);
        const top = SorShare.NUMBER_TOP[LOOKS[look].form] * 100;
        return `<span class="cupw" style="--t: ${top}%">${glass(totalOf(entry), look)}<b>${formatScore(totalOf(entry))}</b></span>`;
    };
    const scoreLines = (scores) =>
        `<dl class="lines">${scores.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${formatScore(value)}</dd><i style="--w: ${Math.min(10, Number(value) || 0) * 10}%"></i></div>`).join('')}</dl>`;
    const levelDots = (levels) =>
        `<div class="dots">${levels.map(([taste, level]) => `<div><span>${escapeHtml(taste)}</span>${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= level ? 'on' : ''}"></i>`).join('')}</div>`).join('')}</div>`;

    // Az ember jele: a neve kezdőbetűje a legutóbb megosztott itala színében
    function face({ id, name }, look = '') {
        const post = look ? null : posts.find(({ by }) => by.id === id);
        const color = look || post ? tintOf(look || lookOf(post)) : '';
        const style = color ? `--c: ${color}; --on: ${inkOn(color)}` : '--c: var(--acc); --on: var(--onacc)';
        return `<span class="face" style="${style}">${escapeHtml([...name][0]?.toUpperCase())}</span>`;
    }

    const CHEERS = `<svg viewBox="0 0 34 30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(-12 9 18)"><path d="M3 8h11l-1.5 18h-8zM3.5 13h10"/></g><g transform="rotate(12 25 18)"><path d="M20 8h11l-1.5 18h-8zM20.5 13h10"/></g><path d="M17 1v4M12 2.500l1.500 3M22 2.500l-1.500 3" stroke-linecap="round"/></svg>`;
    const FRIEND_BUTTON = {
        '': ['mate', 'Jelölöm', 'Barátnak jelölöm'],
        sent: ['check', 'Elküldve', 'Jelölés elküldve, koppints a visszavonáshoz'],
        asked: ['mate', 'Elfogadom', 'Elfogadom a jelölését'],
        friend: ['check', 'Barátom', 'Barátok vagytok, koppints a törléshez']
    };
    function friendButton(person, { isShort = true } = {}) {
        const state = friendState(person);
        const [iconName, label, title] = FRIEND_BUTTON[state];
        return `<button type="button" class="add" data-com="friend" data-value="${person.id}" data-state="${state}" aria-label="${title}: @${escapeHtml(person.name)}" title="${title}">${icon(iconName)}<span class="${isShort ? 'hide-sm' : ''}">${label}</span></button>`;
    }

    const isFolded = (post) => post.isFolded ?? filters.isFolded;

    // isPreview: a megosztás ablakában, gombok nélkül
    function byHtml(post, isPreview) {
        const { by, isMine } = post;
        const meta = [by.badge, ageText(post.date), isMine && !isPreview && `${post.cheers} koccintás`].filter(Boolean);
        const mainButton = isMine
            ? `<button type="button" class="icb" data-com="unshare" aria-label="Törlés a közösségből" title="Törlés a közösségből">${icon('trash')}</button>`
            : isFriend(by)
              ? ''
              : friendButton(by);
        const buttons = `${mainButton}<button type="button" class="icb toggle" data-com="fold" aria-expanded="${!isFolded(post)}" aria-label="Összecsukás vagy kinyitás">${icon('up')}</button>`;
        return `
            <header class="by">
                ${face(by, isPreview ? lookOf(post) : '')}
                <div><button type="button" class="nick" data-com="person" data-value="${by.id}">@${escapeHtml(by.name)}</button>${isFriend(by) ? '<span class="mate">Barát</span>' : ''}${escapeHtml(meta.join(', '))}</div>
                ${isPreview ? '' : buttons}
            </header>`;
    }

    function sectionsHtml(post) {
        const { base, aspects } = SorRating.scoreOf(post.item);
        const title = (label, score) => `<h4>${escapeHtml(label)} <span>${formatScore(score)}</span></h4>`;
        const left = shows(post, 'base') ? title('Közös alap', base) + scoreLines(SorShare.baseScores(post)) : '';
        const own = shows(post, 'aspects')
            ? title(typeName(post), aspects) + scoreLines(SorShare.aspectScores(post))
            : '';
        const aromas = shows(post, 'aromas')
            ? `<h4 class="${own ? 'more' : ''}">Ízjegyek</h4><div class="tags">${post.item.details.aromas.map((aroma) => `<span>${escapeHtml(aroma)}</span>`).join('')}</div>`
            : '';
        const sections = [left, own + aromas].filter(Boolean);
        const profile = shows(post, 'profile')
            ? `<section class="wide"><h4>Ízprofil</h4>${levelDots(SorShare.profileLevels(post))}</section>`
            : '';
        if (!sections.length && !profile) return '';
        return `<div class="sums">${sections.map((html) => `<section class="${sections.length === 1 ? 'wide' : ''}">${html}</section>`).join('')}${profile}</div>`;
    }

    function postHtml(post, { isPreview = false } = {}) {
        const { kind, item, cheers, isMine } = post;
        const color = tintOf(lookOf(post));
        const barColor = isDeep(color) ? `color-mix(in srgb, ${color} 68%, #ffd9a8)` : color;
        const facts = [
            shows(post, 'abv') && SorShare.abvText(post),
            shows(post, 'place') && SorShare.placeText(post),
            shows(post, 'date') && `Kóstolva: ${SorShare.dateText(post)}`
        ].filter(Boolean);
        const hidden = partsOf(post).filter(({ part }) => !shows(post, part));
        const actions = isMine
            ? `<span class="cheers still" aria-label="${cheers} koccintás">${CHEERS}<span>${cheers}</span></span>
               <button type="button" class="too" data-com="edit">Mi látszódjon?</button>`
            : `<button type="button" class="cheers" data-com="cheer" aria-pressed="${post.isCheered}" aria-label="Koccintás, eddig ${cheers}">${CHEERS}<span>${cheers}</span></button>
               <button type="button" class="too" data-com="rate">Én is ittam</button>
               <button type="button" class="icb" data-com="report" aria-label="Jelentés" title="Jelentés">${icon('flag')}</button>`;
        const classes = ['post', kind, post.id === newId && 'new', !isPreview && isFolded(post) && 'folded'];
        return `
            <article class="${classes.filter(Boolean).join(' ')}" style="--c: ${color}; --on: ${inkOn(color)}; --b: ${barColor}" ${isPreview ? 'inert' : `data-post="${escapeHtml(post.id)}"`}>
                ${byHtml(post, isPreview)}
                <div class="pour">
                    <p>${escapeHtml(typeName(post))}</p>
                    <h3>${escapeHtml(post.name)}</h3>
                    ${facts.length ? `<p class="facts-line">${facts.map(escapeHtml).join('<br>')}</p>` : ''}
                    <strong class="slim">${formatScore(totalOf(post))}</strong>${mug(post)}
                </div>
                <div class="rest"><div>
                    ${shows(post, 'notes') ? `<p class="say">„${escapeHtml(String(item.notes).trim())}”</p>` : ''}
                    ${sectionsHtml(post)}
                    ${isMine && hidden.length && !isPreview ? `<p class="mine-note">Elrejtve: ${hidden.map(({ label }) => label.toLowerCase()).join(', ')}</p>` : ''}
                    ${isPreview ? '' : `<div class="acts">${actions}</div>`}
                </div></div>
            </article>`;
    }

    // ============================================================
    // A KÖZÖSSÉG OLDAL
    // ============================================================

    const feedEl = $('communityFeed');
    const FILTER_FIELDS = { find: 'communityFind', kind: 'communityKind', order: 'communityOrder' };

    async function loadFeed() {
        Object.assign(filters, { person: null }, opening);
        opening = null;
        limit = PAGE;
        if (Date.now() - loadedAt < FRESH_MS) {
            posts.forEach((post) => (post.random = Math.random()));
            drawCommunity();
            return;
        }
        isLoading = true;
        feedEl.innerHTML = '<div class="recap-spinner"></div>';
        $('communityPerson').innerHTML = '';
        $('communityMore').hidden = true;
        const isLoaded = await fetchCommunity();
        isLoading = false;
        if (isLoaded || posts.length) drawCommunity();
        else feedEl.innerHTML = '<p class="error">Nem sikerült betölteni. Koppints újra a Közösség menüpontra.</p>';
    }

    // A megosztások, a barátok és az olvasatlan értesítések száma egy kérésben jön
    async function fetchCommunity() {
        const account = app.getUserData()?.email;
        try {
            const result = await app.api('GET_COMMUNITY');
            if (app.getUserData()?.email !== account) return false; // közben kijelentkezett
            posts = result.posts.map((post) => ({ ...post, name: nameOf(post.item), random: Math.random() }));
            friends.clear();
            result.friends.forEach((person) => friends.set(person.id, person));
            setUnread(result.unread);
            loadedAt = Date.now();
            return true;
        } catch (error) {
            if (account && app.getUserData()) reportError(error, 'Nem sikerült betölteni a közösséget.');
            return false;
        }
    }

    // --- Keresés és sorrend ---
    const textOf = (post) =>
        plainText(
            [
                post.name,
                typeName(post),
                SorTypes.groupOf(post.kind, post.item),
                `@${post.by.name}`,
                shows(post, 'place') && post.item.location,
                shows(post, 'notes') && post.item.notes,
                ...(shows(post, 'aromas') ? post.item.details.aromas : [])
            ]
                .filter(Boolean)
                .join(' ')
        );

    // Friss és vegyes: a mai megosztások elöl, a legfrissebbel kezdve, utána a többi véletlenül.
    // A barát megosztása mindkét részben előrébb kerül, a saját mai megosztásom pedig a legelejére.
    const FRESH_HOURS = 24;
    const FRIEND_HOURS = 6;
    function mixKey({ date, by, isMine, random }) {
        const age = hoursSince(date);
        if (age >= FRESH_HOURS) return random * (isFriend(by) ? 0.4 : 1);
        return age - (isMine ? FRESH_HOURS : isFriend(by) ? FRIEND_HOURS : 0) - 1000;
    }
    const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    const ORDERS = {
        mix: (a, b) => mixKey(a) - mixKey(b),
        new: byDate,
        score: (a, b) => totalOf(b) - totalOf(a) || byDate(a, b),
        cheers: (a, b) => b.cheers - a.cheers || byDate(a, b)
    };
    function isInScope({ by, isMine }) {
        if (filters.person) return by.id === filters.person.id;
        if (filters.scope === 'mine') return isMine;
        return filters.scope !== 'friends' || isFriend(by);
    }
    function matchingPosts() {
        const words = plainText(filters.find).split(/\s+/).filter(Boolean);
        const order = filters.scope === 'mine' && filters.order === 'mix' ? 'new' : filters.order;
        return posts
            .filter((post) => isInScope(post) && (!filters.kind || post.kind === filters.kind))
            .filter((post) => words.every((word) => textOf(post).includes(word)))
            .sort(ORDERS[order]);
    }

    // --- Kirajzolás ---
    function drawCommunity() {
        drawFigures();
        drawPerson();
        drawFeed();
        drawFriends();
    }

    function drawFigures() {
        const own = posts.filter(({ isMine }) => isMine);
        const mates = [...friends.values()].filter(isFriend);
        $('communityFigures').innerHTML = [
            [own.length, 'megosztásom'],
            [mates.length, 'barátom'],
            [sum(own, ({ cheers }) => cheers), 'koccintást kaptam']
        ]
            .map(([value, label]) => `<div><b>${value}</b>${label}</div>`)
            .join('');
    }

    function drawPerson() {
        const { person } = filters;
        const host = $('communityPerson');
        host.innerHTML = '';
        if (!person) return;
        const own = posts.filter(({ by }) => by.id === person.id);
        const average = own.length ? formatScore(sum(own, totalOf) / own.length) : '–';
        host.innerHTML = `
            <section class="who" style="--c: ${own.length ? tintOf(lookOf(own[0])) : 'var(--acc)'}">
                <button type="button" class="icb" data-com="everyone" aria-label="Vissza mindenkihez" title="Vissza mindenkihez">${icon('left')}</button>
                ${face(person)}
                <div><h2>@${escapeHtml(person.name)}</h2>${person.badge ? `<span class="user-badge-display tiny">${escapeHtml(person.badge)}</span>` : ''}</div>
                ${friendButton(person, { isShort: false })}
                <div class="fig"><div><b>${own.length}</b>teszt</div><div><b>${average}</b>átlag</div><div><b>${sum(own, ({ cheers }) => cheers)}</b>koccintás</div></div>
            </section>`;
    }

    // A lista fölötti magyarázó sor. [szöveg, elhagyható-e telefonon]
    function infoText(count) {
        if (filters.find || filters.kind) return [count ? `${count} megosztott teszt` : '', false];
        if (filters.person || !count) return ['', false];
        if (filters.scope === 'mine') {
            return ['Ezeket látják rólad a többiek. A kukával egyből törölheted őket innen.', false];
        }
        if (filters.scope === 'friends' || filters.order !== 'mix') return ['', false];
        return ['Elöl a mai megosztások, utána a többi véletlen sorrendben. A barátaid előrébb kerülnek.', true];
    }

    function emptyHtml() {
        const button = (action, label) =>
            `<p><button type="button" class="btn" data-com="${action}">${label}</button></p>`;
        const [title, text, extra = ''] =
            filters.find || filters.kind
                ? ['Üres a pohár', 'Erre még senki nem osztott meg tesztet.']
                : filters.person
                  ? ['Itt most nincs semmi', `@${filters.person.name} még nem osztott meg tesztet.`]
                  : filters.scope === 'mine'
                    ? [
                          'Még semmid nincs kint',
                          'Válassz egy tesztet, és te döntöd el, mi látszódjon belőle.',
                          button('share-feed', 'Megosztok egy tesztet')
                      ]
                    : filters.scope === 'friends'
                      ? [
                            'Itt még csend van',
                            'Ha a barátaid megosztanak valamit, itt találod. Barátot a Fiókom oldalon vagy egy megosztás kártyáján jelölhetsz.',
                            button('manage-friends', 'Barátot jelölök')
                        ]
                      : [
                            'Te lehetsz az első',
                            'Még senki nem osztott meg tesztet. Mutasd meg az egyik kedvencedet!',
                            button('share-feed', 'Megosztok egy tesztet')
                        ];
        return `<div class="none">${glass(0, 'Lager')}<h3>${title}</h3><p>${escapeHtml(text)}</p>${extra}</div>`;
    }

    const feedColumns = () => (feedEl.clientWidth > 860 ? 2 : 1);
    let drawnColumns = 0;

    function drawFeed() {
        Object.entries(FILTER_FIELDS).forEach(([name, id]) => ($(id).value = filters[name]));
        if (isLoading) return;
        const list = matchingPosts();
        const [info, isHint] = infoText(list.length);
        $('communityInfo').textContent = info;
        $('communityInfo').classList.toggle('hint', isHint);
        const asked = [...friends.values()].filter(({ state }) => state === 'asked').length;
        $('communityFriends').hidden = filters.scope !== 'friends' || Boolean(filters.person);
        $('communityFriends').querySelector('span').textContent = asked
            ? `${asked} jelölés vár rád`
            : 'Barátok kezelése';
        $('communityFold').hidden = !list.length;
        $('communityFold').querySelector('span').textContent = filters.isFolded
            ? 'Mindet kinyitom'
            : 'Mindet összecsukom';
        $('communityFold').classList.toggle('turned', filters.isFolded);
        $('communityFindClear').hidden = !filters.find;
        $('communityMore').hidden = list.length <= limit;
        $('communityMore').textContent = `Továbbiak (${list.length - limit})`;
        press(all('[data-com="scope"]'), (button) => !filters.person && button.dataset.value === filters.scope);

        drawnColumns = feedColumns();
        feedEl.style.setProperty('--cols', list.length ? drawnColumns : 1);
        if (!list.length) {
            feedEl.innerHTML = emptyHtml();
            return;
        }

        // Mindig a rövidebb oszlopba kerül a következő, így nem marad nagy lyuk.
        // A magasság közben megmarad, hogy ne ugorjon el a lap.
        feedEl.style.minHeight = `${feedEl.offsetHeight}px`;
        feedEl.innerHTML = '<div></div>'.repeat(drawnColumns);
        const columns = [...feedEl.children];
        list.slice(0, limit).forEach((post) => {
            const shortest = columns.reduce((best, column) =>
                column.offsetHeight < best.offsetHeight - 40 ? column : best
            );
            shortest.insertAdjacentHTML('beforeend', postHtml(post));
        });
        feedEl.style.minHeight = '';
        newId = '';
    }

    // Szűrés után a lista tetejére, ha már lejjebb görgettek
    function toListTop() {
        const { top } = $(FEED_PANE).getBoundingClientRect();
        if (top < 0) {
            window.scrollTo({ top: window.scrollY + top - 20, behavior: SorUi.prefersCalm() ? 'auto' : 'smooth' });
        }
    }
    function setFilters(changes) {
        Object.assign(filters, changes);
        limit = PAGE;
        drawPerson();
        drawFeed();
        toListTop();
    }

    // Egy ember megosztásai; a saját nevemre a „Sajátjaim” nyílik meg
    function openPerson(person) {
        openFeed({ ...NO_FILTERS, ...(person.name === myName() ? { scope: 'mine' } : { person }) });
    }
    function openFeed(changes) {
        if (isOpen(FEED_PANE)) return setFilters(changes);
        opening = changes;
        return app.openPage(FEED_PANE);
    }
    const findPerson = (id) => friends.get(id) || [...posts, ...notices].find(({ by }) => by?.id === id)?.by;

    // --- Koccintás: a felület azonnal vált, a kérések sorban mennek ki ---
    function toggleCheer(post, button) {
        const show = () => {
            button.setAttribute('aria-pressed', post.isCheered);
            button.setAttribute('aria-label', `Koccintás, eddig ${post.cheers}`);
            button.querySelector('span').textContent = post.cheers;
        };
        const set = (isCheered) => {
            if (post.isCheered !== isCheered) post.cheers += isCheered ? 1 : -1;
            post.isCheered = isCheered;
            show();
        };
        if (!app.requireOnline()) return;
        const isCheered = !post.isCheered;
        set(isCheered);
        button.classList.toggle('clink', isCheered);
        if (isCheered) {
            const { left, top, width } = button.getBoundingClientRect();
            SorUi.burst({ x: left + width / 2, y: top, amount: 12, reach: 0.4 });
        }
        post.saving = (post.saving || Promise.resolve())
            .then(() => app.api('CHEER_SHARE', { id: post.id, isCheered }))
            .catch((error) => {
                set(!isCheered);
                reportError(error, 'Nem sikerült a koccintás.');
            });
    }

    // ============================================================
    // BARÁTOK
    // ============================================================

    const answerHtml = ({ id }) =>
        `<div class="answer"><button type="button" class="btn sm" data-com="accept" data-value="${id}">Elfogadom</button><button type="button" class="btn g sm" data-com="decline" data-value="${id}">Elutasítom</button></div>`;

    // A Fiókom oldal része: beérkezett jelölések, barátok, elküldött jelölések
    function drawFriends() {
        const inState = (wanted) =>
            [...friends.values()]
                .filter(({ state }) => state === wanted)
                .sort((a, b) => a.name.localeCompare(b.name, 'hu'));
        const row = (person, text, button) => `
            <div class="friend">
                ${face(person)}
                <div><button type="button" class="open" data-com="person" data-value="${person.id}">@${escapeHtml(person.name)}</button><p>${escapeHtml(text)}</p></div>
                ${button}
            </div>`;
        const removeButton = ({ id, name }, label) =>
            `<button type="button" class="icb" data-com="unfriend" data-value="${id}" aria-label="${label}: @${escapeHtml(name)}" title="${label}">${icon('x')}</button>`;
        $('friendList').innerHTML =
            [
                ...inState('asked').map((person) => row(person, 'barátnak jelölt', answerHtml(person))),
                ...inState('friend').map((person) =>
                    row(person, person.badge || 'barátod', removeButton(person, 'Barát törlése'))
                ),
                ...inState('sent').map((person) =>
                    row(person, 'még nem válaszolt', removeButton(person, 'Jelölés visszavonása'))
                )
            ].join('') ||
            '<p class="empty">Még nincs barátod. Jelölj valakit a neve alapján, vagy a közösségben a kártyáján.</p>';
    }

    async function loadFriends() {
        $('usernameField').value = myName();
        nameFields.account.reset();
        if (Date.now() - loadedAt < FRESH_MS) return drawFriends();
        $('friendList').innerHTML = '<div class="recap-spinner"></div>';
        await fetchCommunity();
        return drawFriends();
    }

    // Helyben frissít, hogy a lista ne ugorjon el az olvasó alól
    function setFriend(person, state) {
        if (state) friends.set(person.id, { ...person, state });
        else friends.delete(person.id);
        notices
            .filter(({ type, by }) => type === 'ask' && by.id === person.id)
            .forEach((notice) => (notice.state = state));
        all('[data-post]', feedEl).forEach((el) => {
            const post = findPost(el);
            if (post?.by.id === person.id) el.querySelector('.by').outerHTML = byHtml(post);
        });
        if (filters.scope === 'friends' && !filters.person) drawFeed();
        drawFigures();
        drawPerson();
        drawFriends();
        if (notices.length) drawNotices();
    }

    async function askFriend(button, target) {
        const answer = await request(button, 'ADD_FRIEND', target, 'Nem sikerült a jelölés.');
        if (!answer) return false;
        const { person, state, isAccepted } = answer;
        setFriend(person, state);
        if (state === 'sent') app.showSuccess(`Jelölés elküldve: @${person.name}`);
        else app.showSuccess(isAccepted ? `Barátok vagytok: @${person.name}` : `@${person.name} a barátod.`);
        return true;
    }
    async function endFriend(button, person, before = friendState(person)) {
        const answer = await request(button, 'REMOVE_FRIEND', { id: person.id }, 'Nem sikerült a módosítás.');
        if (!answer) return;
        setFriend(answer.person, '');
        if (before === 'asked') return app.showSuccess('Elutasítottad a jelölést.');
        const text = before === 'sent' ? 'Visszavontad a jelölést.' : `@${person.name} már nem a barátod.`;
        app.showSuccess(text, { label: 'Mégse', run: () => askFriend(null, { id: person.id }) });
    }
    function pressFriend(button, person) {
        const isNew = ['', 'asked'].includes(friendState(person));
        return isNew ? askFriend(button, { id: person.id }) : endFriend(button, person);
    }

    // ============================================================
    // ÉRTESÍTÉSEK
    // ============================================================

    const CONTENT = {
        Megosztás: ['megosztásodat', 'a megosztást'],
        Ajánlás: ['ajánlásodat', 'az ajánlást'],
        Ötlet: ['ötletedet', 'az ötletet']
    };
    const contentName = (kind, isMine) => (CONTENT[kind] || ['tartalmadat', 'a tartalmat'])[isMine ? 0 : 1];
    const MY_POSTS = { go: 'mine' };

    /* Az értesítés típusa → { group, icon, title vagy text, note, go }
       text: egy másik ember neve után áll · go: hova visz a koppintás */
    const NOTICES = {
        ask: ({ state }) => ({
            group: 'friends',
            text: state === 'friend' ? 'jelölését elfogadtad, barátok vagytok' : 'barátnak jelölt',
            go: 'person'
        }),
        friend: () => ({
            group: 'friends',
            text: 'elfogadta a jelölésedet',
            note: 'Mostantól a megosztásai előrébb kerülnek nálad.',
            go: 'person'
        }),
        share: ({ name }) => ({ group: 'friends', text: `új tesztet osztott meg: ${name}`, go: 'person' }),
        cheer: ({ name, others }) => ({
            group: 'likes',
            text: others ? `és még ${others} ember koccintott: ${name}` : `koccintott: ${name}`,
            ...MY_POSTS
        }),
        vote: ({ kind, name, total, others = 0 }) => ({
            group: 'likes',
            icon: 'vote',
            title: `${others ? `${others + 1} új szavazat` : 'Új szavazat'} az ${kind === 'idea' ? 'ötletedre' : 'ajánlásodra'}`,
            note: `${name}, összesen ${total} szavazat`,
            go: kind === 'idea' ? 'user-ideas-content' : 'user-recommendations-content'
        }),
        idea: ({ name }) => ({
            group: 'likes',
            icon: 'bulb',
            title: 'Megvalósult az ötleted',
            note: `Kikerült a Dicsőségfalra: ${name}`,
            go: 'user-ideas-content'
        }),
        reported: ({ kind, name }) => ({
            group: 'reports',
            icon: 'flag',
            title: `Jelentették egy ${contentName(kind, true)}`,
            note: `${name}. Egy moderátor megnézi, addig is kint marad. Nem áruljuk el, ki jelentette.`,
            ...(kind === 'Megosztás' && MY_POSTS)
        }),
        'report-ok': ({ name }) => ({
            group: 'reports',
            icon: 'shield',
            title: 'Átnéztük a jelentést, minden rendben',
            note: `Kint marad: ${name}`
        }),
        'report-bad': ({ kind, name, result, warnings }) =>
            result === 'removed'
                ? {
                      group: 'reports',
                      icon: 'flag',
                      title: `Levettük egy ${contentName(kind, true)}`,
                      note: `${name}. A szabályokat az ÁSZF-ben találod.`,
                      go: 'terms'
                  }
                : {
                      group: 'reports',
                      icon: 'warn',
                      title: `Figyelmeztetést kaptál${warnings ? ` (${warnings}/2)` : ''}`,
                      note: `${name ? `${name}. ` : ''}A második figyelmeztetés kitiltással jár. A szabályokat az ÁSZF-ben találod.`,
                      go: 'terms'
                  },
        'report-done': ({ kind, name, result }) => ({
            group: 'reports',
            icon: 'check',
            title: 'Köszönjük a jelentésedet',
            note: `Megnéztük ${contentName(kind)}${result === 'ok' ? ', és rendben találtuk' : ', és intézkedtünk'}: ${name}`
        }),
        cap: ({ ids = [] }) => {
            const names = ids.map(app.achievementName).filter(Boolean);
            return {
                group: 'account',
                icon: 'cap',
                title: names.length === 1 ? `Új kupakod van: ${names[0]}` : `${ids.length} új kupakod van`,
                note: names.length > 1 ? names.join(', ') : 'Megnézheted az Eredmények oldalon.',
                go: 'user-achievements-content'
            };
        },
        password: ({ byCode }) => ({
            group: 'account',
            icon: 'key',
            title: byCode ? 'Új jelszót kértek a helyreállító kódoddal' : 'Megváltozott a jelszavad',
            note: 'Ha nem te voltál, írj nekünk azonnal.',
            go: 'support'
        }),
        '2fa': ({ isOn }) => ({
            group: 'account',
            icon: 'shield',
            title: isOn ? 'Bekapcsoltad a kétlépcsős azonosítást' : 'Kikapcsoltad a kétlépcsős azonosítást',
            note: 'Ha nem te voltál, írj nekünk azonnal.',
            go: 'user-settings-content'
        }),
        google: ({ isOn }) => ({
            group: 'account',
            icon: 'key',
            title: isOn ? 'Összekötötted a Google-fiókodat' : 'Leválasztottad a Google-fiókodat',
            note: 'Ha nem te voltál, írj nekünk azonnal.',
            go: 'user-settings-content'
        })
    };
    const NOTICE_COLOR = { likes: '#f5a93b', reports: '#ff8a73', account: '#ffbf1f' };
    const NOTICE_AGES = [
        ['Ma', 24],
        ['A héten', 24 * 7],
        ['Régebben', Infinity]
    ];

    function setUnread(count = 0) {
        all('[data-unread]').forEach((el) => {
            el.hidden = !count;
            el.textContent = count > 99 ? '99+' : count;
        });
    }

    // Ugyanarra a tesztre érkező koccintások és szavazatok egy sorban, a legutóbbi szerint
    function groupNotices(list) {
        const groups = new Map();
        list.forEach((notice) => {
            const { type, post, kind, name, isNew } = notice;
            const isGrouped = type === 'cheer' || type === 'vote';
            const key = isGrouped ? [type, post, kind, name, isNew].join('|') : groups.size;
            const first = groups.get(key);
            if (first) first.others = (first.others || 0) + 1;
            else groups.set(key, { ...notice });
        });
        return [...groups.values()].filter(({ type }) => Object.hasOwn(NOTICES, type));
    }

    async function loadNotices() {
        const list = $('noticeList');
        const account = app.getUserData()?.email;
        list.innerHTML = '<div class="recap-spinner"></div>';
        try {
            const result = await app.api('GET_NOTICES');
            if (app.getUserData()?.email !== account) return;
            notices = groupNotices(result.notices);
            setUnread(0);
            drawNotices();
        } catch (error) {
            list.innerHTML = '<p class="error">Nem sikerült betölteni az értesítéseket.</p>';
            reportError(error, 'Nem sikerült betölteni az értesítéseket.');
        }
    }

    function noticeHtml(notice, index) {
        const { type, by, date, isNew, state } = notice;
        const { group, icon: iconName, title, text, note, go } = NOTICES[type](notice);
        const label = by ? `<b>@${escapeHtml(by.name)}</b> ${escapeHtml(text)}` : `<b>${escapeHtml(title)}</b>`;
        return `
            <article class="nt ${isNew ? 'new' : ''}">
                ${by ? face(by) : `<span class="face" style="--c: ${NOTICE_COLOR[group]}">${icon(iconName)}</span>`}
                <div>
                    <p>${go ? `<button type="button" class="open" data-com="notice" data-value="${index}">${label}</button>` : label}</p>
                    ${note ? `<p>${escapeHtml(note)}</p>` : ''}
                </div>
                <time>${ageText(date)}</time>
                ${type === 'ask' && state === 'asked' ? answerHtml(by) : ''}
            </article>`;
    }
    function drawNotices() {
        const list = notices
            .map((notice, index) => ({ notice, index }))
            .filter(({ notice }) => !noticeKind || NOTICES[notice.type](notice).group === noticeKind);
        let from = 0;
        $('noticeList').innerHTML =
            NOTICE_AGES.map(([label, until]) => {
                const items = list.filter(({ notice }) => {
                    const age = hoursSince(notice.date);
                    return age >= from && age < until;
                });
                from = until;
                if (!items.length) return '';
                return `<h2>${label}</h2><div class="notice-list">${items.map(({ notice, index }) => noticeHtml(notice, index)).join('')}</div>`;
            }).join('') || '<p class="empty">Itt még nincs semmi.</p>';
    }

    function openNotice(notice) {
        const { go } = NOTICES[notice.type](notice);
        if (go === 'person') return openPerson(notice.by);
        if (go === 'support') return app.openSupport();
        if (go === 'terms') return app.openTerms();
        if (go !== 'mine') return app.openPage(go);
        const post = posts.find(({ id }) => id === notice.post);
        if (post) post.isFolded = false;
        return openPerson({ name: myName() });
    }

    // ============================================================
    // MEGOSZTÁS
    // A Közösség oldalról csak a közösségbe lehet tenni, a teszt melletti gombról képként is.
    // ============================================================

    const share = { entry: null, trail: [], canImage: false, card: 0, hasNick: true, images: null, file: null };
    const LIST_LIMIT = 60;

    const toEntry = (kind, item) => ({ kind, item, name: nameOf(item), index: item.originalIndex });
    const savedShare = () => shares[share.testId] || share.saved; // ha a teszt már kint van
    const myEntries = () =>
        ['beer', 'drink']
            .flatMap((kind) => app.getItems(kind).map((item) => toEntry(kind, item)))
            .sort((a, b) => (String(a.item.date) < String(b.item.date) ? 1 : -1));

    const partsHtml = () => {
        const parts = partsOf(share.entry);
        const isOn = ({ part }) => share.entry.shown.includes(part);
        return `
            <div class="parts">
                <div class="seg" role="group" aria-label="Gyors választás"><button type="button" data-com="parts" data-value="all" aria-pressed="${parts.every(isOn)}">Minden adat</button><button type="button" data-com="parts" data-value="" aria-pressed="${!parts.some(isOn)}">Csak a pont</button></div>
                <div class="chips" role="group" aria-label="Mi látszódjon">${parts.map((item) => `<button type="button" class="chip" data-com="part" data-value="${item.part}" aria-pressed="${isOn(item)}">${icon(isOn(item) ? 'check' : 'plus')}${item.label}</button>`).join('')}</div>
            </div>`;
    };
    const busyButton = (action, label, iconName) =>
        `<button type="button" class="btn auth-btn" data-com="${action}">${icon(iconName)}<span class="btn-text">${label}</span><span class="btn-loading"><span class="spinner"></span></span></button>`;

    function pickListHtml(query = '') {
        const words = plainText(query).split(/\s+/).filter(Boolean);
        const list = myEntries().filter((entry) => {
            const text = plainText(`${entry.name} ${typeName(entry)}`);
            return words.every((word) => text.includes(word));
        });
        const rows = list.slice(0, LIST_LIMIT).map((entry) => {
            const note = shares[entry.item.id] ? 'már kint van' : SorShare.dateText(entry);
            return `
                <button type="button" data-com="pick" data-value="${entry.kind}:${entry.index}">
                    ${glass(totalOf(entry), lookOf(entry), { still: true })}
                    <span><b>${escapeHtml(entry.name)}</b><small>${escapeHtml([typeName(entry), note].filter(Boolean).join(', '))}</small></span>
                    <strong>${formatScore(totalOf(entry))}</strong>
                </button>`;
        });
        if (!rows.length) {
            return `<p class="empty">${words.length ? 'Erre a keresésre nincs találat.' : 'Előbb értékelj egy sört vagy italt, utána megoszthatod.'}</p>`;
        }
        const rest = list.length - LIST_LIMIT;
        return rows.join('') + (rest > 0 ? `<p class="empty">És még ${rest}. Keress rá a nevére.</p>` : '');
    }

    const STEPS = {
        pick: {
            title: () => 'Melyik tesztedet?',
            html: () => `
                ${myEntries().length > 6 ? `<div class="find">${icon('find')}<input class="fld" type="search" id="sharePickFind" placeholder="Keresés a tesztjeid között" aria-label="Keresés a tesztjeid között" autocomplete="off"></div>` : ''}
                <div class="pick-list" id="sharePickList">${pickListHtml()}</div>`
        },
        way: {
            title: () => share.entry.name,
            html: () => `
                <p>${escapeHtml(typeName(share.entry))}, ${formatScore(totalOf(share.entry))} pont. Hová tegyük?</p>
                <div class="ways">
                    <button type="button" data-com="step" data-value="post"><b>Közösségbe</b><span>${savedShare() ? 'Már kint van. Átállíthatod, mi látszódjon, vagy törölheted.' : `Mindenki látja @${escapeHtml(myName())} néven. Bármikor törölheted.`}</span></button>
                    <button type="button" data-com="step" data-value="card"><b>Képként</b><span>Snapchatre, Instagramra vagy bárhová.</span></button>
                </div>`
        },
        post: {
            title: () => (savedShare() ? 'Mi látszódjon?' : 'Megosztás a közösségben'),
            isWide: true,
            html: () => {
                const isOut = Boolean(savedShare());
                const by = { id: '', name: myName(), badge: app.getShownBadge() };
                const preview = { ...share.entry, by, date: new Date(), cheers: 0 };
                return `
                    <div class="post-cols">
                        <div>
                            <p>A név, a típus és az összpontszám mindig látszik, a többit te választod ki.</p>
                            ${partsHtml()}
                            ${busyButton('publish', isOut ? 'Mentés' : 'Kiteszem a közösségbe', isOut ? 'check' : 'upload')}
                            ${isOut ? `<button type="button" class="btn g" data-com="unshare-open">${icon('trash')}Törlöm a közösségből</button>` : ''}
                        </div>
                        <div><h3>Így látják a többiek</h3>${postHtml(preview, { isPreview: true })}</div>
                    </div>`;
            }
        },
        card: {
            title: () => 'Megosztás képként',
            isWide: true,
            html: () => `
                <div class="share-cols">
                    <div class="big-card"><canvas width="720" height="1280" role="img" aria-label="A megosztandó kép előnézete"></canvas></div>
                    <div>
                        <div class="cards">${SorShare.CARDS.map(({ name }, i) => `<button type="button" data-com="card" data-value="${i}" aria-pressed="${i === share.card}"><canvas width="270" height="480" aria-hidden="true"></canvas>${name}</button>`).join('')}</div>
                        <div class="opt"><div><b>Felhasználónevem a képen</b><p>@${escapeHtml(myName())}</p></div><label class="switch"><input type="checkbox" id="shareNick" ${share.hasNick ? 'checked' : ''} aria-label="Felhasználónevem a képen"><span class="slider"></span></label></div>
                        ${SorShare.CARDS[share.card].isAll ? partsHtml() : ''}
                        ${canShareFiles() ? `${busyButton('send-image', 'Megosztom', 'upload')}<button type="button" class="btn g" data-com="save-image">${icon('download')}Kép mentése</button>` : `${busyButton('save-image', 'Kép mentése', 'download')}<p class="note">A mentett képet bármelyik appban megoszthatod.</p>`}
                    </div>
                </div>`,
            draw: paintCards
        }
    };
    const currentStep = () => share.trail.at(-1);

    function drawShare() {
        const step = STEPS[currentStep()];
        $('shareTitle').textContent = step.title();
        $('shareBack').hidden = share.trail.length < 2;
        $('shareBox').className = `modal-content medium ${step.isWide ? 'wide-modal' : ''}`;
        $('shareBody').innerHTML = step.html();
        step.draw?.();
    }
    function goToStep(step) {
        share.trail.push(step);
        drawShare();
        $('shareBox').scrollTop = 0;
    }
    // Rajzolás után a megnyomott gomb maradjon kijelölve
    function redrawShare(button) {
        const { com, value } = button.dataset;
        drawShare();
        $('shareBody').querySelector(`[data-com="${com}"][data-value="${value}"]`)?.focus({ preventScroll: true });
    }

    // saved: ha a saját megosztásom kártyájáról nyílt meg
    function setEntry(entry, saved = null) {
        const testId = entry.source || entry.item.id;
        const shown = (saved || shares[testId])?.shown || partsOf(entry).map(({ part }) => part);
        Object.assign(share, {
            entry: { ...entry, shown: [...shown] },
            testId,
            saved,
            source: entry.item,
            images: null,
            file: null
        });
    }
    function openShare({ entry = null, saved, canImage }) {
        Object.assign(share, { trail: [], canImage });
        if (entry) setEntry(entry, saved);
        app.openModal('shareModal');
        goToStep(!entry ? 'pick' : canImage ? 'way' : 'post');
    }
    const closeShare = () => app.closeModal('shareModal');

    // --- Közösségbe ---
    async function publish(button) {
        if (!app.requireOnline()) return;
        const { entry, source, testId } = share;
        const { shown, kind, index } = entry;
        const existing = savedShare();
        const restore = app.showBusy(button, 'Mentés');
        try {
            if (existing) {
                await app.api('EDIT_SHARE', { id: existing.id, shown });
                shares[testId] = { id: existing.id, shown };
                const post = posts.find(({ id }) => id === existing.id);
                if (post) post.shown = shown;
                if (isOpen(FEED_PANE)) drawFeed();
                closeShare();
                return app.showSuccess('Elmentve.');
            }
            const saved = await app.api('SHARE_ITEM', { kind, index, shown });
            source.id = saved.source; // a régi italok most kapnak azonosítót
            shares[saved.source] = { id: saved.id, shown };
            closeShare();
            app.redrawLists();
            await showNewPost(saved.id);
            app.showSuccess('Kint van a közösségben!');
        } catch (error) {
            reportError(error, 'Nem sikerült a megosztás.');
        } finally {
            restore();
        }
    }
    async function showNewPost(id) {
        await fetchCommunity();
        newId = id;
        opening = NO_FILTERS;
        app.openPage(FEED_PANE);
        feedEl.querySelector('.post.new')?.scrollIntoView({ block: 'center' });
        setTimeout(() => SorUi.burst({ amount: 40 }), 350);
    }

    // Azonnal eltűnik; tíz percig a szerveren még visszavonható
    async function unshare(button, { id, source }) {
        const answer = await request(button, 'UNSHARE', { id }, 'Nem sikerült a törlés.');
        if (!answer) return;
        const place = posts.findIndex((post) => post.id === id);
        const [post] = place >= 0 ? posts.splice(place, 1) : [];
        const saved = shares[source];
        delete shares[source];
        const redraw = () => {
            app.redrawLists();
            if (isOpen(FEED_PANE)) drawCommunity();
        };
        redraw();
        app.showSuccess('Törölted a közösségből.', {
            label: 'Visszavonás',
            async run() {
                if (!(await request(null, 'RESTORE_SHARE', { id }, 'Nem sikerült visszavonni.'))) return;
                if (post) posts.splice(place, 0, post);
                if (saved) shares[source] = saved;
                redraw();
                app.showSuccess('Újra kint van a közösségben.');
            }
        });
    }

    // --- Képként ---
    function canShareFiles() {
        const probe = new File([''], 'teszt.png', { type: 'image/png' });
        return Boolean(navigator.canShare?.({ files: [probe] }));
    }

    async function paintCards() {
        const { entry } = share;
        try {
            share.images ||= await SorShare.prepare(entry);
        } catch (error) {
            app.handleApiError(error, 'Nem sikerült elkészíteni a képet.');
            return;
        }
        if (share.entry !== entry || currentStep() !== 'card') return; // közben bezárták vagy továbblépett
        const nick = share.hasNick ? myName() : '';
        const full = { ...entry, shown: undefined };
        const [big, ...small] = all('canvas', $('shareBody'));
        const paint = (canvas, card) => SorShare.paint(canvas, card, card.isAll ? entry : full, share.images, nick);
        paint(big, SorShare.CARDS[share.card]);
        small.forEach((canvas, i) => paint(canvas, SorShare.CARDS[i]));
        // A teljes méretű kép előre elkészül: a megosztó ablak csak közvetlenül a koppintás után nyílhat meg
        const card = SorShare.CARDS[share.card];
        const file = SorShare.toFile(card, card.isAll ? entry : full, share.images, nick);
        file.catch(() => {}); // a hibát a gomb megnyomásakor írjuk ki
        share.file = file;
    }

    function saveFile(file) {
        const link = document.createElement('a');
        link.download = file.name;
        link.href = URL.createObjectURL(file);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
        app.showSuccess('Kép elmentve!');
    }
    async function deliverImage(button, deliver) {
        button.disabled = true;
        try {
            if (!share.file) await paintCards();
            const file = await share.file;
            if (file) await deliver(file);
        } catch (error) {
            if (error.name !== 'AbortError') app.handleApiError(error, 'Nem sikerült a megosztás.');
        } finally {
            button.disabled = false;
        }
    }

    // ============================================================
    // FELHASZNÁLÓNÉV
    // A pontos szabály a szerveren van, itt csak gépelés közben segítünk.
    // ============================================================

    function checkLocally(name) {
        if (!name) return { text: '3–20 betű vagy szám, ékezet is lehet benne.' };
        if (/[^\p{Script=Latin}0-9_.]/u.test(name)) {
            return { text: 'Csak betű, szám, pont és aláhúzás lehet benne.', isBad: true };
        }
        if (name.length < 3) return { text: `Még ${3 - name.length} karakter kell.` };
        if (!/\p{L}/u.test(name)) return { text: 'Legalább egy betű is kell bele.', isBad: true };
        return { text: 'Megnézem, szabad-e…', isPossible: true };
    }

    // onChange(név, eredmény): minden változás után
    function initNameField(id, onChange = () => {}) {
        const input = $(id);
        const message = $(`${id}Msg`);
        let timer;
        const show = (result) => {
            message.textContent = result.text;
            message.className = `nick-msg ${result.isBad ? 'bad' : result.isOk ? 'good' : ''}`;
            input.parentNode.classList.toggle('ok', Boolean(result.isOk));
            input.setAttribute('aria-invalid', Boolean(result.isBad));
            onChange(input.value.trim(), result);
        };
        async function checkOnServer(name) {
            let result;
            try {
                const { isFree } = await app.api('CHECK_USERNAME', { username: name }, { auth: false });
                result = isFree
                    ? { text: `Szabad! Így látnak majd: @${name}`, isOk: true, isPossible: true }
                    : { text: 'Ez már foglalt, próbálj másikat.', isBad: true };
            } catch (error) {
                const isRefused = [400, 409].includes(error.status);
                result = isRefused
                    ? { text: error.message, isBad: true }
                    : { text: 'Most nem tudom megnézni, szabad-e. Mentéskor kiderül.', isPossible: true };
            }
            if (input.value.trim() === name) show(result);
        }
        function update() {
            clearTimeout(timer);
            const name = input.value.trim();
            if (name && name === myName()) return show({ text: 'Most is ez a neved.' });
            const result = checkLocally(name);
            show(result);
            if (result.isPossible) timer = setTimeout(checkOnServer, 400, name);
            return undefined;
        }
        input.addEventListener('input', update);
        return {
            input,
            update,
            reset: () =>
                show(input.value ? { text: 'Ezt látják a többiek a teljes neved helyett.' } : checkLocally('')),
            fail: (text) => show({ text, isBad: true }),
            // Beküldés előtt: jó-e a név formája. Ha nem, a mezőre ugrik.
            isReady() {
                const result = checkLocally(input.value.trim());
                if (!result.isPossible) {
                    show(result.isBad ? result : { text: 'Adj meg egy legalább 3 karakteres nevet.', isBad: true });
                    input.focus();
                }
                return Boolean(result.isPossible);
            }
        };
    }

    const nameFields = {};

    async function saveName(field, button) {
        if (!field.isReady() || !app.requireOnline()) return false;
        const restore = app.showBusy(button, 'Mentés');
        try {
            const { username } = await app.api('SET_USERNAME', { username: field.input.value.trim() });
            app.patchUserData({ username });
            loadedAt = 0; // a megosztásaim az új névvel töltődnek be
            return true;
        } catch (error) {
            if (error.status === 401) app.handleApiError(error, '');
            else field.fail(error.message || 'Nem sikerült menteni a nevet.');
            return false;
        } finally {
            restore();
        }
    }

    // --- Aki már regisztrált, de még nincs neve, az belépés után csak ezt látja ---
    const gate = $('usernameGate');
    let afterNaming = null;

    function askName(onDone = null) {
        if (onDone) afterNaming = onDone;
        if (!gate.hidden) return;
        const { name = '' } = app.getUserData() || {};
        $('gateTitle').textContent = `Szia${name ? `, ${name}` : ''}! Hogy hívjunk?`;
        const words = name
            .toLowerCase()
            .split(/\s+/)
            .map((word) => word.replace(/[^\p{Script=Latin}0-9]/gu, ''))
            .filter((word) => word.length > 2 && word.length < 13);
        const [first, last] = [words[0], words.at(-1)];
        const number = 10 + Math.floor(Math.random() * 89);
        const ideas = words.length
            ? [`sör${last}`, `habos${first}`, `${last}${number}`]
            : [`sörös${number}`, `habos${number}`];
        $('gateIdeas').innerHTML = ideas
            .map(
                (idea) =>
                    `<button type="button" data-com="idea" data-value="${escapeHtml(idea)}">${escapeHtml(idea)}</button>`
            )
            .join('');
        gate.hidden = false;
        $('userView').inert = true;
        document.body.style.overflow = 'hidden';
        nameFields.gate.input.value = '';
        nameFields.gate.update();
        gate.scrollTop = 0;
    }
    function closeGate() {
        gate.hidden = true;
        $('userView').inert = false;
        document.body.style.overflow = '';
    }

    // ============================================================
    // VEZÉRLÉS
    // ============================================================

    const findPost = (el) => posts.find(({ id }) => id === el?.closest('[data-post]')?.dataset.post);

    // data-com="művelet" data-value="adat" → teendő
    const ACTIONS = {
        // Közösség
        scope: ({ value }) => setFilters({ scope: value, person: null }),
        person: ({ value }) => openPerson(findPerson(value)),
        everyone: () => setFilters({ person: null }),
        fold({ el, post }) {
            post.isFolded = !isFolded(post);
            el.closest('.post').classList.toggle('folded', post.isFolded);
            el.setAttribute('aria-expanded', !post.isFolded);
        },
        'fold-all'() {
            filters.isFolded = !filters.isFolded;
            posts.forEach((post) => delete post.isFolded);
            drawFeed();
        },
        more() {
            limit += PAGE;
            drawFeed();
        },
        'find-clear'() {
            setFilters({ find: '' });
            $('communityFind').focus();
        },
        cheer: ({ el, post }) => toggleCheer(post, el),
        rate: ({ post }) => app.rateSameDrink(post),
        report: ({ post }) => app.openReport('Megosztás', post.id, `${post.name}, @${post.by.name}`),
        edit: ({ post }) => openShare({ entry: post, saved: { id: post.id, shown: post.shown }, canImage: false }),
        unshare: ({ el, post }) => unshare(el, post),

        // Barátok
        friend: ({ el, value }) => pressFriend(el, findPerson(value)),
        accept: ({ el, value }) => askFriend(el, { id: value }),
        decline: ({ el, value }) => endFriend(el, findPerson(value), 'asked'),
        unfriend: ({ el, value }) => endFriend(el, findPerson(value)),
        'manage-friends'() {
            app.openPage(ACCOUNT_PANE);
            $('friendsTitle').scrollIntoView({ block: 'start' });
        },

        // Értesítések
        notice: ({ value }) => openNotice(notices[value]),
        'notice-kind'({ el, value }) {
            noticeKind = value;
            press(all('[data-com="notice-kind"]'), (button) => button === el);
            drawNotices();
        },

        // Megosztás
        'share-feed': () => openShare({ canImage: false }),
        'share-menu'() {
            app.closeMenu();
            openShare({ canImage: !isOpen(FEED_PANE) });
        },
        share: ({ el, value }) => openOwn(el.dataset.kind, value),
        pick({ value }) {
            const [kind, index] = value.split(':');
            setEntry(toEntry(kind, app.getItems(kind)[index]));
            goToStep(share.canImage ? 'way' : 'post');
        },
        step: ({ value }) => goToStep(value),
        'step-back'() {
            share.trail.pop();
            drawShare();
        },
        'share-close': closeShare,
        card({ el, value }) {
            share.card = Number(value);
            redrawShare(el);
        },
        part({ el, value }) {
            const { shown } = share.entry;
            share.entry.shown = shown.includes(value) ? shown.filter((part) => part !== value) : [...shown, value];
            redrawShare(el);
        },
        parts({ el, value }) {
            share.entry.shown = value ? partsOf(share.entry).map(({ part }) => part) : [];
            redrawShare(el);
        },
        publish: ({ el }) => publish(el),
        async 'unshare-open'({ el }) {
            await unshare(el, { id: savedShare().id, source: share.testId });
            closeShare();
        },
        'send-image': ({ el }) => deliverImage(el, (file) => navigator.share({ files: [file] })),
        'save-image': ({ el }) => deliverImage(el, saveFile),

        // Felhasználónév
        idea({ value }) {
            nameFields.gate.input.value = value;
            nameFields.gate.update();
        }
    };

    // A teszt melletti gombról: közösségbe és képként is
    const openOwn = (kind, index) => {
        const item = app.getItems(kind)[index];
        if (item) openShare({ entry: toEntry(kind, item), canImage: true });
    };

    function init(dependencies) {
        app = dependencies;

        document.addEventListener('click', ({ target }) => {
            const el = target.closest('[data-com]');
            if (el) return ACTIONS[el.dataset.com]({ el, value: el.dataset.value, post: findPost(el) });
            // Az összecsukott kártya bárhol kinyitható
            return target.closest('.folded .pour')?.closest('.post').querySelector('[data-com="fold"]').click();
        });
        Object.entries(FILTER_FIELDS).forEach(([name, id]) =>
            $(id).addEventListener(name === 'find' ? 'input' : 'change', ({ target }) => {
                filters[name] = target.value;
                limit = PAGE;
                drawFeed();
            })
        );
        window.addEventListener('resize', () => {
            if (isOpen(FEED_PANE) && posts.length && feedColumns() !== drawnColumns) drawFeed();
        });
        $('shareBody').addEventListener('input', ({ target }) => {
            if (target.id === 'sharePickFind') $('sharePickList').innerHTML = pickListHtml(target.value);
        });
        $('shareBody').addEventListener('change', ({ target }) => {
            if (target.id !== 'shareNick') return;
            share.hasNick = target.checked;
            paintCards();
        });

        $('friendForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = $('friendName');
            const username = input.value.trim().replace(/^@/, '');
            if (!username) return input.focus();
            const isDone = await askFriend(e.target.querySelector('button'), { username });
            if (isDone) input.value = '';
            return undefined;
        });

        // A korsó a név hosszával telik, jó névnél kicsordul a hab
        const fillMug = SorUi.vessel($('gateMug'));
        nameFields.register = initNameField('registerUsername');
        nameFields.account = initNameField('usernameField');
        nameFields.gate = initNameField('gateUsername', (name, { isOk, isBad }) => {
            fillMug(isOk ? 10 : isBad ? 2 : Math.min(7, name.length * 2), 'Lager');
            $('gateMug').querySelector('.num').textContent = isOk ? 'Mehet!' : '';
        });
        nameFields.register.reset();
        $('usernameForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!(await saveName(nameFields.account, e.target.querySelector('.btn')))) return;
            nameFields.account.reset();
            app.showSuccess(`Mostantól @${myName()} néven látnak.`);
        });
        $('gateForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!(await saveName(nameFields.gate, e.target.querySelector('.auth-btn')))) return;
            closeGate();
            SorUi.burst({ amount: 40 });
            app.showSuccess(`Szia, @${myName()}!`);
            afterNaming?.();
            afterNaming = null;
        });
        $('gateLogout').addEventListener('click', () => app.logOut());

        return {
            loadFeed,
            loadNotices,
            loadFriends,
            openOwn,
            askName,
            isRegisterNameReady: () => nameFields.register.isReady(),
            isShared: ({ id }) => Boolean(shares[id]),

            // Belépés és frissítés után a szervertől kapott adatok
            setAccount(data) {
                const before = Object.keys(shares).join();
                shares = data.shares || {};
                setUnread(data.unread);
                if (data.username === '' && app.getUserData()) askName();
                if (Object.keys(shares).join() !== before) app.redrawLists();
            },
            // A saját teszt változása után a közösség is újratöltődik
            forget: () => (loadedAt = 0),
            // Kijelentkezéskor semmi nem maradhat meg az előző felhasználóból
            reset() {
                Object.assign(filters, NO_FILTERS, { isFolded: false });
                friends.clear();
                posts = [];
                shares = {};
                notices = [];
                loadedAt = 0;
                afterNaming = null;
                Object.assign(share, { entry: null, saved: null, source: null, images: null, file: null, trail: [] });
                [
                    'communityFeed',
                    'communityPerson',
                    'communityFigures',
                    'noticeList',
                    'friendList',
                    'shareBody'
                ].forEach((id) => ($(id).innerHTML = ''));
                ['communityFind', 'communityKind', 'usernameField', 'friendName'].forEach((id) => ($(id).value = ''));
                $('communityOrder').value = NO_FILTERS.order;
                setUnread(0);
                closeGate();
            }
        };
    }

    return { init };
})();
