/* ============================================================
   ITALAPP – visszaszámláló a megjelenésig
   A képernyő egy pohár: másodpercenként esik bele valami, és ahogy telik az idő, egyre telik.
   Negyedpercenként (és koppintásra) másik ital kerül bele, felváltva sör és ital.
   Az utolsó tíz másodperc teljes képernyős, nullánál minden habba borul, és előbukkan mögüle az oldal.

   A megjelenés ideje az index.html első sorában van (data-opens). Utána a visszaszámláló magától kikerül
   az oldalból.
   Tesztelni előbb is be lehet jutni: a logóra ötször gyorsan koppintva az admin PIN eltünteti ezen az eszközön.
   ============================================================ */

window.SorLaunch = (() => {
    'use strict';

    const HOUR = 3_600_000;
    const POUR_HOURS = 10; // ennyi idő alatt telik meg a pohár
    const HOLD = 2600; // eddig látszik a név a habon (ms)
    const PARTY = 9000; // a tűzijáték hossza (ms)
    const CHANGE = 15; // ennyi másodpercenként jön a következő ital
    const FOAM = '#f3dcb2';
    const LIGHT = '#fff3d8';
    const DARK = '#2b1107';

    /* night: a háttér · liquid: az ital fentről lefelé · inside: a szám színe az italban
       foam: habszín (csak sörnél) · falls: mi esik bele: csepp vagy gyümölcs és jég [név, változat] a SorUi rajzaiból */
    const DRINKS = [
        {
            name: 'Lager',
            night: ['#5b2711', '#2c1208'],
            liquid: ['#ffcf3f', '#ffb114', '#d9730b', '#a84a08'],
            inside: DARK,
            foam: FOAM
        },
        {
            name: 'Spritz',
            night: ['#7d1f36', '#3a0b1c'],
            liquid: ['#ffb05c', '#ff8240', '#ee4f2e', '#a82a22'],
            inside: '#3a0b1c',
            falls: [
                ['citrus', 3],
                ['ice', 0],
                ['citrus', 3]
            ]
        },
        {
            name: 'Stout',
            night: ['#8a5a35', '#3c2110'],
            liquid: ['#5f2d15', '#40190b', '#2a0f06', '#1b0803'],
            inside: '#ffe6bf',
            foam: '#dcb685'
        },
        {
            name: 'Gin tonik',
            night: ['#15565c', '#062a30'],
            liquid: ['#d4f5e6', '#9fe0cd', '#4faea5', '#146068'],
            inside: '#062a30',
            falls: [
                ['citrus', 4],
                ['ice', 0],
                ['ice', 0],
                ['citrus', 2]
            ]
        },
        {
            name: 'Búzasör',
            night: ['#6b3d12', '#331a07'],
            liquid: ['#ffe58a', '#fbd04c', '#e8a225', '#b0660f'],
            inside: '#331a07',
            foam: '#fff6df'
        },
        {
            name: 'Vörösbor',
            night: ['#4b2a4f', '#200f27'],
            liquid: ['#c22a58', '#951a40', '#6c0f2d', '#42061a'],
            inside: '#ffdfe2',
            falls: [
                ['grape', 1],
                ['grape', 0],
                ['grape', 1]
            ]
        },
        {
            name: 'Meggysör',
            night: ['#6b1630', '#2e0713'],
            liquid: ['#ff6b66', '#e8364c', '#b51a38', '#740c26'],
            inside: '#2e0713',
            foam: '#ffd9d2'
        },
        {
            name: 'Whisky',
            night: ['#4a2c1c', '#1f0f08'],
            liquid: ['#f2a13f', '#d1741d', '#a04d10', '#66290a'],
            inside: '#1f0f08',
            falls: [
                ['ice', 0],
                ['ice', 0],
                ['ice', 0]
            ]
        }
    ].map((drink) => ({ ...drink, floats: [] }));
    const SPARKS = ['#ffbf1f', '#ff8c73', '#fff3d8', '#ffd76a', '#ff5f4a', '#f3dcb2'];
    const FACE = 'Gabarito, "Trebuchet MS", sans-serif';

    const root = document.documentElement;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const random = (from, to) => from + Math.random() * (to - from);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const mix = (a, b, t) => a + (b - a) * t;
    const easeOut = (t) => 1 - (1 - t) ** 3;
    const easeIn = (t) => t ** 3;
    const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
    const spring = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; // kicsit túllendül
    const twoDigits = (number) => String(number).padStart(2, '0');

    // Az elállított órájú telefonokon is egyszerre nyissunk: a szerver ideje számít
    async function readClockError() {
        try {
            const sentAt = Date.now();
            const response = await fetch('/api/sheet', { method: 'HEAD', cache: 'no-store' });
            const serverTime = Date.parse(response.headers.get('Date')) + 500; // a fejléc egész másodperc
            const error = serverTime - (sentAt + Date.now()) / 2;
            return Math.abs(error) > 1500 ? error : 0;
        } catch {
            return 0;
        }
    }

    function start(opensAt) {
        const stage = document.getElementById('launch');
        const canvas = stage.querySelector('canvas');
        const timer = stage.querySelector('[role="timer"]');
        const head = stage.querySelector('.launch-head');
        const drinkName = stage.querySelector('.launch-note b');
        const ctx = canvas.getContext('2d');
        const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;

        let clockError = 0;
        let W = 0;
        let H = 0;
        let layout = null;
        let phase = 'count'; // count → final → flood → name → drain → party
        let phaseStart = 0;
        let lastFrame = 0;
        let lastSecond = null;
        let lastTick = 0; // mikor váltott utoljára a kijelzett szám
        let fill = null; // a pohár töltöttsége, 0–1
        let shake = 0;
        let drink = null;
        let sweep = null; // { from, start, duration }: az új ital balról jobbra söpri le a régit
        let taps = 0; // hányszor kértek koppintással másikat
        let frame = 0;

        readClockError().then((error) => (clockError = error));
        const msLeft = () => opensAt - Date.now() - clockError;

        // ---------- Méretek ----------

        const font = (size) => `900 ${size}px ${FACE}`;

        function resize() {
            const ratio = Math.min(devicePixelRatio || 1, 2);
            W = stage.clientWidth;
            H = stage.clientHeight;
            canvas.width = Math.round(W * ratio);
            canvas.height = Math.round(H * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

            // Egy számjegy szélessége és magassága a betűmérethez képest
            ctx.font = font(100);
            const digitWidth = Math.max(...[...'0123456789'].map((digit) => ctx.measureText(digit).width)) / 100;
            const digitHeight = ctx.measureText('0').actualBoundingBoxAscent / 100;
            const top = head.offsetTop + head.offsetHeight + 14;
            const bottom = H - 78;
            const isTall = W < (bottom - top) * 1.15;
            const size = isTall
                ? Math.min((bottom - top) / (digitHeight * 3 + 0.3), (W - 84) / (digitWidth * 2))
                : Math.min((W * 0.9) / (digitWidth * 6 + 0.7), (bottom - top - 40) / digitHeight);
            layout = { digitWidth, digitHeight, isTall, size, top, bottom };

            const count = Math.round(clamp(W / 9, 42, 150));
            if (wave.length !== count) wave = Array.from({ length: count }, () => ({ y: 0, speed: 0 }));
        }

        // ---------- A sör felszíne ----------

        let wave = [];
        const drops = [];
        const splashes = [];
        const bubbles = Array.from({ length: 46 }, () => newBubble(Math.random()));
        // A hab buborékai: hely a szélességen, méret, magasság
        const lumps = Array.from({ length: 34 }, (_, i) => ({
            x: (i + random(0.1, 0.9)) / 34,
            size: random(0.55, 1.25),
            lift: random(-0.25, 0.45)
        }));

        function newBubble(height = 0) {
            return { x: Math.random(), height, size: random(1.5, 6.5), speed: random(0.05, 0.16), phase: random(0, 7) };
        }

        function push(x, power, width = 3) {
            const center = Math.round((x / W) * (wave.length - 1));
            for (let i = -width; i <= width; i++) {
                const column = wave[center + i];
                if (column) column.speed += power * (1 - Math.abs(i) / (width + 1));
            }
        }

        function moveWave() {
            for (let round = 0; round < 2; round++) {
                for (let i = 0; i < wave.length; i++) {
                    const { y } = wave[i];
                    const left = wave[i - 1]?.y ?? y;
                    const right = wave[i + 1]?.y ?? y;
                    wave[i].speed = (wave[i].speed + (left + right - 2 * y) * 0.24 - y * 0.006) * 0.986;
                }
                for (const column of wave) column.y += column.speed;
            }
        }

        const surface = (now) => {
            const level = H * (1 - fill);
            return (x) => {
                const at = clamp((x / W) * (wave.length - 1), 0, wave.length - 1);
                const i = Math.floor(at);
                const y = mix(wave[i].y, (wave[i + 1] ?? wave[i]).y, at - i);
                const swell = isCalm ? 0 : Math.sin(x / 95 + now / 900) * 4 + Math.sin(x / 41 - now / 640) * 2;
                return level + y + swell;
            };
        };

        // A felszín alatti rész körvonala
        function tracePool(surfaceAt, offset = 0) {
            ctx.beginPath();
            ctx.moveTo(-20, H + 60);
            for (let x = -20; x <= W + 20; x += 8) ctx.lineTo(x, surfaceAt(x) + offset);
            ctx.lineTo(W + 20, H + 60);
            ctx.closePath();
        }

        function traceFoam(surfaceAt, thickness) {
            ctx.beginPath();
            for (let x = -20; x <= W + 20; x += 8) ctx.lineTo(x, surfaceAt(x) - thickness * 0.35);
            for (let x = W + 20; x >= -20; x -= 8) {
                ctx.lineTo(x, surfaceAt(x) + thickness * (0.5 + 0.22 * Math.sin(x / 34)));
            }
            ctx.closePath();
            for (const { x, size, lift } of lumps) {
                const radius = thickness * 0.62 * size;
                ctx.moveTo(x * W + radius, 0);
                ctx.arc(x * W, surfaceAt(x * W) - thickness * lift, radius, 0, 7);
            }
        }

        // ---------- Italok ----------

        const isMobile = () => Math.min(W, H) < 600;
        const newFloat = ([fruit, variant], x) => ({
            fruit,
            variant,
            x,
            size: random(0.8, 1.2) * (isMobile() ? 25 : 38) * (fruit === 'grape' ? 0.8 : 1),
            tilt: random(-0.6, 0.6),
            drift: random(-0.005, 0.005),
            sunk: 0 // 1-nél már elmerült
        });

        function setDrink(next, now, duration = 1100) {
            if (next === drink) return;
            if (drink && !isCalm) sweep = { from: drink, start: now, duration };
            drink = next;
            drink.floats = (drink.falls || []).map((item, i, all) =>
                newFloat(item, (i + random(0.3, 0.7)) / all.length)
            );
            drinkName.textContent = drink.name;
            stage.classList.toggle('dr', !drink.foam); // italnál a felső hab is hullámra vált
        }

        function drawFruit({ fruit, variant, size }, x, y, turn) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(turn);
            SorUi.FRUITS[fruit](ctx, size, variant);
            ctx.restore();
        }

        // A felszínen ringó gyümölcs és jég
        function drawFloats(now, floats, surfaceAt) {
            for (const float of floats) {
                const x = float.x * W;
                const y = surfaceAt(x) + float.size * 0.25 + float.sunk * H * 0.3;
                const slope = (surfaceAt(x + 12) - surfaceAt(x - 12)) / 24;
                ctx.globalAlpha = 1 - float.sunk;
                drawFruit(float, x, y, float.tilt + slope + (isCalm ? 0 : Math.sin(now / 800 + x) * 0.09));
            }
            ctx.globalAlpha = 1;
        }

        // ---------- Számok ----------

        const slots = Array.from({ length: 6 }, () => ({ now: '', before: '', changedAt: 0 }));

        function setDigits(ms, now) {
            const seconds = Math.ceil(ms / 1000);
            const text = [seconds / 3600, (seconds / 60) % 60, seconds % 60]
                .map((n) => twoDigits(Math.floor(n)))
                .join('');
            slots.forEach((slot, i) => {
                if (slot.now === text[i]) return;
                Object.assign(slot, { before: slot.now, now: text[i], changedAt: slot.now ? now : 0 });
            });
        }

        // Hol van az i-edik számjegy közepe
        function placeOf(i) {
            const { digitWidth, digitHeight, isTall, size, top, bottom } = layout;
            const width = digitWidth * size;
            const group = Math.floor(i / 2);
            const side = (i % 2) - 0.5;
            if (isTall) {
                const step = (bottom - top - digitHeight * size) / 2;
                return { x: W / 2 + side * width, y: top + (digitHeight * size) / 2 + group * step };
            }
            const groupWidth = width * 2 + size * 0.35;
            return { x: W / 2 + (group - 1) * groupWidth + side * width, y: (top + bottom - 34) / 2 };
        }

        function drawClock(now, color) {
            const { digitWidth, digitHeight, isTall, size } = layout;
            const half = (digitHeight * size) / 2;
            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.font = font(size);
            slots.forEach((slot, i) => {
                const { x, y } = placeOf(i);
                const progress = isCalm ? 1 : clamp((now - slot.changedAt) / 420, 0, 1);
                if (progress === 1) return ctx.fillText(slot.now, x, y + half);
                // Az új szám felülről zuhan a régi helyére
                const move = (half * 2 + size * 0.1) * spring(progress);
                ctx.save();
                ctx.beginPath();
                ctx.rect(x - digitWidth * size, y - half - size * 0.04, digitWidth * size * 2, half * 2 + size * 0.08);
                ctx.clip();
                ctx.fillText(slot.before, x, y + half + move);
                ctx.fillText(slot.now, x, y + half + move - (half * 2 + size * 0.1));
                ctx.restore();
            });

            const labels = ['óra', 'perc', 'másodperc'];
            ctx.font = `600 ${isTall ? 15 : 18}px Figtree, system-ui, sans-serif`;
            labels.forEach((label, group) => {
                const { x, y } = placeOf(group * 2);
                const middle = x + (digitWidth * size) / 2;
                if (!isTall) return ctx.fillText(label, middle, y + half + 34);
                ctx.save();
                ctx.translate(middle - digitWidth * size - 12, y);
                ctx.rotate(-Math.PI / 2);
                ctx.fillText(label, 0, 0);
                ctx.restore();
            });
            if (isTall) return;
            for (const group of [1, 2]) {
                const { x, y } = placeOf(group * 2);
                const left = x - (digitWidth * size) / 2 - size * 0.175;
                for (const side of [-1, 1]) {
                    ctx.beginPath();
                    ctx.arc(left, y + side * half * 0.42, size * 0.062, 0, 7);
                    ctx.fill();
                }
            }
        }

        function drawFinal(now, color) {
            const text = String(lastSecond);
            const age = clamp((now - lastTick) / 1000, 0, 1);
            const size = Math.min((W * 0.98) / (layout.digitWidth * text.length), (H * 0.74) / layout.digitHeight);
            const scale = isCalm ? 1 : mix(1.5, 1, easeOut(clamp(age * 3.2, 0, 1))) - age * 0.05;
            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.scale(scale, scale);
            ctx.globalAlpha = clamp(age * 9 + 0.15, 0, 1);
            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'alphabetic';
            ctx.font = font(size);
            ctx.fillText(text, 0, (layout.digitHeight * size) / 2);
            ctx.restore();
        }

        // ---------- Rajzolás ----------

        function drawBackground({ night }) {
            const gradient = ctx.createRadialGradient(W / 2, H * 0.36, 0, W / 2, H * 0.42, Math.hypot(W, H) * 0.62);
            gradient.addColorStop(0, night[0]);
            gradient.addColorStop(1, night[1]);
            ctx.fillStyle = gradient;
            ctx.fillRect(-20, -20, W + 40, H + 40);
        }

        function drawPool(now, surfaceAt, drawNumbers, { liquid, inside, foam, floats }) {
            const level = H * (1 - fill);
            const gradient = ctx.createLinearGradient(0, level, 0, H);
            liquid.forEach((color, i) => gradient.addColorStop(i / (liquid.length - 1), color));
            tracePool(surfaceAt);
            ctx.fillStyle = gradient;
            ctx.fill();

            // Az italban más színű a szám, és kicsit elcsúszik, mint a pohárba tett szívószál
            ctx.save();
            ctx.clip();
            ctx.translate(isCalm ? 0 : 5 + Math.sin(now / 1100) * 3, 0);
            drawNumbers(now, inside);
            ctx.restore();

            for (const { x, height, size, phase: turn } of bubbles) {
                const px = x * W + Math.sin(now / 700 + turn) * 7;
                const py = H - height * H;
                if (py < surfaceAt(px) + size + 6) continue;
                ctx.beginPath();
                ctx.arc(px, py, size, 0, 7);
                ctx.fillStyle = '#fff6dd66';
                ctx.fill();
                ctx.beginPath();
                ctx.arc(px - size * 0.3, py - size * 0.3, size * 0.32, 0, 7);
                ctx.fillStyle = '#ffffffd0';
                ctx.fill();
            }

            if (!foam) {
                // Italnál hab helyett fényes felszín, rajta a gyümölcsök
                ctx.beginPath();
                for (let x = -20; x <= W + 20; x += 8) ctx.lineTo(x, surfaceAt(x) + 2);
                ctx.lineWidth = 5;
                ctx.strokeStyle = '#ffffff8c';
                ctx.stroke();
                return drawFloats(now, floats, surfaceAt);
            }
            const thickness = clamp(H * 0.026, 16, 26) + (phase === 'final' ? (10 - lastSecond) * 3.5 : 0);
            traceFoam(surfaceAt, thickness);
            ctx.fillStyle = foam;
            ctx.fill();
            ctx.fillStyle = '#ffffff8c';
            ctx.beginPath();
            for (const { x, size, lift } of lumps) {
                const radius = thickness * 0.24 * size;
                const [px, py] = [x * W - radius * 0.7, surfaceAt(x * W) - thickness * (lift + 0.2)];
                ctx.moveTo(px + radius, py);
                ctx.arc(px, py, radius, 0, 7);
            }
            ctx.fill();
        }

        function drawDrop({ x, y, size, speed, fruit, variant, turn }, { liquid }) {
            if (fruit) return drawFruit({ fruit, variant, size }, x, y, turn + y / 160);
            const tail = clamp(speed * 1.7, size * 1.6, size * 4.5);
            ctx.beginPath();
            ctx.arc(x, y, size, 0, Math.PI);
            ctx.quadraticCurveTo(x - size * 0.9, y - size * 0.8, x, y - tail);
            ctx.quadraticCurveTo(x + size * 0.9, y - size * 0.8, x + size, y);
            ctx.fillStyle = liquid[1];
            ctx.fill();
            ctx.beginPath();
            ctx.arc(x - size * 0.32, y - size * 0.05, size * 0.26, 0, 7);
            ctx.fillStyle = LIGHT;
            ctx.fill();
        }

        // Két fénycsík: a képernyő széle a pohár fala
        function drawGlass() {
            ctx.fillStyle = '#fff3d814';
            for (const [x, width, from, to] of [
                [0.035, 0.022, 0.2, 0.93],
                [0.075, 0.008, 0.26, 0.72],
                [0.955, 0.01, 0.24, 0.9]
            ]) {
                if (layout.isTall && x < 0.5) continue; // telefonon ott vannak a feliratok
                ctx.beginPath();
                ctx.roundRect(x * W, from * H, Math.max(3, width * Math.min(W, 900)), (to - from) * H, 20);
                ctx.fill();
            }
        }

        // ---------- A visszaszámlálás egy képkockája ----------

        function step(now, seconds) {
            const ms = msLeft();
            const second = Math.ceil(ms / 1000);
            const isFinal = second <= 10;
            if (isFinal && phase === 'count') {
                phase = 'final';
                stage.classList.add('is-final');
                pinForm.hidden = true;
            }

            const goal = isFinal
                ? mix(0.7, 0.93, (10 - second) / 9)
                : mix(0.13, 0.68, clamp(1 - ms / HOUR / POUR_HOURS, 0, 1));
            fill =
                fill === null ? goal * 0.55 : fill + (goal - fill) * (1 - Math.exp(-seconds * (isFinal ? 3.4 : 1.1)));

            if (second !== lastSecond) {
                lastSecond = second;
                lastTick = now;
                setDigits(ms, now);
                const order = isFinal ? second - 1 : Math.floor(second / CHANGE) + taps;
                setDrink(DRINKS[order % DRINKS.length], now, isFinal ? 420 : 1100);
                timer.textContent = `Még ${twoDigits(Math.floor(second / 3600))}:${twoDigits(Math.floor(second / 60) % 60)}:${twoDigits(second % 60)}`;
                if (isFinal && !isCalm) {
                    shake = 5 + (10 - second) * 1.6;
                    for (let i = 0; i < 3; i++) push(random(0, W), random(5, 9), 7);
                    for (let i = 0; i < 9; i++)
                        bubbles.push({ ...newBubble(), speed: random(0.35, 0.7), isExtra: true });
                } else if (!isCalm) {
                    // A következő másodpercváltásra ér le
                    const lands = now + (((ms % 1000) + 1000) % 1000 || 1000);
                    const x = random(0.12, 0.88);
                    const drop = drink.falls ? newFloat(pick(drink.falls), x) : { size: random(8, 12) };
                    drops.push({ ...drop, x: x * W, y: -60, speed: 0, lands, turn: random(0, 7), drink });
                }
            }
            if (isCalm) return;

            moveWave();
            const surfaceAt = surface(now);
            for (let i = drops.length - 1; i >= 0; i--) {
                const drop = drops[i];
                const target = surfaceAt(drop.x);
                const time = clamp(1 - (drop.lands - now) / 620, 0, 1);
                const y = mix(-60, target, time * time);
                drop.speed = y - drop.y;
                drop.y = y;
                if (time < 1) continue;
                drops.splice(i, 1);
                push(drop.x, Math.min(drop.size * 0.85, 13), drop.fruit ? 3 : 2);
                if (drop.fruit) drop.drink.floats.push({ ...drop, x: drop.x / W, tilt: random(-0.6, 0.6) });
                const color = drop.drink.foam || drop.drink.liquid[0];
                for (let k = 0; k < (drop.fruit ? 16 : 9); k++) {
                    splashes.push({
                        color,
                        x: drop.x,
                        y: target - 6,
                        dx: random(-120, 120),
                        dy: random(-330, -120),
                        size: random(1.5, 4.2)
                    });
                }
            }
            for (let i = splashes.length - 1; i >= 0; i--) {
                const drop = splashes[i];
                drop.dy += 900 * seconds;
                drop.x += drop.dx * seconds;
                drop.y += drop.dy * seconds;
                if (drop.dy > 0 && drop.y > surfaceAt(drop.x)) splashes.splice(i, 1);
            }
            for (let i = bubbles.length - 1; i >= 0; i--) {
                const bubble = bubbles[i];
                bubble.height += bubble.speed * seconds;
                if (bubble.height < fill) continue;
                if (bubble.isExtra) bubbles.splice(i, 1);
                else Object.assign(bubble, newBubble());
            }
            // Hatnál több gyümölcs nem fér el: a legrégebbi lassan elmerül
            drink.floats.forEach((float, i, all) => {
                float.x = clamp(float.x + float.drift * seconds, 0.04, 0.96);
                if (i < all.length - 6) float.sunk += seconds * 0.7;
            });
            drink.floats = drink.floats.filter(({ sunk }) => sunk < 1);
            shake *= Math.exp(-seconds * 7);
        }

        function drawScene(now, shown, surfaceAt) {
            const drawNumbers = phase === 'count' ? drawClock : drawFinal;
            drawBackground(shown);
            drawNumbers(now, '#ffefd2');
            drops.filter((drop) => drop.drink === shown).forEach((drop) => drawDrop(drop, shown));
            drawPool(now, surfaceAt, drawNumbers, shown);
        }

        function drawCount(now) {
            const surfaceAt = surface(now);
            const progress = sweep ? clamp((now - sweep.start) / sweep.duration, 0, 1) : 1;
            if (progress === 1) sweep = null;
            ctx.save();
            if (shake > 0.3) ctx.translate(random(-shake, shake), random(-shake, shake));
            drawScene(now, sweep ? sweep.from : drink, surfaceAt);
            if (sweep) {
                // Az új ital hullámzó éle
                const edge = mix(-70, W + 70, easeInOut(progress));
                const edgeAt = (y) => edge + Math.sin(y / 74 + now / 130) * 22 + Math.sin(y / 31) * 8;
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(-40, -40);
                for (let y = -40; y <= H + 40; y += 12) ctx.lineTo(edgeAt(y), y);
                ctx.lineTo(-40, H + 40);
                ctx.clip();
                drawScene(now, drink, surfaceAt);
                ctx.restore();
                ctx.beginPath();
                for (let y = -40; y <= H + 40; y += 12) ctx.lineTo(edgeAt(y), y);
                ctx.lineWidth = 14;
                ctx.strokeStyle = drink.foam || drink.liquid[0];
                ctx.stroke();
            }
            for (const { x, y, size, color } of splashes) {
                ctx.beginPath();
                ctx.arc(x, y, size, 0, 7);
                ctx.fillStyle = color;
                ctx.fill();
            }
            drawGlass();
            ctx.restore();
        }

        // ---------- Nyitás: hab, név, tűzijáték ----------

        // Az egész képernyős hab: a teteje „edge” magasságban van, rajta az app neve
        function drawFoamWall(now, edge, shift) {
            const top = (x) => edge + Math.sin(x / 70 + now / 420) * 9;
            ctx.save();
            tracePool(top);
            for (const { x, size } of lumps) {
                const radius = clamp(W * 0.05, 26, 60) * size;
                ctx.moveTo(x * W + radius, 0);
                ctx.arc(x * W, top(x * W) + radius * 0.35, radius, 0, 7);
            }
            ctx.fillStyle = FOAM;
            ctx.fill();
            ctx.clip();
            ctx.lineWidth = 2;
            lumps.forEach(({ x, size, lift }, i) => {
                const grow = ((now / 2600 + x * 7) % 1) * size;
                ctx.beginPath();
                ctx.arc(x * W, ((i * 0.618) % 1) * H + shift + lift * 40, 8 + grow * 34, 0, 7);
                ctx.globalAlpha = clamp(1.1 - grow, 0, 1) * 0.55;
                ctx.fillStyle = LIGHT;
                ctx.fill();
            });
            ctx.globalAlpha = 1;
            wallFruits.forEach(({ item, x, y, turn }, i) => {
                const size = clamp(Math.min(W, H) * 0.075, 26, 58);
                const sway = isCalm ? 0 : Math.sin(now / 700 + i * 2) * 10;
                drawFruit({ fruit: item[0], variant: item[1], size }, x * W, y * H + shift + sway, turn + sway / 60);
            });
            const age = clamp((now - phaseStart - (phase === 'flood' ? 480 : -420)) / 520, 0, 1);
            if (age > 0) {
                const scale = isCalm ? 1 : mix(0.4, 1, spring(age));
                ctx.globalAlpha = clamp(age * 3, 0, 1);
                ctx.translate(W / 2, H * 0.47 + shift);
                ctx.scale(scale, scale);
                ctx.fillStyle = DARK;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'alphabetic';
                ctx.font = font(100);
                const size = Math.min((W * 0.88) / (ctx.measureText('Italapp').width / 100), H * 0.4);
                ctx.font = font(size);
                ctx.fillText('Italapp', 0, size * 0.24);
                ctx.font = `600 ${clamp(size * 0.17, 20, 44)}px Figtree, system-ui, sans-serif`;
                ctx.fillText('Megnyitottunk!', 0, size * 0.24 + clamp(size * 0.42, 52, 110));
            }
            ctx.restore();
        }

        // A habban úszó gyümölcsök a név körül
        const wallFruits = [
            [['citrus', 3], 0.14, 0.2],
            [['grape', 1], 0.82, 0.14],
            [['citrus', 4], 0.9, 0.76],
            [['citrus', 2], 0.2, 0.8],
            [['grape', 0], 0.56, 0.9],
            [['citrus', 3], 0.5, 0.1]
        ].map(([item, x, y]) => ({ item, x, y, turn: random(0, 7) }));

        const rockets = [];
        const sparks = [];
        let nextRocket = 0;

        function burst(x, y) {
            const colors = [pick(SPARKS), pick(SPARKS)];
            const power = random(0.75, 1.15) * clamp(Math.min(W, H) * 0.62, 240, 520);
            const count = Math.round(clamp(W / 9, 44, 80));
            for (let i = 0; i < count; i++) {
                const angle = (i / count) * Math.PI * 2;
                const speed = power * (i % 3 === 0 ? random(0.35, 0.6) : random(0.86, 1));
                const life = random(0.9, 1.7);
                sparks.push({
                    x,
                    y,
                    dx: Math.cos(angle) * speed,
                    dy: Math.sin(angle) * speed,
                    life,
                    age: 0,
                    size: random(1.8, 4),
                    color: colors[i % 2]
                });
            }
        }

        function drawParty(now, seconds) {
            // A nyomok lassan halványulnak, közben mögötte végig látszik az oldal
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = `rgb(0 0 0 / ${clamp(seconds * 9, 0, 1)})`;
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'source-over';
            const isOver = now - phaseStart > PARTY - 2200;
            if (now > nextRocket && !isOver) {
                rockets.push({
                    x: random(W * 0.12, W * 0.88),
                    y: H + 10,
                    goal: random(H * 0.12, H * 0.5),
                    color: pick(SPARKS)
                });
                nextRocket = now + random(170, 520);
            }
            for (let i = rockets.length - 1; i >= 0; i--) {
                const rocket = rockets[i];
                rocket.y -= Math.max(90, (rocket.y - rocket.goal) * 3.4) * seconds;
                ctx.beginPath();
                ctx.arc(rocket.x, rocket.y, 3, 0, 7);
                ctx.fillStyle = rocket.color;
                ctx.fill();
                if (rocket.y > rocket.goal + 12) continue;
                rockets.splice(i, 1);
                burst(rocket.x, rocket.y);
            }
            for (let i = sparks.length - 1; i >= 0; i--) {
                const spark = sparks[i];
                spark.age += seconds;
                if (spark.age > spark.life) {
                    sparks.splice(i, 1);
                    continue;
                }
                const slow = Math.exp(-seconds * 2.1);
                spark.dx *= slow;
                spark.dy = spark.dy * slow + 170 * seconds;
                spark.x += spark.dx * seconds;
                spark.y += spark.dy * seconds;
                ctx.globalAlpha = clamp((spark.life - spark.age) * 2, 0, 1);
                ctx.beginPath();
                ctx.arc(spark.x, spark.y, spark.size, 0, 7);
                ctx.fillStyle = spark.color;
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        }

        // ---------- Belépés tesztelni: öt koppintás a logóra, majd az admin PIN ----------

        const pinForm = stage.querySelector('.launch-pin');
        const pinInput = pinForm.querySelector('input');
        const [pinButton, cancelButton] = pinForm.querySelectorAll('button');
        let logoTaps = [];

        stage.querySelector('.logo').addEventListener('click', () => {
            logoTaps = [...logoTaps.filter((time) => Date.now() - time < 2500), Date.now()];
            if (logoTaps.length < 5) return;
            logoTaps = [];
            pinForm.hidden = false;
            pinInput.focus();
        });
        cancelButton.addEventListener('click', () => (pinForm.hidden = true));
        pinForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const message = pinForm.querySelector('p');
            message.textContent = '';
            pinButton.disabled = true;
            try {
                const response = await fetch('/api/sheet', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'GET_DATA', pin: pinInput.value })
                });
                if (!response.ok) {
                    const { error } = await response.json().catch(() => ({}));
                    throw new Error(error);
                }
                try {
                    localStorage.setItem('launchSkipped', 'true');
                } catch {
                    /* privát böngészésnél csak a frissítésig marad így */
                }
                SorUi.wipe(finish);
            } catch (error) {
                message.textContent = error.message || 'Nem sikerült ellenőrizni a PIN-t.';
                pinInput.select();
            } finally {
                pinButton.disabled = false;
            }
        });

        // Koppintásra másik ital, és odacsap egy hullám
        function onTap(e) {
            if (phase !== 'count' || e.target.closest('.logo, .launch-pin')) return;
            taps++;
            setDrink(DRINKS[(Math.floor(lastSecond / CHANGE) + taps) % DRINKS.length], performance.now());
            if (!isCalm) push(clamp(e.clientX, 0, W), 16, 5);
        }

        const setPhase = (name, now) => {
            phase = name;
            phaseStart = now;
        };

        function finish() {
            cancelAnimationFrame(frame);
            removeEventListener('resize', resize);
            document.removeEventListener('visibilitychange', onReturn);
            root.classList.remove('is-closed');
            stage.remove();
        }

        function draw(now) {
            frame = requestAnimationFrame(draw);
            const seconds = Math.min(0.05, (now - lastFrame) / 1000 || 0.016);
            lastFrame = now;
            const elapsed = now - phaseStart;

            if (phase === 'count' || phase === 'final') {
                if (msLeft() > 0) {
                    step(now, seconds);
                    return drawCount(now);
                }
                if (isCalm) return finish();
                stage.classList.add('is-open');
                timer.textContent = 'Megnyitottunk!';
                setPhase('flood', now);
            }
            if (phase === 'flood') {
                const progress = clamp((now - phaseStart) / 620, 0, 1);
                drawCount(now);
                drawFoamWall(now, mix(H * (1 - fill), -80, easeIn(progress)), 0);
                if (progress === 1) {
                    root.classList.remove('is-closed'); // a hab mögött már ott az oldal
                    setPhase('name', now);
                }
            } else if (phase === 'name') {
                drawFoamWall(now, -80, 0);
                if (elapsed > HOLD) setPhase('drain', now);
            } else if (phase === 'drain') {
                const progress = clamp(elapsed / 1250, 0, 1);
                const edge = mix(-80, H + 90, easeInOut(progress));
                ctx.clearRect(0, 0, W, H);
                drawFoamWall(now, edge, edge + 80);
                if (progress === 1) {
                    ctx.clearRect(0, 0, W, H);
                    setPhase('party', now);
                }
            } else if (phase === 'party') {
                drawParty(now, seconds);
                if (elapsed > PARTY) finish();
            }
        }

        // Aki a háttérben hagyta, és csak jóval a nyitás után néz vissza, annak rögtön az oldal jön
        function onReturn() {
            if (!document.hidden && msLeft() < -20_000 && ['count', 'final'].includes(phase)) finish();
        }

        stage.addEventListener('pointerdown', onTap);
        addEventListener('resize', resize);
        document.addEventListener('visibilitychange', onReturn);
        resize();
        document.fonts?.load(font(100), '0123456789').then(resize, () => {}); // a mérethez kell a betűtípus
        frame = requestAnimationFrame(draw);
        return finish;
    }

    if (root.classList.contains('is-closed')) start(Date.parse(root.dataset.opens));
    else document.getElementById('launch').remove();
    return { start };
})();
