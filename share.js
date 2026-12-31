/* ============================================================
   ITALAPP – megosztókártyák (window.SorShare)
   Egy megosztható teszt részei, és a képként megosztott kártyák.
   A képet a készülék rajzolja egy <canvas>-ra: amit az előnézet
   mutat, pontosan az lesz a kép. A szerverre nem kerül fel.
   ============================================================ */
window.SorShare = (() => {
    'use strict';

    const { LOOKS, glass, formatScore } = SorUi;
    const DARK = '#26120a';
    const LIGHT = '#fff3da';

    const toNumber = (value) => parseFloat(String(value ?? '').replace(',', '.')) || 0;
    const hasKeys = (object) => Object.keys(object || {}).length > 0;

    // ============================================================
    // EGY TESZT RÉSZEI
    // entry: { kind, name, item, shown } – shown: a látható részek; ha nincs megadva, minden látszik
    // ============================================================

    const lookOf = ({ item }) => SorUi.lookOf(item);
    const typeName = ({ kind, item }) => SorTypes.nameOf(kind, item) || 'Egyéb';
    const totalOf = ({ item }) => toNumber(item.avg);

    // A nulla a régi teszteknél azt is jelentheti, hogy nincs kitöltve
    function abvText({ kind, item }) {
        const percent = item[`${kind}Percentage`];
        if (percent === undefined) return '';
        if (toNumber(percent)) return `${String(toNumber(percent)).replace('.', ',')}% alkohol`;
        const type = SorTypes.get(kind, SorTypes.nameOf(kind, item)) || SorTypes.get(kind, item.details?.like);
        return type?.isAlcoholFree ? 'Alkoholmentes' : '';
    }
    const placeText = ({ kind, item: { location } }) =>
        String(location || '').trim() && `${kind === 'beer' ? 'Főzési hely' : 'Hely'}: ${location}`;
    function dateText({ item }) {
        const date = new Date(String(item.date || '').replace(' ', 'T'));
        if (Number.isNaN(date.getTime())) return '';
        const isThisYear = date.getFullYear() === new Date().getFullYear();
        return date.toLocaleDateString('hu-HU', {
            ...(!isThisYear && { year: 'numeric' }),
            month: 'short',
            day: 'numeric'
        });
    }

    // Ami elrejthető; a név, a típus és az összpontszám mindig látszik
    const PARTS = [
        ['base', 'Részpontok', ({ item }) => item.look !== undefined],
        ['aspects', 'Típus szempontjai', ({ item }) => hasKeys(item.details?.aspects)],
        ['profile', 'Ízprofil', ({ item }) => hasKeys(item.details?.profile)],
        ['aromas', 'Ízjegyek', ({ item }) => item.details?.aromas?.length > 0],
        ['notes', 'Jegyzet', ({ item }) => Boolean(String(item.notes || '').trim())],
        ['abv', 'Alkohol', (entry) => Boolean(abvText(entry))],
        ['place', 'Hely', (entry) => Boolean(placeText(entry))],
        ['date', 'Dátum', (entry) => Boolean(dateText(entry))]
    ];
    const partsOf = (entry) => PARTS.filter(([, , exists]) => exists(entry)).map(([part, label]) => ({ part, label }));
    const shows = (entry, part) =>
        (!entry.shown || entry.shown.includes(part)) && PARTS.find(([key]) => key === part)[2](entry);

    // [felirat, pont] párok
    const baseScores = ({ item }) =>
        SorTypes.BASE.map(({ field, label }) => [label, item[field] ?? item.details?.[field]]).filter(
            ([, value]) => value !== undefined && value !== null && value !== ''
        );
    const aspectScores = ({ item }) => Object.entries(item.details?.aspects || {});
    const profileLevels = ({ item }) => Object.entries(item.details?.profile || {});

    // ============================================================
    // SZÍNEK
    // ============================================================

    // A sötét italok színe „color-mix(in srgb, #a 55%, #b)” alakú
    const hexToRgb = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
    const mix = (a, b, share) => a.map((value, i) => Math.round(value * share + b[i] * (1 - share)));
    function toRgb(color) {
        const [first, second] = color.match(/#[0-9a-f]{6}/gi).map(hexToRgb);
        return second ? mix(first, second, parseFloat(color.match(/([\d.]+)%/)[1]) / 100) : first;
    }
    const css = (rgb) => `rgb(${rgb.join(', ')})`;
    function luminance(color) {
        const [r, g, b] = toRgb(color)
            .map((value) => value / 255)
            .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    // Sötét színen világos betű kell, hogy olvasható legyen
    const isDeep = (color) => (luminance(color) + 0.05) / (luminance(DARK) + 0.05) < 5;
    const inkOn = (color) => (isDeep(color) ? LIGHT : DARK);

    // ============================================================
    // RAJZOLÓ ESZKÖZÖK
    // Minden méret a kép szélességének századrésze, így bármekkora vászonra ugyanaz kerül.
    // Egy elem: { height, paint(x, y) }
    // ============================================================

    const TITLE = 'Gabarito, sans-serif';
    const TEXT = 'Figtree, sans-serif';
    const GLASS_RATIO = 138 / 88;
    // A pontszám helye a pohárformán belül
    const NUMBER_TOP = {
        pint: 0.61,
        tall: 0.58,
        tulip: 0.41,
        wine: 0.29,
        flute: 0.36,
        mart: 0.33,
        tumb: 0.72,
        shot: 0.74,
        palk: 0.53,
        high: 0.58,
        cup: 0.69,
        snif: 0.56
    };
    const FOAM_LOBES = [
        [9, 8],
        [14, 14],
        [8, 6],
        [16, 17],
        [11, 8],
        [13, 13],
        [10, 7],
        [19, 15]
    ];

    const heightOf = (blocks, gap = 0) =>
        blocks.reduce((sum, { height }) => sum + height, 0) + gap * Math.max(0, blocks.length - 1);

    // Egymás alá
    const stack = (blocks, gap = 0) => ({
        height: heightOf(blocks, gap),
        paint(x, y) {
            blocks.reduce((top, block) => {
                block.paint(x, top);
                return top + block.height + gap;
            }, y);
        }
    });

    // Egymás mellé, függőlegesen középre: [[elem, vízszintes hely], …]
    const beside = (...cells) => {
        const height = Math.max(...cells.map(([block]) => block.height));
        return {
            height,
            paint: (x, y) => cells.forEach(([block, left]) => block.paint(x + left, y + (height - block.height) / 2))
        };
    };
    // Két hasáb, felülről
    const columns = (left, right, offset) => ({
        height: Math.max(left.height, right.height),
        paint(x, y) {
            left.paint(x, y);
            right.paint(x + offset, y);
        }
    });

    function createTools(ctx, unit, { ink, deep, glassImage, logoImage, form }) {
        const box = (x, y, width, height, radius) => {
            ctx.beginPath();
            ctx.roundRect(x * unit, y * unit, width * unit, height * unit, radius * unit);
        };
        const setFont = (weight, size, family) => (ctx.font = `${weight} ${size * unit}px ${family}`);
        const widthOf = (content) => ctx.measureText(content).width / unit;
        // Az alapvonal helye egy adott magasságú sorban, ahogy a böngésző is számolja
        function baseline(size, lineHeight) {
            const { fontBoundingBoxAscent: up = size * unit, fontBoundingBoxDescent: down = 0 } = ctx.measureText('Á');
            return (lineHeight * size + (up - down) / unit) / 2;
        }

        function wrap(content, width) {
            const lines = [];
            let current = '';
            for (const word of content.split(/\s+/)) {
                const longer = current ? `${current} ${word}` : word;
                if (widthOf(longer) <= width) {
                    current = longer;
                    continue;
                }
                if (current) lines.push(current);
                current = word;
                // A sornál hosszabb szót betűnként törjük
                while (widthOf(current) > width && current.length > 1) {
                    let end = current.length - 1;
                    while (end > 1 && widthOf(current.slice(0, end)) > width) end--;
                    lines.push(current.slice(0, end));
                    current = current.slice(end);
                }
            }
            return [...lines, current];
        }

        // Nagyjából egyforma hosszú sorok, hogy ne maradjon árva szó a végén
        function balance(content, width) {
            const { length } = wrap(content, width);
            if (length < 2) return [content];
            const longestWord = Math.max(...content.split(/\s+/).map(widthOf));
            let [low, high] = [Math.min(longestWord, width), width];
            for (let i = 0; i < 12; i++) {
                const middle = (low + high) / 2;
                if (wrap(content, middle).length > length) low = middle;
                else high = middle;
            }
            return wrap(content, high);
        }

        function text(content, { size, width, weight = 600, family = TEXT, line = 1.25, align = 'left', isEven, max }) {
            setFont(weight, size, family);
            let lines = (isEven ? balance : wrap)(String(content).trim(), width);
            if (lines.length > max) {
                lines = lines.slice(0, max);
                let last = lines[max - 1];
                while (last && widthOf(`${last}…`) > width) last = last.slice(0, -1);
                lines[max - 1] = `${last.trim()}…`;
            }
            return {
                height: lines.length * size * line,
                paint(x, y) {
                    setFont(weight, size, family);
                    ctx.fillStyle = ink;
                    ctx.textAlign = align;
                    const left = align === 'center' ? x + width / 2 : align === 'right' ? x + width : x;
                    const first = y + baseline(size, line);
                    lines.forEach((words, i) => ctx.fillText(words, left * unit, (first + i * size * line) * unit));
                }
            };
        }

        // Az ital neve: addig kicsinyítjük, amíg egyik szó sem törik ketté, és kifér három, nagyon hosszan öt sorban
        function name(content, { size, width, align }) {
            const smallest = size * 0.7;
            const fits = () => {
                setFont(800, size, TITLE);
                const isBroken = content.split(/\s+/).some((word) => widthOf(word) > width);
                return !isBroken && wrap(content, width).length <= (size > smallest ? 3 : 5);
            };
            while (size > 5 && !fits()) size *= 0.94;
            return text(content, { size, width, align, weight: 800, family: TITLE, line: 0.96, isEven: true });
        }

        // A pohár, benne a pontszámmal
        const mug = (score, width) => ({
            height: width * GLASS_RATIO,
            paint(x, y) {
                const height = width * GLASS_RATIO;
                const size = width * 0.42;
                ctx.drawImage(glassImage, x * unit, y * unit, width * unit, height * unit);
                setFont(900, size, TITLE);
                ctx.textAlign = 'center';
                ctx.lineJoin = 'round';
                ctx.lineWidth = size * 0.2 * unit;
                ctx.strokeStyle = DARK;
                ctx.fillStyle = '#ffffff';
                const at = [
                    (x + width / 2) * unit,
                    (y + height * NUMBER_TOP[form] - size / 2 + baseline(size, 1)) * unit
                ];
                ctx.strokeText(score, ...at);
                ctx.fillText(score, ...at);
            }
        });

        // Az app neve és a 18+ jel
        const brand = (size = 5.6) => {
            const glassWidth = 5.6;
            const sign = size * 0.68;
            setFont(800, size, TITLE);
            const nameWidth = widthOf('Italapp');
            setFont(700, sign, TEXT);
            const signWidth = widthOf('18+') + 3.6;
            const nameLeft = glassWidth + 1.6;
            const signLeft = nameLeft + nameWidth + 3;
            return {
                width: signLeft + signWidth,
                height: glassWidth * 1.5,
                paint(x, y) {
                    const middle = y + (glassWidth * 1.5) / 2;
                    const glassHeight = glassWidth * GLASS_RATIO;
                    ctx.drawImage(
                        logoImage,
                        x * unit,
                        (middle - glassHeight / 2) * unit,
                        glassWidth * unit,
                        glassHeight * unit
                    );
                    ctx.fillStyle = ctx.strokeStyle = ink;
                    ctx.textAlign = 'left';
                    setFont(800, size, TITLE);
                    ctx.fillText('Italapp', (x + nameLeft) * unit, (middle - size / 2 + baseline(size, 1)) * unit);
                    setFont(700, sign, TEXT);
                    ctx.fillText('18+', (x + signLeft + 1.8) * unit, (middle - sign / 2 + baseline(sign, 1)) * unit);
                    ctx.lineWidth = 0.5 * unit;
                    box(x + signLeft + 0.25, middle - sign / 2 - 0.75, signWidth - 0.5, sign + 1.5, 2.6);
                    ctx.stroke();
                }
            };
        };
        const centered = (block, width) => ({
            height: block.height,
            paint: (x, y) => block.paint(x + (width - block.width) / 2, y)
        });

        // Egy szempont: felirat, pont, alatta a csík
        function scoreLine([label, value], width, { size, bar, edge }) {
            const number = formatScore(value);
            const right = text(number, {
                size: size * 1.13,
                width,
                weight: 800,
                family: TITLE,
                line: 1.1,
                align: 'right'
            });
            setFont(800, size * 1.13, TITLE);
            const left = text(label, { size, width: width - widthOf(number) - size * 0.4, line: 1.2 });
            const rowHeight = Math.max(left.height, right.height);
            const gap = bar * 0.2;
            return {
                height: rowHeight + gap + bar,
                paint(x, y) {
                    left.paint(x, y + rowHeight - left.height);
                    right.paint(x, y + rowHeight - right.height);
                    const top = y + rowHeight + gap;
                    const filled = (width * Math.min(10, Math.max(0, toNumber(value)))) / 10;
                    box(x, top, width, bar, bar / 2);
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
                    ctx.fill();
                    if (filled > 0) {
                        ctx.save();
                        box(x, top, Math.max(filled, bar), bar, bar / 2);
                        ctx.clip();
                        ctx.fillStyle = css(deep);
                        ctx.fillRect(x * unit, top * unit, filled * unit, bar * unit);
                        ctx.fillStyle = '#fff8e6';
                        ctx.fillRect((x + filled - bar * 0.6) * unit, top * unit, bar * 0.6 * unit, bar * unit);
                        ctx.restore();
                        box(x + edge / 2, top + edge / 2, Math.max(filled, bar) - edge, bar - edge, bar / 2);
                        ctx.lineWidth = edge * unit;
                        ctx.strokeStyle = DARK;
                        ctx.stroke();
                    }
                    box(x + edge / 2, top + edge / 2, width - edge, bar - edge, bar / 2);
                    ctx.lineWidth = edge * unit;
                    ctx.strokeStyle = DARK;
                    ctx.stroke();
                }
            };
        }
        const scoreLines = (scores, width, { size, bar, edge, gap }) =>
            stack(
                scores.map((score) => scoreLine(score, width, { size, bar, edge })),
                gap
            );

        // Ízprofil egy sora: felirat és öt pötty
        const levelLine = ([label, level], width, size) => {
            const dot = size * 0.62;
            const gap = size * 0.19;
            const left = text(label, { size, width: width - 5 * (dot + gap), max: 1 });
            return {
                height: left.height,
                paint(x, y) {
                    left.paint(x, y);
                    for (let i = 0; i < 5; i++) {
                        const isOn = i < toNumber(level);
                        const edge = isOn ? 0 : size * 0.12;
                        const middle = x + width - (5 - i) * (dot + gap) + gap + dot / 2;
                        ctx.beginPath();
                        ctx.arc(middle * unit, (y + left.height / 2) * unit, ((dot - edge) / 2) * unit, 0, 7);
                        ctx.fillStyle = ctx.strokeStyle = ink;
                        ctx.lineWidth = edge * unit;
                        if (isOn) ctx.fill();
                        else ctx.stroke();
                    }
                }
            };
        };

        // Nagy szám szorosan egymás mellé írt jegyekkel
        const giant = (content, { size, width, color }) => ({
            height: size * 0.96,
            paint(x, y) {
                setFont(900, size, TITLE);
                const tight = size * 0.04;
                const placeOf = (i) => widthOf(content.slice(0, i + 1)) - widthOf(content[i]) - i * tight;
                const left = x + (width - widthOf(content) + content.length * tight) / 2;
                const line = y + baseline(size, 0.8);
                ctx.textAlign = 'left';
                ctx.fillStyle = color;
                [...content].forEach((letter, i) => ctx.fillText(letter, (left + placeOf(i)) * unit, line * unit));
            }
        });

        return { text, name, mug, brand, centered, scoreLines, levelLine, giant, box };
    }

    // ============================================================
    // A NÉGY KÁRTYA
    // build(eszközök, teszt, { nick, width, k }) → { blocks, isEven }: az egymás alá kerülő elemek.
    // k: kicsinyítés, ha nem fér ki · isEven: fent és lent is maradjon hely
    // ============================================================

    const aromaText = ({ item }) => {
        const aromas = (item.details?.aromas || []).join(', ');
        return aromas.charAt(0).toUpperCase() + aromas.slice(1);
    };
    const nameSize = ({ name }, normal, long) => (name.length > 16 ? long : normal);

    function titleOf(tools, entry, { size, width, align, label = 5 }) {
        return stack(
            [
                tools.text(typeName(entry), { size: label, width, align }),
                tools.name(entry.name, { size, width, align })
            ],
            1.4
        );
    }
    const space = (height) => ({ height, paint() {} });
    const ending = (tools, nick, width) =>
        stack(
            [
                ...(nick ? [tools.text(`@${nick}`, { size: 5.2, width, weight: 700, align: 'center' })] : []),
                tools.centered(tools.brand(), width)
            ],
            2.4
        );
    const header = (tools, entry, { glassWidth, width, size, label, facts = [], factSize }) => {
        const left = glassWidth + 4;
        const inner = width - left;
        return beside(
            [tools.mug(formatScore(totalOf(entry)), glassWidth), 0],
            [
                stack([
                    titleOf(tools, entry, { size, width: inner, label }),
                    space(0.8),
                    ...facts.map((fact) => tools.text(fact, { size: factSize, width: inner }))
                ]),
                left
            ]
        );
    };
    const middleGlass = (tools, entry, glassWidth, width) => ({
        ...tools.centered({ ...tools.mug(formatScore(totalOf(entry)), glassWidth), width: glassWidth }, width)
    });

    function buildAll(tools, entry, { nick, width, k }) {
        const { text, scoreLines, levelLine, brand } = tools;
        const count = ['base', 'aspects', 'profile', 'aromas', 'notes'].filter((part) => shows(entry, part)).length;
        const hasLines = shows(entry, 'base') || shows(entry, 'aspects');
        const isFew = count < 3; // kevés adatnál nagyobb betűk töltik ki a képet
        const facts = [shows(entry, 'abv') && abvText(entry), shows(entry, 'place') && placeText(entry)].filter(
            Boolean
        );
        const center = (content, options) => text(content, { width, align: 'center', isEven: true, ...options });

        const tables = [
            ['base', 'Közös alap', baseScores],
            ['aspects', 'Típus', aspectScores]
        ].filter(([part]) => shows(entry, part));
        const tableWidth = tables.length === 2 ? (width - 6) / 2 : width;
        const { base, aspects } = SorRating.scoreOf(entry.item);
        const table = ([part, label, scoresOf]) =>
            stack(
                [
                    text(`${label} ${formatScore(part === 'base' ? base : aspects)}`, {
                        size: 5 * k,
                        width: tableWidth,
                        weight: 800,
                        family: TITLE,
                        line: 1.15
                    }),
                    scoreLines(scoresOf(entry), tableWidth, { size: 4.2 * k, bar: 2.6 * k, edge: 0.45, gap: 1.4 * k })
                ],
                1.4 * k
            );

        const levels = shows(entry, 'profile') ? profileLevels(entry) : [];
        const levelColumn = (list) =>
            stack(
                list.map((level) => levelLine(level, (width - 6) / 2, 4.2 * k)),
                1.2 * k
            );

        const footText = [nick && `@${nick}`, shows(entry, 'date') && dateText(entry)].filter(Boolean);
        const sign = brand(5);
        const foot = beside(
            [stack(footText.map((line) => text(line, { size: 4.2, width: width - sign.width - 2, max: 1 }))), 0],
            [sign, width - sign.width]
        );

        const top = isFew
            ? stack([
                  middleGlass(tools, entry, (hasLines ? 22 : 37) * k, width),
                  space(5 * k),
                  titleOf(tools, entry, {
                      size: nameSize(entry, hasLines ? 11 : 13, 10.5) * k,
                      width,
                      align: 'center'
                  }),
                  space(0.8),
                  ...facts.map((fact) => center(fact, { size: 5 * k }))
              ])
            : header(tools, entry, {
                  glassWidth: 21 * k,
                  width,
                  size: nameSize(entry, 10, 8) * k,
                  label: 4.4 * k,
                  facts,
                  factSize: 4.4 * k
              });
        const blocks = [
            top,
            ...(tables.length === 2
                ? [columns(table(tables[0]), table(tables[1]), tableWidth + 6)]
                : tables.map(table)),
            ...(levels.length
                ? [
                      columns(
                          levelColumn(levels.filter((level, i) => i % 2 === 0)),
                          levelColumn(levels.filter((level, i) => i % 2)),
                          (width + 6) / 2
                      )
                  ]
                : []),
            ...(shows(entry, 'aromas')
                ? [center(aromaText(entry), { size: (isFew ? 5 : 4.4) * k, weight: 700, line: 1.3 })]
                : []),
            ...(shows(entry, 'notes')
                ? [
                      center(`„${String(entry.item.notes).trim()}”`, {
                          size: (isFew ? 5.8 : 4.9) * k,
                          weight: 700,
                          family: TITLE,
                          max: isFew ? 5 : 3
                      })
                  ]
                : []),
            {
                height: foot.height + 2.9,
                paint(x, y) {
                    tools.box(x, y, width, 0.5, 0);
                    tools.fillLine();
                    foot.paint(x, y + 2.9);
                }
            }
        ];
        return { blocks, isEven: isFew };
    }

    const CARDS = [
        { name: 'Minden adat', isAll: true, build: buildAll },
        {
            name: 'Pohár',
            build: (tools, entry, { nick, width, k }) => ({
                blocks: [
                    titleOf(tools, entry, { size: nameSize(entry, 14, 11) * k, width, align: 'center' }),
                    middleGlass(tools, entry, (nick ? 39 : 44) * k, width),
                    ...(aromaText(entry)
                        ? [
                              tools.text(aromaText(entry), {
                                  size: 5.4,
                                  width,
                                  line: 1.3,
                                  align: 'center',
                                  isEven: true,
                                  max: 2
                              })
                          ]
                        : []),
                    ending(tools, nick, width)
                ]
            })
        },
        {
            name: 'Részletes',
            build: (tools, entry, { nick, width, k }) => ({
                blocks: [
                    header(tools, entry, { glassWidth: 25 * k, width, size: nameSize(entry, 11.5, 9.4) * k }),
                    tools.scoreLines(baseScores(entry), width, { size: 5 * k, bar: 4 * k, edge: 0.6, gap: 2.2 * k }),
                    ending(tools, nick, width)
                ]
            })
        },
        {
            name: 'Nagy szám',
            isDark: true,
            build: (tools, entry, { nick, width, k, foam }) => ({
                blocks: [
                    titleOf(tools, entry, { size: nameSize(entry, 14, 11) * k, width, align: 'center' }),
                    stack([
                        tools.giant(formatScore(totalOf(entry)), { size: 54 * k, width, color: foam }),
                        tools.text('pont a 10-ből', { size: 5.4, width, line: 1.3, align: 'center' })
                    ]),
                    ending(tools, nick, width)
                ]
            })
        }
    ];

    // ============================================================
    // KÉP
    // ============================================================

    const WIDTH = 100;
    const HEIGHT = (WIDTH * 16) / 9;
    const FULL_WIDTH = 1080; // 1080 × 1920: ezt kérik a történetek

    function loadImage(svg) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error('A pohár rajza nem töltött be.'));
            // Nagyobb alapméret, hogy a kicsinyítés-nagyítás minden böngészőben éles maradjon
            const drawing = svg
                .trim()
                .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
                .replace('width="88" height="138"', 'width="880" height="1380"');
            image.src = `data:image/svg+xml,${encodeURIComponent(drawing)}`;
        });
    }

    // A kép elemei előre: poharak és betűtípusok. Utána a paint() már várakozás nélkül rajzol.
    async function prepare(entry) {
        const sample = `${entry.name}${typeName(entry)}ŐőŰű0`;
        const [glassImage, logoImage] = await Promise.all([
            loadImage(glass(totalOf(entry), lookOf(entry), { flat: true })),
            loadImage(glass(7, 'Lager', { flat: true })),
            ...[`800 20px ${TITLE}`, `900 20px ${TITLE}`, `600 20px ${TEXT}`, `700 20px ${TEXT}`].map((font) =>
                document.fonts.load(font, sample)
            )
        ]);
        return { glassImage, logoImage };
    }

    // nick: a képre kerülő felhasználónév, üresen nincs rajta
    function paint(canvas, card, entry, images, nick = '') {
        const look = lookOf(entry);
        const { color, beer, foam } = LOOKS[look];
        const tint = SorUi.tintOf(look);
        const deep = mix(toRgb(color), hexToRgb(DARK), 0.45);
        const ink = card.isDark ? LIGHT : inkOn(tint);
        const foamColor = foam || (beer || !card.isDark ? '#fff8e6' : css(toRgb(tint)));
        const ctx = canvas.getContext('2d');
        const unit = canvas.width / WIDTH;
        const level = HEIGHT * (card.isAll ? 0.09 : 0.168);

        ctx.fillStyle = '#3a1609';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = card.isDark ? css(deep) : css(toRgb(tint));
        ctx.fillRect(0, level * unit, canvas.width, canvas.height);
        const drawFoam = (top, fill) => {
            ctx.beginPath();
            ctx.moveTo(0, top * unit);
            ctx.lineTo(0, (top + 4) * unit);
            FOAM_LOBES.reduce((x, [width, depth]) => {
                const bottom = (top + 4 + depth) * unit;
                const end = (x + width) * unit;
                ctx.bezierCurveTo(x * unit, bottom, end, bottom, end, (top + 4) * unit);
                return x + width;
            }, 0);
            ctx.lineTo(canvas.width, top * unit);
            ctx.fillStyle = fill;
            ctx.fill();
        };
        drawFoam(level - 2.6, 'rgba(0, 0, 0, 0.13)');
        drawFoam(level - 5, foamColor);

        const tools = createTools(ctx, unit, { ink, deep, form: LOOKS[look].form, ...images });
        tools.fillLine = () => {
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = ink;
            ctx.fill();
            ctx.globalAlpha = 1;
        };
        const side = card.isAll ? 7 : 12;
        const width = WIDTH - 2 * side;
        const top = level + (card.isAll ? 12 : 13);
        const room = HEIGHT - top - (card.isAll ? 5 : 6);

        // Ha a sok adat nem fér ki, addig kicsinyítünk, amíg igen
        let k = 1;
        const build = () => card.build(tools, entry, { nick, width, k, foam: foamColor });
        let { blocks, isEven } = build();
        while (k > 0.5 && heightOf(blocks, 2.4) > room) {
            k *= 0.95;
            ({ blocks, isEven } = build());
        }
        const gap = (room - heightOf(blocks)) / (blocks.length + (isEven ? 1 : -1));
        stack(blocks, gap).paint(side, top + (isEven ? gap : 0));
    }

    // Kész képfájl a megosztáshoz és a mentéshez
    function toFile(card, entry, images, nick) {
        const canvas = document.createElement('canvas');
        canvas.width = FULL_WIDTH;
        canvas.height = (FULL_WIDTH * 16) / 9;
        paint(canvas, card, entry, images, nick);
        const slug =
            SorUi.plainText(entry.name)
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'teszt';
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                canvas.width = 0; // a nagy vászon memóriája azonnal felszabadul
                if (blob) resolve(new File([blob], `italapp-${slug}.png`, { type: 'image/png' }));
                else reject(new Error('Nem sikerült elkészíteni a képet.'));
            }, 'image/png');
        });
    }

    return {
        CARDS,
        NUMBER_TOP,
        prepare,
        paint,
        toFile,
        lookOf,
        typeName,
        totalOf,
        partsOf,
        shows,
        baseScores,
        aspectScores,
        profileLevels,
        abvText,
        placeText,
        dateText,
        isDeep,
        inkOn
    };
})();
