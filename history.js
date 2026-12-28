/* ============================================================
   SÖRAPP – előzmények (window.SorHistory)
   Egy sör vagy ital korábbi változatai: mi változott, a kóstolások
   poharai és az idővonal. A mentést és a visszaállítást a js.js intézi.

   Egy változat: { at: időpont, how, item }
   how: first – első értékelés · taste – újrakóstolás · fix – javítás · restore – visszaállítás
   A lista időrendben van, az utolsó a mostani.
   ============================================================ */
window.SorHistory = (() => {
    'use strict';

    const { formatScore, icon } = SorUi;
    const { scoreOf, isDetailed } = SorRating;
    const HOW = { first: 'Első értékelés', taste: 'Újrakóstolás', fix: 'Javítás', restore: 'Visszaállítás' };
    const TEXT_FIELDS = {
        beer: [
            ['beerName', 'Név'],
            ['location', 'Főzési hely'],
            ['beerPercentage', 'Alkohol', '%']
        ],
        drink: [
            ['drinkName', 'Név'],
            ['type', 'Jelleg'],
            ['location', 'Hely'],
            ['drinkPercentage', 'Alkohol', '%']
        ]
    };
    const QUICK_FIELDS = ['look', 'smell', 'taste'];

    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const toNumber = (value) => {
        const number = parseFloat(String(value ?? '').replace(',', '.'));
        return Number.isNaN(number) ? null : number;
    };
    const isValidDate = (date) => !Number.isNaN(new Date(date).getTime());
    const formatDate = (date) =>
        date && isValidDate(date) ? new Date(date).toLocaleDateString('hu-HU') : 'Ismeretlen nap';
    // Rövid dátum a poharak alá: az évet csak akkor írja ki, ha nem az utolsó kóstolás éve
    function shortDate(date, latest) {
        if (!date || !isValidDate(date)) return '–';
        const isSameYear = new Date(date).getFullYear() === new Date(latest).getFullYear();
        const parts = isSameYear ? { month: '2-digit', day: '2-digit' } : { year: 'numeric', month: '2-digit' };
        return new Date(date).toLocaleDateString('hu-HU', parts);
    }
    const showNumber = (value) => (value === null ? '–' : String(value).replace('.', ','));
    const signed = (difference) => `${difference < 0 ? '−' : '+'}${formatScore(Math.abs(difference))}`;
    // A kijelzett, egy tizedesre kerekített pontok különbsége
    const difference = (before, after) => (Math.round(after * 10) - Math.round(before * 10)) / 10;

    // ============================================================
    // MI VÁLTOZOTT?
    // ============================================================

    // → [{ label, from, to, trend }] vagy [{ label, note }]
    function changesOf(kind, before, after) {
        const changes = [];
        const compare = (label, from, to, { unit = '', hasTrend = false } = {}) => {
            const [a, b] = [toNumber(from), toNumber(to)];
            if (a === b) return;
            const trend = hasTrend && a !== null && b !== null ? Math.sign(b - a) : 0;
            const show = (value) => showNumber(value) + (value === null ? '' : unit);
            changes.push({ label, from: show(a), to: show(b), trend });
        };
        const old = before.details || {};
        const now = after.details || {};
        const [wasDetailed, nowDetailed] = [before, after].map(isDetailed);
        const hasSameDepth = wasDetailed === nowDetailed;

        for (const { field, label } of SorTypes.BASE) {
            const isQuick = QUICK_FIELDS.includes(field);
            if (!hasSameDepth && !isQuick) continue;
            const [from, to] = isQuick ? [before[field], after[field]] : [old[field], now[field]];
            compare(label, from, to, { hasTrend: true });
        }
        const [oldType, newType] = [before, after].map((item) => SorTypes.nameOf(kind, item));
        if (oldType !== newType) changes.push({ label: 'Típus', from: oldType, to: newType, trend: 0 });
        for (const [field, label, unit] of TEXT_FIELDS[kind]) {
            if (unit) compare(label, before[field], after[field], { unit });
            else if ((before[field] || '') !== (after[field] || '')) {
                changes.push({ label, from: before[field] || '–', to: after[field] || '–', trend: 0 });
            }
        }
        // Gyorsból részletes (vagy fordítva), illetve más szempontú típus: nem soroljuk fel egyenként az összeset
        const [oldFamily, newFamily] = [before, after].map((item) => SorTypes.typeOf(kind, item).family);
        if (!hasSameDepth) changes.push({ label: `${nowDetailed ? 'Részletes' : 'Gyors'} értékelés lett belőle` });
        else if (oldFamily !== newFamily) {
            if (nowDetailed) changes.push({ label: 'Más szempontok' });
        } else {
            for (const part of ['aspects', 'profile']) {
                const labels = new Set([...Object.keys(old[part] || {}), ...Object.keys(now[part] || {})]);
                for (const label of labels) {
                    compare(label, old[part]?.[label], now[part]?.[label], { hasTrend: part === 'aspects' });
                }
            }
            const missingFrom =
                (list = []) =>
                (aroma) =>
                    !list.includes(aroma);
            const added = (now.aromas || []).filter(missingFrom(old.aromas));
            const removed = (old.aromas || []).filter(missingFrom(now.aromas));
            if (added.length) changes.push({ label: 'Új ízjegy', note: added.join(', ') });
            if (removed.length) changes.push({ label: 'Kikerült ízjegy', note: removed.join(', ') });
        }
        const [oldNotes, newNotes] = [before, after].map((item) => String(item.notes || '').trim());
        if (oldNotes !== newNotes) {
            changes.push({ label: 'Jegyzet', note: !oldNotes ? 'hozzáadva' : newNotes ? 'átírva' : 'törölve' });
        }
        return changes;
    }

    function changeHtml({ label, from, to, note, trend }) {
        const name = escapeHtml(label);
        if (note) return `<li>${name}: <b>${escapeHtml(note)}</b></li>`;
        if (to === undefined) return `<li><b>${name}</b></li>`;
        const className = trend > 0 ? 'up' : trend < 0 ? 'down' : '';
        return `<li class="${className}">${name} ${escapeHtml(from)} → <b>${escapeHtml(to)}</b></li>`;
    }
    const changesHtml = (changes) =>
        changes.length ? `<ul class="changes">${changes.map(changeHtml).join('')}</ul>` : '';

    // ============================================================
    // KÓSTOLÁSOK ÉS IDŐVONAL
    // ============================================================

    // A javítás ahhoz a kóstoláshoz tartozik, amelyik után készült: a kóstolás pontja a kijavított pont
    const isTasting = ({ how }, index) => index === 0 || how === 'taste';
    function tastingsOf(versions) {
        const tastings = [];
        versions.forEach((version, index) => {
            const score = scoreOf(version.item).total;
            if (isTasting(version, index)) tastings.push({ at: version.at, index, score });
            else Object.assign(tastings.at(-1), { index, score });
        });
        return tastings;
    }

    function summaryText(versions, tastings) {
        const corrections = versions.length - tastings.length;
        const counts = `${tastings.length} kóstolás${corrections ? `, ${corrections} módosítás` : ''}.`;
        if (tastings.length < 2) return counts;
        const change = difference(tastings[0].score, tastings.at(-1).score);
        if (change === 0) return `${counts} Ugyanannyi pontot kapott, mint először.`;
        return `${counts} Az első óta ${formatScore(Math.abs(change))} ponttal ${change > 0 ? 'feljebb' : 'lejjebb'} került.`;
    }

    // Poharak időrendben, mindegyik a saját pontjáig töltve
    function glassesHtml(versions, tastings, opened) {
        if (tastings.length < 2) return '';
        const current = versions.length - 1;
        const glasses = tastings.map(({ at, index, score }, i) => {
            const { item } = versions[index];
            const change = i && difference(tastings[i - 1].score, score);
            const isPressed = index === opened || (opened === null && index === current);
            return `
                ${i ? `<i class="${change < 0 ? 'down' : change ? 'up' : ''}">${change ? signed(change) : '='}</i>` : ''}
                <button type="button" class="sip" data-version="${index}" aria-pressed="${isPressed}">
                    ${SorUi.glass(score, SorUi.lookOf(item), { still: true })}
                    <b>${formatScore(score)}</b>
                    <small>${index === current ? 'Most' : shortDate(at, tastings.at(-1).at)}</small>
                </button>`;
        });
        return `<div class="sips">${glasses.join('')}</div>`;
    }

    // Egy régi változat összevetve a mostanival
    function detailHtml(kind, version, index, current) {
        const notes = String(version.item.notes || '').trim();
        const facts = changesOf(kind, version.item, current.item).filter(
            ({ label, from }) => from && ['Név', 'Típus', 'Jelleg', 'Hely', 'Főzési hely', 'Alkohol'].includes(label)
        );
        const other = { kind, item: current.item, name: 'Most' };
        return `
            <div class="block old-version">
                <div class="view-scores">
                    ${SorRating.sheetHtml(kind, version.item, formatDate(version.at), other, { canExtend: false })}
                </div>
                ${facts.length ? `<dl class="facts">${facts.map(({ label, from }) => `<div><dt>${label} akkor</dt><dd>${escapeHtml(from)}</dd></div>`).join('')}</dl>` : ''}
                ${notes ? `<div><h3>Jegyzet akkor</h3><p class="view-notes">${escapeHtml(notes)}</p></div>` : ''}
                <button type="button" class="btn sm" data-restore="${index}">${icon('refresh')}Visszaállítom ezt</button>
            </div>`;
    }

    // opened: a megnyitott régi változat sorszáma vagy null · isNew: a mostani változat az imént készült
    function sectionHtml(kind, versions, { opened = null, isNew = false } = {}) {
        if (versions.length < 2) {
            return `
                <div class="history-empty">
                    <h3>Még nincs korábbi változata</h3>
                    <p>Az első szerkesztés vagy újrakóstolás után itt látod majd, mi változott.</p>
                </div>`;
        }
        const current = versions.length - 1;
        const tastings = tastingsOf(versions);
        const rows = versions.map((version, index) => {
            const changes = index ? changesOf(kind, versions[index - 1].item, version.item) : [];
            const isOpen = index === opened;
            return `
                <li class="${isTasting(version, index) ? 'tasting' : ''} ${isNew && index === current ? 'new' : ''}">
                    <div class="trail-head">
                        <p><strong>${HOW[index ? version.how : 'first'] || HOW.fix}</strong> ${index === current ? 'Most, ' : ''}${formatDate(version.at)}</p>
                        <b>${formatScore(scoreOf(version.item).total)}</b>
                    </div>
                    ${changesHtml(changes) || (index ? '<p>Minden pont ugyanaz maradt.</p>' : '')}
                    ${index === current ? '' : `<button type="button" class="text-link" data-version="${index}" aria-expanded="${isOpen}">${isOpen ? 'Bezárom' : 'Megnézem'}</button>`}
                    ${isOpen ? detailHtml(kind, version, index, versions[current]) : ''}
                </li>`;
        });
        return `
            <p class="history-sum">${summaryText(versions, tastings)}</p>
            ${glassesHtml(versions, tastings, opened)}
            <ol class="trail">${rows.reverse().join('')}</ol>`;
    }

    return { changesOf, changesHtml, sectionHtml, formatDate };
})();
