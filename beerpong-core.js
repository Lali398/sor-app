/* ============================================================
   SÖRPONG – szabályok és számítások (window.PongCore)
   Nem nyúl az oldalhoz és nem ment semmit, ezért külön is ellenőrizhető.

   Egy dobás: { p: név, team: 0|1, r: 'hit' | 'bounce' | 'miss', cups: [eltalált poharak], t: másodperc, est: becsült-e }
   Két mód: 'all' = minden dobást beírnak, 'hits' = csak a találatot, a melléket a sorrend és az idő adja.
   ============================================================ */
window.PongCore = (() => {
    'use strict';

    const MAX_CUPS = 20;
    const MAX_GUESS = 60; // ennyi mellénél többet nem feltételez két találat között
    const PACE = { min: 2, max: 60, base: 10 }; // másodperc dobásonként; base: amíg nincs elég korábbi meccs

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const clampCups = (count) => clamp(Math.round(Number(count)) || 6, 1, MAX_CUPS);
    const clampPace = (pace) => clamp(Math.round(Number(pace)) || PACE.base, PACE.min, PACE.max);
    const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
    const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

    function shuffle(list) {
        const mixed = [...list];
        for (let i = mixed.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
        }
        return mixed;
    }

    // ============================================================
    // NEVEK ÉS ARCOK
    // ============================================================

    const FACES = ['😎', '🤠', '🥳', '😈', '🤖', '👽', '🦸', '🧙', '🥷', '🧛', '🤡', '👻', '🐵', '🦄', '🍀', '⚡'];
    const TEAM_FACES = ['🦁', '🦈', '🐉', '🐺', '🦅', '🐯', '🦖', '🐙', '🦍', '🐸', '🦊', '🐻', '🏴‍☠️', '🦉'];
    const TEAM_FIRST =
        'Habzó Részeg Villám Arany Tüzes Jeges Vad Bátor Legendás Szomjas Turbó Pörgős Krémes Ördögi'.split(' ');
    const TEAM_LAST =
        'Oroszlánok Sörcápák Hurrikánok Vikingek Titánok Sárkányok Pumák Kobrák Bikák Farkasok Gladiátorok Mesterlövészek Kalózok Hódok'.split(
            ' '
        );

    const randomTeamName = () => `${pickOne(TEAM_FIRST)} ${pickOne(TEAM_LAST)}`;
    const newTeam = (players) => ({ name: randomTeamName(), emoji: pickOne(TEAM_FACES), players });
    // Olyan arc, ami még senkié; ha elfogytak, akkor bármelyik, csak ne a kizárt
    function newFace(players, except) {
        const free = FACES.filter((face) => face !== except && !players.some(({ emoji }) => emoji === face));
        return pickOne(free.length ? free : FACES.filter((face) => face !== except));
    }
    // Aki már nincs a játékosok között, annak a nevéből jön ki mindig ugyanaz az arc
    const faceFromName = (name) =>
        FACES[
            [...Array(name.length).keys()].reduce((hash, i) => (hash * 31 + name.charCodeAt(i)) >>> 0, 0) % FACES.length
        ];

    // ============================================================
    // MECCS
    // ============================================================

    // Piramis a pohárszámból, az első sor van az asztal szélén: 6 → [3, 2, 1], 7 → [4, 3]
    function rackRows(count) {
        let size = 1;
        while ((size * (size + 1)) / 2 < count) size++;
        const rows = [];
        for (let left = count; left > 0; left -= rows.at(-1), size--) rows.push(Math.min(left, size));
        return rows;
    }

    // rules: { mode, pace, bounce } – pace: kézzel megadott dobásidő, vagy null, ha az app méri
    const createGame = ({ cups, teams, rules, tournamentId = null, matchId = null }) => ({
        id: newId(),
        date: new Date().toISOString(),
        cupsPerSide: cups,
        tournamentId,
        matchId,
        teams: teams.map(({ name, emoji, players }) => ({ name, emoji, players: [...players] })),
        cups: teams.map(() => Array(cups).fill(true)),
        throws: [],
        winner: null,
        durationSec: null,
        turn: null, // { team, player }: ő jön, ha nem a sorrend dönt (kezdés, kézi átállítás, visszavonás után)
        ...rules
    });

    const cupsLeft = (game, team) => game.cups[team].filter(Boolean).length;

    // --- Dobási sorrend: a két csapat felváltva dob, csapaton belül körben mennek ---
    function* upcoming({ teams, throws, turn }) {
        if (!throws.length && !turn) return;
        const last = [-1, -1];
        throws.forEach(({ team, p }) => (last[team] = teams[team].players.indexOf(p)));
        let team = turn ? turn.team : 1 - throws.at(-1).team;
        if (turn) last[team] = teams[team].players.indexOf(turn.player) - 1;
        while (true) {
            const { players } = teams[team];
            last[team] = (last[team] + 1) % players.length;
            yield { team, player: players[last[team]] };
            team = 1 - team;
        }
    }

    function take(game, count) {
        const list = [];
        if (count > 0) for (const next of upcoming(game)) if (list.push(next) === count) break;
        return list;
    }
    const nextThrower = (game) => take(game, 1)[0] || null;

    // --- Mellék becslése ---
    // A sorrend miatt csak néhány szám jöhet szóba: 2 fős csapatoknál például 1, 5, 9, 13…
    const missOptions = (game, player) =>
        take(game, MAX_GUESS).flatMap((next, index) => (next.player === player ? [index] : []));

    // Ha most esne be egy találat, ennyi mellé volt előtte
    const missesSince = (elapsed, pace) => clamp(Math.round(elapsed / pace) - 1, 0, MAX_GUESS - 1);

    // Visszaszámlálás a következő feltételezett melléig: hány mp van hátra, és mennyire van tele a pohár (0–1).
    // Találat után fél dobásnyi idő alatt megtelik (előkerül a labda, valaki iszik), aztán ürül.
    function countdown(elapsed, pace) {
        const left = Math.max(0, (missesSince(elapsed, pace) + 1.5) * pace - elapsed);
        const isFilling = left > pace;
        return { left: Math.min(pace, left), level: isFilling ? 3 - (2 * left) / pace : left / pace, isFilling };
    }

    // Kézzel megadott dobásidőnél az idő dönt: az órához legközelebbi szám, ami a sorrendbe belefér
    const nearestMisses = (options, elapsed, pace) =>
        options.reduce(
            (best, option) =>
                Math.abs(elapsed / pace - 1 - option) < Math.abs(elapsed / pace - 1 - best) ? option : best,
            options[0] ?? 0
        );

    // Mért tempónál a legvalószínűbb: mennyire illik az eltelt időhöz, és mennyire ritka ennyi mellé egymás után.
    // Ha sokkal több idő telt el, inkább szünetet feltételez, mint rengeteg mellét.
    function likelyMisses(options, elapsed, pace) {
        const weigh = (misses) => {
            const throws = misses + 1;
            const spread = pace * 0.45 * Math.sqrt(throws);
            const late = elapsed - throws * pace;
            const onTime = Math.exp(-((late / spread) ** 2) / 2) / spread;
            const afterBreak = late > 0 ? throws * 0.0005 * Math.exp(-late / 60) : 0;
            return (onTime + afterBreak) * 0.75 ** misses;
        };
        return options.reduce((best, option) => (weigh(option) > weigh(best) ? option : best), options[0] ?? 0);
    }

    // A társaság tempója a végigkattintott meccsekből (két dobás közti idő közepe)
    function paceOf(games) {
        const gaps = games
            .flatMap(({ throws = [] }) =>
                throws.some(({ est }) => est) ? [] : throws.map(({ t }, i) => t - throws[i - 1]?.t)
            )
            .filter((gap) => gap >= PACE.min && gap <= PACE.max)
            .sort((a, b) => a - b);
        return gaps.length < 20 ? null : gaps[Math.floor(gaps.length / 2)];
    }

    // --- Dobások rögzítése ---
    function recordMiss(game, t) {
        const { team, player } = nextThrower(game);
        game.throws.push({ p: player, team, r: 'miss', cups: [], t });
        game.turn = null;
    }

    // misses: ennyi mellé volt az előző beírt dobás óta
    function recordHit(game, { team, player, cups, isBounce = false, misses = 0, t }) {
        const from = game.throws.at(-1)?.t || 0;
        const missed = take(game, misses).map((next, index) => ({
            p: next.player,
            team: next.team,
            r: 'miss',
            cups: [],
            t: Math.round(from + ((t - from) * (index + 1)) / (misses + 1)),
            est: true
        }));
        game.throws.push(...missed, { p: player, team, r: isBounce ? 'bounce' : 'hit', cups, t });
        game.turn = null;
        cups.forEach((cup) => (game.cups[1 - team][cup] = false));
        if (!cupsLeft(game, 1 - team)) game.winner = team;
    }

    // Az utolsó dobás vissza, és megint a dobója jön. A becsült mellék a találattal együtt tűnnek el.
    function undo(game) {
        const last = game.throws.pop();
        if (!last) return null;
        let first = last;
        last.cups.forEach((cup) => (game.cups[1 - last.team][cup] = true));
        while (last.r !== 'miss' && game.throws.at(-1)?.est) first = game.throws.pop();
        game.turn = { team: first.team, player: first.p };
        game.winner = null;
        return last;
    }

    // Az utolsó találat előtti becsült mellék száma, és mire lehet javítani
    function lastGuess(game) {
        const hit = game.throws.at(-1);
        if (game.mode !== 'hits' || !hit || hit.r === 'miss') return null;
        const before = { ...game, throws: [...game.throws], cups: game.cups.map((side) => [...side]) };
        undo(before);
        const misses = game.throws.length - 1 - before.throws.length;
        const options = missOptions(before, hit.p);
        const at = options.indexOf(misses);
        return { player: hit.p, team: hit.team, misses, less: options[at - 1] ?? null, more: options[at + 1] ?? null };
    }

    function changeGuess(game, misses) {
        const { p: player, team, r, cups, t } = undo(game);
        recordHit(game, { team, player, cups, isBounce: r === 'bounce', misses, t });
    }

    // --- Meccsóra: csak akkor megy, amikor játszanak ---
    const createClock = (ran = 0) => ({ ran, since: null });
    const clockTime = ({ ran, since }) => (ran + (since === null ? 0 : Date.now() - since)) / 1000;
    const startClock = (clock) => (clock.since ??= Date.now());
    function stopClock(clock) {
        clock.ran = clockTime(clock) * 1000;
        clock.since = null;
    }

    // --- Sorsolás: a kimaradók felváltva kerülnek a két csapatba ---
    function drawTeams(players) {
        const mixed = shuffle(players);
        return [0, 1].map((team) => newTeam(mixed.filter((_, index) => index % 2 === team)));
    }

    // ============================================================
    // STATISZTIKA ÉS TOPLISTA
    // ============================================================

    function playerStats({ teams, throws = [] }) {
        const stats = new Map();
        const add = (name, team) =>
            stats
                .set(name, { name, team, throws: 0, hits: 0, bounces: 0, cups: 0, streak: 0, bestStreak: 0 })
                .get(name);
        teams.forEach(({ players }, team) => players.forEach((name) => add(name, team)));
        throws.forEach(({ p, team, r, cups }) => {
            const player = stats.get(p) || add(p, team);
            player.throws++;
            player.streak = r === 'miss' ? 0 : player.streak + 1;
            player.bestStreak = Math.max(player.bestStreak, player.streak);
            if (r === 'miss') return;
            player.hits++;
            player.cups += cups.length;
            if (r === 'bounce') player.bounces++;
        });
        return [...stats.values()].map((player) => ({ ...player, accuracy: percent(player.hits, player.throws) }));
    }

    function teamStats(game) {
        const players = playerStats(game);
        return game.teams.map((_, team) => {
            const members = players.filter((player) => player.team === team);
            const sum = (key) => members.reduce((total, player) => total + player[key], 0);
            return {
                cups: sum('cups'),
                throws: sum('throws'),
                hits: sum('hits'),
                accuracy: percent(sum('hits'), sum('throws')),
                bestStreak: Math.max(0, ...members.map((player) => player.bestStreak))
            };
        });
    }

    const byResult = (a, b) => b.cups - a.cups || b.accuracy - a.accuracy;
    const mvpOf = (game) =>
        playerStats(game)
            .filter(({ team }) => team === game.winner)
            .sort(byResult)[0] || null;
    const isFinished = ({ winner }) => winner !== null && winner !== undefined;
    const hasGuess = ({ throws = [] }) => throws.some(({ est }) => est);

    const emptyRank = (rest) => ({ ...rest, games: 0, wins: 0, throws: 0, hits: 0, cups: 0, bestStreak: 0, mvps: 0 });
    const withRates = (ranking) =>
        [...ranking.values()].map((entry) => ({
            ...entry,
            winPct: percent(entry.wins, entry.games),
            hitPct: percent(entry.hits, entry.throws)
        }));
    function addResult(entry, stats, isWinner) {
        entry.games++;
        if (isWinner) entry.wins++;
        ['throws', 'hits', 'cups'].forEach((key) => (entry[key] += stats[key]));
        entry.bestStreak = Math.max(entry.bestStreak, stats.bestStreak);
    }

    function playerRanking(games) {
        const ranking = new Map();
        games.filter(isFinished).forEach((game) => {
            playerStats(game).forEach((stats) => {
                const { name, team } = stats;
                if (!ranking.has(name)) ranking.set(name, emptyRank({ name }));
                addResult(ranking.get(name), stats, team === game.winner);
            });
            const mvp = mvpOf(game);
            if (mvp) ranking.get(mvp.name).mvps++;
        });
        return withRates(ranking);
    }

    // Egy csapatot a tagjai azonosítanak. A meccsek a legújabbal kezdődnek, így a legutóbbi csapatnév marad meg.
    function teamRanking(games) {
        const ranking = new Map();
        games.filter(isFinished).forEach((game) => {
            const stats = teamStats(game);
            game.teams.forEach(({ name, emoji, players }, team) => {
                const key = players
                    .map((player) => player.toLowerCase())
                    .sort()
                    .join('|');
                if (!key) return;
                if (!ranking.has(key)) ranking.set(key, emptyRank({ name, emoji, players }));
                addResult(ranking.get(key), stats[team], team === game.winner);
            });
        });
        return withRates(ranking);
    }

    // Rendezés több szempont szerint: ha az elsőben egyformák, a következő dönt
    const byRank =
        (...keys) =>
        (a, b) =>
            keys.reduce((order, key) => order || b[key] - a[key], 0);

    // ============================================================
    // BAJNOKSÁG
    // Résztvevő: { id, name, emoji, players }, párosítás: { round, pos, a, b, winner, gameId, aCups, bCups }
    // ============================================================

    const minEntrants = ({ mode, teamSize }) => (mode === 'csapat' ? teamSize * 2 : 3);
    const entrantOf = (tournament, id) => tournament.entities.find((entrant) => entrant.id === id) || null;
    const newMatch = (round, pos, a = null, b = null) => ({
        id: newId(),
        round,
        pos,
        a,
        b,
        winner: null,
        gameId: null,
        aCups: null,
        bCups: null
    });

    // Csapatban a kimaradók felváltva kerülnek a meglévő csapatokhoz
    function entrantsOf({ mode, teamSize, players }, faceOf) {
        if (mode === 'egyeni') {
            return players.map((name) => ({ id: newId(), name, emoji: faceOf(name), players: [name] }));
        }
        const mixed = shuffle(players);
        const count = Math.floor(mixed.length / teamSize);
        const full = mixed.slice(0, count * teamSize);
        const rest = mixed.slice(count * teamSize);
        return Array.from({ length: count }, (_, team) => ({
            id: newId(),
            ...newTeam([
                ...full.slice(team * teamSize, (team + 1) * teamSize),
                ...rest.filter((_, index) => index % count === team)
            ])
        }));
    }

    // Kieséses ágrajz 2 hatványára töltve. Aki ellenfél nélkül marad, az erőnyerő, és rögtön továbbjut.
    function knockoutMatches(ids) {
        const mixed = shuffle(ids);
        let half = 1;
        while (half * 2 < mixed.length) half *= 2;
        const matches = Array.from({ length: half }, (_, pos) => newMatch(1, pos, mixed[pos], mixed[half + pos]));
        for (let round = 2, count = half / 2; count >= 1; round++, count /= 2) {
            for (let pos = 0; pos < count; pos++) matches.push(newMatch(round, pos));
        }
        matches
            .filter(({ round, b }) => round === 1 && !b)
            .forEach((match) => {
                match.winner = match.a;
                advance(matches, match);
            });
        return matches;
    }

    function advance(matches, { round, pos, winner }) {
        const next = matches.find((match) => match.round === round + 1 && match.pos === Math.floor(pos / 2));
        if (!next) return;
        next[pos % 2 ? 'b' : 'a'] = winner;
        // A régi verzió néha lejátszás nélkül továbbjuttatott valakit; ha mégis lett ellenfele, játsszák le
        if (next.winner && !next.gameId) next.winner = null;
    }

    // Körmérkőzés: az első résztvevő a helyén marad, a többi körbeforog
    function roundRobinMatches(ids) {
        const circle = ids.length % 2 ? [...ids, null] : [...ids];
        const matches = [];
        for (let round = 1; round < circle.length; round++) {
            for (let pos = 0; pos < circle.length / 2; pos++) {
                const [a, b] = [circle[pos], circle.at(-1 - pos)];
                if (a && b) matches.push(newMatch(round, pos, a, b));
            }
            circle.splice(1, 0, circle.pop());
        }
        return matches;
    }

    function createTournament({ name, mode, format, cups, teamSize, players }, faceOf) {
        const entities = entrantsOf({ mode, teamSize, players }, faceOf);
        const ids = entities.map(({ id }) => id);
        return {
            id: newId(),
            name: name.trim() || `Sörpong Kupa (${new Date().toLocaleDateString('hu-HU')})`,
            date: new Date().toISOString(),
            mode,
            format,
            cupsPerSide: cups,
            teamSize: mode === 'csapat' ? teamSize : 1,
            entities,
            matches: format === 'kieses' ? knockoutMatches(ids) : roundRobinMatches(ids),
            status: 'active',
            champion: null
        };
    }

    // Tabella: győzelem 3 pont, utána a pohárkülönbség, majd az eltalált poharak döntenek
    function standingsOf({ entities, matches }) {
        const table = new Map(
            entities.map(({ id, name, emoji }) => [
                id,
                { id, name, emoji, played: 0, wins: 0, losses: 0, cupsFor: 0, cupsAgainst: 0, pts: 0 }
            ])
        );
        matches
            .filter(({ winner }) => winner)
            .forEach(({ a, b, aCups, bCups, winner }) => {
                [
                    [a, aCups, bCups],
                    [b, bCups, aCups]
                ].forEach(([id, own, other]) => {
                    const row = table.get(id);
                    if (!row) return;
                    row.played++;
                    row.cupsFor += own || 0;
                    row.cupsAgainst += other || 0;
                    row[winner === id ? 'wins' : 'losses']++;
                    if (winner === id) row.pts += 3;
                });
            });
        return [...table.values()]
            .map((row) => ({ ...row, diff: row.cupsFor - row.cupsAgainst }))
            .sort((a, b) => b.pts - a.pts || b.diff - a.diff || b.cupsFor - a.cupsFor);
    }

    // Beírja a meccs eredményét. Ha ezzel eldőlt a bajnokság, a bajnokot adja vissza.
    function applyResult(tournament, game) {
        const { matches, format } = tournament;
        const match = matches.find(({ id }) => id === game.matchId);
        if (!match) return null;
        const [a, b] = teamStats(game);
        Object.assign(match, {
            winner: game.winner === 0 ? match.a : match.b,
            gameId: game.id,
            aCups: a.cups,
            bCups: b.cups
        });
        if (format === 'kieses') advance(matches, match);
        if (matches.some(({ winner }) => !winner)) return null;
        tournament.champion = format === 'kieses' ? matches.at(-1).winner : standingsOf(tournament)[0].id;
        tournament.status = 'finished';
        return entrantOf(tournament, tournament.champion);
    }

    function roundName({ matches, format }, round) {
        if (format !== 'kieses') return `${round}. forduló`;
        const left = Math.max(...matches.map((match) => match.round)) - round;
        return ['Döntő', 'Elődöntő', 'Negyeddöntő'][left] || `${round}. kör`;
    }

    // ============================================================
    // MENTÉSI FORMA
    // Egy táblázatcellába 50 000 karakter fér. Ami hosszabb lenne, abban a dobások rövid sorokként mennek:
    // [játékos sorszáma, eredmény, idő, becsült-e, ...poharak]
    // ============================================================

    const MAX_LENGTH = 45000;
    const playersOf = ({ teams }) => teams.flatMap(({ players }, team) => players.map((p) => ({ p, team })));

    function pack(game) {
        if (JSON.stringify(game).length <= MAX_LENGTH) return game;
        const players = playersOf(game);
        const throws = game.throws.map(({ p, team, r, cups, t, est }) => [
            players.findIndex((player) => player.p === p && player.team === team),
            r,
            t,
            est ? 1 : 0,
            ...cups
        ]);
        return { ...game, throws };
    }
    function unpack(game) {
        if (!Array.isArray(game.throws?.[0])) return game;
        const players = playersOf(game);
        const throws = game.throws.map(([player, r, t, est, ...cups]) => ({
            ...players[player],
            r,
            cups,
            t,
            ...(est && { est: true })
        }));
        return { ...game, throws };
    }

    return {
        pack,
        unpack,
        MAX_CUPS,
        PACE,
        clampCups,
        clampPace,
        percent,
        pickOne,
        randomTeamName,
        newFace,
        faceFromName,
        rackRows,
        createGame,
        cupsLeft,
        take,
        nextThrower,
        missOptions,
        missesSince,
        countdown,
        nearestMisses,
        likelyMisses,
        paceOf,
        recordMiss,
        recordHit,
        undo,
        lastGuess,
        changeGuess,
        createClock,
        clockTime,
        startClock,
        stopClock,
        drawTeams,
        playerStats,
        teamStats,
        byResult,
        mvpOf,
        isFinished,
        hasGuess,
        playerRanking,
        teamRanking,
        byRank,
        minEntrants,
        entrantOf,
        createTournament,
        standingsOf,
        applyResult,
        roundName
    };
})();
