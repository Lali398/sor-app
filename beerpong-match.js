/* ============================================================
   SÖRPONG – a meccs képernyője (window.PongMatch)
   Teljes képernyős réteg az app fölött: beállítás → sorsolás → meccs → győzelem → statisztika.
   Az asztal végig ugyanaz az elem, csak a változás kerül rá, ezért meccs közben semmi nem villan és nem ugrik el.
   A szabályok a beerpong-core.js-ben, a mentés a beerpong-data.js-ben van.
   ============================================================ */
window.PongMatch = (() => {
    'use strict';

    const P = PongCore;
    const D = PongData;
    const { icon, burst, cap, glass, prefersCalm } = SorUi;
    const { faceOf, notify } = D;
    const root = document.getElementById('pong');
    const $ = (selector, host = root) => host.querySelector(selector);
    const $$ = (selector, host = root) => [...host.querySelectorAll(selector)];
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, prefersCalm() ? 0 : ms));
    const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    const dateText = (date) =>
        new Date(date).toLocaleString('hu-HU', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    const titleOf = ({ name, emoji }) => escapeHtml(emoji ? `${emoji}\u00a0${name}` : name); // az emoji ne maradjon külön sorban

    const state = {
        phase: 'setup', // setup → draw → live → over → stats
        players: [], // akiket a következő sorsoláshoz kijelöltek
        drawn: null, // { teams, isDone }: a sorsolás eredménye
        game: null,
        clock: P.createClock(),
        champion: null, // ha az utolsó találattal a bajnokság is eldőlt
        picked: null, // { team, cups, at }: a megkoppintott pohár, amíg a dobó neve hiányzik
        shooter: null, // { team, player }: „Csak a találatot” módban a pohár előtt megkoppintott dobó
        isBounce: false,
        isLeaving: false,
        lockedUntil: 0
    };
    const inFlight = new Set(); // poharak, amelyek felé még repül a labda: "csapat-sorszám"

    const isRunning = () => state.clock.since !== null;
    const isWaitingForFirst = () => !state.game.throws.length && !state.game.turn;

    // ============================================================
    // ABLAKOK
    // ============================================================

    const dialog = document.getElementById('pongDialog');
    let answer = null; // a megnyitott kérdésre várók

    function openDialog(title, html) {
        const content = dialog.firstElementChild;
        content.innerHTML = `
            <header class="dh"><h2 id="pongDialogTitle">${title}</h2><button type="button" class="icb" data-pong="answer" aria-label="Bezárás">${icon('x')}</button></header>
            ${html}`;
        dialog.classList.add('active');
        content.scrollTop = 0;
        content.focus({ preventScroll: true });
    }
    function closeDialog(isYes = false) {
        dialog.classList.remove('active');
        answer?.(isYes);
        answer = null;
    }
    function ask(title, text, yes) {
        openDialog(
            title,
            `<p>${escapeHtml(text)}</p>
             <div class="row"><button type="button" class="btn g" data-pong="answer">Mégsem</button><button type="button" class="btn danger" data-pong="answer" data-value="yes">${yes}</button></div>`
        );
        return new Promise((resolve) => (answer = resolve));
    }

    // Félbehagyott meccs mellett csak akkor indulhat új, ha a régit elvetik
    async function canStartNew() {
        const draft = D.readDraft();
        if (!draft) return true;
        const names = draft.teams.map(({ name }) => name).join(' és ');
        const isDropped = await ask(
            'Van egy félbehagyott meccs',
            `${names} meccse még nincs vége. Ha újat kezdesz, az elveszik.`,
            'Elvetem'
        );
        if (isDropped) D.clearDraft();
        return isDropped;
    }

    const HELP = `
        <div class="pg-help">
            <p>Az nyer, aki előbb kiüti a másik csapat összes poharát.</p>
            <h3>Új meccs</h3><p>Add meg a poharakat, a csapatok méretét és hogy ki játszik. A csapatokat az app sorsolja ki, a nevüket utána átírhatjátok.</p>
            <h3>Találat</h3><p>Koppints az eltalált pohárra, aztán a dobó nevére. Fordítva is jó: előbb a dobó, aztán a pohár.</p>
            <h3>Mellé</h3><p>„Csak a találatot” módban nem kell benyomni. A sorrendből és az eltelt időből az app kiszámolja, hány mellé volt, a „−” és a „+” gombbal javíthatod. „Minden dobást” módban a Mellé gombot vagy az asztal üres részét nyomd.</p>
            <h3>Egy dobás ideje</h3><p>A lenti pohár mutatja, mennyi van hátra a dobásból. Ha kiürül, az app mellének veszi, és jön a következő dobó. Az időt a korábbi meccseitekből méri, de két dobás között is átállíthatod.</p>
            <h3>Pattintott</h3><p>Kapcsold be a találat előtt, és két pohár esik ki. A másodikat az app választja, de másikra is koppinthatsz. Ha nem játsszátok, a beállításoknál kikapcsolhatod.</p>
            <h3>Ki jön?</h3><p>A két csapat felváltva dob, csapaton belül körben mentek. Ha valaki soron kívül dob, koppints rá.</p>
            <h3>Szünet és kilépés</h3><p>Szünetben az óra is áll. Kilépéskor félreteheted a meccset, és onnan folytatod, ahol abbamaradt. A Vissza az utolsó találatot törli.</p>
            <h3>Bajnokság</h3><p>Egyéni vagy csapat, kieséses vagy körmérkőzés. A meccseket a párosításnál indítod, az eredmény magától kerül be.</p>
            <h3>Toplista</h3><p>Minden meccs beleszámít, és csak te látod.</p>
            <h3>Ha nincs net</h3><p>Ugyanúgy játszhattok. A meccs a készüléken marad, és magától feltöltődik, amikor visszajön.</p>
            <button type="button" class="btn" data-pong="answer">Értem</button>
        </div>`;

    // ============================================================
    // JÁTÉKSZABÁLYOK: mit nyomnak be, mennyi egy dobás, van-e pattintott
    // Ugyanez a rész látszik a beállításnál, a bajnokságnál és meccs közben is.
    // ============================================================

    const MODES = {
        hits: [
            'Csak a találatot',
            'Ha valaki talált, koppints a pohárra. A melléket az app számolja a sorrendből és az időből.'
        ],
        all: ['Minden dobást', 'A mellét is be kell nyomni, cserébe a dobások száma és a pontosság is hajszálpontos.']
    };

    const rules = () => (state.phase === 'live' && !root.hidden ? state.game : D.settings());
    const currentPace = () => rules().pace ?? D.usualPace();

    function changeRules(values) {
        D.changeSettings(values);
        if (rules() !== state.game) return;
        Object.assign(state.game, values);
        if (state.isBounce && !state.game.bounce) setBounce(false);
        saveProgress();
    }

    const seg = (name, options, active) =>
        `<div class="seg">${options
            .map(
                ([value, label]) =>
                    `<button type="button" data-pong="${name}" data-value="${value}" aria-pressed="${value === active}">${label}</button>`
            )
            .join('')}</div>`;

    function paceNote() {
        const measured = D.measuredPace();
        if (rules().pace) {
            return `Kézzel beállítva. <button type="button" class="pg-text" data-pong="pace-auto">Vissza ${measured ? 'a mért' : 'az alap'} ${D.usualPace()} mp-re</button>`;
        }
        return `${measured ? 'Ennyi jött ki a korábbi meccseitekből.' : 'Ez az alap, amíg nincs elég korábbi meccsetek.'} Ha nem stimmel, húzd arrébb.`;
    }

    function rulesHtml() {
        const { mode, bounce } = rules();
        const pace = currentPace();
        const { min, max } = P.PACE;
        return `
            <section>
                <h3>Mit nyomtok be meccs közben?</h3>
                ${seg(
                    'mode',
                    Object.entries(MODES).map(([key, [label]]) => [key, label]),
                    mode
                )}
                <p class="pg-hint">${MODES[mode][1]}</p>
            </section>
            ${
                mode === 'hits'
                    ? `<section>
                           <h3>Egy dobás ideje <b class="pg-seconds">${pace} mp</b></h3>
                           <input type="range" id="pongPace" min="${min}" max="${max}" value="${pace}" style="--p: ${((pace - min) / (max - min)) * 100}%" aria-label="Egy dobás ideje másodpercben">
                           <p class="pg-hint">${paceNote()}</p>
                       </section>`
                    : ''
            }
            <section>
                <h3>Pattintott dobás</h3>
                ${seg(
                    'bounce-rule',
                    [
                        ['on', '2 poharat ér'],
                        ['off', 'Nem játsszuk']
                    ],
                    bounce ? 'on' : 'off'
                )}
            </section>`;
    }
    const refreshRules = () => $$('.pg-rules', document).forEach((el) => redraw(el, rulesHtml()));

    // Újrarajzol egy részt úgy, hogy a billentyűzettel kijelölt gomb kijelölve maradjon
    function redraw(host, html) {
        const focused = host.contains(document.activeElement) ? document.activeElement : null;
        const attributes = Object.entries(focused?.dataset || {}).map(
            ([key, value]) => `[data-${key}="${CSS.escape(value)}"]`
        );
        const selector = focused?.id ? `#${focused.id}` : attributes.join('');
        host.innerHTML = html;
        if (selector) $(selector, host)?.focus({ preventScroll: true });
    }

    // ============================================================
    // AZ ASZTAL
    // ============================================================

    const CUP = `
        <svg class="pg-beer" viewBox="0 0 48 56" aria-hidden="true">
            <path class="body" d="M4 15L10 47Q24 58 38 47L44 15Z"/>
            <path class="dark" d="M30 20L27 52.500Q34 51 38 47L44 15Z"/>
            <path class="rib" d="M7.500 33Q24 43 40.500 33"/>
            <ellipse class="rim" cx="24" cy="15" rx="20" ry="11.500"/>
            <ellipse class="beer" cx="24" cy="17" rx="15.500" ry="8"/>
            <path class="froth" d="M9 15Q11 9.500 24 9.200Q37 9.500 39 15Q35 18 31 15.500Q27 18.500 23 15.500Q18 18.500 15 15.500Q12 17.500 9 15Z"/>
        </svg>`;
    const cupEl = (team, cup) => $(`.pg-cup[data-team="${team}"][data-cup="${cup}"]`);
    const seatEl = (name) => $$('.pg-seat').find((seat) => seat.dataset.player === name);

    function buildCups(count) {
        const cups = $('.pg-cups');
        if (Number(cups.dataset.count) === count) return;
        cups.dataset.count = count;
        cups.innerHTML = [0, 1]
            .map((team) =>
                Array.from(
                    { length: count },
                    (_, cup) =>
                        `<button type="button" class="pg-cup" data-pong="cup" data-team="${team}" data-cup="${cup}" style="--n: ${cup}"><i></i>${CUP}</button>`
                ).join('')
            )
            .join('');
    }

    // Telefonon meccs közben az asztal függőleges, különben fekszik
    const isTall = () =>
        root.clientWidth < 720 && root.clientHeight > root.clientWidth && ['live', 'over'].includes(state.phase);

    // A poharak helye és mérete az asztal aktuális méretéből
    function placeCups() {
        const table = $('.pg-table');
        const tall = isTall();
        root.classList.toggle('tall', tall);
        const [width, height] = [table.clientWidth, table.clientHeight];
        if (!width || !height) return;
        const [length, across] = tall ? [height, width] : [width, height];
        const rows = P.rackRows(Number($('.pg-cups').dataset.count));
        const pad = tall ? 8 : 12;
        const step = tall ? 0.74 : 0.9;
        const size = Math.min(
            tall ? 84 : 94,
            (across - 2 * pad) / (rows[0] + (tall ? 0 : 0.17)),
            (length / 2 - pad - 10) / ((rows.length - 1) * step + 1.12)
        );
        const spots = rows.flatMap((inRow, row) => Array.from({ length: inRow }, (_, i) => [row, i - (inRow - 1) / 2]));
        root.style.setProperty('--cup', `${size}px`);
        $$('.pg-cup').forEach((el) => {
            const [row, offset] = spots[el.dataset.cup];
            const along = pad + size * (0.56 + row * step);
            const side = across / 2 + offset * size;
            const isFar = Number(el.dataset.team) === 1;
            const [x, y] = tall ? [side, isFar ? along : length - along] : [isFar ? length - along : along, side];
            el.style.left = `${x}px`;
            el.style.top = `${y}px`;
            el.style.zIndex = Math.round(y);
        });
    }

    // A gyűrű a dobó arca körül a dobásidővel együtt fogy
    const RING =
        '<svg class="pg-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle class="left" cx="50" cy="50" r="45" pathLength="1"/></svg>';
    const seatHtml = (name) => `<span>${faceOf(name)}${RING}</span><b>${escapeHtml(name)}</b>`;

    // A két csapat a két végén: beállításnál üres helyek, utána a játékosok
    function renderSeats() {
        const { game } = state;
        [0, 1].forEach((team) => {
            const players = game ? game.teams[team].players : Array(D.settings().size).fill(null);
            $(`.pg-bench[data-team="${team}"]`).innerHTML = players
                .map((name) =>
                    name
                        ? `<button type="button" class="pg-seat" data-pong="seat" data-team="${team}" data-player="${escapeHtml(name)}">${seatHtml(name)}</button>`
                        : '<div class="pg-seat empty"><span>?</span></div>'
                )
                .join('');
            $(`.pg-side[data-team="${team}"]`).innerHTML = game
                ? `<b>${titleOf(game.teams[team])}</b><span class="num"></span>`
                : '';
        });
    }

    // Ami dobásonként változik az asztalon
    function syncTable() {
        const { game, picked, shooter, phase } = state;
        if (phase === 'stats') return; // ott nincs asztal
        const isPlaying = phase === 'live' && !isWaitingForFirst();
        const next = isPlaying ? shooter || currentThrower() : null;
        root.classList.toggle('timed', isPlaying && game.mode === 'hits');
        const canHit = (team) => isPlaying && isRunning() && !(game.mode === 'all' && next.team === team);
        $$('.pg-cup').forEach((el) => {
            const [team, cup] = [Number(el.dataset.team), Number(el.dataset.cup)];
            const isUp = !game || game.cups[team][cup] || inFlight.has(`${team}-${cup}`);
            const isPicked = picked?.team === team && picked.cups.includes(cup);
            el.classList.toggle('gone', !isUp);
            el.classList.toggle('picked', isPicked);
            el.classList.toggle('dim', Boolean(picked) && !isPicked);
            el.disabled = !isUp || !canHit(team);
            el.setAttribute('aria-label', `${game ? game.teams[team].name : `${team + 1}. csapat`}, ${cup + 1}. pohár`);
        });
        if (!game) return;
        $$('.pg-side .num').forEach((el, team) => {
            const left = String(
                P.cupsLeft(game, team) + [...inFlight].filter((key) => key.startsWith(`${team}-`)).length
            );
            if (el.textContent && el.textContent !== left) {
                el.classList.remove('hop');
                void el.offsetWidth; // újraindítja az animációt
                el.classList.add('hop');
            }
            el.textContent = left;
        });
        const stats = new Map(P.playerStats(game).map((player) => [player.name, player]));
        $$('.pg-seat').forEach((seat) => {
            const { player } = seat.dataset;
            const { cups, streak } = stats.get(player);
            seat.classList.toggle('next', next?.player === player);
            seat.classList.toggle(
                'ask',
                phase === 'live' && (isWaitingForFirst() || picked?.team === 1 - seat.dataset.team)
            );
            seat.dataset.cups = cups || '';
            seat.dataset.streak = streak >= 2 && game.mode === 'all' ? `${streak}×` : '';
        });
    }

    // ============================================================
    // MECCS
    // ============================================================

    const sinceLast = (now = P.clockTime(state.clock)) => Math.max(0, now - (state.game.throws.at(-1)?.t || 0));
    // „Csak a találatot” módban az idő alapján sejti, hol tartanak
    const missesSoFar = () => (state.game.mode === 'hits' ? P.missesSince(sinceLast(), currentPace()) : 0);
    const currentThrower = () => P.take(state.game, missesSoFar() + 1).at(-1);

    // A meccs minden változás után a készüléken is megvan, így újratöltés után is folytatható
    function saveProgress() {
        // Eldőlt meccset már nem: az a lejátszottak közé került
        if (state.phase !== 'live' || state.game.winner !== null) return;
        D.saveDraft({ ...state.game, ran: P.clockTime(state.clock) * 1000 });
    }

    function enterGame(game, ran = 0) {
        Object.assign(state, {
            game,
            clock: P.createClock(ran),
            champion: null,
            picked: null,
            shooter: null,
            isBounce: false,
            isLeaving: false
        });
        inFlight.clear();
        open('live');
        saveProgress();
    }

    function startGame({ teams, cups, tournamentId, matchId }) {
        const { mode, pace, bounce } = D.settings();
        enterGame(P.createGame({ cups, teams, rules: { mode, pace, bounce }, tournamentId, matchId }));
    }

    // A régi verzióban félbehagyott meccsekben még nincsenek szabályok és megállított óra
    function resume() {
        const { ran, startTs, ...draft } = D.readDraft();
        const game = { mode: 'all', pace: null, bounce: true, turn: null, ...draft };
        enterGame(game, ran ?? (game.throws.at(-1)?.t || 0) * 1000);
        if (!isWaitingForFirst()) togglePause();
    }

    function begin(team, player) {
        state.game.turn = { team, player };
        P.startClock(state.clock);
        refresh();
        saveProgress();
    }

    // Két gyors koppintás ne számítson két dobásnak
    function isLocked() {
        if (Date.now() < state.lockedUntil) return true;
        state.lockedUntil = Date.now() + 350;
        return false;
    }

    function tapCup(team, cup) {
        const { game, picked, shooter } = state;
        if (!game.cups[team][cup]) return;
        if (shooter?.team === team) return notify('A saját poharadba ne dobj!', 'error');
        const others = game.cups[team].flatMap((isUp, i) => (isUp && i !== cup ? [i] : []));
        // Pattintottnál két pohár esik ki: a másodikat az app választja, de át lehet koppintani
        if (state.isBounce && picked?.team === team && !picked.cups.includes(cup)) picked.cups = [picked.cups[0], cup];
        else {
            const cups = state.isBounce && others.length ? [cup, others.at(-1)] : [cup];
            state.picked = { team, cups, at: P.clockTime(state.clock) };
        }
        const throwers = game.teams[1 - team].players;
        if (game.mode === 'all') hit(P.nextThrower(game).player);
        else if (shooter) hit(shooter.player);
        else if (throwers.length === 1) hit(throwers[0]);
        else refresh();
    }

    // Pohár mellé koppintva: „Minden dobást” módban mellé, különben a legközelebbi pohár, ha tényleg közel volt
    function tapTable(x, y) {
        if (state.phase !== 'live' || isWaitingForFirst()) return;
        if (state.game.mode === 'all') return miss();
        const [near] = $$('.pg-cup:not(:disabled)')
            .map((el) => ({ el, away: Math.hypot(centerOf(el)[0] - x, centerOf(el)[1] - y) }))
            .sort((a, b) => a.away - b.away);
        if (near && near.away < near.el.clientWidth) near.el.click();
    }

    // Egy helyen lévő játékosra koppintottak: kezdő, dobó, vagy soron kívül jön
    function tapSeat(team, player) {
        const { game, picked, shooter, phase } = state;
        if (phase !== 'live') return;
        if (isWaitingForFirst()) return begin(team, player);
        if (picked) return picked.team === team ? notify('Ő a másik csapatban van.', 'error') : hit(player);
        if (game.mode === 'all') game.turn = { team, player };
        else state.shooter = shooter?.player === player ? null : { team, player };
        refresh();
        saveProgress();
    }

    function setBounce(isOn) {
        state.isBounce = isOn;
        const { picked } = state;
        state.picked = null;
        if (picked) tapCup(picked.team, picked.cups[0]);
        else refresh();
    }

    // Ennyi mellé volt az előző beírt dobás óta
    function guessMisses(player, now) {
        const { game } = state;
        if (game.mode !== 'hits') return 0;
        const guess = game.pace ? P.nearestMisses : P.likelyMisses;
        return guess(P.missOptions(game, player), sinceLast(now), currentPace());
    }

    function hit(player) {
        if (isLocked()) return;
        const { game, picked, isBounce } = state;
        const team = 1 - picked.team;
        const { cups, at } = picked;
        P.recordHit(game, { team, player, cups, isBounce, misses: guessMisses(player, at), t: Math.round(at) });
        cups.forEach((cup) => inFlight.add(`${picked.team}-${cup}`));
        Object.assign(state, { picked: null, shooter: null, isBounce: false });
        if (game.winner !== null) finish();
        else saveProgress();
        refresh();
        showHit(player, 1 - team, cups);
    }

    function miss() {
        if (isLocked() || !isRunning()) return;
        const { game, clock } = state;
        const { team, player } = P.nextThrower(game);
        P.recordMiss(game, Math.round(P.clockTime(clock)));
        saveProgress();
        refresh();
        showMiss(player, 1 - team);
    }

    function finish() {
        const { game, clock } = state;
        P.stopClock(clock);
        game.durationSec = Math.round(P.clockTime(clock));
        state.champion = D.finishGame(game);
    }

    function undo() {
        const { game, clock } = state;
        const wasOver = game.winner !== null;
        const last = P.undo(game);
        if (!last) return;
        inFlight.clear();
        Object.assign(state, { picked: null, shooter: null, champion: null, lockedUntil: 0 });
        if (wasOver) {
            game.durationSec = null;
            D.reopenGame(game);
            P.startClock(clock);
            setPhase('live');
        } else refresh();
        saveProgress();
        document.querySelectorAll('#toasts .toast').forEach((toast) => toast.remove());
        notify(`Visszavonva: ${last.p} dobása.`);
    }

    function togglePause() {
        if (isRunning()) P.stopClock(state.clock);
        else P.startClock(state.clock);
        refresh();
        saveProgress();
    }

    // „Csak a találatot” módban percekig nem nyúlnak a telefonhoz: a kijelző meccs közben ne aludjon el
    let wakeLock = null;
    function keepAwake() {
        const isPlaying =
            !root.hidden && state.phase === 'live' && isRunning() && document.visibilityState === 'visible';
        if (isPlaying) wakeLock ??= navigator.wakeLock?.request('screen').catch(() => null);
        else {
            wakeLock?.then((lock) => lock?.release());
            wakeLock = null;
        }
    }

    // ============================================================
    // MOZGÁSOK
    // ============================================================

    const centerOf = (el) => {
        const box = el.getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2];
    };

    // Ívben repülő labda két képernyőpont között; hops: hányszor pattan
    async function flyBall([x0, y0], [x1, y1], { hops = 1, ms = 460, height = 110 } = {}) {
        if (prefersCalm()) return;
        const [ball, shadow] = ['pg-ball', 'pg-ball shadow'].map((className) => {
            const el = document.createElement('i');
            el.className = className;
            document.body.append(el);
            return el;
        });
        const frames = Array.from({ length: 25 }, (_, i) => {
            const at = i / 24;
            const hop = (at * hops) % 1;
            const lift = at === 1 ? 0 : 4 * hop * (1 - hop) * height * (at * hops >= 1 ? 0.45 : 1);
            return { x: x0 + (x1 - x0) * at, y: y0 + (y1 - y0) * at, lift };
        });
        const options = { duration: ms, easing: 'linear', fill: 'forwards' };
        shadow.animate(
            frames.map(({ x, y }) => ({ transform: `translate(${x}px, ${y}px)` })),
            options
        );
        await ball.animate(
            frames.map(({ x, y, lift }) => ({
                transform: `translate(${x}px, ${y - lift}px) scale(${1 + lift / 150})`
            })),
            options
        ).finished;
        ball.remove();
        shadow.remove();
    }

    // A labda beleesik, a pohár kiborul az asztalról, és a másik csapat egyik embere megissza
    async function showHit(player, team, cups) {
        const { game } = state;
        const count = game.throws.length;
        const seat = seatEl(player);
        const drinkers = $$(`.pg-seat[data-team="${team}"]`);
        const drinker = drinkers[count % drinkers.length];
        seat.classList.add('throw');
        setTimeout(() => seat.classList.remove('throw'), 500);
        for (const cup of cups) {
            const el = cupEl(team, cup);
            const target = centerOf(el);
            if (cup === cups[0]) await flyBall(centerOf(seat), target, { hops: cups.length });
            burst({ x: target[0], y: target[1], amount: 9, reach: 0.16 });
            drink($('svg', el), target, drinker);
            inFlight.delete(`${team}-${cup}`);
            if (state.game === game) syncTable();
            await wait(140);
        }
        await wait(800);
        const isStillOver = state.game === game && game.winner !== null && state.phase === 'live';
        if (isStillOver) setPhase('over');
    }

    function drink(cup, [x, y], drinker) {
        if (prefersCalm() || !drinker) return;
        const copy = cup.cloneNode(true);
        copy.setAttribute('class', 'pg-beer pg-drink');
        copy.style.cssText = `left: ${x}px; top: ${y}px; width: ${cup.clientWidth}px;`;
        copy.dataset.team = cup.parentElement.dataset.team;
        document.body.append(copy);
        const [toX, toY] = centerOf(drinker);
        const move = `translate(${toX - x}px, ${toY - y - 14}px)`;
        copy.animate(
            [
                { transform: 'none' },
                { transform: 'translateY(-34px) scale(1.15)', offset: 0.25 },
                { transform: `${move} scale(.8)`, offset: 0.62 },
                { transform: `${move} rotate(-105deg) scale(.8)`, offset: 0.82, opacity: 1 },
                { transform: `${move} rotate(-105deg) scale(.5)`, opacity: 0 }
            ],
            { duration: 1150, easing: 'cubic-bezier(.4,.1,.2,1)' }
        ).onfinish = () => copy.remove();
        setTimeout(() => drinker.classList.add('gulp'), 700);
        setTimeout(() => drinker.classList.remove('gulp'), 1300);
    }

    async function showMiss(player, team) {
        const box = $('.pg-table').getBoundingClientRect();
        const near = team === 1 ? 0.24 : 0.76;
        const side = P.pickOne([0.12, 0.88]);
        const [u, v] = isTall() ? [side, near] : [team === 1 ? 0.78 : 0.22, side];
        await flyBall(centerOf(seatEl(player)), [box.left + box.width * u, box.top + box.height * v], {
            hops: 2,
            ms: 620
        });
    }

    // ============================================================
    // SORSOLÁS
    // ============================================================

    let drawRun = 0; // új sorsolásnál vagy ugrásnál a régi animáció leáll

    async function draw() {
        const run = ++drawRun;
        const teams = P.drawTeams(state.players);
        state.game = null;
        state.drawn = { teams, isDone: false };
        setPhase('draw');
        teams.forEach(({ players }, team) => {
            $(`.pg-bench[data-team="${team}"]`).innerHTML = players
                .map((name) => `<div class="pg-seat empty" data-player="${escapeHtml(name)}"><span>?</span></div>`)
                .join('');
        });

        const order = teams[0].players.flatMap((name, i) => [name, teams[1].players[i]]).filter(Boolean);
        for (const [at, name] of order.entries()) {
            const chips = $$('.pg-pool .chip:not(.out)');
            const target = chips.find((chip) => chip.dataset.player === name);
            // A fénycsík lassulva ugrál a nevek között, a végén a kisorsolton áll meg
            const hops = chips.length === 1 ? 0 : Math.max(4, 11 - at * 2);
            for (let hop = 0; hop <= hops && run === drawRun; hop++) {
                const lit =
                    hop === hops ? target : P.pickOne(chips.filter((chip) => !chip.classList.contains('active')));
                chips.forEach((chip) => chip.classList.toggle('active', chip === lit));
                await wait(55 + (hop / Math.max(1, hops)) ** 2 * 230);
            }
            if (run !== drawRun) return;
            await seatPlayer(name, target);
            if (run !== drawRun) return;
        }
        finishDraw();
    }

    async function seatPlayer(name, chip) {
        const seat = seatEl(name);
        const [x, y] = centerOf(chip);
        const [toX, toY] = centerOf(seat);
        chip.classList.remove('active');
        chip.classList.add('out');
        if (!prefersCalm()) {
            const face = document.createElement('span');
            face.className = 'pg-fly';
            face.textContent = faceOf(name);
            document.body.append(face);
            await face.animate(
                [
                    { transform: `translate(${x}px, ${y}px) scale(.8)` },
                    { transform: `translate(${(x + toX) / 2}px, ${Math.min(y, toY) - 60}px) scale(1.6)`, offset: 0.5 },
                    { transform: `translate(${toX}px, ${toY}px) scale(1)` }
                ],
                { duration: 420, easing: 'cubic-bezier(.4,0,.3,1)' }
            ).finished;
            face.remove();
        }
        seat.className = 'pg-seat land';
        seat.innerHTML = seatHtml(name);
    }

    function finishDraw() {
        drawRun++;
        state.drawn.teams
            .flatMap(({ players }) => players)
            .forEach((name) => {
                const seat = seatEl(name);
                if (!seat.classList.contains('empty')) return;
                seat.className = 'pg-seat';
                seat.innerHTML = seatHtml(name);
            });
        state.drawn.isDone = true;
        renderPanel();
    }

    // ============================================================
    // PANELEK AZ ASZTAL ALATT
    // ============================================================

    // action: melyik művelet kapja a koppintást (a bajnokság űrlapja sajátot ad meg)
    const cupPicker = (cups, action = 'cups') => `
        <div class="pg-count">
            <button type="button" class="icb soft-btn" data-pong="${action}" data-value="${cups - 1}" ${cups === 1 ? 'disabled' : ''} aria-label="Eggyel kevesebb pohár">${icon('minus')}</button>
            <b class="num" aria-live="polite">${cups}</b>
            <button type="button" class="icb soft-btn" data-pong="${action}" data-value="${cups + 1}" ${cups === P.MAX_CUPS ? 'disabled' : ''} aria-label="Eggyel több pohár">${icon('plus')}</button>
            ${seg(
                action,
                [3, 6, 10, 15, 20].map((count) => [count, count]),
                cups
            )}
        </div>`;
    const playerPicker = (selected, action = 'player') => `
        <div class="chips">
            ${D.data.roster.players
                .map(
                    ({ name, emoji }) =>
                        `<button type="button" class="chip" data-pong="${action}" data-player="${escapeHtml(name)}" aria-pressed="${selected.includes(name)}">${emoji} ${escapeHtml(name)}</button>`
                )
                .join('')}
            <form class="pg-add"><input class="fld" name="player" maxlength="24" placeholder="Új játékos" aria-label="Új játékos neve" autocomplete="off"><button class="icb soft-btn" aria-label="Játékos hozzáadása">${icon('plus')}</button></form>
        </div>`;
    const toTournament = (className) =>
        D.find('tournament', state.game.tournamentId)
            ? `<button type="button" class="${className}" data-pong="show-tournament" data-id="${state.game.tournamentId}">Vissza a bajnoksághoz</button>`
            : '';
    const playerButton = (name, team) =>
        `<button type="button" class="pg-name" data-pong="seat" data-team="${team}" data-player="${escapeHtml(name)}"><span>${faceOf(name)}</span>${escapeHtml(name)}</button>`;
    const bounceChip = () =>
        state.game.bounce
            ? `<button type="button" class="chip" data-pong="bounce" aria-pressed="${state.isBounce}">Pattintott<small>2 pohár</small></button>`
            : '';

    const panels = {
        setup() {
            const { cups, size } = D.settings();
            const { players } = state;
            const missing = size * 2 - players.length;
            const isOdd = missing < 0 && players.length % 2 === 1;
            const [smaller, larger] = [Math.floor(players.length / 2), Math.ceil(players.length / 2)];
            const note =
                missing > 0
                    ? `Még ${missing} játékos kell.`
                    : isOdd
                      ? 'Páratlanul vagytok, az egyik csapat eggyel nagyobb lesz.'
                      : `${players.length} játékos, ${smaller} a ${larger} ellen.`;
            return `
                <div class="pg-form">
                    <section><h3>Poharak csapatonként</h3>${cupPicker(cups)}</section>
                    <section>
                        <h3>Csapat mérete</h3>
                        ${seg(
                            'size',
                            [1, 2, 3, 4, 5].map((count) => [count, `${count} fő`]),
                            size
                        )}
                    </section>
                    <section><h3>Ki játszik?</h3>${playerPicker(players)}</section>
                    <div class="pg-rules">${rulesHtml()}</div>
                </div>
                <div class="pg-go">
                    <button type="button" class="btn" data-pong="draw" ${missing > 0 ? 'disabled' : ''}>${icon('dice')}Csapatok kisorsolása</button>
                    <p class="${missing > 0 || isOdd ? '' : 'plain'}">${note}</p>
                </div>`;
        },

        draw() {
            const { teams, isDone } = state.drawn;
            if (!isDone) {
                return `
                    <h3>Sorsolás</h3>
                    <div class="chips pg-pool">${state.players.map((name) => `<span class="chip" data-player="${escapeHtml(name)}">${faceOf(name)} ${escapeHtml(name)}</span>`).join('')}</div>
                    <button type="button" class="btn g" data-pong="skip">Ugorj a végére</button>`;
            }
            return `
                <div class="pg-teams">
                    ${teams
                        .map(
                            ({ name, emoji, players }, team) => `
                        <section data-team="${team}">
                            <label for="pongTeam${team}">${emoji} ${players.map(escapeHtml).join(', ')}</label>
                            <div><input class="fld" id="pongTeam${team}" data-team-name="${team}" maxlength="30" value="${escapeHtml(name)}" autocomplete="off"><button type="button" class="icb soft-btn" data-pong="rename" data-team="${team}" aria-label="Másik csapatnév">${icon('dice')}</button></div>
                        </section>`
                        )
                        .join('')}
                </div>
                <div class="row"><button type="button" class="btn" data-pong="start">Kezdődhet a meccs</button><button type="button" class="btn g" data-pong="draw">Újrasorsolás</button></div>`;
        },

        live() {
            const { game, picked, shooter, isLeaving } = state;
            if (game.winner !== null) return '';
            if (isLeaving) {
                return `
                    <h3>Kilépsz a meccsből?</h3><p class="pg-hint">Ha félreteszed, az óra megáll, és később innen folytatjátok.</p>
                    <div class="row"><button type="button" class="btn" data-pong="put-aside">Félreteszem</button><button type="button" class="btn g" data-pong="stay">Maradok</button><button type="button" class="pg-text danger" data-pong="quit">Elvetem a meccset</button></div>`;
            }
            if (isWaitingForFirst()) {
                return `<div class="pg-line"><div><h3>Ki kezd?</h3><p class="pg-hint">Koppints rá az asztalnál. Utána magától megy a sorrend.</p></div>
                    <button type="button" class="btn g" data-pong="random">${icon('dice')}Sorsold ki</button></div>`;
            }
            if (picked) {
                const team = 1 - picked.team;
                return `
                    <div class="pg-line"><h3>Ki találta el?</h3>${bounceChip()}<button type="button" class="icb" data-pong="cancel" aria-label="Mégsem">${icon('x')}</button></div>
                    <div class="pg-names" data-team="${team}">${game.teams[team].players.map((name) => playerButton(name, team)).join('')}</div>`;
            }
            if (game.mode === 'all') {
                const { player, team } = P.nextThrower(game);
                return `
                    <div class="pg-line"><h3 data-team="${team}">${faceOf(player)} ${escapeHtml(player)} dob</h3>${bounceChip()}</div>
                    <button type="button" class="btn pg-miss" data-pong="miss">Mellé</button>
                    <p class="pg-hint">Találatnál koppints a pohárra. Eddig ${game.throws.length} dobás volt.</p>`;
            }
            return `
                <div class="pg-timer">
                    <div class="pg-glass" aria-hidden="true">${glass(0, 'Lager')}<b class="num"></b></div>
                    <div class="pg-line"><h3></h3>${bounceChip()}</div>
                    <div class="pg-line">
                        <p class="pg-hint pg-tally" aria-live="off"></p>
                        <div class="pg-pace" role="group" aria-label="Egy dobás ideje">
                            <button type="button" data-pong="pace-step" data-value="-1" aria-label="Egy másodperccel kevesebb">−</button>
                            <p><b class="pg-seconds"></b><small>egy dobás</small></p>
                            <button type="button" data-pong="pace-step" data-value="1" aria-label="Egy másodperccel több">+</button>
                        </div>
                    </div>
                </div>
                ${lastHitHtml(P.lastGuess(game))}`;
        },

        over: () => `
            <div class="row">
                <button type="button" class="btn" data-pong="stats">Részletes statisztika</button>
                ${
                    state.game.tournamentId
                        ? toTournament('btn g')
                        : `<button type="button" class="btn g" data-pong="rematch">${icon('refresh')}Visszavágó</button><button type="button" class="btn g" data-pong="setup">Új meccs</button>`
                }
            </div>
            <button type="button" class="pg-text" data-pong="undo">Visszavonom az utolsó találatot</button>`,

        stats: () => `
            ${statsHtml(state.game)}
            <div class="row">
                ${
                    state.game.tournamentId
                        ? toTournament('btn')
                        : `<button type="button" class="btn" data-pong="rematch">${icon('refresh')}Visszavágó</button>`
                }
                <button type="button" class="btn g" data-pong="delete-game">${icon('trash')}Meccs törlése</button>
            </div>`
    };

    // Az utolsó találat, és hogy hány mellé volt előtte
    function lastHitHtml(guess) {
        if (!guess) return '<div class="pg-last"><p>Ha valaki talált, koppints a pohárra.</p></div>';
        const { player, misses, less, more } = guess;
        const stepButton = (value, sign) =>
            `<button type="button" data-pong="guess" data-value="${value ?? ''}" ${value === null ? 'disabled' : ''} aria-label="${value === null ? 'Nem javítható' : `Inkább ${value} mellé`}">${value === null ? sign : `${sign}${Math.abs(value - misses)}`}</button>`;
        return `
            <div class="pg-last">
                <p>${faceOf(player)} <b>${escapeHtml(player)}</b> talált, előtte <b>${misses} mellé</b></p>
                <div>${stepButton(less, '−')}${stepButton(more, '+')}</div>
            </div>`;
    }

    function renderPanel() {
        redraw($('.pg-panel'), panels[state.phase]());
        updateTally();
    }

    // Két találat között: ki dob, mennyi ideje van még, és eddig hány mellét feltételez az app.
    // isTick: magától telt le az idő, nem a beállítás változott
    function updateTally(isTick = false) {
        const el = $('.pg-tally');
        if (!el) return;
        const { left, level, isFilling } = P.countdown(sinceLast(), currentPace());
        $('.pg-pace .pg-seconds').textContent = `${currentPace()} mp`;
        root.style.setProperty('--level', level.toFixed(3));
        root.classList.toggle('pours', isFilling);
        showSeconds(Math.ceil(left));

        const misses = missesSoFar();
        const isNewMiss = misses === Number(el.dataset.count) + 1;
        if (el.dataset.count === String(misses)) return;
        el.dataset.count = misses;
        const { shooter } = state;
        const text = misses ? `kb. ${misses} mellé` : 'nincs mellé';
        $('.pg-timer h3').textContent = `${(shooter || currentThrower()).player} dob`;
        el.innerHTML = `<span>${shooter ? 'Melyiket találta el?' : text}</span>${'<i></i>'.repeat(Math.min(misses, 8))}`;
        syncTable();
        if (isTick && isNewMiss && !shooter && !dialog.classList.contains('active')) {
            const last = P.take(state.game, misses).at(-1);
            showMiss(last.player, 1 - last.team);
        }
    }

    // Az utolsó három másodpercnél a szám ugrik egyet, az arc pedig lüktet
    function showSeconds(seconds) {
        const number = $('.pg-glass .num');
        const isSoon = seconds <= Math.min(3, currentPace() / 2);
        root.classList.toggle('soon', isSoon);
        if (number.textContent === String(seconds)) return;
        number.textContent = seconds;
        if (isSoon && !prefersCalm()) {
            number.animate([{ transform: 'scale(1.7)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
        }
    }

    function renderTop() {
        const { phase, game } = state;
        const isLive = phase === 'live';
        const canUndo = isLive && game.throws.length > 0;
        const fullButton = document.fullscreenEnabled
            ? `<button type="button" class="icb pg-full" data-pong="full" aria-label="Teljes képernyő">${icon('expand')}</button>`
            : '';
        const buttons = isLive
            ? `<button type="button" class="icb" data-pong="leave" aria-label="Kilépés a meccsből">${icon('x')}</button>
               <b class="num pg-clock">${clockText(P.clockTime(state.clock))}</b>
               ${isWaitingForFirst() ? '' : `<button type="button" class="icb" data-pong="pause" aria-label="${isRunning() ? 'Szünet' : 'Folytatás'}">${icon(isRunning() ? 'pause' : 'resume')}</button>`}
               <button type="button" class="pg-undo push" data-pong="undo" ${canUndo ? '' : 'disabled'}>${icon('undo')}Vissza</button>
               <button type="button" class="icb" data-pong="options" aria-label="Meccs beállításai">${icon('gear')}</button>
               ${fullButton}`
            : `<button type="button" class="pg-back" data-pong="${phase === 'draw' ? 'setup' : 'close'}">${icon('left')}${phase === 'draw' ? 'Beállítás' : 'Sörpong'}</button>
               <button type="button" class="icb push" data-pong="help" aria-label="Útmutató">${icon('help')}</button>`;
        redraw($('.pg-top'), buttons);
        const titles = { setup: '<h1>Új meccs</h1>', draw: '<h1>Ki kivel lesz?</h1>', stats: resultHtml };
        const title = titles[phase] || '';
        $('.pg-title').innerHTML = typeof title === 'string' ? title : title(game);
        $('.pg-break').hidden = !(isLive && game.winner === null && !isWaitingForFirst() && !isRunning());
    }

    function refresh() {
        renderTop();
        renderPanel();
        syncTable();
        keepAwake();
    }

    function setPhase(phase) {
        state.phase = phase;
        if (phase === 'setup') Object.assign(state, { game: null, picked: null });
        if (phase !== 'draw') drawRun++;
        root.dataset.phase = phase;
        buildCups(state.game?.cupsPerSide || D.settings().cups);
        renderSeats();
        renderFlood();
        refresh();
        placeCups();
        drawChart();
        root.scrollTop = 0;
    }

    // ============================================================
    // MEGNYITÁS ÉS BEZÁRÁS
    // ============================================================

    function open(phase) {
        if (root.hidden) {
            root.hidden = false;
            document.documentElement.classList.add('pg-open');
            history.pushState({ pong: true }, ''); // így a telefon Vissza gombja ide jön, nem lép ki az appból
        }
        setPhase(phase);
        root.focus({ preventScroll: true });
    }

    function close() {
        Object.assign(state, { phase: 'setup', game: null, picked: null, isLeaving: false });
        drawRun++;
        root.hidden = true;
        keepAwake();
        document.documentElement.classList.remove('pg-open');
        if (document.fullscreenElement) document.exitFullscreen();
        if (history.state?.pong) history.back();
        document.dispatchEvent(new CustomEvent('sorapp:pong-closed'));
    }

    window.addEventListener('popstate', () => {
        if (root.hidden) return;
        if (state.phase !== 'live') return close();
        history.pushState({ pong: true }, ''); // meccs közben előbb rákérdez
        state.isLeaving = true;
        refresh();
    });

    async function openSetup() {
        if (!(await canStartNew())) return;
        const names = D.data.roster.players.map(({ name }) => name);
        state.players = state.players.filter((name) => names.includes(name));
        open('setup');
    }

    async function play(match) {
        if (await canStartNew()) startGame(match);
    }

    function showStats(game) {
        state.game = game;
        open('stats');
    }

    // ============================================================
    // GYŐZELEM ÉS STATISZTIKA
    // ============================================================

    const LOBES =
        'c0 26 60 26 60 0c0 50 90 50 90 0c0 20 50 20 50 0c0 38 110 38 110 0c0 64 70 64 70 0c0 28 100 28 100 0';

    // Győzelemkor a képernyő alulról megtelik sörrel
    function renderFlood() {
        const { phase, game, champion } = state;
        const flood = $('.pg-flood');
        flood.hidden = phase !== 'over';
        if (flood.hidden) return;
        const { winner, teams, durationSec } = game;
        const mvp = P.mvpOf(game);
        const score = P.teamStats(game).map(({ cups }) => cups);
        flood.innerHTML = `
            <svg class="pg-foam" aria-hidden="true"><path d="M0 84V60${LOBES.repeat(6)}V84Z" transform="matrix(1 0 0 -1 0 84)"/></svg>
            <div class="pg-win">
                ${cap('1.', { unlocked: true })}
                <h1>${titleOf(teams[winner])}</h1>
                <p>${score[winner]} : ${score[1 - winner]} lett, ${P.cupsLeft(game, winner)} pohár maradt állva. A meccs ${clockText(durationSec)} volt.</p>
                <p class="pg-mvp">${faceOf(mvp.name)} <span><b>${escapeHtml(mvp.name)}</b> a meccs embere, ${mvp.cups} pohárral</span></p>
                ${champion ? `<p class="pg-mvp">🏆 <span>Eldőlt a bajnokság, a győztes <b>${titleOf(champion)}</b></span></p>` : ''}
            </div>`;
        const spots = champion ? [0.5, 0.2, 0.8, 0.35, 0.65] : [0.5, 0.2, 0.8];
        spots.forEach((at, i) =>
            setTimeout(
                () => state.phase === 'over' && burst({ x: innerWidth * at, y: innerHeight * 0.45, amount: 26 }),
                500 + i * 380
            )
        );
    }

    const resultHtml = (game) => {
        const stats = P.teamStats(game);
        const tournament = D.find('tournament', game.tournamentId);
        return `
            <div class="pg-result">${game.teams
                .map(
                    (team, i) =>
                        `<div data-team="${i}"><b class="num">${stats[i].cups}</b><p>${titleOf(team)}${game.winner === i ? '<span>Győztes</span>' : ''}</p></div>`
                )
                .join('')}</div>
            <p class="pg-meta">${[
                dateText(game.date),
                `${clockText(game.durationSec || 0)} perc`,
                `${game.cupsPerSide} pohár csapatonként`,
                ...(tournament ? [escapeHtml(tournament.name)] : [])
            ].join(' · ')}</p>`;
    };

    function statsHtml(game) {
        const isGuess = P.hasGuess(game);
        const about = isGuess ? 'kb. ' : '';
        const teams = P.teamStats(game);
        const players = P.playerStats(game).sort(P.byResult);
        const mvp = P.mvpOf(game);
        const most = Math.max(...players.map(({ throws }) => throws), 1);
        const duel = ([label, key, unit = '']) => {
            const max = Math.max(teams[0][key], teams[1][key], 1);
            const bar = (team) =>
                `<b>${about}${teams[team][key]}${unit}</b><i data-team="${team}"><u style="width: ${(teams[team][key] / max) * 100}%"></u></i>`;
            return `<div class="pg-duel"><p>${label}</p>${bar(0)}${bar(1)}</div>`;
        };
        const playerRow = ({ name, team, cups, throws, hits, bounces, bestStreak, accuracy }) => `
            <div data-team="${team}">
                <span class="pg-face">${faceOf(name)}</span>
                <p><b>${escapeHtml(name)}</b><small>${about}${throws} dobás, ${hits} találat, ${accuracy}%${bounces ? `, ${bounces} pattintott` : ''}${bestStreak > 1 ? `, ${bestStreak} egymás után` : ''}</small></p>
                <b class="num">${cups}<small> pohár</small></b>
                <i style="width: ${(throws / most) * 100}%"><u style="width: ${(hits / Math.max(1, throws)) * 100}%"></u></i>
            </div>`;
        const shotText = ({ r, cups, est }) => {
            if (r === 'miss') return est ? 'mellé, becsült' : 'mellé';
            return r === 'bounce' ? `pattintott, ${cups.length} pohár` : 'talált';
        };
        return `
            <div class="pg-stats">
                <section class="pg-star">${cap('MVP', { unlocked: true })}<div><h3>${faceOf(mvp.name)} ${escapeHtml(mvp.name)}</h3><p>${mvp.cups} pohár, ${about}${mvp.accuracy}% pontosság${mvp.bestStreak > 1 ? `, ${mvp.bestStreak} találat egymás után` : ''}</p></div></section>
                <section>
                    <h3>A két csapat</h3>
                    ${[
                        ['Dobás', 'throws'],
                        ['Pontosság', 'accuracy', '%'],
                        ['Leghosszabb sorozat', 'bestStreak']
                    ]
                        .map(duel)
                        .join('')}
                </section>
                <section class="wide">
                    <h3>Megmaradt poharak</h3>
                    <div class="pg-chart" tabindex="0" role="img" aria-label="A két csapat megmaradt poharai dobásonként. A részletek lent, a dobások listájában."></div>
                </section>
                <section class="wide">
                    <h3>Játékosok</h3>
                    <div class="pg-players">${players.map(playerRow).join('')}</div>
                    <p class="pg-hint">A csík hossza a dobások száma, a színes része a találat.${isGuess ? ' A „kb.” számok becslések, mert a melléket nem nyomtátok be. A poharak és a győztes pontos.' : ''}</p>
                </section>
                <details class="wide">
                    <summary>Mind a ${game.throws.length} dobás</summary>
                    <ol>${game.throws.map((shot) => `<li data-team="${shot.team}" class="${shot.r}"><span>${clockText(shot.t)}</span><b>${escapeHtml(shot.p)}</b>${shotText(shot)}</li>`).join('')}</ol>
                </details>
            </div>`;
    }

    // Lépcsős vonal: hány pohara maradt a két csapatnak. Rámutatva vagy nyilakkal dobásonként olvasható.
    function drawChart() {
        const host = $('.pg-chart');
        const { game } = state;
        if (!host?.clientWidth || !game) return;
        const [width, height] = [host.clientWidth, 210];
        const [left, right, top, bottom] = [26, 12, 12, 26];
        const total = game.throws.length;
        const counts = [0, 1].map((team) => {
            let cups = game.cupsPerSide;
            return [cups, ...game.throws.map((shot) => (cups -= shot.team === team ? 0 : shot.cups.length))];
        });
        const x = (i) => left + (i / Math.max(1, total)) * (width - left - right);
        const y = (cups, team = 0) =>
            top + (1 - cups / game.cupsPerSide) * (height - top - bottom) + (team ? 1.5 : -1.5);
        const path = (team) =>
            counts[team]
                .map((cups, i) => (i ? `H${x(i).toFixed(1)}V${y(cups, team).toFixed(1)}` : `M${x(0)} ${y(cups, team)}`))
                .join('');
        const ticks = [...new Set([0, Math.round(game.cupsPerSide / 2), game.cupsPerSide])];
        const every = [5, 10, 20, 50].find((step) => total / step <= (width > 600 ? 10 : 5)) || 100;
        const marks = Array.from({ length: Math.floor(total / every) + 1 }, (_, i) => i * every);
        host.innerHTML = `
            <p class="pg-legend">${game.teams.map(({ name }, team) => `<span data-team="${team}"><i></i>${escapeHtml(name)}</span>`).join('')}</p>
            <svg width="${width}" height="${height}">
                ${ticks.map((n) => `<path class="grid" d="M${left} ${y(n) + 1.5}H${width - right}"/><text x="${left - 8}" y="${y(n) + 6}" text-anchor="end">${n}</text>`).join('')}
                ${marks.map((n) => `<text x="${x(n)}" y="${height - 4}" text-anchor="middle">${n || ''}</text>`).join('')}
                <text x="${left}" y="${height - 4}">dobás</text>
                <path class="line" data-team="0" d="${path(0)}"/><path class="line" data-team="1" d="${path(1)}"/>
                <g class="here" hidden><path d="M0 ${top}V${height - bottom}"/><circle data-team="0" r="5"/><circle data-team="1" r="5"/></g>
            </svg>
            <p class="pg-tip" hidden></p>`;
        const [here, tip] = [$('.here', host), $('.pg-tip', host)];
        let at = 0;
        const show = (i) => {
            at = Math.min(total, Math.max(0, i));
            const shot = game.throws[at - 1];
            const text = !shot ? 'Kezdés' : `${shot.p} ${shot.r === 'miss' ? 'mellé' : 'talált'}`;
            here.toggleAttribute('hidden', false);
            here.setAttribute('transform', `translate(${x(at)} 0)`);
            $$('circle', here).forEach((dot, team) => dot.setAttribute('cy', y(counts[team][at], team)));
            tip.hidden = false;
            tip.innerHTML = `<b>${at}. ${escapeHtml(text)}</b> ${counts[0][at]} : ${counts[1][at]}`;
            tip.style.left = `${Math.min(width - tip.offsetWidth, Math.max(0, x(at) - tip.offsetWidth / 2))}px`;
        };
        const hide = () => {
            here.toggleAttribute('hidden', true);
            tip.hidden = true;
        };
        host.onpointermove = host.onpointerdown = ({ clientX }) => {
            const from = host.getBoundingClientRect().left + left;
            show(Math.round(((clientX - from) / (width - left - right)) * total));
        };
        host.onpointerleave = host.onblur = hide;
        host.onkeydown = (event) => {
            const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
            if (!move) return;
            event.preventDefault();
            show(at + move);
        };
    }

    // ============================================================
    // GOMBOK
    // A data-pong attribútum a művelet neve. A kezdőlap (beerpong.js) a saját műveleteit is ide teszi.
    // ============================================================

    const actions = {
        // beállítás
        cups: ({ value }) => {
            D.changeSettings({ cups: P.clampCups(value) });
            buildCups(D.settings().cups);
            placeCups();
            refresh();
        },
        size: ({ value }) => {
            D.changeSettings({ size: Number(value) });
            renderSeats();
            refresh();
        },
        player: ({ player }) => {
            const { players } = state;
            state.players = players.includes(player) ? players.filter((name) => name !== player) : [...players, player];
            refresh();
        },
        mode: ({ value }) => {
            changeRules({ mode: value });
            Object.assign(state, { picked: null, shooter: null });
            refreshRules();
            if (state.phase === 'live') refresh();
        },
        'bounce-rule': ({ value }) => {
            changeRules({ bounce: value === 'on' });
            refreshRules();
            if (state.phase === 'live') refresh();
        },
        'pace-auto': () => {
            changeRules({ pace: null });
            refreshRules();
            updateTally();
        },
        'pace-step': ({ value }) => {
            changeRules({ pace: P.clampPace(currentPace() + Number(value)) });
            updateTally();
        },

        // sorsolás
        draw,
        skip: finishDraw,
        rename: ({ team }) => {
            state.drawn.teams[team].name = P.randomTeamName();
            $(`#pongTeam${team}`).value = state.drawn.teams[team].name;
        },
        start: () =>
            startGame({
                cups: D.settings().cups,
                teams: state.drawn.teams.map((team) => ({ ...team, name: team.name.trim() || P.randomTeamName() }))
            }),

        // meccs
        random: () => {
            const team = P.pickOne([0, 1]);
            begin(team, P.pickOne(state.game.teams[team].players));
        },
        seat: ({ team, player }) => tapSeat(Number(team), player),
        cup: ({ team, cup }) => tapCup(Number(team), Number(cup)),
        cancel: () => {
            state.picked = null;
            refresh();
        },
        bounce: () => setBounce(!state.isBounce),
        miss,
        guess: ({ value }) => {
            P.changeGuess(state.game, Number(value));
            saveProgress();
            refresh();
        },
        undo,
        pause: togglePause,
        options: () =>
            openDialog(
                'Meccs beállításai',
                `<div class="pg-form pg-rules">${rulesHtml()}</div>
                 <div class="row"><button type="button" class="btn" data-pong="answer">Kész</button><button type="button" class="btn g" data-pong="help">${icon('help')}Útmutató</button>${document.fullscreenEnabled ? `<button type="button" class="btn g" data-pong="full">${icon('expand')}Teljes képernyő</button>` : ''}</div>`
            ),
        leave: () => {
            state.isLeaving = true;
            refresh();
        },
        stay: () => {
            state.isLeaving = false;
            refresh();
        },
        'put-aside': () => {
            P.stopClock(state.clock);
            saveProgress();
            close();
        },
        quit: () => {
            D.clearDraft();
            close();
            notify('A meccs elvetve.');
        },

        // meccs után
        stats: () => setPhase('stats'),
        rematch: async () => {
            const { teams, cupsPerSide } = state.game;
            await play({ teams, cups: cupsPerSide });
        },
        setup: openSetup,
        'delete-game': async () => {
            const { id } = state.game;
            if (!(await ask('Törlöd a meccset?', 'A statisztikákból és a toplistából is eltűnik.', 'Törlöm'))) return;
            D.remove('game', id);
            close();
            notify('Meccs törölve.');
        },

        // ablakok
        close,
        help: () => openDialog('Sörpong útmutató', HELP),
        answer: ({ value }) => closeDialog(value === 'yes'),
        full: () => {
            closeDialog();
            if (document.fullscreenElement) document.exitFullscreen();
            else
                document.documentElement.requestFullscreen().catch(() => notify('Itt nem engedi a böngésző.', 'error'));
        }
    };

    document.addEventListener('click', ({ target, clientX, clientY }) => {
        const button = target.closest('[data-pong]');
        if (button) return actions[button.dataset.pong](button.dataset, button);
        if (target.closest('.pg-table')) tapTable(clientX, clientY);
        if (target === dialog) closeDialog();
    });

    // Az asztal fölött az app gyorsbillentyűi ne nyissanak ablakot
    const keepKeys = (event) => {
        const isFree = root.hidden || document.querySelector('.modal-overlay.active');
        if (!isFree) event.stopPropagation();
    };
    root.addEventListener('keydown', keepKeys);
    document.addEventListener('keydown', (event) => !root.contains(event.target) && keepKeys(event), true);

    root.addEventListener('input', ({ target }) => {
        const { teamName } = target.dataset;
        if (teamName) state.drawn.teams[teamName].name = target.value;
    });
    root.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = event.target.elements.player.value.trim();
        if (!D.addPlayer(name)) return;
        state.players = [...state.players, name];
        refresh();
        $('.pg-add input').focus();
    });

    // A dobásidő csúszkája: húzás közben csak a szám változik, elengedve mentődik
    document.addEventListener('input', ({ target }) => {
        if (target.id !== 'pongPace') return;
        const { min, max, value } = target;
        target.style.setProperty('--p', `${((value - min) / (max - min)) * 100}%`);
        $('.pg-seconds', target.closest('section')).textContent = `${value} mp`;
    });
    document.addEventListener('change', ({ target }) => {
        if (target.id !== 'pongPace') return;
        changeRules({ pace: P.clampPace(target.value) });
        refreshRules();
        updateTally();
    });

    setInterval(() => {
        if (root.hidden || state.phase !== 'live' || !isRunning()) return;
        $('.pg-clock').textContent = clockText(P.clockTime(state.clock));
        updateTally(true);
    }, 250);

    document.addEventListener('visibilitychange', () => {
        wakeLock = null; // háttérbe kerülve a böngésző magától elengedi
        keepAwake();
        saveProgress();
    });
    window.addEventListener('pagehide', () => !root.hidden && saveProgress());

    const resize = new ResizeObserver(() => {
        placeCups();
        drawChart();
    });
    resize.observe($('.pg-table'));
    resize.observe($('.pg-panel'));

    return {
        actions,
        escapeHtml,
        titleOf,
        dateText,
        seg,
        cupPicker,
        playerPicker,
        rulesHtml,
        ask,
        redraw,
        CUP,
        resume,
        play,
        showStats,
        close,
        isOpen: () => !root.hidden
    };
})();
