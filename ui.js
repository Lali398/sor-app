/* ============================================================
   ITALAPP – látványelemek (window.SorUi)
   Poharak és korsók, hab, buborékok, kupakok, csapoló jelenet,
   világos/sötét mód. Az index.html, a js.js és a többi szkript
   innen kéri a rajzokat; adatot ez a fájl nem kezel.
   ============================================================ */
window.SorUi = (() => {
    'use strict';

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersCalm = () => calm.matches;
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
    const toNumber = (value) => parseFloat(String(value ?? '').replace(',', '.')) || 0;
    const formatScore = (value, digits = 1) => toNumber(value).toFixed(digits).replace('.', ',');
    const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

    // ============================================================
    // ITALOK KINÉZETE
    // ============================================================

    const DARK = '#26120a'; // körvonal minden világos felületen
    const CREAM = '#fff8e6';

    /* A főkategóriák; a többi típus a types.js-ből jön, az addLook-kal
       form: pohárforma · color: az ital színe · tint: a kártya háttérszíne, ha eltér · foam: habszín · fizz: buborékos
       fruit: mi szálljon a háttérben · tool: mivel öntjük ki · finish: mi történjen a pohárral utána */
    const LOOKS = {
        // sörök
        Lager: { beer: true, form: 'pint', color: '#ffb81c' },
        IPA: { beer: true, form: 'pint', color: '#ee7a12' },
        Búza: { beer: true, form: 'tall', color: '#f6cf4d' },
        Stout: { beer: true, form: 'tulip', color: '#5a2814', tint: '#b0764f', foam: '#dcb685' },
        Ale: { beer: true, form: 'pint', color: '#b84c14' },
        Gyümölcsös: { beer: true, form: 'tulip', color: '#cf2342' },
        // italok
        Bor: {
            form: 'wine',
            color: '#8a1236',
            fruit: 'grape',
            tool: ['bottle', 36, 72, 250, '#2c4a35', CREAM],
            finish: 'swirl'
        },
        Pezsgő: {
            form: 'flute',
            color: '#f3cf6b',
            fruit: 'grape',
            tool: ['bottle', 40, 64, 250, '#24452f', '#ffcf2e'],
            finish: 'swirl',
            fizz: true
        },
        Vermut: {
            form: 'tumb',
            color: '#c4412b',
            fruit: 'citrus',
            extra: 'orange',
            tool: ['bottle', 38, 60, 230, '#7d1f1a', CREAM]
        },
        Pálinka: {
            form: 'palk',
            color: '#e9cf8f',
            fruit: 'plum',
            tool: ['bottle', 46, 58, 196, '#fff3d6', '#cf2342'],
            finish: 'slam'
        },
        Whisky: {
            form: 'tumb',
            color: '#b8621a',
            fruit: 'ice',
            extra: 'ice',
            tool: ['bottle', 50, 34, 206, '#c97a2b', DARK],
            finish: 'slam'
        },
        Vodka: {
            form: 'shot',
            color: '#bfe3f2',
            fruit: 'ice',
            tool: ['bottle', 34, 56, 226, '#e4f3f9', '#2a3bff'],
            finish: 'slam'
        },
        Rum: {
            form: 'tumb',
            color: '#8f4a1c',
            fruit: 'citrus',
            extra: 'lime',
            tool: ['bottle', 48, 44, 210, '#5b2d14', '#ffcf2e'],
            finish: 'slam'
        },
        Gin: {
            form: 'high',
            color: '#bfe6cf',
            fruit: 'citrus',
            extra: 'tonic',
            tool: ['bottle', 40, 50, 206, '#3f8f7c', CREAM]
        },
        Likőr: {
            form: 'shot',
            color: '#8b2f6b',
            fruit: 'plum',
            tool: ['bottle', 42, 48, 200, '#4d1c45', '#ffb3c4'],
            finish: 'slam'
        },
        Tequila: {
            form: 'shot',
            color: '#ecd98c',
            fruit: 'citrus',
            tool: ['bottle', 44, 46, 206, '#dfe9c9', '#4c9a5b'],
            finish: 'slam'
        },
        Brandy: {
            form: 'snif',
            color: '#a8501d',
            fruit: 'grape',
            tool: ['bottle', 48, 62, 208, '#6a2c14', '#ffcf2e'],
            finish: 'swirl'
        },
        Szaké: {
            form: 'shot',
            color: '#f0eedd',
            fruit: 'plum',
            tool: ['bottle', 32, 40, 224, '#9cc9bd', CREAM],
            finish: 'slam'
        },
        Cider: {
            form: 'high',
            color: '#f2c04a',
            fruit: 'citrus',
            extra: 'ice',
            fizz: true,
            tool: ['bottle', 34, 60, 214, '#8a5a1e', '#a4cf45']
        },
        Kávé: { form: 'cup', color: '#4c2413', tool: ['pot', '#c9d0d9'] },
        Tea: { form: 'cup', color: '#c9702a', tool: ['pot', '#8fc7b8'] },
        'Tejes ital': { form: 'high', color: '#fbf8f0', tool: ['pot', '#fff3d6'] },
        Koktél: { form: 'mart', color: '#ff6a4d', fruit: 'citrus', extra: 'garnish', tool: ['shaker'] },
        Üdítő: {
            form: 'high',
            color: '#ff93ad',
            fruit: 'citrus',
            extra: 'soda',
            tool: ['bottle', 32, 64, 220, '#ff93ad', '#2a3bff']
        },
        'Energia ital': {
            form: 'high',
            color: '#c3e02e',
            fruit: 'ice',
            extra: 'energy',
            tool: ['bottle', 30, 24, 170, '#1d2b6b', '#c3e02e']
        },
        Egyéb: {
            form: 'tumb',
            color: '#5ec2b0',
            fruit: 'citrus',
            extra: 'lemon',
            tool: ['bottle', 38, 54, 214, '#2f7f74', CREAM]
        }
    };

    // A sör típusa szabad szöveg, ezért kulcsszavakból döntjük el, milyen pohár és szín illik hozzá
    const BEER_STYLES = [
        [
            'Gyümölcsös',
            /gyum|meggy|malna|barack|citrom|narancs|mango|cseresznye|afonya|szeder|eper|fruit|radler|sour|savany|lambic|gose/
        ],
        ['Stout', /stout|porter|barna|fekete|black|dark|dunkel|schwarz|bock|kave|csoki/],
        ['Búza', /buza|wheat|wei[sz]|wit\b|feher/],
        ['IPA', /ipa\b|\bapa\b|pale|hazy|neipa|komlo/],
        ['Ale', /ale|voros|red|amber|felbarna|saison|tripel|dubbel|quad|apatsag|belga/]
    ];
    // Kereséshez és összehasonlításhoz: ékezet, kisbetű, aposztróf és kötőjel nem számít
    const plainText = (value) =>
        String(value ?? '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f'’.]/g, '')
            .replace(/[-–]/g, ' ')
            .trim();

    const lookNames = { beer: new Map(), drink: new Map() }; // egyszerűsített név → LOOKS-kulcs
    const listLook = (name) => lookNames[LOOKS[name].beer ? 'beer' : 'drink'].set(plainText(name), name);
    Object.keys(LOOKS).forEach(listLook);

    // Új típus pohara: a főkategóriájától (base) örököl mindent, amit nem ad meg
    function addLook(name, { base, ...changes }) {
        const { tint, ...inherited } = LOOKS[base];
        const look = { ...inherited, ...changes };
        const brightness = look.color.match(/\w\w/g).reduce((sum, part) => sum + parseInt(part, 16), 0);
        // A nagyon sötét italok kártyája világosabb, hogy olvasható maradjon
        if (brightness < 210) look.tint = `color-mix(in srgb, ${look.color} 55%, #dba67c)`;
        LOOKS[name] = look;
        listLook(name);
    }

    const beerLook = (type) =>
        lookNames.beer.get(plainText(type)) ||
        BEER_STYLES.find(([, pattern]) => pattern.test(plainText(type)))?.[0] ||
        'Lager';
    const drinkLook = (type) => lookNames.drink.get(plainText(type)) || 'Egyéb';
    // details.style: az ital pontos fajtája · details.like: saját típusnál az, amelyikhez hasonlít
    function lookOf({ beerName, type, category, details }) {
        const isBeer = beerName != null;
        const names = lookNames[isBeer ? 'beer' : 'drink'];
        const known = [isBeer ? type : details?.style, details?.like].map((name) => names.get(plainText(name)));
        return known.find(Boolean) || (isBeer ? beerLook(type) : drinkLook(category));
    }

    const isBeerLook = (look) => Boolean(LOOKS[look].beer);
    const tintOf = (look) => LOOKS[look].tint || LOOKS[look].color;
    const foamOf = (look) => LOOKS[look].foam || CREAM;

    // ============================================================
    // POHARAK – a folyadék szintje a pontszám
    // ============================================================

    // [pohártest, talp, folyadék teteje, folyadék alja] egy 100×138-as rajzon
    const SHAPES = {
        pint: ['M16 8H84L76 128Q75 134 69 134H31Q25 134 24 128Z', '', 8, 134],
        tall: ['M26 6H74Q80 40 68 74Q64 96 70 128Q70 134 64 134H36Q30 134 30 128Q36 96 32 74Q20 40 26 6Z', '', 6, 134],
        tulip: [
            'M22 8H78Q74 30 82 58Q82 104 50 106Q18 104 18 58Q26 30 22 8Z',
            'M50 106V126M28 134Q50 122 72 134Z',
            8,
            106
        ],
        wine: ['M20 8H80Q86 66 50 74Q14 66 20 8Z', 'M50 74V130M26 134H74', 8, 74],
        flute: ['M34 6H66Q71 62 61 84Q56 94 50 95Q44 94 39 84Q29 62 34 6Z', 'M50 95V130M30 134H70', 6, 95],
        mart: ['M10 22H90L53 78Q50 82 47 78Z', 'M50 80V130M28 134H72', 22, 80],
        tumb: ['M14 58H86L80 126Q79 134 72 134H28Q21 134 20 126Z', '', 58, 134],
        shot: ['M28 64H72L66 128Q65 134 59 134H41Q35 134 34 128Z', '', 64, 134],
        palk: ['M32 30Q38 58 28 76Q20 98 50 100Q80 98 72 76Q62 58 68 30Z', 'M50 100V130M30 134H70', 30, 100],
        high: ['M26 14H74L70 126Q69 134 62 134H38Q31 134 30 126Z', '', 14, 134],
        cup: ['M16 58H76L72 120Q71 132 58 132H34Q21 132 20 120Z', 'M75 74H84Q92 74 92 84V94Q92 106 80 106H74', 58, 132],
        snif: ['M32 34Q2 100 50 104Q98 100 68 34Z', 'M50 104V130M32 134H68', 34, 104]
    };
    // A pontszám helye a nagy poháron belül
    const NUMBER_TOP = {
        mart: '34%',
        wine: '29%',
        flute: '36%',
        tumb: '73%',
        shot: '75%',
        palk: '58%',
        high: '62%',
        cup: '70%',
        snif: '56%'
    };

    const citrus = (x, y, r, color, edge = 'var(--edge)') => `
        <g class="gar">
            <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${edge}" stroke-width="${r * 0.2}"/>
            <circle cx="${x}" cy="${y}" r="${r * 0.78}" fill="${CREAM}"/>
            <circle cx="${x}" cy="${y}" r="${r * 0.4}" fill="none" stroke="${color}" stroke-width="${r * 0.62}" stroke-dasharray="${r * 0.24} ${r * 0.0742}"/>
        </g>`;
    const cube = (x, y, size, angle) =>
        `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.24}" transform="rotate(${angle} ${x + size / 2} ${y + size / 2})" fill="#fff" fill-opacity=".55" stroke="#fff" stroke-width="${size * 0.09}"/>`;
    const ICE = `<g class="ice">${cube(29, -7, 17, -14)}${cube(52, -9, 16, 18)}</g>`;
    const straw = (color) =>
        `<path class="straw" d="M46 124L62 -2L76 -8" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;

    // Kiegészítők: [a pohár mögött, a folyadékban úszik, a pohár előtt]
    const EXTRAS = {
        garnish: (edge) => ['', '', citrus(78, 21, 13, '#ff9a1f', edge)],
        ice: () => ['', ICE, ''],
        lime: (edge) => ['', ICE, citrus(82, 58, 11, '#a4cf45', edge)],
        orange: (edge) => ['', ICE, citrus(82, 58, 12, '#ff9a1f', edge)],
        lemon: (edge) => ['', '', citrus(82, 58, 12, '#ffcf2e', edge)],
        tonic: (edge) => ['', ICE, citrus(27, 16, 11, '#a4cf45', edge)],
        soda: (edge) => [straw('#2a3bff'), ICE, citrus(27, 16, 11, '#ffcf2e', edge)],
        energy: () => [straw('#cf2342'), ICE, '']
    };

    let nextId = 0;
    const wavePath = (depth, height = 170) => `M-60 0q12.5 -${depth} 25 0t25 0${'t25 0t25 0'.repeat(4)}V${height}H-60Z`;
    const levelY = (score, top, bottom) => top + (bottom - top) * (1 - Math.min(1, Math.max(0, score) / 10) * 0.86);

    /* form: a pohár felülírása · still: ne buborékozzon (hosszú listák)
       flat: képmentéshez – CSS-változók és osztályok nélküli, önmagában is teljes SVG */
    function glass(score, look, { form, still = false, flat = false, edge } = {}) {
        const { beer, color, extra, fizz, form: ownForm } = LOOKS[look];
        const [body, foot, top, bottom] = SHAPES[form || ownForm];
        const id = `glass${nextId++}`;
        const y = levelY(toNumber(score), top, bottom).toFixed(1);
        const line = edge || (flat ? DARK : 'var(--edge)');
        const [behind, floating, front] = (!form && EXTRAS[extra]?.(line)) || ['', '', ''];
        const foam = beer
            ? `<g transform="translate(0,-9)"><path ${flat ? '' : 'class="wv b"'} d="${wavePath(9)}" fill="${foamOf(look)}"/></g>`
            : '';
        const bubbles =
            still || flat || (!beer && !fizz)
                ? ''
                : '<circle class="bb" cx="46" cy="122" r="2"/><circle class="bb" cx="54" cy="126" r="2.6" style="animation-delay:-1.3s"/>';
        const shineX = top > 40 ? 34 : top < 8 ? 34 : 30;
        // A lapos változatban nincsenek osztályok, mert a CSS felülírná a beleírt tulajdonságokat
        const part = (name, attributes = '') => (flat ? attributes : `class="${name}"`);
        const outline = `${part('rim')} fill="none" stroke="${line}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
        return `
            <svg class="gl" viewBox="6 0 88 138" aria-hidden="true"${flat ? ' width="88" height="138"' : ''}>
                <clipPath id="${id}"><path d="${body}"/></clipPath>
                ${behind}
                <path d="${body}" ${part('bowl', 'fill="#ffffff" fill-opacity="0.35"')}/>
                <g clip-path="url(#${id})">
                    <g ${part('lv', `transform="translate(0,${y})"`)} ${flat ? '' : `style="--y:${y}px"`}>
                        ${foam}${floating}
                        <path ${part('wv')} d="${wavePath(beer ? 5 : 3)}" fill="${color}"${floating ? ' fill-opacity=".86"' : ''}/>
                    </g>
                    ${bubbles}
                    <path d="M${shineX} ${top + 10}l5 0 3 ${(bottom - top) * 0.55}-4 0z" ${part('hl', 'fill="#ffffff" fill-opacity="0.38"')}/>
                </g>
                <path d="${body}" ${outline}/>
                ${foot ? `<path d="${foot}" ${outline}/>` : ''}
                ${front}
            </svg>`;
    }

    // --- Nagy korsó sörökhöz: 9 pont felett kicsordul a hab ---
    const MUG_BODY = 'M22 40H214L206 268Q205 284 189 284H47Q31 284 30 268Z';
    const MUG_HANDLE = 'M212 92H250Q276 92 276 120V186Q276 226 240 232L208 236';

    function bigMug(host) {
        const id = `mug${nextId++}`;
        const bubbles = [60, 96, 132, 168]
            .map(
                (x, i) =>
                    `<circle class="bb" cx="${x}" cy="${262 - (i % 2) * 14}" r="${4 + (i % 3)}" style="animation-delay:-${i * 0.6}s"/>`
            )
            .join('');
        const foamHead = [
            [40, 38, 24],
            [78, 26, 30],
            [122, 20, 34],
            [166, 27, 29],
            [200, 38, 22]
        ]
            .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`)
            .join('');
        host.innerHTML = `
            <svg class="gl" viewBox="0 0 290 300" role="img" aria-label="Korsó, a pontszámig töltve">
                <path d="${MUG_HANDLE}" fill="none" stroke="var(--edge)" stroke-width="28"/>
                <path d="${MUG_HANDLE}" fill="none" stroke="var(--handle)" stroke-width="17"/>
                <clipPath id="${id}"><path d="${MUG_BODY}"/></clipPath>
                <path class="bowl" d="${MUG_BODY}"/>
                <g clip-path="url(#${id})">
                    <g class="lv">
                        <g transform="scale(2.6)">
                            <g transform="translate(0,-12)"><path class="wv b" data-foam d="${wavePath(11)}"/></g>
                            <path class="wv" data-liquid d="${wavePath(5)}"/>
                        </g>
                    </g>
                    ${bubbles}
                    <path class="hl" d="M44 62h16l8 190H56z"/><path class="hl" d="M182 62h9l-7 190h-6z"/>
                </g>
                <path class="rim" style="stroke-width:7" d="${MUG_BODY}"/>
                <g data-head class="mug-head">${foamHead}<path d="M20 38H216V60Q210 96 198 60Q190 54 180 60Q172 120 158 62Q90 54 60 62Q50 90 40 60Z"/></g>
            </svg>
            <span class="num"></span>`;
        const part = (selector) => host.querySelector(selector);
        return (score, look) => {
            const level = 284 - (284 - 52) * Math.min(1, score / 10) * 0.96;
            const isFull = score >= 9;
            part('.lv').style.setProperty('--y', `${level}px`);
            part('[data-liquid]').style.fill = LOOKS[look].color;
            part('[data-foam]').style.fill = foamOf(look);
            Object.assign(part('[data-head]').style, {
                fill: foamOf(look),
                opacity: isFull ? 1 : 0,
                transform: isFull ? 'none' : 'translateY(30px) scale(.7,.2)'
            });
            part('.num').textContent = formatScore(score);
        };
    }

    // --- Nagy pohár az italokhoz ---
    function bigGlass(host, look) {
        const { form } = LOOKS[look];
        const [, , top, bottom] = SHAPES[form];
        host.innerHTML = `<div class="big">${glass(0, look)}</div><span class="num" style="--nt:${NUMBER_TOP[form]}"></span>`;
        const level = host.querySelector('.lv');
        const number = host.querySelector('.num');
        return (score) => {
            level.style.setProperty('--y', `${levelY(score, top, bottom)}px`);
            number.textContent = formatScore(score);
        };
    }

    // Egy hely, ahol a pohár az ital fajtájával együtt cserélődik: set(pont, kinézet)
    function vessel(host) {
        let current = '';
        let update;
        return (score, look) => {
            const kind = isBeerLook(look) ? 'mug' : look;
            if (kind !== current) {
                current = kind;
                update = kind === 'mug' ? bigMug(host) : bigGlass(host, look);
            }
            update(score, look);
        };
    }

    // ============================================================
    // PONTOZÓ CSÚSZKÁK
    // ============================================================

    // A számmező marad a valódi űrlapmező; mellé kerül egy csúszka, a kettő együtt mozog
    function initScoreRow(row) {
        const number = row.querySelector('input[type="number"]');
        const range = document.createElement('input');
        Object.assign(range, { type: 'range', min: 0, max: 10, step: 0.5, tabIndex: -1 });
        range.setAttribute('aria-hidden', 'true');
        number.before(range);
        const paint = () => {
            range.value = toNumber(number.value);
            range.style.setProperty('--p', `${Math.min(10, toNumber(number.value)) * 10}%`);
        };
        range.addEventListener('input', () => {
            number.value = range.value;
            range.style.setProperty('--p', `${range.value * 10}%`);
            number.dispatchEvent(new Event('input', { bubbles: true }));
        });
        number.addEventListener('input', () => document.activeElement !== range && paint());
        paint();
        return paint;
    }

    // ============================================================
    // HAB ÉS BUBORÉKOK
    // ============================================================

    const FOAM_LOBES = [
        [60, 26],
        [90, 50],
        [50, 20],
        [110, 38],
        [70, 64],
        [100, 28]
    ];

    function drawFoam(host) {
        const lobes = FOAM_LOBES.map(([width, depth]) => `c0 ${depth} ${width} ${depth} ${width} 0`).join('');
        host.innerHTML =
            `<svg><path d="M0 0V8${lobes.repeat(8)}V0Z"/></svg>`.repeat(2) +
            `<svg class="alt"><path d="M0 0V30${'q60 46 120 0t120 0'.repeat(16)}V0Z"/></svg>`.repeat(2);
    }

    // --- Gyümölcsök és jég az italok hátterébe (canvas) ---
    function disc(ctx, x, y, r, color) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fillStyle = color;
        ctx.fill();
    }

    const FRUITS = {
        grape(ctx, r, variant) {
            const [body, shine] = variant % 2 ? ['#8e2350', '#c65a86'] : ['#7fae3c', '#b9d97a'];
            ctx.strokeStyle = '#7a5a2c';
            ctx.lineWidth = r * 0.16;
            ctx.beginPath();
            ctx.moveTo(0, -r * 0.8);
            ctx.lineTo(r * 0.2, -r * 1.5);
            ctx.stroke();
            for (const [x, y] of [
                [-0.7, -0.6],
                [0, -0.7],
                [0.7, -0.6],
                [-0.36, 0],
                [0.36, 0],
                [0, 0.62]
            ]) {
                disc(ctx, x * r, y * r, r * 0.42, body);
                disc(ctx, x * r - r * 0.12, y * r - r * 0.13, r * 0.12, shine);
            }
        },
        plum(ctx, r, variant) {
            const [body, seam] = variant % 2 ? ['#ff9d3c', '#e27a1c'] : ['#5b3a8c', '#40266a'];
            disc(ctx, 0, 0, r * 0.95, body);
            ctx.strokeStyle = seam;
            ctx.lineWidth = r * 0.12;
            ctx.beginPath();
            ctx.arc(r * 0.75, 0, r * 0.95, 2.25, 4.03);
            ctx.stroke();
            ctx.fillStyle = '#8cbf3f';
            ctx.beginPath();
            ctx.ellipse(r * 0.34, -r * 1.02, r * 0.42, r * 0.2, -0.5, 0, 7);
            ctx.fill();
        },
        ice(ctx, r) {
            ctx.beginPath();
            ctx.roundRect?.(-r, -r, r * 2, r * 2, r * 0.45);
            ctx.fillStyle = 'rgba(255,255,255,.32)';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = 'rgba(255,255,255,.8)';
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-r * 0.5, -r * 0.1);
            ctx.lineTo(-r * 0.1, -r * 0.5);
            ctx.stroke();
        },
        citrus(ctx, r, variant) {
            if (variant < 2) return FRUITS.ice(ctx, r);
            const color = ['#ffcf2e', '#ff9a1f', '#a4cf45'][variant - 2];
            disc(ctx, 0, 0, r, color);
            disc(ctx, 0, 0, r * 0.84, CREAM);
            ctx.lineWidth = r * 0.62;
            ctx.strokeStyle = color;
            ctx.setLineDash([r * 0.24, r * 0.0742]);
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.4, 0, 6.2832);
            ctx.stroke();
        }
    };

    /* Felszálló buborékok egy <canvas data-n="darab"> elemen.
       data-fruit="citrus|grape|plum|ice" esetén buborék helyett gyümölcs száll.
       Csak akkor fut, ha a vászon látszik, és kitér az egérmutató elől. */
    function initBubbles(canvas) {
        const ctx = canvas.getContext('2d');
        const amount = Number(canvas.dataset.n);
        const mouse = { x: -999, y: -999 };
        let width = 0;
        let height = 0;
        let bubbles = [];
        let fruit = '';
        let isVisible = false;
        let frame = 0;

        const spawn = (anywhere) => ({
            x: Math.random() * width,
            y: anywhere ? Math.random() * height : height + 20,
            r: 2 + Math.random() ** 3 * 17,
            speed: 0.4 + Math.random() * 1.2,
            phase: Math.random() * 7,
            variant: Math.floor(Math.random() * 5),
            fruitSize: 13 + Math.random() * 17
        });
        const fill = () => {
            fruit = canvas.dataset.fruit || '';
            const density = Math.min(1, width / 900 + 0.35) * (fruit ? 0.34 : 1);
            bubbles = Array.from({ length: Math.round(amount * density) }, () => spawn(true));
        };
        const draw = () => {
            ctx.clearRect(0, 0, width, height);
            if ((canvas.dataset.fruit || '') !== fruit) fill();
            for (const b of bubbles) {
                if (fruit) {
                    ctx.save();
                    ctx.translate(b.x, b.y);
                    ctx.rotate(b.phase * (fruit === 'grape' ? 0.1 : 0.4));
                    FRUITS[fruit](ctx, b.fruitSize, b.variant);
                    ctx.restore();
                } else {
                    disc(ctx, b.x, b.y, b.r, 'rgba(255,255,255,.26)');
                    disc(ctx, b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.26, 'rgba(255,255,255,.8)');
                }
            }
        };
        const step = () => {
            frame = 0;
            for (const b of bubbles) {
                b.phase += 0.03;
                b.y -= fruit ? b.speed * 0.7 : b.speed * (1 + b.r / 14);
                b.x += Math.sin(b.phase) * 0.45;
                const dx = b.x - mouse.x;
                const dy = b.y - mouse.y;
                const distance = Math.hypot(dx, dy);
                if (distance < 90 && distance > 0) {
                    b.x += (dx / distance) * (90 - distance) * 0.07;
                    b.y += (dy / distance) * (90 - distance) * 0.05;
                }
                if (b.y < 50) Object.assign(b, spawn(false));
            }
            draw();
            run();
        };
        const run = () => {
            if (isVisible && !frame && !prefersCalm()) frame = requestAnimationFrame(step);
        };

        new ResizeObserver(() => {
            const rect = canvas.getBoundingClientRect();
            if (!rect.width) return;
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            ({ width, height } = rect);
            canvas.width = width * ratio;
            canvas.height = height * ratio;
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            if (!bubbles.length) fill();
            draw();
        }).observe(canvas);
        new IntersectionObserver((entries) => {
            isVisible = entries.at(-1).isIntersecting;
            run();
        }).observe(canvas);
        calm.addEventListener('change', run);
        canvas.parentElement.addEventListener('pointermove', (e) => {
            const rect = canvas.getBoundingClientRect();
            mouse.x = e.clientX - rect.left;
            mouse.y = e.clientY - rect.top;
        });
        canvas.parentElement.addEventListener('pointerleave', () => (mouse.x = -999));
    }

    // ============================================================
    // KUPAKOK (eredmények)
    // ============================================================

    const CAP_EDGE = Array.from({ length: 42 }, (_, i) => {
        const angle = (i / 42) * Math.PI * 2;
        const radius = i % 2 ? 50 : 56;
        return `${(60 + Math.cos(angle) * radius).toFixed(1)} ${(60 + Math.sin(angle) * radius).toFixed(1)}`;
    }).join('L');

    // Megszerzett kupak színes; a hiányzón gyűrű mutatja, hol tartasz (progress: 0–1)
    function cap(text, { unlocked = false, progress = 0, color = '#ffbf1f' } = {}) {
        const label = `<text class="ct${text.length > 4 ? ' s' : ''}" x="60" y="61" fill="${unlocked ? DARK : 'var(--mut)'}">${escapeHtml(text)}</text>`;
        if (unlocked) {
            return `
                <svg class="cap-svg" viewBox="0 0 120 120" aria-hidden="true">
                    <path d="M${CAP_EDGE}Z" fill="${color}" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
                    <circle cx="60" cy="60" r="40" fill="#fff" fill-opacity=".35" stroke="${DARK}" stroke-width="2.5"/>
                    ${label}
                </svg>`;
        }
        const ring = progress
            ? `<circle class="rg" cx="60" cy="60" r="40" fill="none" stroke="var(--acc)" stroke-width="6" stroke-linecap="round"
                   stroke-dasharray="${(progress * 2 * Math.PI * 40).toFixed(1)} 400" transform="rotate(-90 60 60)"/>`
            : '';
        return `
            <svg class="cap-svg" viewBox="0 0 120 120" aria-hidden="true">
                <path d="M${CAP_EDGE}Z" fill="var(--soft)" stroke="var(--line)" stroke-width="3" stroke-linejoin="round"/>
                <circle cx="60" cy="60" r="40" fill="none" stroke="var(--line)" stroke-width="6"/>
                ${ring}${label}
            </svg>`;
    }

    // ============================================================
    // SZÉTREPÜLŐ BUBORÉKOK ÉS GYÜMÖLCSÖK
    // ============================================================

    const BURST_COLORS = ['#ffbf1f', CREAM, '#ff7a5c', '#8fa0ff'];
    const BURST_FRUITS = {
        grape: (i) => `
            <circle cx="20" cy="20" r="15" fill="${i % 3 ? '#8e2350' : '#7fae3c'}" stroke="${DARK}" stroke-width="3"/>
            <circle cx="15" cy="14" r="4" fill="#fff" opacity=".6"/>`,
        plum: (i) => `
            <circle cx="20" cy="22" r="15" fill="${i % 2 ? '#ff9d3c' : '#5b3a8c'}" stroke="${DARK}" stroke-width="3"/>
            <path d="M20 8Q24 0 34 3Q31 11 20 8Z" fill="#8cbf3f" stroke="${DARK}" stroke-width="2"/>`,
        ice: () => cube(6, 6, 28, 0),
        citrus: (i) =>
            i % 3 ? citrus(20, 20, 17, ['#ff9a1f', '#ffcf2e', '#a4cf45'][(i % 4) % 3], DARK) : cube(6, 6, 28, 0)
    };

    function burst({ x = innerWidth / 2, y = innerHeight * 0.58, amount = 34, reach = 1, fruit = '' } = {}) {
        if (prefersCalm()) return;
        for (let i = 0; i < amount; i++) {
            const piece = document.createElement('i');
            const size = fruit ? 22 + Math.random() * 30 : 8 + Math.random() * 26;
            piece.className = 'burst';
            piece.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;`;
            if (fruit) piece.innerHTML = `<svg viewBox="0 0 40 40">${BURST_FRUITS[fruit](i)}</svg>`;
            else
                piece.style.cssText += `border-radius:50%;background:${BURST_COLORS[i % 4]};box-shadow:inset 0 0 0 2px ${DARK}`;
            document.body.append(piece);

            const angle = Math.random() * 6.3;
            const distance = (160 + Math.random() * 420) * reach;
            const spin = (Math.random() - 0.5) * 900;
            const [dx, dy] = [Math.cos(angle) * distance, Math.sin(angle) * distance];
            piece.animate(
                [
                    { transform: 'translate(-50%,-50%) scale(.2)' },
                    {
                        transform: `translate(${dx}px,${dy - 140 * reach}px) rotate(${spin}deg)`,
                        opacity: 1,
                        offset: 0.55
                    },
                    {
                        // a gyümölcs leesik, a buborék elszáll
                        transform: `translate(${dx * 1.15}px,${dy + (fruit ? 260 : -300) * reach}px) rotate(${spin * 1.6}deg) scale(1.1)`,
                        opacity: 0
                    }
                ],
                { duration: 1100 + Math.random() * 800, easing: 'cubic-bezier(.1,.8,.3,1)' }
            ).onfinish = () => piece.remove();
        }
    }

    // ============================================================
    // CSAPOLÓ JELENET – mentéskor kitölti az új italt a pontszámig
    // ============================================================

    const TOOL_LINE = 'stroke="var(--edge)" stroke-width="7" stroke-linejoin="round"';
    const TOOLS = {
        bottle: (w, neck, length, color, label) => `
            <path d="M-11 0H11V${neck}Q11 ${neck + 20} ${w} ${neck + 36}V${length - 12}Q${w} ${length} ${w - 12} ${length}H${12 - w}Q${-w} ${length} ${-w} ${length - 12}V${neck + 36}Q-11 ${neck + 20} -11 ${neck}Z" fill="${color}" ${TOOL_LINE}/>
            <rect x="${-w + 3.5}" y="${neck + 58}" width="${w * 2 - 7}" height="${(length - neck) * 0.42}" fill="${label}"/>
            <rect x="${-w + 11}" y="${neck + 44}" width="8" height="${length - neck - 66}" rx="4" fill="#fff" opacity=".45"/>`,
        shaker: () => `
            <path d="M-17 0H17V26H-17Z" fill="#c9d0d9" ${TOOL_LINE}/>
            <path d="M-22 26H22L44 76H-44Z" fill="#eef1f5" ${TOOL_LINE}/>
            <path d="M-44 76H44L32 224Q31 232 23 232H-23Q-31 232 -32 224Z" fill="#dfe4ea" ${TOOL_LINE}/>
            <path d="M14 80H40L29 226H12Z" fill="#aeb7c3"/>
            <rect x="-31" y="88" width="9" height="118" rx="4" fill="#fff" transform="rotate(-3 -31 88)"/>`,
        pot: (color) => `
            <path d="M34 46H62Q86 46 86 70V120Q86 146 52 146" fill="none" stroke="var(--edge)" stroke-width="25"/>
            <path d="M34 46H62Q86 46 86 70V120Q86 146 52 146" fill="none" stroke="${color}" stroke-width="11"/>
            <path d="M-13 0H13L30 30L52 172Q54 190 38 190H-38Q-54 190 -52 172L-30 30Z" fill="${color}" ${TOOL_LINE}/>
            <rect x="-34" y="56" width="9" height="104" rx="4" fill="#fff" opacity=".55" transform="rotate(8 -34 56)"/>`
    };
    const TAP = `
        <path d="M3000 112H240Q200 112 200 150V186" fill="none" stroke="var(--edge)" stroke-width="46"/>
        <path d="M3000 112H240Q200 112 200 150V183" fill="none" stroke="#dfe4ea" stroke-width="32"/>
        <path d="M3000 104H240Q194 104 193 150V180" fill="none" stroke="#fff" stroke-width="6"/>
        <rect x="236" y="70" width="44" height="30" rx="7" fill="#aeb7c3" ${TOOL_LINE}/>
        <g class="tap-handle">
            <path d="M258 80L236 -26Q232 -66 258 -66Q284 -66 280 -26Z" fill="#cf2342" ${TOOL_LINE}/>
            <path d="M249 -10L246 -34" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/>
        </g>`;

    const SPRING = 'cubic-bezier(.3,1.6,.5,1)';
    const POUR_MS = 1500;
    const move = (transform) => ({ transform });

    /* item: { name, avg, look } · land(): a jelenet takarásában lapozunk a kész listára
       target(): az új tétel pohara a listában – oda repül a nagy pohár.
       Kihagyható a gombbal vagy Esc-kel; csökkentett mozgásnál el sem indul. */
    async function pour({ name, avg, look }, { land, target }) {
        const scene = document.getElementById('pour');
        if (!scene || prefersCalm()) return land();

        const { beer: isBeer, color, form, fruit = '', tool, finish } = LOOKS[look];
        const part = (selector) => scene.querySelector(selector);
        const stage = part('.stage');
        const sea = part('.sea');
        const label = part('.pour-label');
        const skipButton = part('.pour-skip');
        const isShaken = tool?.[0] === 'shaker';
        const glassBottom = isBeer ? 575 : 280 + SHAPES[form][3] * 2.246 - 6;

        // --- segédek ---
        const running = [];
        let skip;
        const skipped = new Promise((_, reject) => (skip = () => reject(new Error('skip'))));
        skipped.catch(() => {});
        const wait = (ms) => Promise.race([new Promise((done) => setTimeout(done, ms)), skipped]);
        const animate = (el, frames, duration, options = {}) => {
            const animation = el.animate(frames, {
                duration,
                easing: 'cubic-bezier(.2,.9,.25,1)',
                fill: 'both',
                ...options
            });
            running.push(animation);
            return animation;
        };
        let landed = false;
        const landOnce = () => {
            if (landed) return;
            landed = true;
            land();
        };
        const onEscape = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            skip();
        };
        const shake = (power) =>
            animate(
                stage,
                [
                    move('none'),
                    move(`translate(${power}px,${power}px)`),
                    move(`translate(${-power}px,${-power * 0.6}px)`),
                    move(`translate(${power * 0.5}px,${-power * 0.4}px)`),
                    move('none')
                ],
                340,
                { easing: 'linear' }
            );
        const splash = (amount, y) => {
            const unit = stage.getBoundingClientRect().width / 400;
            for (let i = 0; i < amount; i++) {
                const drop = document.createElement('i');
                const size = (7 + Math.random() * 15) * unit;
                const x = (Math.random() - 0.5) * 230 * unit;
                const jump = (70 + Math.random() * 150) * unit;
                drop.className = 'drop';
                drop.style.cssText = `left:${200 * unit}px;top:${y * unit}px;width:${size}px;height:${size}px;background:${color};border-width:${2.5 * unit}px`;
                stage.append(drop);
                drop.animate(
                    [
                        { transform: 'translate(-50%,0)' },
                        { transform: `translate(${x * 0.6}px,${-jump}px)`, offset: 0.45, easing: 'ease-in' },
                        { transform: `translate(${x}px,${60 * unit}px)`, opacity: 0 }
                    ],
                    { duration: 650 + Math.random() * 350, easing: 'ease-out' }
                ).onfinish = () => drop.remove();
            }
        };

        // --- díszlet ---
        scene.style.setProperty('--pour-bg', `color-mix(in srgb,${tintOf(look)} 42%,var(--bg))`);
        scene.style.setProperty('--pour-sea', `color-mix(in srgb,${color} 78%,var(--bg))`);
        scene.style.setProperty('--pour-foam', isBeer ? foamOf(look) : `color-mix(in srgb,${color} 45%,#fff)`);
        part('canvas').dataset.fruit = fruit;
        stage.innerHTML = `
            <svg viewBox="0 0 400 600">
                <rect class="stream" x="${isBeer ? 191 : 195}" y="186" width="${isBeer ? 18 : 10}" height="${glassBottom - 186}" rx="5" fill="${color}" style="transform:scaleY(0)"/>
            </svg>
            <div class="vessel mugw ${isBeer ? '' : 'is-drink'}"></div>
            <svg viewBox="0 0 400 600" class="tool">
                ${isBeer ? TAP : `<g transform="translate(${isShaken ? 206 : 204},192)"><g class="bottle">${TOOLS[tool[0]](...tool.slice(1))}</g></g>`}
            </svg>`;
        label.innerHTML = `<h2>${escapeHtml(name)}</h2><p>${avg >= 9 ? 'Telitalálat! ' : ''}${formatScore(avg)} pont</p>`;

        const host = part('.vessel');
        const toolEl = part('.tool');
        const stream = part('.stream');
        const bottle = part('.bottle');
        const handle = part('.tap-handle');
        const setLevel = vessel(host);
        setLevel(0, look);
        const level = host.querySelector('.lv');
        const number = host.querySelector('.num');
        const garnish = host.querySelector('.gar');
        const strawEl = host.querySelector('.straw');
        const ice = host.querySelector('.ice');

        level.style.transition = 'none';
        Object.assign(sea.style, { transition: 'none', transform: 'translateY(112%)' });
        document.body.classList.add('is-pouring');
        scene.hidden = false;
        skipButton.onclick = skip;
        document.addEventListener('keydown', onEscape, true);
        skipButton.focus({ preventScroll: true });
        [garnish, strawEl, ice].forEach((el) => el && animate(el, [{ opacity: 0 }, { opacity: 0 }], 1));

        try {
            // 1. bejön a pohár és a csap / üveg
            animate(
                part('.pour-bg'),
                [{ clipPath: 'circle(0% at 50% 100%)' }, { clipPath: 'circle(150% at 50% 100%)' }],
                700
            );
            const side = isBeer ? -1 : 1;
            const entrance =
                finish === 'swirl'
                    ? [
                          move('translateY(-110vh) rotate(14deg)'),
                          { transform: 'none', offset: 0.7 },
                          { transform: 'scale(1.06,.92)', offset: 0.82 },
                          move('none')
                      ]
                    : [
                          move(`translateX(${side * 120}vw) rotate(${side * 16}deg)`),
                          { transform: `translateX(${side * -5}%) rotate(${side * -7}deg)`, offset: 0.71 },
                          move('none')
                      ];
            animate(host, entrance, 800, { delay: 180 });
            animate(toolEl, [move('translateY(-130%)'), move('none')], 620, { delay: 420, easing: SPRING });
            if (bottle) {
                animate(
                    bottle,
                    [move(isShaken ? 'translate(-6px,-140px)' : 'translate(70px,-130px) rotate(-20deg)')],
                    1
                );
            }
            await wait(720);
            landOnce();

            // 2. előkészület: rázás vagy jégkockák
            if (isShaken) {
                const shakes = Array.from({ length: 15 }, (_, i) =>
                    move(
                        `translate(${i % 2 ? -34 : 26}px,${-140 + (i % 2 ? -46 : 20)}px) rotate(${i % 2 ? 20 : -18}deg)`
                    )
                );
                animate(bottle, shakes, 1050, { easing: 'linear' });
                for (let i = 0; i < 3; i++) {
                    await wait(320);
                    burst({
                        y: stage.getBoundingClientRect().top + stage.offsetHeight * 0.2,
                        amount: 5,
                        reach: 0.5,
                        fruit
                    });
                }
            }
            if (ice && form === 'tumb') {
                const cubes = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                cubes.setAttribute('viewBox', '0 0 400 600');
                cubes.innerHTML = [
                    [158, -14],
                    [208, 18]
                ]
                    .map(([x, angle]) => `<g class="falling-ice">${cube(x, 0, 42, angle)}</g>`)
                    .join('');
                stage.insertBefore(cubes, host);
                cubes
                    .querySelectorAll('.falling-ice')
                    .forEach((el, i) =>
                        animate(
                            el,
                            [
                                move('translateY(-320px) rotate(-40deg)'),
                                { transform: 'translateY(520px)', offset: 0.7, easing: 'ease-out' },
                                { transform: 'translateY(470px)', offset: 0.85, easing: 'ease-in' },
                                move('translateY(524px)')
                            ],
                            620,
                            { delay: i * 170, easing: 'ease-in' }
                        )
                    );
                await wait(480);
                shake(7);
                await wait(300);
                shake(5);
                await wait(120);
                cubes.remove();
                animate(ice, [{ opacity: 1 }, { opacity: 1 }], 1);
            }

            // 3. öntés: a folyadék és a háttér tengere együtt emelkedik a pontszámig
            if (isBeer) animate(handle, [move('rotate(0deg)'), move('rotate(-34deg)')], 280, { easing: SPRING });
            else animate(bottle, [move('translate(0,0) rotate(-128deg)')], 420, { easing: SPRING });
            await wait(isBeer ? 170 : 300);
            stream.style.transformOrigin = '50% 0';
            animate(stream, [move('scaleY(0)'), move('scaleY(1)')], 190, { easing: 'ease-in' });
            await wait(170);
            splash(isBeer ? 14 : 9, isBeer ? 440 : glassBottom - 30);

            level.style.transition = `transform ${POUR_MS}ms cubic-bezier(.35,0,.5,1)`;
            sea.style.transition = `transform ${POUR_MS}ms cubic-bezier(.35,0,.4,1)`;
            const head = host.querySelector('[data-head]');
            if (head) {
                head.style.transition = `transform .7s ${SPRING} ${POUR_MS - 150}ms, opacity .2s ${POUR_MS - 150}ms`;
            }
            void level.getBoundingClientRect();
            setLevel(avg, look);
            sea.style.transform = `translateY(${(1 - avg * 0.088) * 100}%)`;
            animate(host, [move('none'), move('rotate(.8deg)'), move('rotate(-.8deg)'), move('none')], 240, {
                iterations: 6,
                easing: 'linear'
            });
            const startedAt = performance.now();
            const countUp = (now) => {
                const progress = Math.min(1, (now - startedAt) / POUR_MS);
                number.textContent = formatScore(avg * progress);
                if (progress < 1 && !scene.hidden) requestAnimationFrame(countUp);
            };
            number.textContent = formatScore(0);
            requestAnimationFrame(countUp);
            if (ice && form !== 'tumb') animate(ice, [{ opacity: 0 }, { opacity: 1 }], 500, { delay: 500 });
            await wait(POUR_MS);

            // 4. elzárjuk a csapot, elvesszük az üveget
            stream.style.transformOrigin = '50% 100%';
            animate(stream, [move('scaleY(1)'), move('scaleY(0)')], 200, { easing: 'ease-in' });
            if (isBeer) animate(handle, [move('rotate(-34deg)'), move('rotate(0deg)')], 240, { easing: SPRING });
            else
                animate(
                    bottle,
                    [move('translate(0,0) rotate(-128deg)'), move('translate(60px,-100px) rotate(-40deg)')],
                    300
                );
            await wait(210);
            animate(toolEl, [move('none'), move('translateY(-140%)')], 420, { easing: 'cubic-bezier(.6,-.3,.8,.4)' });

            // 5. díszítés és lezárás
            if (garnish) {
                animate(
                    garnish,
                    [
                        { opacity: 1, transform: 'translate(30px,-190px) rotate(-720deg) scale(2.4)' },
                        { opacity: 1, transform: 'none' }
                    ],
                    560,
                    { easing: SPRING }
                );
            }
            if (strawEl) {
                animate(
                    strawEl,
                    [
                        { opacity: 1, transform: 'translateY(-200px)' },
                        { opacity: 1, transform: 'none' }
                    ],
                    420
                );
            }
            if (finish === 'swirl') {
                host.style.transformOrigin = '50% 100%';
                animate(
                    host,
                    [
                        move('none'),
                        move('rotate(9deg) translateX(3%)'),
                        move('rotate(-9deg) translateX(-3%)'),
                        move('rotate(7deg) translateX(2%)'),
                        move('rotate(-5deg)'),
                        move('none')
                    ],
                    1000,
                    { easing: 'ease-in-out' }
                );
            }
            if (finish === 'slam') {
                animate(
                    host,
                    [
                        move('none'),
                        { transform: 'translateY(-26%)', offset: 0.55, easing: 'ease-in' },
                        { transform: 'none', offset: 0.8 },
                        { transform: 'scale(1.05,.93)', offset: 0.88 },
                        move('none')
                    ],
                    560
                );
                await wait(450);
                shake(15);
            }
            await wait(260);

            // 6. címke bélyegként, 9 pont felett napsugarakkal
            animate(
                label,
                [
                    { opacity: 0, transform: 'scale(3.2) rotate(-14deg)' },
                    { opacity: 1, transform: 'scale(.92) rotate(-3deg)', offset: 0.7 },
                    { opacity: 1, transform: 'rotate(-2deg)' }
                ],
                430,
                { easing: 'cubic-bezier(.5,0,.3,1)' }
            );
            await wait(290);
            shake(avg >= 9 ? 14 : 7);
            if (avg >= 9) {
                animate(
                    part('.rays'),
                    [
                        { opacity: 0, transform: 'rotate(0deg)' },
                        { opacity: 1, offset: 0.15 },
                        { opacity: 1, transform: 'rotate(50deg)' }
                    ],
                    2200,
                    { easing: 'linear' }
                );
                burst({ amount: 44, reach: 1.5, fruit });
            }
            burst({ amount: isBeer ? 40 : 26, fruit });
            splash(12, isBeer ? 330 : SHAPES[form][2] * 2.246 + 280);
            await wait(avg >= 9 ? 1500 : 1150);

            // 7. a pohár a listában lévő kártyájára repül
            const goal = target?.();
            if (goal?.getBoundingClientRect().height) {
                const from = host.querySelector('svg').getBoundingClientRect();
                const to = goal.getBoundingClientRect();
                const [x, y] = [to.x + to.width / 2, to.y + to.height / 2];
                const [dx, dy] = [x - from.x - from.width / 2, y - from.y - from.height / 2];
                const scale = to.height / from.height;
                [label, skipButton, number].forEach((el) => animate(el, [{ opacity: 0 }], 200));
                host.style.transformOrigin = '50% 50%';
                animate(
                    host,
                    [
                        move('none'),
                        {
                            transform: `translate(${dx * 0.4}px,${Math.min(dy, 0) * 0.6 - 70}px) scale(${(1 + scale) / 2}) rotate(-14deg)`,
                            offset: 0.45
                        },
                        move(`translate(${dx}px,${dy}px) scale(${scale})`)
                    ],
                    720,
                    { easing: 'cubic-bezier(.5,0,.4,1)' }
                );
                animate(
                    part('.pour-bg'),
                    [{ clipPath: `circle(150% at ${x}px ${y}px)` }, { clipPath: `circle(0% at ${x}px ${y}px)` }],
                    700,
                    { easing: 'cubic-bezier(.6,0,.3,1)' }
                );
                await wait(700);
                burst({ x, y, amount: 12, reach: 0.35, fruit });
            } else {
                animate(scene, [{ opacity: 1 }, { opacity: 0 }], 300);
                await wait(300);
            }
        } catch (error) {
            if (error.message !== 'skip') console.error('Csapoló jelenet:', error);
        } finally {
            landOnce();
            scene.hidden = true;
            running.forEach((animation) => animation.cancel());
            document.removeEventListener('keydown', onEscape, true);
            document.body.classList.remove('is-pouring');
        }
    }

    // ============================================================
    // OLDALVÁLTÓ HULLÁM, VILÁGOS/SÖTÉT MÓD
    // ============================================================

    // Be- és kilépéskor sör önti el a képernyőt, közben cserélődik a nézet
    function wipe(change) {
        const el = document.getElementById('wipe');
        if (!el || prefersCalm()) return change();
        el.classList.remove('go');
        void el.offsetWidth;
        el.classList.add('go');
        setTimeout(change, 600);
        setTimeout(() => el.classList.remove('go'), 1300);
    }

    // Finom áttűnés két állapot között, ahol a böngésző tudja
    const morph = (change) =>
        document.startViewTransition && !prefersCalm() ? document.startViewTransition(change) : change();

    const MODE_KEY = 'sorapp-mode';
    const getMode = () => (document.documentElement.dataset.mode === 'light' ? 'light' : 'dark');

    // isPicked: a felhasználó most választotta (ilyenkor a felhőbe is mentjük)
    function setMode(wanted, isPicked = false) {
        const mode = wanted === 'light' ? 'light' : 'dark';
        document.documentElement.dataset.mode = mode;
        document
            .querySelector('meta[name="theme-color"]')
            ?.setAttribute('content', mode === 'light' ? '#ffffff' : '#f3dcb2');
        document.querySelectorAll('[data-mode-btn]').forEach((button) => {
            button.innerHTML = icon(mode === 'light' ? 'moon' : 'sun');
            button.setAttribute('aria-label', mode === 'light' ? 'Sötét megjelenés' : 'Világos megjelenés');
        });
        const toggle = document.getElementById('lightModeToggle');
        if (toggle) toggle.checked = mode === 'light';
        try {
            localStorage.setItem(MODE_KEY, mode);
        } catch {
            /* privát böngészésnél nem baj, ha nem jegyzi meg */
        }
        document.dispatchEvent(new CustomEvent('sorapp:mode', { detail: { isPicked } }));
    }
    const toggleMode = () => morph(() => setMode(getMode() === 'light' ? 'dark' : 'light', true));

    // --- Kártyák finom dőlése az egér alatt ---
    function initTilt(container, selector) {
        if (!window.matchMedia('(hover: hover)').matches) return;
        container.addEventListener('pointermove', (e) => {
            const card = e.target.closest(selector);
            if (!card || prefersCalm()) return;
            const rect = card.getBoundingClientRect();
            card.style.setProperty('--ry', `${((e.clientX - rect.left) / rect.width - 0.5) * 12}deg`);
            card.style.setProperty('--rx', `${(0.5 - (e.clientY - rect.top) / rect.height) * 12}deg`);
        });
        container.addEventListener('pointerout', (e) => {
            const card = e.target.closest(selector);
            if (!card || card.contains(e.relatedTarget)) return;
            card.style.removeProperty('--rx');
            card.style.removeProperty('--ry');
        });
    }

    // ============================================================
    // INDÍTÁS
    // ============================================================

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('.foam').forEach(drawFoam);
        document.querySelectorAll('.sea').forEach((sea) => {
            sea.innerHTML = `<svg><path d="M0 46V22${'q60 -40 120 0t120 0'.repeat(16)}V46Z"/></svg>`.repeat(2);
        });
        document.querySelectorAll('canvas[data-n]').forEach(initBubbles);
        document
            .querySelectorAll('.logo')
            .forEach((logo) => logo.insertAdjacentHTML('afterbegin', glass(7, 'Lager', { still: true })));
        // <span data-glass="7.5,IPA"> vagy <span data-cap="10,#ff7a5c"> a HTML-ben
        document.querySelectorAll('[data-glass]').forEach((el) => {
            const [score, look, form] = el.dataset.glass.split(',');
            el.innerHTML = glass(score, look, { form });
        });
        document.querySelectorAll('[data-cap]').forEach((el) => {
            const [text, color] = el.dataset.cap.split(',');
            el.innerHTML = cap(text, { unlocked: true, color });
        });
        document.querySelectorAll('[data-mode-btn]').forEach((button) => button.addEventListener('click', toggleMode));
        setMode(getMode());
    });

    return {
        LOOKS,
        FRUITS,
        addLook,
        plainText,
        beerLook,
        drinkLook,
        lookOf,
        isBeerLook,
        tintOf,
        glass,
        vessel,
        cap,
        burst,
        pour,
        wipe,
        morph,
        icon,
        initScoreRow,
        initTilt,
        getMode,
        setMode,
        toggleMode,
        prefersCalm,
        formatScore
    };
})();
