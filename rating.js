/* ============================================================
   SÖRAPP – részletes pontozás (window.SorRating)
   A pontszám képlete, az értékelő űrlap, az adatlap bontása és
   az ízlésprofil. A típusokat a types.js, a rajzokat a ui.js adja,
   a mentést és a betöltést a js.js intézi.
   ============================================================ */
window.SorRating = (() => {
    'use strict';

    const { icon, formatScore } = SorUi;
    const { BASE } = SorTypes;
    const QUICK_COUNT = 3; // a gyors értékelés szempontjai: külalak, illat, íz
    const MODE_KEY = 'sorapp-rating-mode';
    const SEARCH_LIMIT = 14;

    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
    // Üres mező → null: ami nincs kitöltve, az kimarad az átlagból, nem nullának számít
    const toScore = (value) => {
        const number = parseFloat(String(value ?? '').replace(',', '.'));
        return Number.isNaN(number) ? null : Math.min(10, Math.max(0, number));
    };
    const mean = (numbers) => (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null);
    // A saját típus annak a poharát kapja, amelyikhez hasonlít
    const lookOfType = ({ name, like }) => like || name;
    const tint = (type) => SorUi.tintOf(lookOfType(type));

    // ============================================================
    // PONTSZÁM
    // ============================================================

    // Ugyanez a képlet számol a szerveren is (api/sheet.js, rate)
    const ASPECT_WEIGHT = 0.3;

    // item: { look, smell, taste, details } → { base, aspects, total }
    function scoreOf({ look, smell, taste, details }) {
        const optional = [details?.mouthfeel, details?.overall].map(toScore).filter((score) => score !== null);
        const base = mean([...[look, smell, taste].map((score) => toScore(score) ?? 0), ...optional]);
        const aspects = mean(
            Object.values(details?.aspects || {})
                .map(toScore)
                .filter((score) => score !== null)
        );
        const total = aspects === null ? base : base * (1 - ASPECT_WEIGHT) + aspects * ASPECT_WEIGHT;
        return { base, aspects, total };
    }

    // Van-e benne több a három alapszempontnál
    const isDetailed = ({ details }) =>
        Boolean(details) &&
        ['mouthfeel', 'overall', 'aspects', 'profile', 'aromas'].some((field) => details[field] != null);

    // A pontszám két része egymás mellett
    const splitHtml = ({ base, aspects }, type) => `
        <div class="split" style="--c: ${tint(type)}">
            <span style="flex: ${aspects === null ? 1 : 1 - ASPECT_WEIGHT}"><b>${formatScore(base)}</b>Közös alap${aspects === null ? '' : ', 70%'}</span>
            ${aspects === null ? '' : `<span style="flex: ${ASPECT_WEIGHT}"><b>${formatScore(aspects)}</b>${escapeHtml(type.name)}, 30%</span>`}
        </div>`;

    // ============================================================
    // ÉRTÉKELŐ ŰRLAP
    // ============================================================

    const FORM_TEXTS = {
        beer: {
            placeholder: 'Pl. NEIPA, Guinness, radler',
            all: 'sörtípus',
            elsewhere: 'Az italok között van, ott veheted fel:',
            start: ['Lager', 'IPA', 'NEIPA', 'Búza', 'Stout', 'Sour', 'Ale', 'Gyümölcsös', 'Alkoholmentes sör']
        },
        drink: {
            placeholder: 'Pl. Aperol, Unicum, latte',
            all: 'ital',
            elsewhere: 'A sörök között van, ott veheted fel:',
            start: ['Koktél', 'Gin tonik', 'Vörösbor', 'Fehérbor', 'Pálinka', 'Whisky', 'Kávé', 'Üdítő', 'Pezsgő']
        }
    };
    const LEVELS = [1, 2, 3, 4, 5];
    const NO_FAMILY = { aspects: [], profile: [], aromas: [] }; // amíg nincs típus választva

    const chipHtml = (type, selected) => {
        const name = escapeHtml(type.name);
        const { color } = SorUi.LOOKS[lookOfType(type)];
        return `<button type="button" class="chip" data-type="${name}" aria-pressed="${type.name === selected}"><i style="--c: ${color}"></i>${name}</button>`;
    };

    const scoreRowHtml = (id, { label, hint, value = '', isRequired }) => `
        <div class="score-row">
            <label for="${id}">${escapeHtml(label)}<small>${escapeHtml(hint)}</small></label
            ><input type="number" id="${id}" min="0" max="10" step="0.1" value="${value}" placeholder="–" inputmode="decimal" ${isRequired ? 'required' : ''}>
        </div>`;

    /* Az űrlap [data-part="type"] és [data-part="scores"] helyére kerül a típusválasztó és a pontozás.
       prefix: a mezők azonosítójának eleje (beer, editBeer, drink, editDrink)
       getUsedTypes(): a felhasználó eddigi típusnevei, a leggyakoribb elöl
       openOther(név): a típus a másik (sör/ital) űrlapon van; szerkesztésnél nincs */
    function initForm({ kind, prefix, form, getUsedTypes, openOther }) {
        const texts = FORM_TEXTS[kind];
        const otherKind = kind === 'beer' ? 'drink' : 'beer';
        const field = (name) => document.getElementById(`${prefix}${name}`);
        const modal = form.closest('.modal-content');
        const fillGlass = SorUi.vessel(modal.querySelector('[data-vessel]'));

        form.querySelector('[data-part="type"]').innerHTML = `
            <div class="input-group">
                <label for="${prefix}Find">Típus</label>
                <div class="findbox">${icon('find')}<input class="fld" type="search" id="${prefix}Find" placeholder="${texts.placeholder}" autocomplete="off" maxlength="60"></div>
            </div>
            <div class="chips type-chips" role="group" aria-label="Típusok"></div>
            <button type="button" class="text-link" data-act="list"></button>
            <button type="button" class="text-link" data-act="own" hidden>Egyik sem az, saját típust veszek fel</button>
            <div class="block own-type" hidden>
                <p>Vedd fel saját típusként: <b></b></p>
                <label for="${prefix}Like">Melyikhez hasonlít a legjobban?</label>
                <select class="fld" id="${prefix}Like"></select>
                <button type="button" class="btn sm" data-act="add">Saját típus felvétele</button>
            </div>`;
        form.querySelector('[data-part="scores"]').innerHTML = `
            <div class="seg rate-mode" role="group" aria-label="Pontozás módja"><button type="button" data-mode="quick">Gyors</button><button type="button" data-mode="detailed">Részletes</button></div>
            <div class="scores">
                ${BASE.slice(0, QUICK_COUNT)
                    .map((aspect) =>
                        scoreRowHtml(`${prefix}${capitalize(aspect.field)}`, { ...aspect, value: 7, isRequired: true })
                    )
                    .join('')}
            </div>
            <button type="button" class="btn g" data-mode="detailed" data-more>${icon('plus')}Még 5 szempont és ízprofil</button>
            <fieldset class="deep">
                <div class="scores">
                    ${BASE.slice(QUICK_COUNT)
                        .map((aspect) => scoreRowHtml(`${prefix}${capitalize(aspect.field)}`, aspect))
                        .join('')}
                </div>
                <p class="hint" data-type-hint>Válassz típust, és itt jelennek meg a saját szempontjai és az ízprofilja.</p>
                <div class="block">
                    <h3 data-aspect-title></h3>
                    <p>Nem kötelező. Ahol vonal áll, az kimarad a pontból.</p>
                    <div class="scores" data-aspects></div>
                </div>
                <div class="block">
                    <h3>Ízprofil</h3>
                    <p>Milyen, és nem az, hogy mennyire jó. Nem számít a pontba.</p>
                    <div data-profile></div>
                    <div class="chips" data-aromas role="group" aria-label="Ízjegyek"></div>
                </div>
            </fieldset>
            <div class="rate-sum" aria-live="polite"></div>`;

        const part = (selector) => form.querySelector(selector);
        const find = field('Find');
        const typeChips = part('.type-chips');
        const ownBox = part('.own-type');
        const baseSync = [...form.querySelectorAll('.score-row')].map(SorUi.initScoreRow);

        let type = null; // SorTypes típus, vagy null, amíg nincs választva
        let isDetailedMode = true;
        let isListOpen = false;
        let isOwnOpen = false;
        let profile = {}; // { íz: 1–5 }
        let aromas = [];

        // --- Típusválasztó ---
        function drawPicker() {
            const query = find.value.trim();
            const selected = type?.name;
            const ownLink = part('[data-act="own"]');
            const listLink = part('[data-act="list"]');
            listLink.hidden = Boolean(query);
            listLink.textContent = isListOpen ? 'Lista bezárása' : `Mind a ${SorTypes.count(kind)} ${texts.all}`;
            ownLink.hidden = ownBox.hidden = true;
            typeChips.classList.toggle('open', isListOpen && !query);
            const chips = (list) => list.map((item) => chipHtml(item, selected)).join('');

            if (query) {
                const { hits, isGuess } = SorTypes.search(query, kind);
                const other = isGuess && openOther ? SorTypes.search(query, otherKind) : { hits: [], isGuess: true };
                const elsewhere = other.isGuess ? [] : other.hits.slice(0, 6);
                typeChips.innerHTML =
                    (elsewhere.length
                        ? `<p>${texts.elsewhere}</p>${chips(elsewhere).replaceAll('data-type=', 'data-other=')}`
                        : '') +
                    (isGuess && hits.length ? '<p>Erre gondoltál?</p>' : '') +
                    chips(hits.slice(0, SEARCH_LIMIT));

                const isExact = Boolean(SorTypes.get(kind, query));
                const isFound = !isGuess || elsewhere.length > 0;
                ownLink.hidden = isExact || !isFound || isOwnOpen;
                ownBox.hidden = isExact || (isFound && !isOwnOpen);
                if (!ownBox.hidden) drawOwnType(query, hits[0]);
            } else if (isListOpen) {
                typeChips.innerHTML = SorTypes.groups(kind)
                    .map(([group, list]) => `<h4>${escapeHtml(group)}</h4>${chips(list)}`)
                    .join('');
            } else {
                // Elöl a kiválasztott és amit a legtöbbször értékeltél, utána a gyakoriak
                const known = getUsedTypes().map((name) => SorTypes.get(kind, name));
                const starters = [
                    ...known.filter(Boolean).slice(0, 4),
                    ...texts.start.map((name) => SorTypes.get(kind, name))
                ];
                const others = starters.filter(({ name }) => name !== selected);
                typeChips.innerHTML = chips([...new Set([...(type ? [type] : []), ...others])].slice(0, 9));
            }
        }

        function drawOwnType(name, hit) {
            ownBox.querySelector('b').textContent = name;
            const like = field('Like');
            like.innerHTML = SorTypes.groups(kind)
                .map(([group, list]) => {
                    const options = list
                        .filter((item) => !item.like)
                        .map((item) => `<option>${escapeHtml(item.name)}</option>`);
                    return `<optgroup label="${escapeHtml(group)}">${options.join('')}</optgroup>`;
                })
                .join('');
            like.value = hit?.like || hit?.name || SorTypes.guess(kind, name).name;
        }

        function addOwnType() {
            const name = capitalize(find.value.trim());
            setType(SorTypes.addOwnType(kind, name, field('Like').value || undefined));
        }

        function setType(next) {
            const isSameFamily = type?.family === next.family;
            type = next;
            find.value = '';
            isListOpen = isOwnOpen = false;
            // A közös pontok maradnak. A saját szempontok csak akkor indulnak újra, ha az új típusnál mások
            if (!isSameFamily) {
                profile = {};
                aromas = [];
                drawAspects();
            }
            if (kind === 'beer') field('Type').value = type.name;
            else {
                field('Category').value = type.category;
                field('Type').value = type.isAlcoholFree ? 'Nem alkoholos' : 'Alkoholos';
            }
            if (type.isAlcoholFree) field('Percentage').value ||= 0;
            drawPicker();
            refresh();
        }

        // --- A típus saját szempontjai és ízprofilja ---
        const aspectInputs = () => [...part('[data-aspects]').querySelectorAll('input[type="number"]')];

        function drawAspects(scores = {}) {
            const family = type?.family || NO_FAMILY;
            part('[data-aspects]').innerHTML = family.aspects
                .map(([label, hint], i) =>
                    scoreRowHtml(`${prefix}Aspect${i}`, { label, hint, value: scores[label] ?? '' })
                )
                .join('');
            part('[data-aspects]').querySelectorAll('.score-row').forEach(SorUi.initScoreRow);
            part('[data-profile]').innerHTML = family.profile
                .map((taste) => {
                    const buttons = LEVELS.map(
                        (level) =>
                            `<button type="button" data-taste="${taste}" data-level="${level}" aria-label="${taste}: ${level} az 5-ből"></button>`
                    );
                    return `<div class="pips" role="group" aria-label="${taste}"><span>${taste}</span>${buttons.join('')}</div>`;
                })
                .join('');
            part('[data-aromas]').innerHTML = family.aromas
                .map((aroma) => `<button type="button" class="chip" data-aroma="${aroma}">${aroma}</button>`)
                .join('');
        }

        // --- Állapot → felület ---
        function readDetails() {
            const details = {};
            if (kind === 'drink' && type && type.name !== type.category) details.style = type.name;
            if (type?.like) details.like = type.like;
            if (!isDetailedMode) return details;

            const aspects = aspectInputs().map((input, i) => [type.family.aspects[i][0], toScore(input.value)]);
            const filled = Object.fromEntries(aspects.filter(([, score]) => score !== null));
            const [mouthfeel, overall] = ['Mouthfeel', 'Overall'].map((name) => toScore(field(name).value));
            if (mouthfeel !== null) details.mouthfeel = mouthfeel;
            if (overall !== null) details.overall = overall;
            if (Object.keys(filled).length) details.aspects = filled;
            if (Object.keys(profile).length) details.profile = profile;
            if (aromas.length) details.aromas = aromas;
            return details;
        }

        function refresh() {
            const [look, smell, taste] = ['Look', 'Smell', 'Taste'].map((name) => field(name).value);
            const score = scoreOf({ look, smell, taste, details: readDetails() });
            const shown = type || SorTypes.get(kind, kind === 'beer' ? 'Lager' : 'Koktél');
            const lookName = lookOfType(shown);
            fillGlass(score.total, lookName);
            modal.querySelector('canvas').dataset.fruit = SorUi.LOOKS[lookName].fruit || '';

            form.querySelectorAll('[data-mode]:not([data-more])').forEach((button) => {
                button.setAttribute('aria-pressed', (button.dataset.mode === 'detailed') === isDetailedMode);
            });
            part('[data-more]').hidden = isDetailedMode;
            // Kikapcsolva a rejtett mezők nem akasztják meg a beküldést
            Object.assign(part('.deep'), { hidden: !isDetailedMode, disabled: !isDetailedMode });
            part('[data-type-hint]').hidden = Boolean(type);
            form.querySelectorAll('.deep .block').forEach((block) => (block.hidden = !type));
            part('[data-aspect-title]').textContent = `${shown.name}: saját szempontok`;
            form.querySelectorAll('.score-row').forEach((row) => {
                row.classList.toggle('off', row.querySelector('input[type="number"]').value === '');
            });
            form.querySelectorAll('[data-taste]').forEach((pip) => {
                pip.setAttribute('aria-pressed', pip.dataset.level <= (profile[pip.dataset.taste] || 0));
            });
            form.querySelectorAll('[data-aroma]').forEach((chip) => {
                chip.setAttribute('aria-pressed', aromas.includes(chip.dataset.aroma));
            });
            part('.rate-sum').innerHTML = isDetailedMode
                ? `${splitHtml(score, shown)}<p>${
                      score.aspects === null
                          ? 'Saját szempont nélkül a közös alap adja a teljes pontot.'
                          : `Végső pont: <strong>${formatScore(score.total, 2)}</strong>. Az ízprofil nem számít bele.`
                  }</p>`
                : '';
        }

        const syncSliders = () => baseSync.forEach((sync) => sync());

        function setMode(mode) {
            isDetailedMode = mode === 'detailed';
            refresh();
        }
        // A legutóbb használt mód; elsőre a részletes
        const restoreMode = () => setMode(localStorage.getItem(MODE_KEY) || 'detailed');

        // --- Események ---
        form.addEventListener('click', ({ target }) => {
            const button = target.closest('button');
            if (!button) return;
            const { type: typeName, other, act, mode, taste, level, aroma } = button.dataset;
            if (typeName) {
                // A szabadon beírt, régi típus nincs a listában
                setType(SorTypes.get(kind, typeName) || type);
            } else if (other) openOther(other);
            else if (act === 'add') addOwnType();
            else if (act === 'list') {
                isListOpen = !isListOpen;
                drawPicker();
            } else if (act === 'own') {
                isOwnOpen = true;
                drawPicker();
                field('Like').focus();
            } else if (mode) {
                setMode(mode);
                localStorage.setItem(MODE_KEY, mode);
            } else if (taste) {
                // A már kijelölt utolsó pöttyre koppintva eggyel csökken
                const next = profile[taste] === Number(level) ? level - 1 : Number(level);
                if (next) profile[taste] = next;
                else delete profile[taste];
                refresh();
            } else if (aroma) {
                aromas = aromas.includes(aroma) ? aromas.filter((name) => name !== aroma) : [...aromas, aroma];
                refresh();
            }
        });
        form.addEventListener('input', ({ target }) => {
            if (target !== find) return refresh();
            isOwnOpen = false;
            drawPicker();
        });
        find.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault(); // ne küldje be az űrlapot
            if (find.value.trim()) (typeChips.querySelector('.chip') || part('[data-act="add"]')).click();
        });

        // Üres űrlap, a legutóbb használt móddal
        function reset() {
            form.reset();
            type = null;
            profile = {};
            aromas = [];
            isListOpen = isOwnOpen = false;
            field(kind === 'beer' ? 'Type' : 'Category').value = '';
            find.value = '';
            drawAspects();
            syncSliders();
            drawPicker();
            restoreMode();
        }

        // Meglévő értékelés betöltése (a név, a hely és a többi egyszerű mező már ki van töltve)
        function load(item, { detailed = isDetailed(item) } = {}) {
            const details = item.details || {};
            type = SorTypes.typeOf(kind, item);
            profile = { ...details.profile };
            aromas = [...(details.aromas || [])];
            isListOpen = isOwnOpen = false;
            isDetailedMode = detailed;
            find.value = '';
            field('Mouthfeel').value = details.mouthfeel ?? '';
            field('Overall').value = details.overall ?? '';
            drawAspects(details.aspects);
            syncSliders();
            drawPicker();
            refresh();
        }

        // Beküldés előtt: a keresőben hagyott szöveg is típus. Hamis, ha nincs típus megadva
        function complete() {
            const typed = find.value.trim();
            const known = SorTypes.get(kind, typed);
            if (known) setType(known);
            else if (typed && !type) {
                if (ownBox.hidden) drawOwnType(typed, SorTypes.search(typed, kind).hits[0]);
                addOwnType();
            }
            if (!type) find.focus();
            return Boolean(type);
        }

        reset();
        return {
            reset,
            load,
            complete,
            readDetails,
            restoreMode,
            pick: (name) => setType(SorTypes.get(kind, name)),
            refreshPicker: drawPicker
        };
    }

    // ============================================================
    // ADATLAP
    // ============================================================

    const barHtml = (label, value, color, second) => `
        <div class="hb">
            <span title="${escapeHtml(label)}">${escapeHtml(label)}</span>
            <div class="tubes">
                <div class="tube"><i style="--w: ${(value ?? 0) * 10}%; --c: ${color}"></i></div>
                ${second ? `<div class="tube"><i style="--w: ${(second.value ?? 0) * 10}%; --c: ${second.color}"></i></div>` : ''}
            </div>
            <b>${value === null ? '–' : formatScore(value)}${second ? `<br>${second.value === null ? '–' : formatScore(second.value)}` : ''}</b>
        </div>`;

    const baseScore = (item, field) => toScore(field in item ? item[field] : item.details?.[field]);

    // kind, item: amit nézünk · other: { kind, item, name }, ha össze is hasonlítjuk
    // canExtend: a gyors értékelésnél ott legyen-e a Kiegészítem gomb (régi változatnál nem)
    function sheetHtml(kind, item, name, other, { canExtend = true } = {}) {
        const type = SorTypes.typeOf(kind, item);
        const color = tint(type);
        const score = scoreOf(item);
        const { aspects = {}, profile = {}, aromas = [] } = item.details || {};
        const otherType = other && SorTypes.typeOf(other.kind, other.item);
        const otherColor = other && tint(otherType);
        const second = (value) => (other ? { value: toScore(value), color: otherColor } : null);
        const isSameFamily = otherType?.family === type.family;

        const baseBars = BASE.map(({ field, label }) => [
            label,
            baseScore(item, field),
            other && baseScore(other.item, field)
        ])
            .filter(([, value, otherValue]) => value !== null || (other && otherValue !== null))
            .map(([label, value, otherValue]) => barHtml(label, value, color, second(otherValue)));
        const aspectBars = Object.entries(aspects).map(([label, value]) =>
            barHtml(label, toScore(value), color, isSameFamily ? second(other.item.details?.aspects?.[label]) : null)
        );
        const tastes = Object.entries(profile).map(
            ([taste, level]) => `
                <div class="pips flat" style="--c: ${color}"><span>${escapeHtml(taste)}</span>${LEVELS.map((n) => `<i class="${n <= level ? 'on' : ''}"></i>`).join('')}</div>`
        );
        return `
            ${isDetailed(item) ? splitHtml(score, type) : ''}
            ${other ? `<p class="key"><i style="--c: ${color}"></i>${escapeHtml(name)} <i style="--c: ${otherColor}"></i>${escapeHtml(other.name)}</p>` : ''}
            <div>${baseBars.join('')}</div>
            ${aspectBars.length ? `<h3>${escapeHtml(type.name)}: saját szempontok</h3><div>${aspectBars.join('')}</div>` : ''}
            ${aspectBars.length && other && !isSameFamily ? '<p class="hint">A saját szempontok csak hasonló típusoknál vethetők össze.</p>' : ''}
            ${tastes.length ? `<h3>Ízprofil</h3><div>${tastes.join('')}</div>` : ''}
            ${aromas.length ? `<div class="tags">${aromas.map((aroma) => `<span>${escapeHtml(aroma)}</span>`).join('')}</div>` : ''}
            ${
                isDetailed(item) || !canExtend
                    ? ''
                    : `<div class="block"><p>Gyors értékelés, három szemponttal. Kiegészítheted a típus saját szempontjaival és ízprofillal.</p>
                       <button type="button" class="btn sm" data-extend>Kiegészítem</button></div>`
            }`;
    }

    // ============================================================
    // ÍZLÉSPROFIL (statisztika)
    // ============================================================

    const STRONG_TASTE = 3; // ennyi pöttytől számít erősnek egy íz
    const GOOD_SCORE = 8;

    // items: [{ kind, item, name }] → mely ízek viszik feljebb a pontot, és milyen jegyek vannak a legjobbakban
    function tasteInsights(items) {
        const rated = items.map((entry) => ({ ...entry, total: scoreOf(entry.item).total }));
        const average = mean(rated.map(({ total }) => total)) ?? 0;
        const byTaste = new Map();
        const byAroma = new Map();
        for (const { item, total } of rated) {
            for (const [taste, level] of Object.entries(item.details?.profile || {})) {
                if (level >= STRONG_TASTE) byTaste.set(taste, [...(byTaste.get(taste) || []), total]);
            }
            if (total < GOOD_SCORE) continue;
            for (const aroma of item.details?.aromas || []) byAroma.set(aroma, (byAroma.get(aroma) || 0) + 1);
        }
        return {
            average,
            tastes: [...byTaste]
                .filter(([, totals]) => totals.length >= 2) // egy italból még nem derül ki semmi
                .map(([taste, totals]) => ({ taste, count: totals.length, difference: mean(totals) - average }))
                .sort((a, b) => b.difference - a.difference),
            aromas: [...byAroma].sort((a, b) => b[1] - a[1]).slice(0, 16)
        };
    }

    const tasteBarHtml = ({ taste, count, difference }) => `
        <div class="diff">
            <span>${escapeHtml(taste)}<small>${count} ital</small></span>
            <div><i class="${difference < 0 ? 'neg' : ''}" style="width: ${Math.min(50, Math.abs(difference) * 50)}%"></i></div>
            <b>${difference < 0 ? '−' : '+'}${formatScore(Math.abs(difference))}</b>
        </div>`;

    // A csoport legjobbjai, és ha azonosak a szempontjaik, az egyes szempontok győztesei
    function topListHtml(entries) {
        const top = entries
            .map((entry) => ({
                ...entry,
                total: scoreOf(entry.item).total,
                type: SorTypes.typeOf(entry.kind, entry.item)
            }))
            .sort((a, b) => b.total - a.total);
        const rows = top
            .slice(0, 5)
            .map(
                ({ item, name, total }, i) =>
                    `<li>${SorUi.glass(total, SorUi.lookOf(item), { still: true })}<span>${i + 1}. ${escapeHtml(name)}</span><b>${formatScore(total)}</b></li>`
            );
        const { family } = top[0].type;
        const winners = family.aspects.flatMap(([label]) => {
            const [best] = top
                .filter(({ type, item }) => type.family === family && item.details?.aspects?.[label] != null)
                .sort((a, b) => b.item.details.aspects[label] - a.item.details.aspects[label]);
            if (!best || top.length < 2) return [];
            return `<li class="small"><span>${escapeHtml(label)}: ${escapeHtml(best.name)}</span><b>${formatScore(best.item.details.aspects[label])}</b></li>`;
        });
        return [...rows, ...winners].join('');
    }

    return { scoreOf, isDetailed, initForm, sheetHtml, tasteInsights, tasteBarHtml, topListHtml };
})();
