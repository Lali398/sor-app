/* ============================================================
   SÖRPONG – adatok és mentés (window.PongData)
   Minden a felhasználó fiókjához tartozik, más nem látja.

   A készüléken mindig ott a legutóbbi állapot (bp_cache_EMAIL), a félbehagyott meccs külön (bp_active_EMAIL).
   A mentések sorban, egyesével mennek a szerverre. Ami nem jut el odáig (pl. nincs net), az a pending listában
   marad a készüléken, és a következő alkalommal magától elmegy.
   ============================================================ */
window.PongData = (() => {
    'use strict';

    const LISTS = { game: 'games', tournament: 'tournaments' };
    const DEFAULT_SETTINGS = { cups: 6, size: 2, mode: 'hits', pace: null, bounce: true };

    const data = { roster: { players: [] }, games: [], tournaments: [], pending: {} };
    let email = null;
    let isWaitingForNet = false;
    let line = Promise.resolve(); // a szerverre menő kérések sora
    let beforeResult = null; // a bajnokság állása az utolsó eredmény előtt, ha azt visszavonnák

    const notify = (message, type) => window.showToast?.(message, { type });

    function signedInEmail() {
        try {
            return JSON.parse(localStorage.getItem('userData')).email || null;
        } catch {
            return null;
        }
    }

    // ============================================================
    // KÉSZÜLÉKEN TÁROLT ADATOK
    // ============================================================

    function readStored(key) {
        try {
            return JSON.parse(localStorage.getItem(`${key}_${email}`));
        } catch {
            return null;
        }
    }
    function writeStored(key, value) {
        try {
            localStorage.setItem(`${key}_${email}`, JSON.stringify(value));
        } catch {
            /* betelt a tárhely: a szerverre menő mentést ez nem zavarja */
        }
    }
    const writeCache = () => writeStored('bp_cache', data);

    const readDraft = () => readStored('bp_active');
    const saveDraft = (game) => writeStored('bp_active', game);
    const clearDraft = () => localStorage.removeItem(`bp_active_${email}`);

    // ============================================================
    // SZERVER
    // ============================================================

    async function request(payload) {
        const response = await fetch('/api/sheet', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem('userToken')}`
            },
            body: JSON.stringify(payload)
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok) return result;
        throw Object.assign(new Error(result.error || 'Hálózati hiba történt.'), {
            status: response.status,
            missingSheet: Boolean(result.missingSheet)
        });
    }

    const inLine = (task) => (line = line.catch(() => {}).then(task));

    const localCopy = ({ type, id }) =>
        type === 'roster' ? data.roster : data[LISTS[type]].find((item) => item.id === id);

    // Feljegyzi, hogy mi változott; a következő küldéssel megy fel
    function note(type, id, action) {
        data.pending[`${type} ${id}`] = { type, id, action };
        writeCache();
    }
    const sendAll = () => inLine(sendPending);
    function change(type, id, action) {
        note(type, id, action);
        sendAll();
    }

    async function sendPending() {
        const owner = email;
        const failed = new Set();
        const nextChange = () => Object.entries(data.pending).find(([, item]) => !failed.has(item));
        for (let next = nextChange(); next && owner === signedInEmail(); next = nextChange()) {
            const [key, item] = next;
            const { type, id, action } = item;
            const copy = localCopy(item);
            try {
                if (action === 'delete') await request({ action: 'BEERPONG_DELETE', type, id });
                else if (copy) await request({ action: 'BEERPONG_SAVE', type, id, data: PongCore.pack(copy) });
            } catch (error) {
                if (!error.status) return waitForNet();
                const isAlreadyGone = action === 'delete' && error.status === 404;
                if (!isAlreadyGone) {
                    failed.add(item);
                    notify(`Sörpong mentési hiba: ${error.message}`, 'error');
                    continue;
                }
            }
            if (owner !== email) return;
            // Ha küldés közben újra változott, akkor maradjon a sorban
            if (data.pending[key] === item) delete data.pending[key];
            writeCache();
        }
        if (isWaitingForNet && !failed.size) {
            isWaitingForNet = false;
            notify('Visszajött a net, a sörpong mentések feltöltve.', 'success');
        }
    }

    function waitForNet() {
        if (!isWaitingForNet) notify('Nincs net. A készüléken megvan, és magától feltöltődik, ha visszajön.');
        isWaitingForNet = true;
    }

    const byDate = (a, b) => String(b.date).localeCompare(String(a.date));

    // A szerver állapota, kivéve azt, ami innen még nem ment fel
    function takeOver({ roster, games, tournaments }) {
        const lists = { games, tournaments };
        Object.entries(LISTS).forEach(([type, list]) => {
            const isPending = ({ id }) => data.pending[`${type} ${id}`];
            data[list] = [
                ...data[list].filter(isPending),
                ...(lists[list] || []).filter((item) => item?.id && !isPending(item)).map(PongCore.unpack)
            ].sort(byDate);
        });
        if (!data.pending['roster roster']) {
            data.roster = Array.isArray(roster?.players) ? roster : { players: [] };
        }
        writeCache();
    }

    // Megnyitja a bejelentkezett felhasználó adatait. Visszaadja, hogy van-e már mit mutatni a készülékről.
    function open(userEmail) {
        email = userEmail;
        const cached = readStored('bp_cache');
        Object.assign(data, { roster: { players: [] }, games: [], tournaments: [], pending: {} }, cached);
        isWaitingForNet = false;
        beforeResult = null;
        return Boolean(cached);
    }

    // Letölti a friss adatokat; előbb felküldi, ami még itt várakozik
    const load = () =>
        inLine(async () => {
            const owner = email;
            await sendPending();
            const fresh = await request({ action: 'BEERPONG_GET' });
            if (owner === email) takeOver(fresh);
        });

    window.addEventListener('online', () => {
        if (email && Object.keys(data.pending).length) sendAll();
    });

    // ============================================================
    // JÁTÉKOSOK ÉS BEÁLLÍTÁSOK
    // ============================================================

    const saveRoster = () => change('roster', 'roster', 'save');
    const findPlayer = (name) => data.roster.players.find((player) => player.name.toLowerCase() === name.toLowerCase());
    const faceOf = (name) => findPlayer(name)?.emoji || PongCore.faceFromName(name);

    // Igazat ad vissza, ha felvette
    function addPlayer(name) {
        const { players } = data.roster;
        if (!name) return false;
        if (findPlayer(name)) {
            notify('Ilyen nevű játékos már van.', 'error');
            return false;
        }
        const id = `${Date.now().toString(36)}-${players.length}`;
        players.push({ id, name, emoji: PongCore.newFace(players) });
        saveRoster();
        return true;
    }
    function removePlayer(id) {
        data.roster.players = data.roster.players.filter((player) => player.id !== id);
        saveRoster();
    }
    function changeFace(id) {
        const { players } = data.roster;
        const player = players.find((one) => one.id === id);
        player.emoji = PongCore.newFace(players, player.emoji);
        saveRoster();
    }

    // A legutóbbi meccsbeállítások a játékosokkal együtt tárolódnak, így másik készüléken is megvannak
    const settings = () => ({ ...DEFAULT_SETTINGS, ...data.roster.settings });
    function changeSettings(values) {
        data.roster.settings = { ...settings(), ...values };
        note('roster', 'roster', 'save'); // sokszor állítják egymás után, ezért csak a következő mentéssel megy fel
    }

    // A dobásidő: amit kézzel megadtak, különben amit a régi meccsekből mért, különben az alapérték
    const measured = { games: null, count: 0, pace: null };
    function measuredPace() {
        const { games } = data;
        if (measured.games !== games || measured.count !== games.length) {
            Object.assign(measured, { games, count: games.length, pace: PongCore.paceOf(games) });
        }
        return measured.pace;
    }
    const usualPace = () => measuredPace() ?? PongCore.PACE.base;

    // ============================================================
    // MECCSEK ÉS BAJNOKSÁGOK
    // ============================================================

    const find = (type, id) => data[LISTS[type]].find((item) => item.id === id) || null;
    const save = (type, item) => change(type, item.id, 'save');
    function add(type, item) {
        data[LISTS[type]].unshift(item);
        data[LISTS[type]].sort(byDate);
        save(type, item);
    }
    function remove(type, id) {
        data[LISTS[type]] = data[LISTS[type]].filter((item) => item.id !== id);
        change(type, id, 'delete');
    }

    // Lejátszott meccs mentése. Ha ezzel eldőlt a bajnokság, a bajnokot adja vissza.
    function finishGame(game) {
        clearDraft();
        add('game', game);
        const tournament = find('tournament', game.tournamentId);
        beforeResult = tournament && structuredClone(tournament);
        if (!tournament) return null;
        const champion = PongCore.applyResult(tournament, game);
        save('tournament', tournament);
        return champion;
    }

    // Az utolsó találat visszavonása után a meccs még nincs kész
    function reopenGame(game) {
        remove('game', game.id);
        if (!beforeResult) return;
        const at = data.tournaments.findIndex(({ id }) => id === beforeResult.id);
        if (at === -1) return;
        data.tournaments[at] = beforeResult;
        save('tournament', beforeResult);
    }

    return {
        data,
        signedInEmail,
        open,
        load,
        currentEmail: () => email,
        notify,
        readDraft,
        saveDraft,
        clearDraft,
        faceOf,
        addPlayer,
        removePlayer,
        changeFace,
        settings,
        changeSettings,
        measuredPace,
        usualPace,
        find,
        add,
        remove,
        finishGame,
        reopenGame
    };
})();
