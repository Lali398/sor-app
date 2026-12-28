/* ============================================================
   SÖRPONG – a fül tartalma: meccsek, bajnokság, játékosok, toplista
   Maga a meccs teljes képernyőn fut (pong-match.js).
   ============================================================ */
(() => {
    'use strict';

    const P = PongCore;
    const D = PongData;
    const { icon, cap } = SorUi;
    const { data, faceOf, notify } = D;
    const { escapeHtml, titleOf, dateText, seg, ask, redraw, CUP } = PongMatch;
    const root = document.getElementById('beerpong-root');

    const VIEWS = { matches: 'Meccsek', tournaments: 'Bajnokság', players: 'Játékosok', ranking: 'Toplista' };
    const MATCHES_AT_ONCE = 8;
    const NEW_TOURNAMENT = { name: '', mode: 'egyeni', format: 'kieses', cups: 6, teamSize: 2, players: [] };

    const page = {
        status: 'loading', // loading → ready vagy error
        error: null,
        view: 'matches',
        isShowingAll: false, // a meccslistában
        tournamentId: null, // a megnyitott bajnokság
        form: null, // az új bajnokság adatai kitöltés közben
        ranking: 'egyeni',
        sort: 'wins'
    };

    // ============================================================
    // MECCSEK
    // ============================================================

    // A kezdőlap asztala: félbehagyott meccsnél az aktuális állás, különben tele poharakkal
    function rackHtml(team, cups) {
        const rows = P.rackRows(cups.length);
        let cup = 0;
        return `
            <div class="pb-rack" data-team="${team}" style="--rows: ${rows[0]}" aria-hidden="true">
                ${rows.map((count) => `<div>${Array.from({ length: count }, () => `<span class="${cups[cup++] ? '' : 'gone'}">${CUP}</span>`).join('')}</div>`).join('')}
            </div>`;
    }

    function heroHtml() {
        const draft = D.readDraft();
        const [first, second] = draft?.cups || [Array(6).fill(true), Array(6).fill(true)];
        const count = (cups) => cups.filter(Boolean).length;
        return `
            <section>
                <div class="pb-hero">
                    ${rackHtml(0, first)}
                    <div>
                        ${
                            draft
                                ? `<p class="num">${count(first)} : ${count(second)}</p><button type="button" class="btn" data-pong="resume">Folytatom</button>`
                                : `<button type="button" class="btn" data-pong="setup">${icon('dice')}Új meccs</button>`
                        }
                    </div>
                    ${rackHtml(1, second)}
                </div>
                ${
                    draft
                        ? `<div class="pb-draft"><p><b>Félbehagyott meccs</b> ${titleOf(draft.teams[0])} és ${titleOf(draft.teams[1])}</p><button type="button" class="pg-text danger" data-pong="drop-draft">Elvetem</button></div>`
                        : ''
                }
            </section>`;
    }

    function figuresHtml(games) {
        const throws = games.flatMap((game) => game.throws || []);
        const hits = throws.filter(({ r }) => r !== 'miss').length;
        const about = games.some(P.hasGuess) ? 'kb. ' : '';
        const best = P.playerRanking(games).sort(P.byRank('wins', 'hitPct'))[0];
        const figures = [
            [games.length, 'lejátszott meccs'],
            [`${about}${throws.length}`, 'dobás összesen'],
            [`${about}${P.percent(hits, throws.length)}%`, 'találati arány'],
            [escapeHtml(best.name), `a legtöbb győzelem (${best.wins})`]
        ];
        return `<dl class="pb-figures">${figures.map(([value, label]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
    }

    function matchRow(game) {
        const score = P.teamStats(game).map(({ cups }) => cups);
        const tournament = D.find('tournament', game.tournamentId);
        const side = (team) => `<span class="${game.winner === team ? 'won' : ''}">${titleOf(game.teams[team])}</span>`;
        return `
            <button type="button" class="pb-match" data-pong="show-game" data-id="${escapeHtml(game.id)}">
                ${side(0)}<b class="num">${score[0]} : ${score[1]}</b>${side(1)}
                <small>${dateText(game.date)}${tournament ? ` · ${escapeHtml(tournament.name)}` : ''}</small>
            </button>`;
    }

    function matchesHtml() {
        const games = data.games.filter(P.isFinished);
        const active = data.tournaments.filter(({ status }) => status === 'active');
        const shown = page.isShowingAll ? games : games.slice(0, MATCHES_AT_ONCE);
        return `
            ${heroHtml()}
            ${games.length ? figuresHtml(games) : ''}
            ${active.length ? `<section><h2 class="h2">Folyamatban lévő bajnokság</h2>${active.map(tournamentRow).join('')}</section>` : ''}
            <section>
                <h2 class="h2">Lejátszott meccsek</h2>
                ${shown.map(matchRow).join('') || '<p class="empty">Még nincs lejátszott meccs. Indíts egyet fent, a játékosokat ott is felveheted.</p>'}
                ${shown.length < games.length ? `<button type="button" class="btn g pb-more" data-pong="all-matches">Mind a ${games.length} meccs</button>` : ''}
            </section>`;
    }

    // ============================================================
    // JÁTÉKOSOK
    // ============================================================

    function playersHtml() {
        const { players } = data.roster;
        const ranking = new Map(P.playerRanking(data.games).map((entry) => [entry.name, entry]));
        const card = ({ id, name, emoji }) => {
            const { games, wins, hitPct } = ranking.get(name) || { games: 0 };
            return `
                <li class="pb-player">
                    <button type="button" class="pb-face" data-pong="change-face" data-id="${id}" aria-label="${escapeHtml(name)} új arcot kap" title="Új arc">${emoji}</button>
                    <div><b>${escapeHtml(name)}</b><small>${games ? `${games} meccs, ${wins} győzelem, ${hitPct}%` : 'Még nem játszott'}</small></div>
                    <button type="button" class="icb" data-pong="remove-player" data-id="${id}" aria-label="${escapeHtml(name)} törlése">${icon('trash')}</button>
                </li>`;
        };
        return `
            <form class="pb-add" data-form="player">
                <input class="fld" name="player" maxlength="24" placeholder="Új játékos neve" aria-label="Új játékos neve" autocomplete="off">
                <button class="btn">${icon('plus')}Felveszem</button>
            </form>
            ${players.length ? `<ul class="pb-players">${players.map(card).join('')}</ul><p class="note">Koppints az arcára, ha másikat szeretnél.</p>` : '<p class="empty">Még nincs játékos. Vedd fel a társaságot, és az app csapatokat sorsol belőlük.</p>'}`;
    }

    // ============================================================
    // TOPLISTA
    // ============================================================

    const METRICS = {
        wins: ['Győzelem', ({ wins }) => `${wins} győzelem`],
        games: ['Meccs', ({ games }) => `${games} meccs`],
        winPct: ['Győzelmi arány', ({ winPct }) => `${winPct}% győzelem`],
        cups: ['Pohár', ({ cups }) => `${cups} pohár`],
        hitPct: ['Pontosság', ({ hitPct }) => `${hitPct}% pontosság`],
        bestStreak: ['Sorozat', ({ bestStreak }) => `${bestStreak} zsinórban`],
        mvps: ['MVP', ({ mvps }) => `${mvps} MVP`]
    };
    const TEAM_METRICS = ['wins', 'games', 'winPct', 'cups', 'hitPct'];

    function rankingHtml() {
        const isSolo = page.ranking === 'egyeni';
        const metrics = isSolo ? Object.keys(METRICS) : TEAM_METRICS;
        const sort = metrics.includes(page.sort) ? page.sort : 'wins';
        const list = isSolo
            ? P.playerRanking(data.games).sort(P.byRank(sort, 'wins', 'cups'))
            : P.teamRanking(data.games).sort(P.byRank(sort, 'wins', 'winPct', 'cups'));
        const switcher = seg('ranking', Object.entries({ egyeni: 'Egyéni', csapat: 'Csapat' }), page.ranking);
        if (!list.length)
            return `${switcher}<p class="empty">Még nincs adat. Az első meccs után itt lesz a rangsor.</p>`;

        const unit = sort.endsWith('Pct') ? '%' : '';
        const label = METRICS[sort][0].toLowerCase();
        const faceOfEntry = ({ name, emoji }) => (isSolo ? faceOf(name) : escapeHtml(emoji));
        const spot = (entry, place) => `
            <div class="pb-spot" data-place="${place + 1}">
                <span class="pb-face">${faceOfEntry(entry)}</span>
                <b>${escapeHtml(entry.name)}</b>
                <div aria-hidden="true">${CUP.repeat(3 - place)}</div>
                <p class="num">${entry[sort]}${unit}</p>
            </div>`;
        const row = (entry, i) => `
            <li>
                <b class="num">${i + 1}.</b>
                <span class="pb-face">${faceOfEntry(entry)}</span>
                <div>
                    <b>${escapeHtml(entry.name)}</b>
                    ${isSolo || entry.players.length === 1 ? '' : `<small>${entry.players.map(escapeHtml).join(', ')}</small>`}
                    <small>${metrics
                        .filter((key) => key !== sort)
                        .map((key) => METRICS[key][1](entry))
                        .join(', ')}</small>
                </div>
                <p class="num">${entry[sort]}${unit}<small>${label}</small></p>
            </li>`;
        return `
            ${switcher}
            <div class="chips" role="group" aria-label="Rendezés">
                ${metrics.map((key) => `<button type="button" class="chip" data-pong="sort" data-value="${key}" aria-pressed="${key === sort}">${METRICS[key][0]}</button>`).join('')}
            </div>
            <div class="pb-podium">${list.slice(0, 3).map(spot).join('')}</div>
            <ol class="pb-ranking">${list.map(row).join('')}</ol>
            <p class="note">Ezt csak te látod.${data.games.some(P.hasGuess) ? ' Ahol a melléket nem nyomtátok be, ott a pontosság becsült.' : ''}</p>`;
    }

    // ============================================================
    // BAJNOKSÁG
    // ============================================================

    const MODES = {
        egyeni: ['Egyéni', 'Mindenki magáért játszik.'],
        csapat: ['Csapat', 'A csapatokat az app sorsolja ki.']
    };
    const FORMATS = {
        kieses: ['Kieséses', 'Ágrajz, aki kikap, kiesik.'],
        kormerkozes: ['Körmérkőzés', 'Mindenki játszik mindenkivel, a győzelem 3 pont.']
    };
    const progressOf = ({ matches }) => ({ done: matches.filter(({ winner }) => winner).length, all: matches.length });
    const labels = (options) => Object.entries(options).map(([key, [label]]) => [key, label]);

    function tournamentRow(tournament) {
        const { id, name, date, mode, entities, cupsPerSide, champion } = tournament;
        const { done, all } = progressOf(tournament);
        const winner = champion && P.entrantOf(tournament, champion);
        return `
            <article class="pb-tournament">
                <button type="button" data-pong="show-tournament" data-id="${id}">
                    <b>${escapeHtml(name)}</b>
                    <small>${MODES[mode][0]}, ${entities.length} résztvevő, ${cupsPerSide} pohár · ${dateText(date)}</small>
                    ${
                        winner
                            ? `<span>Bajnok: <b>${titleOf(winner)}</b></span>`
                            : `<span class="pb-progress"><i style="width: ${P.percent(done, all)}%"></i></span><small>${done} / ${all} meccs megvolt</small>`
                    }
                </button>
                <button type="button" class="icb" data-pong="remove-tournament" data-id="${id}" aria-label="${escapeHtml(name)} törlése">${icon('trash')}</button>
            </article>`;
    }

    function tournamentsHtml() {
        if (page.form) return tournamentFormHtml(page.form);
        const opened = page.tournamentId && D.find('tournament', page.tournamentId);
        if (opened) return tournamentHtml(opened);
        const list = (title, status) => {
            const rows = data.tournaments.filter((tournament) => tournament.status === status).map(tournamentRow);
            return rows.length ? `<section><h2 class="h2">${title}</h2>${rows.join('')}</section>` : '';
        };
        return `
            <button type="button" class="btn pb-new" data-pong="new-tournament">${icon('podium')}Új bajnokság</button>
            ${list('Folyamatban', 'active')}${list('Befejezett', 'finished')}
            ${data.tournaments.length ? '' : '<p class="empty">Még nem volt bajnokság. Indíts egyet, és derüljön ki, ki a legjobb.</p>'}`;
    }

    function tournamentFormHtml({ name, mode, format, cups, teamSize, players }) {
        const missing = P.minEntrants({ mode, teamSize }) - players.length;
        const teamSizes = [
            [2, '2 fős csapatok'],
            [3, '3 fős csapatok']
        ];
        return `
            <h2 class="h2">Új bajnokság</h2>
            <div class="pg-form">
                <section><h3><label for="tournamentName">Név</label></h3><input class="fld" id="tournamentName" maxlength="40" placeholder="Pénteki Sörpong Kupa" value="${escapeHtml(name)}" autocomplete="off"></section>
                <section><h3>Lebonyolítás</h3>${seg('form-format', labels(FORMATS), format)}<p class="pg-hint">${FORMATS[format][1]}</p></section>
                <section><h3>Ki ki ellen?</h3>${seg('form-mode', labels(MODES), mode)}<p class="pg-hint">${MODES[mode][1]}</p>${mode === 'csapat' ? seg('form-size', teamSizes, teamSize) : ''}</section>
                <section><h3>Poharak csapatonként</h3>${PongMatch.cupPicker(cups, 'form-cups')}</section>
                <section><h3>Résztvevők</h3>${PongMatch.playerPicker(players, 'form-player')}</section>
                <div class="pg-rules">${PongMatch.rulesHtml()}</div>
            </div>
            <div class="pb-submit">
                <button type="button" class="btn" data-pong="create-tournament" ${missing > 0 ? 'disabled' : ''}>${icon('dice')}Sorsolás és indítás</button>
                <button type="button" class="btn g" data-pong="cancel-tournament">Mégsem</button>
                <p>${missing > 0 ? `Még ${missing} játékos kell.` : `${players.length} játékos.`}</p>
            </div>`;
    }

    function tournamentHtml(tournament) {
        const { name, mode, format, cupsPerSide, champion } = tournament;
        const { done, all } = progressOf(tournament);
        const winner = champion && P.entrantOf(tournament, champion);
        return `
            <button type="button" class="pg-back" data-pong="close-tournament">${icon('left')}Bajnokságok</button>
            <h2 class="pb-title">${escapeHtml(name)}</h2>
            <p class="pb-about">${MODES[mode][0]}, ${FORMATS[format][0].toLowerCase()}, ${cupsPerSide} pohár, ${done} / ${all} meccs megvolt</p>
            ${
                winner
                    ? `<section class="pb-champion">${cap('1.', { unlocked: true })}<div><p>A bajnokság győztese</p><h3>${titleOf(winner)}</h3>${mode === 'csapat' ? `<p>${winner.players.map(escapeHtml).join(', ')}</p>` : ''}</div></section>`
                    : ''
            }
            ${format === 'kieses' ? bracketHtml(tournament) : roundRobinHtml(tournament)}`;
    }

    // Egy párosítás két oldala, az eredmény, és ami épp csinálható vele
    function tieHtml(tournament, match) {
        const { id, a, b, winner, gameId, aCups, bCups } = match;
        const slot = (entrantId, cups) => {
            const entrant = P.entrantOf(tournament, entrantId);
            return `<p class="${winner && winner === entrantId ? 'won' : ''}"><span>${entrant ? titleOf(entrant) : '–'}</span>${cups === null ? '' : `<b class="num">${cups}</b>`}</p>`;
        };
        const canPlay = a && b && !winner;
        const action = canPlay
            ? `<button type="button" class="btn sm" data-pong="play-match" data-id="${tournament.id}" data-match="${id}">${icon('resume')}Lejátszás</button>`
            : gameId && D.find('game', gameId)
              ? `<button type="button" class="pg-text" data-pong="show-game" data-id="${gameId}">Statisztika</button>`
              : winner && !gameId
                ? '<small>erőnyerő, továbbjutott</small>'
                : '';
        return `<div class="pb-tie ${canPlay ? 'open' : ''}">${slot(a, aCups)}${winner && !gameId ? '' : slot(b, bCups)}${action}</div>`;
    }

    const roundsOf = ({ matches }) => [...new Set(matches.map(({ round }) => round))].sort((a, b) => a - b);
    const matchesIn = ({ matches }, round) =>
        matches.filter((match) => match.round === round).sort((a, b) => a.pos - b.pos);

    const bracketHtml = (tournament) => `
        <div class="pb-bracket" tabindex="0" role="group" aria-label="Ágrajz">
            ${roundsOf(tournament)
                .map(
                    (round) => `
                <section>
                    <h3>${P.roundName(tournament, round)}</h3>
                    <div>${matchesIn(tournament, round)
                        .map((match) => `<div class="pb-cell">${tieHtml(tournament, match)}</div>`)
                        .join('')}</div>
                </section>`
                )
                .join('')}
        </div>`;

    function roundRobinHtml(tournament) {
        const row = ({ name, emoji, played, wins, losses, cupsFor, cupsAgainst, diff, pts }, i) => `
            <tr>
                <td>${i + 1}.</td><td class="cell-name">${titleOf({ name, emoji })}</td>
                <td class="average-cell">${pts}</td>
                <td>${played}</td><td>${wins}</td><td>${losses}</td>
                <td>${cupsFor}</td><td>${cupsAgainst}</td><td>${diff > 0 ? '+' : ''}${diff}</td>
            </tr>`;
        return `
            <div class="table-container always pb-standings">
                <table>
                    <thead><tr><th></th><th>${tournament.mode === 'egyeni' ? 'Játékos' : 'Csapat'}</th><th>Pont</th><th>Meccs</th><th>Győz.</th><th>Ver.</th><th title="Eltalált pohár">Ütött</th><th title="Elvesztett pohár">Kapott</th><th>+/−</th></tr></thead>
                    <tbody>${P.standingsOf(tournament).map(row).join('')}</tbody>
                </table>
            </div>
            ${roundsOf(tournament)
                .map(
                    (round) => `
                <section>
                    <h3 class="h2">${P.roundName(tournament, round)}</h3>
                    <div class="pb-ties">${matchesIn(tournament, round)
                        .map((match) => tieHtml(tournament, match))
                        .join('')}</div>
                </section>`
                )
                .join('')}`;
    }

    // ============================================================
    // MEGJELENÍTÉS
    // ============================================================

    const pages = { matches: matchesHtml, tournaments: tournamentsHtml, players: playersHtml, ranking: rankingHtml };

    function errorHtml({ message, missingSheet }) {
        return `
            <div class="empty">
                <p>${escapeHtml(message)}</p>
                ${missingSheet ? '<p>Nyisd meg a Google Táblázatot, hozz létre egy új, üres munkalapot <b>Sörpong</b> néven, aztán próbáld újra.</p>' : ''}
                <button type="button" class="btn" data-pong="reload">Újrapróbálom</button>
            </div>`;
    }

    // isNew: másik oldal, ezért beúszik; helyben változásnál nyugton marad
    function render(isNew = false) {
        const { status, error, view } = page;
        if (status === 'loading')
            root.innerHTML =
                '<div class="empty" role="status"><span class="spinner pb-spinner"></span>Sörpong betöltése</div>';
        else if (status === 'error') root.innerHTML = errorHtml(error);
        else {
            const html = `
                <div class="pb-bar">${seg('view', Object.entries(VIEWS), view)}<button type="button" class="icb soft-btn" data-pong="help" aria-label="Útmutató">${icon('help')}</button></div>
                <div class="pb-view ${isNew ? 'new' : ''}" data-view="${view}">${pages[view]()}</div>`;
            redraw(root, html);
            showOpenTie();
        }
    }

    // Telefonon az ágrajz oldalra görgethető: a következő lejátszható meccs legyen szem előtt
    function showOpenTie() {
        const tie = root.querySelector('.pb-bracket .open');
        if (tie) tie.closest('.pb-bracket').scrollLeft = tie.closest('section').offsetLeft - 24;
    }

    // Bajnokságot nyit meg, vagy az új bajnokság űrlapját; más oldalra lépve mindkettő bezárul
    function goTo(view, { tournamentId = null, form = null } = {}) {
        Object.assign(page, { view, tournamentId, form, isShowingAll: false });
        render(true);
        const top = root.getBoundingClientRect().top + scrollY - 90;
        if (scrollY > top) scrollTo(0, top);
    }

    async function load() {
        const hadData = page.status === 'ready';
        try {
            await D.load();
            page.status = 'ready';
        } catch (error) {
            if (!hadData || error.missingSheet) Object.assign(page, { status: 'error', error });
            else notify('Most nem érhető el a szerver, a készüléken lévő sörpong adatokat látod.');
        }
        // Gépelés közben ne tűnjön el a beírt szöveg
        if (!root.contains(document.activeElement) || !document.activeElement.matches('input')) render();
    }

    // A fül első megnyitásakor, vagy ha közben más jelentkezett be
    function openTab() {
        const email = D.signedInEmail();
        if (!email) {
            root.innerHTML = '<p class="empty">A sörponghoz be kell jelentkezned.</p>';
            return;
        }
        if (email === D.currentEmail() && page.status !== 'error') return render();
        const hasCache = D.open(email);
        Object.assign(page, {
            status: hasCache ? 'ready' : 'loading',
            view: 'matches',
            tournamentId: null,
            form: null
        });
        render(true);
        load();
    }

    // ============================================================
    // GOMBOK
    // ============================================================

    const updateForm = (values) => {
        Object.assign(page.form, values);
        render();
    };

    Object.assign(PongMatch.actions, {
        view: ({ value }) => goTo(value),
        reload: () => {
            page.status = 'loading';
            render();
            load();
        },

        resume: PongMatch.resume,
        'drop-draft': async () => {
            if (!(await ask('Elveted a félbehagyott meccset?', 'Az eddigi állás elveszik.', 'Elvetem'))) return;
            D.clearDraft();
            render();
        },
        'show-game': ({ id }) => PongMatch.showStats(D.find('game', id)),
        'all-matches': () => {
            page.isShowingAll = true;
            render();
        },

        'change-face': ({ id }) => {
            D.changeFace(id);
            render();
            root.querySelector(`.pb-face[data-id="${id}"]`).classList.add('new');
        },
        'remove-player': async ({ id }) => {
            const { name } = data.roster.players.find((player) => player.id === id);
            if (
                !(await ask(
                    `${escapeHtml(name)} törlése`,
                    'A korábbi meccsei és a statisztikája megmaradnak.',
                    'Törlöm'
                ))
            )
                return;
            D.removePlayer(id);
            render();
        },

        ranking: ({ value }) => {
            page.ranking = value;
            render();
        },
        sort: ({ value }) => {
            page.sort = value;
            render();
        },

        'new-tournament': () => goTo('tournaments', { form: { ...NEW_TOURNAMENT, players: [] } }),
        'cancel-tournament': () => goTo('tournaments'),
        'close-tournament': () => goTo('tournaments'),
        'show-tournament': ({ id }) => {
            if (PongMatch.isOpen()) PongMatch.close();
            goTo('tournaments', { tournamentId: id });
        },
        'form-mode': ({ value }) => updateForm({ mode: value }),
        'form-format': ({ value }) => updateForm({ format: value }),
        'form-size': ({ value }) => updateForm({ teamSize: Number(value) }),
        'form-cups': ({ value }) => updateForm({ cups: P.clampCups(value) }),
        'form-player': ({ player }) => {
            const { players } = page.form;
            updateForm({
                players: players.includes(player) ? players.filter((name) => name !== player) : [...players, player]
            });
        },
        'create-tournament': () => {
            const tournament = P.createTournament(page.form, faceOf);
            D.add('tournament', tournament);
            goTo('tournaments', { tournamentId: tournament.id });
            notify('Kisorsolva, kezdődhet a bajnokság!', 'success');
        },
        'play-match': ({ id, match }) => {
            const tournament = D.find('tournament', id);
            const { a, b } = tournament.matches.find((item) => item.id === match);
            const teams = [a, b].map((entrantId) => P.entrantOf(tournament, entrantId));
            PongMatch.play({ teams, cups: tournament.cupsPerSide, tournamentId: id, matchId: match });
        },
        'remove-tournament': async ({ id }) => {
            const { name } = D.find('tournament', id);
            if (!(await ask('Törlöd a bajnokságot?', `${name}: a lejátszott meccsek megmaradnak.`, 'Törlöm'))) return;
            D.remove('tournament', id);
            render();
            notify('Bajnokság törölve.');
        }
    });

    root.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = event.target.elements.player.value.trim();
        if (!D.addPlayer(name)) return;
        if (page.form) page.form.players = [...page.form.players, name];
        render();
        root.querySelector('[name="player"]').focus();
    });
    root.addEventListener('input', ({ target }) => {
        if (target.id === 'tournamentName') page.form.name = target.value;
    });

    document.addEventListener('sorapp:pong-closed', () => render());
    document.querySelector('[data-tab-content="user-beerpong-content"]').addEventListener('click', openTab);
})();
