/* ============================================================
   ITALAPP – újdonságok bemutatója az első belépéskor (window.SorTour)
   Hét korty: minden oldal egy másik ital, a következő alulról tölti fel a képernyőt.
   Fent a tálcán álló poharak mutatják, hol tartasz. Új oldal = új elem a STEPS listában.
   A ui.js, types.js és share.js után töltődik be.
   ============================================================ */
window.SorTour = (() => {
    'use strict';

    const { glass, vessel, icon, formatScore, prefersCalm } = SorUi;
    const average = (numbers) => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
    const colorOf = (look) => SorUi.LOOKS[look].color;
    const inkOn = (look) => (SorShare.isDeep(SorUi.tintOf(look)) ? '#fff3d8' : '#26120a');

    // ============================================================
    // MINTATESZTEK A KÉPEKHEZ
    // ============================================================

    // base: külalak, illat, íz, korty, összhatás · own: a típus saját szempontjai · levels: ízprofil 0–5
    function sample(kind, style, name, { abv, place, base, own, levels, aromas, notes }) {
        const { family, category } = SorTypes.get(kind, style);
        const [look, smell, taste, mouthfeel, overall] = base;
        const details = {
            style,
            mouthfeel,
            overall,
            aspects: Object.fromEntries(family.aspects.map(([label], i) => [label, own[i]])),
            profile: Object.fromEntries(family.profile.map((label, i) => [label, levels[i]])),
            aromas
        };
        const common = {
            look,
            smell,
            taste,
            details,
            notes,
            location: place,
            date: '2026-12-28',
            avg: average([...base, ...own])
        };
        const item =
            kind === 'beer'
                ? { ...common, beerName: name, type: style, beerPercentage: abv }
                : { ...common, drinkName: name, category, type: style, drinkPercentage: abv };
        return { kind, name, item };
    }
    const SPRITZ = sample('drink', 'Negroni', 'Füstölt Negroni', {
        abv: 24,
        place: 'Budapest',
        base: [9.5, 8.5, 9, 8.5, 9],
        own: [9, 9, 8.5],
        levels: [4, 5, 2, 3],
        aromas: ['narancshéj', 'boróka', 'füst'],
        notes: 'A narancshéj viszi el a prímet.'
    });
    const STOUT = sample('beer', 'Imperial stout', 'Éjjeli Őr', {
        abv: 10.5,
        place: 'Szeged',
        base: [9, 9.5, 9, 8.5, 9.5],
        own: [9.5, 9, 8.5],
        levels: [4, 2, 4, 5],
        aromas: ['étcsoki', 'vanília', 'hordó'],
        notes: 'Lassan ittam, és minden korty más volt.'
    });
    const NEIPA = sample('beer', 'NEIPA', 'Ködös Reggel', {
        abv: 6.2,
        place: 'Eger',
        base: [8, 9.5, 9, 8.5, 9],
        own: [9.5, 9, 9],
        levels: [5, 2, 2, 3],
        aromas: ['mangó', 'narancs', 'maracuja'],
        notes: 'Mintha gyümölcslevet innék.'
    });
    const WINE = sample('drink', 'Vörösbor', 'Pincemély', {
        abv: 13.5,
        place: 'Villány',
        base: [9, 8.5, 8.5, 8, 8.5],
        own: [8.5, 8, 9],
        levels: [2, 3, 4, 5],
        aromas: ['szilva', 'bors', 'tölgy'],
        notes: 'Egy óra levegő után nyílt ki igazán.'
    });

    // ============================================================
    // JELENETEK
    // Mindegyik egy 360 × 360-as táblára rajzol, és amíg látszik, magától mozog.
    // every(): ismétlés, after(): egyszeri késleltetés; lapozáskor mindkettő leáll
    // ============================================================

    function showGlasses(board, { every, after }) {
        board.innerHTML = '<div class="tour-mug mugw"></div>';
        const fill = vessel(board.firstChild);
        const looks = [
            ['Ale', 9.4],
            ['Koktél', 8.8],
            ['Stout', 9.6],
            ['Bor', 8.5],
            ['Whisky', 9.1]
        ];
        let turn = 0;
        const pour = () => {
            const [look, score] = looks[turn++ % looks.length];
            board.firstChild.classList.remove('in');
            void board.offsetWidth;
            board.firstChild.classList.add('in');
            fill(0, look);
            after(120, () => fill(score, look));
        };
        pour();
        every(2600, pour);
    }

    function showScoring(board, { every }) {
        // név, pohár, közös alap (5), saját szempontok (3), ízprofil 0–5 (4), ízjegyek
        const TYPES = [
            [
                'beer',
                'Stout',
                'Stout',
                [9, 8.5, 9, 8.5, 9.5],
                [9.5, 9, 8.5],
                [5, 2, 3, 5],
                ['kávé', 'étcsoki', 'vanília']
            ],
            [
                'drink',
                'Gin tonik',
                'Koktél',
                [8, 9, 8.5, 8, 8],
                [7.5, 9.5, 8],
                [2, 3, 4, 2],
                ['lime', 'uborka', 'boróka']
            ],
            [
                'beer',
                'Sour',
                'Gyümölcsös',
                [8.5, 8, 9, 7.5, 9],
                [9.5, 9, 8.5],
                [5, 4, 2, 1],
                ['meggy', 'málna', 'citrom']
            ],
            ['drink', 'Vörösbor', 'Bor', [9, 9.5, 8.5, 9, 9], [8, 7.5, 9.5], [4, 3, 1, 5], ['szilva', 'bors', 'hordó']]
        ];
        board.innerHTML = `
            <div class="tour-panel tour-scoring">
                <div class="chips">${TYPES.map(([, name], i) => `<button type="button" class="chip" data-i="${i}">${name}</button>`).join('')}</div>
                <div class="tour-sheet"></div>
            </div>`;
        const [chips, sheet] = board.firstElementChild.children;
        let current = 0;

        const rowsHtml = (labels, values, group) =>
            labels
                .map(
                    (label, i) =>
                        `<label class="tour-row" style="--i: ${i}">${label}<b>${formatScore(values[i])}</b><input type="range" data-group="${group}" min="0" max="10" step="0.5" value="${values[i]}" style="--p: ${values[i] * 10}%"></label>`
                )
                .join('');
        function update() {
            const read = (group) =>
                [...sheet.querySelectorAll(`[data-group="${group}"]`)].map(({ value }) => Number(value));
            const [look, smell, taste, mouthfeel, overall] = read('base');
            const { total } = SorRating.scoreOf({
                look,
                smell,
                taste,
                details: { mouthfeel, overall, aspects: Object.fromEntries(read('own').entries()) }
            });
            const [cup, number] = sheet.querySelector('.tour-score').children;
            cup.innerHTML = glass(total, TYPES[current][2]);
            number.textContent = formatScore(total);
        }
        function show(index) {
            current = index;
            const [kind, name, , base, own, levels, aromas] = TYPES[index];
            const { family } = SorTypes.get(kind, name);
            [...chips.children].forEach((chip, i) => chip.setAttribute('aria-pressed', i === index));
            sheet.innerHTML = `
                <section><h3>Közös alap</h3>${rowsHtml(
                    SorTypes.BASE.map(({ label }) => label),
                    base,
                    'base'
                )}</section>
                <section class="own"><h3>Csak ennél a típusnál</h3>${rowsHtml(
                    family.aspects.map(([label]) => label),
                    own,
                    'own'
                )}<div class="tour-score"><span></span><b class="num"></b></div></section>
                <section class="own wide"><h3>Ízprofil</h3><div class="tour-dots">${family.profile.map((label, i) => `<div>${label}<span>${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= levels[i] ? 'on' : ''}" style="--i: ${i + n}"></i>`).join('')}</span></div>`).join('')}</div></section>
                <section class="own wide tour-tags"><h3>Ízjegyek</h3>${aromas.map((aroma, i) => `<span style="--i: ${i + 4}">${aroma}</span>`).join('')}</section>`;
            update();
        }
        show(0);
        // Aki maga húzogatja, attól nem vesszük el
        let isTouched = false;
        chips.addEventListener('click', (e) => {
            const chip = e.target.closest('button');
            if (chip) show(Number(chip.dataset.i));
        });
        board.firstElementChild.addEventListener('pointerdown', () => (isTouched = true));
        sheet.addEventListener('input', ({ target }) => {
            target.style.setProperty('--p', `${target.value * 10}%`);
            target.previousElementSibling.textContent = formatScore(target.value);
            update();
        });
        every(3400, () => !isTouched && show((current + 1) % TYPES.length));
    }

    const CHEERS =
        '<svg viewBox="0 0 34 30" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(-12 9 18)"><path d="M3 8h11l-1.5 18h-8zM3.5 13h10"/></g><g transform="rotate(12 25 18)"><path d="M20 8h11l-1.5 18h-8zM20.5 13h10"/></g><path d="M17 1v4M12 2.5l1.5 3M22 2.5l-1.5 3" stroke-linecap="round"/></svg>';
    const face = (name, look) =>
        `<span class="face" style="--c: ${SorUi.tintOf(look)}; --on: ${inkOn(look)}">${name[0].toUpperCase()}</span>`;

    function showCommunity(board, { every }) {
        const POSTS = [
            ['habvadász', '4 perce', 14, STOUT],
            ['negronista', '1 órája', 9, SPRITZ],
            ['komlólány', '3 órája', 21, NEIPA],
            ['pincemester', 'tegnap', 17, WINE]
        ];
        const cardHtml = ([nick, age, cheers, entry]) => {
            const look = SorShare.lookOf(entry);
            const score = SorShare.totalOf(entry);
            return `
                <article class="tour-post">
                    <header>${face(nick, look)}<div><b>@${nick}</b>${age}</div>
                        <button type="button" class="cheers" data-cheers="${cheers}">${CHEERS}<span>${cheers}</span></button></header>
                    <div class="tour-pour" style="--c: ${SorUi.tintOf(look)}; --on: ${inkOn(look)}">
                        <div><p>${SorShare.typeName(entry)}, ${entry.item.location}</p><h3>${entry.name}</h3><strong class="num">${formatScore(score)}</strong></div>
                        ${glass(score, look)}
                    </div>
                </article>`;
        };
        board.innerHTML = `<div class="tour-feed">${POSTS.map(cardHtml).join('')}</div>`;
        const feed = board.firstChild;
        const cheer = (button) => {
            const isOn = button.getAttribute('aria-pressed') !== 'true';
            button.setAttribute('aria-pressed', isOn);
            button.classList.toggle('clink', isOn);
            button.lastChild.textContent = Number(button.dataset.cheers) + (isOn ? 1 : 0);
        };
        feed.addEventListener('click', (e) => {
            const button = e.target.closest('.cheers');
            if (button) cheer(button);
        });
        // Koccintás, aztán a felső kártya hátra megy, és jön a következő
        const place = () => [...feed.children].forEach((card, i) => card.style.setProperty('--n', i));
        place();
        let isCheerNext = true;
        every(1500, () => {
            if (isCheerNext) {
                const button = feed.firstElementChild.querySelector('.cheers');
                if (button.getAttribute('aria-pressed') !== 'true') cheer(button);
            } else {
                const card = feed.firstElementChild;
                card.classList.add('leaving');
                setTimeout(() => {
                    card.classList.remove('leaving');
                    const button = card.querySelector('.cheers');
                    if (button.getAttribute('aria-pressed') === 'true') cheer(button);
                    feed.append(card);
                    place();
                }, 420);
            }
            isCheerNext = !isCheerNext;
        });
    }

    function showFriends(board, { every }) {
        const NOTICES = [
            ['szilvamester', 'Pálinka', 'barátnak jelölt', 'mate'],
            ['habvadász', 'Stout', 'koccintott a tesztedre', 'beer'],
            ['komlólány', 'IPA', 'elfogadta a jelölésed', 'check'],
            ['negronista', 'Koktél', 'koccintott a tesztedre', 'drink'],
            ['savanyúkata', 'Gyümölcsös', 'barátnak jelölt', 'mate']
        ];
        board.innerHTML = `
            <div class="tour-bell">${icon('bell')}<b class="num">0</b></div>
            <div class="tour-notices"></div>`;
        const [bell, list] = board.children;
        let count = 0;
        const add = () => {
            const [nick, look, text, iconName] = NOTICES[count++ % NOTICES.length];
            list.insertAdjacentHTML(
                'afterbegin',
                `<div class="tour-notice">${face(nick, look)}<p><b>@${nick}</b> ${text}</p>${icon(iconName)}</div>`
            );
            if (list.children.length > 4) list.lastElementChild.remove();
            bell.lastChild.textContent = count;
            bell.classList.remove('ring');
            void bell.offsetWidth;
            bell.classList.add('ring');
        };
        add();
        add();
        add();
        every(1700, add);
    }

    function showCards(board, { every }) {
        const PICKS = [
            [STOUT, 1],
            [SPRITZ, 0],
            [NEIPA, 2]
        ];
        board.innerHTML = `<div class="tour-fan">${PICKS.map((_, i) => `<canvas width="432" height="768" data-place="${i}" aria-hidden="true"></canvas>`).join('')}</div>`;
        const canvases = [...board.querySelectorAll('canvas')];
        canvases.forEach(async (canvas, i) => {
            const [entry, card] = PICKS[i];
            const images = await SorShare.prepare(entry);
            SorShare.paint(canvas, SorShare.CARDS[card], entry, images, 'habvadász');
            canvas.classList.add('ready');
        });
        const turn = () =>
            canvases.forEach((canvas) => (canvas.dataset.place = (Number(canvas.dataset.place) + 2) % 3));
        board.firstChild.addEventListener('click', turn);
        every(2200, turn);
    }

    function showHistory(board, { every, after }) {
        const TASTINGS = [
            ['2025. nyár', 6.4, 'Túl keserű nekem.'],
            ['2026. tavasz', 7.8, 'Kezdem érteni.'],
            ['Ma', 9.1, 'Az új kedvencem.']
        ];
        board.innerHTML = `
            <div class="tour-panel tour-history">
                <h3>Fenyves IPA</h3>
                <div>${TASTINGS.map(([date, score, notes], i) => `<div class="tour-past" style="--i: ${i}">${glass(0, 'IPA')}<b class="num">${formatScore(score)}</b><span>${date}</span><p>${notes}</p></div>`).join('')}</div>
            </div>`;
        const steps = [...board.querySelectorAll('.tour-past')];
        const play = () => {
            steps.forEach((step) => step.classList.remove('on'));
            steps.forEach((step, i) =>
                after(250 + i * 800, () => {
                    step.firstElementChild.outerHTML = glass(TASTINGS[i][1], 'IPA');
                    step.classList.add('on');
                })
            );
        };
        play();
        every(5200, play);
    }

    const CUP = `
        <svg class="pg-beer" viewBox="0 0 48 56" aria-hidden="true">
            <path class="body" d="M4 15L10 47Q24 58 38 47L44 15Z"/>
            <path class="dark" d="M30 20L27 52.5Q34 51 38 47L44 15Z"/>
            <path class="rib" d="M7.5 33Q24 43 40.5 33"/>
            <ellipse class="rim" cx="24" cy="15" rx="20" ry="11.5"/>
            <ellipse class="beer" cx="24" cy="17" rx="15.5" ry="8"/>
            <path class="froth" d="M9 15Q11 9.5 24 9.2Q37 9.5 39 15Q35 18 31 15.5Q27 18.5 23 15.5Q18 18.5 15 15.5Q12 17.500 9 15Z"/>
        </svg>`;

    function showPong(board, { every, after }) {
        const SPOTS = [
            [120, 62],
            [180, 62],
            [240, 62],
            [150, 108],
            [210, 108],
            [180, 154]
        ];
        // Hova száll a labda: pohár sorszáma, vagy null, ha mellé
        const SHOTS = [5, null, 1, null, null, 3, 0, null, 4, 2];
        board.innerHTML = `
            <div class="tour-table">
                ${SPOTS.map(([x, y], i) => `<div class="tour-cup" style="--x: ${x}px; --y: ${y}px; --i: ${i}">${CUP}</div>`).join('')}
                <div class="tour-ball"></div>
                <div class="tour-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="42" pathLength="100"/></svg><b class="num">3</b></div>
                <p class="tour-call"></p>
            </div>`;
        const table = board.firstElementChild;
        const cups = [...table.querySelectorAll('.tour-cup')];
        const ball = table.querySelector('.tour-ball');
        const ring = table.querySelector('.tour-ring');
        const call = table.querySelector('.tour-call');
        let shot = 0;

        const say = (text, isHit) => {
            call.textContent = text;
            call.className = `tour-call on ${isHit ? 'hit' : ''}`;
        };
        function play() {
            const target = SHOTS[shot % SHOTS.length];
            if (shot % SHOTS.length === 0) cups.forEach((cup) => cup.classList.remove('gone'));
            shot++;
            call.className = 'tour-call';
            ring.classList.remove('run');
            void ring.offsetWidth;
            ring.classList.add('run');
            [3, 2, 1].forEach((left, i) => after(i * 420, () => (ring.lastChild.textContent = left)));
            const isHit = target !== null;
            const [x, y] = isHit ? SPOTS[target] : [shot % 2 ? 62 : 304, 40];
            ball.animate(
                [
                    { translate: '180px 330px', scale: 1.5, opacity: 1, easing: 'cubic-bezier(.2,.7,.5,1)' },
                    {
                        translate: `${(180 + x) / 2}px ${y - 78}px`,
                        scale: 1.15,
                        opacity: 1,
                        offset: 0.55,
                        easing: 'cubic-bezier(.5,0,.9,.6)'
                    },
                    { translate: `${x}px ${y - (isHit ? 22 : 0)}px`, scale: 0.8, opacity: 1, offset: 0.97 },
                    { translate: `${x}px ${y}px`, scale: 0.6, opacity: 0 }
                ],
                { duration: 860, fill: 'both' }
            );
            after(840, () => {
                if (isHit) cups[target].classList.add('gone');
                if (isHit) say('Találat!', true);
            });
            if (!isHit) after(1290, () => say('Mellé, magától beírva'));
        }
        if (prefersCalm()) {
            cups[1].classList.add('gone');
            return say('Mellé, magától beírva');
        }
        play();
        every(2300, play);
    }

    // look: az oldal itala · glass: a pohár a tálcán
    const STEPS = [
        {
            look: 'Lager',
            title: 'Ez az új Italapp',
            text: 'Új név, új külső és egy csomó új funkció. Hét korty az egész, mutatjuk!',
            scene: showGlasses
        },
        {
            look: 'Koktél',
            title: 'Pontozz sokkal részletesebben',
            text: 'Az öt közös szempont mellé minden típus a sajátjait kapja, ízprofillal és ízjegyekkel együtt.',
            scene: showScoring
        },
        {
            look: 'Stout',
            title: 'Itt a közösség',
            text: 'Oszd meg a tesztjeidet, nézd meg, mit isznak mások, és koccints arra, ami tetszik.',
            scene: showCommunity
        },
        {
            look: 'Pezsgő',
            title: 'Jelölj barátokat',
            text: 'Az ő tesztjeik kerülnek előre. A csengőnél pedig látod, ki koccintott és ki jelölt be.',
            scene: showFriends
        },
        {
            look: 'Bor',
            title: 'Oszd meg képként is',
            text: 'Válassz egy kártyát, döntsd el, mi látszódjon rajta, és mutasd meg a barátaidnak.',
            scene: showCards
        },
        {
            look: 'IPA',
            title: 'A régi pontjaid is megmaradnak',
            text: 'Ha újra megkóstolsz valamit, az előzményeknél látod, hogyan változott a véleményed.',
            scene: showHistory
        },
        {
            look: 'Gyümölcsös',
            title: 'Teljesen új sörpong',
            text: 'Csak a találatra koppints. Ha letelik az idő, az app magától mellének írja be a dobást.',
            scene: showPong,
            next: 'Kezdjük!'
        }
    ];

    // ============================================================
    // AZ ABLAK
    // ============================================================

    const root = document.createElement('div');
    Object.assign(root, { id: 'tour', className: 'tour', hidden: true });
    root.setAttribute('role', 'dialog');
    root.tabIndex = -1;
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'tourTitle');
    root.innerHTML = `
        <canvas data-n="46" aria-hidden="true"></canvas>
        <div class="tour-rise" aria-hidden="true">${`<svg preserveAspectRatio="none" viewBox="0 0 1200 90"><path d="M0 46${'q75 -52 150 0t150 0'.repeat(4)}V90H0Z"/></svg>`.repeat(2)}<i></i></div>
        <header class="tour-top top">
            <ol class="tour-tray">${STEPS.map(({ look }, i) => `<li><button type="button" data-step="${i}" aria-label="${i + 1}. korty">${glass(0, look, { still: true })}${glass(8.6, look, { still: true })}</button></li>`).join('')}</ol>
            <button type="button" class="tour-skip" data-go="close">Kihagyom</button>
            <div class="foam"></div>
        </header>
        <div class="tour-main">
            <div class="tour-show"><div class="tour-board"></div></div>
            <div class="tour-text" aria-live="polite">
                <h2 id="tourTitle"></h2><p></p>
                <div class="tour-go"><button type="button" class="icb" data-go="back" aria-label="Előző">${icon('left')}</button><button type="button" class="btn" data-go="next"></button></div>
            </div>
        </div>`;
    document.body.append(root);

    const find = (selector) => root.querySelector(selector);
    const [rise, main, show] = ['.tour-rise', '.tour-main', '.tour-show'].map(find);
    const nextButton = find('[data-go="next"]');
    let step = 0;
    let timers = [];
    let onClose = null;
    let lastFocus = null;

    const after = (ms, run) => timers.push(setTimeout(run, ms));
    const every = (ms, run) => !prefersCalm() && timers.push(setInterval(() => !document.hidden && run(), ms));
    function stopScene() {
        timers.forEach(clearInterval); // a clearTimeout és a clearInterval ugyanazt törli
        timers = [];
    }

    // A jelenet mindig kitölti a helyét, de nem lóg ki belőle
    new ResizeObserver(() => {
        const scale = Math.min(show.clientWidth / 360, show.clientHeight / 360, 1.5);
        show.style.setProperty('--scale', scale || 1);
    }).observe(show);

    function paintStep() {
        const { look, title, text, scene, next = 'Következő' } = STEPS[step];
        const isDeep = SorShare.isDeep(colorOf(look));
        const { beer, fruit } = SorUi.LOOKS[look];
        root.style.setProperty('--c', colorOf(look));
        root.classList.toggle('deep', isDeep);
        root.classList.toggle('dr', !beer);
        find('canvas').dataset.fruit = fruit || '';
        find('h2').textContent = title;
        find('.tour-text p').textContent = text;
        nextButton.textContent = next;
        find('[data-go="back"]').style.visibility = step ? '' : 'hidden';
        root.querySelectorAll('[data-step]').forEach((button, i) => {
            button.classList.toggle('done', i <= step);
            if (i === step) button.setAttribute('aria-current', 'step');
            else button.removeAttribute('aria-current');
        });
        const board = document.createElement('div');
        board.className = 'tour-board';
        find('.tour-board').replaceWith(board);
        stopScene();
        scene(board, { every, after });
        main.classList.remove('out');
        main.classList.add('in');
    }

    let isMoving = false;
    function goTo(index) {
        if (isMoving || index === step || index < 0) return;
        if (index >= STEPS.length) return close();
        step = index;
        if (prefersCalm()) return paintStep();
        isMoving = true;
        const { look } = STEPS[step];
        rise.style.setProperty('--next', colorOf(look));
        rise.style.setProperty(
            '--crest',
            SorUi.LOOKS[look].beer
                ? SorUi.LOOKS[look].foam || '#fff8e6'
                : `color-mix(in srgb, ${colorOf(look)} 55%, #fff)`
        );
        rise.classList.add('go');
        main.classList.remove('in');
        main.classList.add('out');
        setTimeout(paintStep, 620);
        setTimeout(() => {
            rise.classList.remove('go');
            isMoving = false;
        }, 700);
    }

    function open(done = null) {
        onClose = done;
        lastFocus = document.activeElement;
        step = 0;
        isMoving = false;
        root.hidden = false;
        root.classList.remove('bye');
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.classList.add('is-touring');
        [...document.body.children].forEach(
            (el) => el !== root && el.id !== 'pv' && el.toggleAttribute('data-was-inert', el.inert)
        );
        [...document.body.children].forEach((el) => el !== root && el.id !== 'pv' && (el.inert = true));
        paintStep();
        root.focus({ preventScroll: true });
    }

    // isInstant: animáció nélkül
    function close(isInstant = false) {
        if (root.hidden || root.classList.contains('bye')) return;
        const finish = () => {
            root.hidden = true;
            stopScene();
            find('.tour-board').innerHTML = '';
            document.documentElement.style.overflow = '';
            document.documentElement.classList.remove('is-touring');
            [...document.body.children].forEach((el) => {
                if (el === root || el.id === 'pv') return;
                el.inert = el.hasAttribute('data-was-inert');
                el.removeAttribute('data-was-inert');
            });
            lastFocus?.focus?.({ preventScroll: true });
            onClose?.();
        };
        if (isInstant || prefersCalm()) return finish();
        root.classList.add('bye'); // az ital kiürül a képernyőről
        setTimeout(finish, 720);
    }

    root.addEventListener('click', (e) => {
        const button = e.target.closest('[data-go], [data-step]');
        if (!button) return;
        const { go } = button.dataset;
        if (go === 'close') close();
        else goTo(go === 'next' ? step + 1 : go === 'back' ? step - 1 : Number(button.dataset.step));
    });
    document.addEventListener('keydown', (e) => {
        if (root.hidden) return;
        if (e.key === 'Escape') close();
        else if (e.target.matches('input')) return;
        else if (e.key === 'ArrowRight') goTo(Math.min(step + 1, STEPS.length - 1));
        else if (e.key === 'ArrowLeft') goTo(step - 1);
    });
    // Ujjal is lapozható, kivéve a csúszkákon
    let swipe = null;
    root.addEventListener('pointerdown', (e) => {
        swipe = e.target.closest('input') ? null : { x: e.clientX, y: e.clientY };
    });
    root.addEventListener('pointerup', (e) => {
        if (!swipe) return;
        const [dx, dy] = [e.clientX - swipe.x, e.clientY - swipe.y];
        swipe = null;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        goTo(dx < 0 ? Math.min(step + 1, STEPS.length - 1) : step - 1);
    });

    return { open, close };
})();
