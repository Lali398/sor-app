// api/sheet.js – az Italapp teljes szerveroldala (Vercel függvény, adatbázis: Google Táblázat)
//
// Felépítés:  1. beállítások   2. segédfüggvények   3. Google Táblázat réteg
//             4. azonosítás    5. műveletek (nyilvános / felhasználói / admin)   6. belépési pont
import crypto from 'node:crypto';
import { auth as googleAuth, sheets as createSheetsClient } from '@googleapis/sheets';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';

// ============================================================
// 1. BEÁLLÍTÁSOK
// ============================================================

const SHEET = {
    adminBeers: 'Sör táblázat',
    users: 'Felhasználók',
    beers: 'Vendég Sör Teszt',
    drinks: 'Vendég ital teszt',
    ideas: 'Vendég ötletek',
    recommendations: 'Vendég sör ajánló',
    tickets: 'Hibajelentések',
    reports: 'Jelentések',
    consumptions: 'Fogyasztás napló',
    winners: 'Nyertesek',
    beerpong: 'Sörpong',
    shares: 'Megosztások',
    friends: 'Barátok',
    notices: 'Értesítések'
};

// Oszlopok sorszáma munkalaponként (A = 0, B = 1, ...)
const USER = {
    name: 0,
    email: 1,
    password: 2,
    twoFactorSecret: 3,
    twoFactorEnabled: 4,
    achievements: 5,
    badge: 6,
    recoveryCode: 7,
    lastActiveWeek: 8,
    streak: 9,
    longestStreak: 10,
    googleId: 11,
    warnings: 12,
    banned: 13,
    settings: 14,
    username: 15,
    noticesSeen: 16 // eddig az időpontig látta az értesítéseit
};
const BEER = {
    date: 0,
    userName: 1,
    beerName: 2,
    location: 3,
    type: 4,
    look: 5,
    smell: 6,
    taste: 7,
    beerPercentage: 8,
    totalScore: 9,
    avg: 10,
    notes: 11,
    approved: 12,
    email: 13,
    id: 14,
    details: 15,
    history: 16
};
const DRINK = {
    date: 0,
    userName: 1,
    drinkName: 2,
    category: 3,
    type: 4,
    location: 5,
    drinkPercentage: 6,
    look: 7,
    smell: 8,
    taste: 9,
    totalScore: 10,
    avg: 11,
    notes: 12,
    email: 13,
    details: 14,
    history: 15,
    id: 16
};
const IDEA = { submitter: 0, text: 1, timestamp: 2, status: 3, date: 4, email: 5, votes: 6, voters: 7 };
const RECOMMENDATION = {
    date: 0,
    name: 1,
    email: 2,
    itemName: 3,
    itemType: 4,
    description: 5,
    anonymous: 6,
    category: 7,
    edited: 8,
    votes: 9,
    voters: 10
};
const TICKET = { date: 0, name: 1, email: 2, subject: 3, message: 4, status: 5 };
const REPORT = { date: 0, reporter: 1, type: 2, content: 3, reportedUser: 4, reason: 5, status: 6 };
const CONSUMPTION = { date: 0, email: 1, beerName: 2, beerId: 3, qty: 4, dlPerGlass: 5, totalDl: 6, abv: 7 };
const WINNER = { email: 2 };
const BEERPONG = { email: 0, type: 1, id: 2, date: 3, data: 4 };

// source: a megosztott sör vagy ital azonosítója · shown: mi látszik belőle · item: a teszt másolata
// removed: mikor törölte a gazdája (addig marad meg a sor, amíg visszavonhatja)
const SHARE = { id: 0, date: 1, email: 2, kind: 3, source: 4, shown: 5, removed: 6, item: 7, votes: 8, voters: 9 };
const FRIEND = { from: 0, to: 1, status: 2, date: 3, endedBy: 4 };
const NOTICE = { date: 0, email: 1, type: 2, actor: 3, data: 4 };

// Ezeket a munkalapokat a szerver magától létrehozza, a fejlécük csak az eligazodást segíti
const OWN_SHEETS = {
    [SHEET.shares]: [
        'Azonosító',
        'Megosztva',
        'E-mail',
        'Fajta',
        'Teszt azonosítója',
        'Mi látszik',
        'Törölve',
        'Teszt',
        'Koccintások',
        'Kik koccintottak'
    ],
    [SHEET.friends]: ['Ki jelölte', 'Kit', 'Állapot', 'Mikor', 'Ki szakította meg'],
    [SHEET.notices]: ['Mikor', 'Kinek', 'Típus', 'Ki miatt', 'Adatok']
};

// Az admin táblázatban két értékelő adatai vannak egymás mellett (A–J és M–V oszlop)
const ADMIN_BEER = {
    beerName: 0,
    location: 1,
    type: 2,
    look: 3,
    smell: 4,
    taste: 5,
    score: 6,
    avg: 7,
    percentage: 8,
    date: 9
};
const ADMIN_RATERS = { admin1: 0, admin2: 12 }; // értékelő → első oszlopa

const IDEA_WAITING = 'Megcsinálásra vár';
const IDEA_DONE = 'Megcsinálva';
const IDEA_HEADERS = ['Beküldő', 'Ki javasolta?'];
const TICKET_STATUSES = ['Új', 'Folyamatban', 'Megoldva'];
const REPORT_CLOSED = 'Lezárva'; // a lezárt jelentések státusza ezzel kezdődik
const BANNED_MESSAGE = 'A fiókod fel lett függesztve a szabályzat megsértése miatt. 🚫';
const WARNINGS_UNTIL_BAN = 2;
const WARNING_MONTHS = 6;

const TIME_ZONE = 'Europe/Budapest';
const SESSION_LENGTH = '1d';
const MINUTE = 60_000;
const MAX_IMPORT_ROWS = 5000;
const LONG_TEXT = 5000;
const JSON_TEXT = 45_000; // egy cellába legfeljebb 50 000 karakter fér

const MAX_FEED = 300; // ennyi megosztást kap egyszerre a kliens
const UNDO_MINUTES = 10; // a törölt megosztás és a megszakított barátság eddig vonható vissza
const MAX_NOTICES = 100;
const NOTICE_DAYS = 90;

// Nyilvános azonosító, ugyanaz, mint a js.js-ben
const GOOGLE_CLIENT_ID =
    process.env.GOOGLE_CLIENT_ID || '150385298353-bq6vu49q2rh1lvkbblfa3hf67nun0adl.apps.googleusercontent.com';

const REQUIRED_ENV = ['SPREADSHEET_ID', 'GOOGLE_CLIENT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'JWT_SECRET'];

// A telefon és a szerver órája közti kis eltérés még belefér (±30 mp)
authenticator.options = { window: 1 };

// ============================================================
// 2. SEGÉDFÜGGVÉNYEK
// ============================================================

// A felhasználónak szánt hiba: a szövege kimegy a kliensnek (minden más hibáé csak a naplóba kerül)
class ApiError extends Error {
    constructor(status, message, details = {}) {
        super(message);
        Object.assign(this, { status, details });
    }
}
const fail = (status, message, details) => {
    throw new ApiError(status, message, details);
};

// Szám magyar ("8,33") és angol ("8.33") formából is
const toNumber = (value) => parseFloat(String(value ?? '').replace(',', '.')) || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, toNumber(value)));
const isTrue = (value) => ['TRUE', 'IGAZ'].includes(String(value ?? '').toUpperCase());

function parseJson(raw, fallback) {
    try {
        return (raw && JSON.parse(raw)) || fallback;
    } catch {
        return fallback;
    }
}
const parseList = (raw) => {
    const list = parseJson(raw, []);
    return Array.isArray(list) ? list : [];
};
const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// Felhasználótól érkező szöveg cellába írása. Az aposztróf hatására a Táblázat mindig sima szövegként
// tárolja (a cellában nem látszik), így nem lehet képletet becsempészni, és az "1/2" sem lesz dátum.
function text(value, maxLength = 200) {
    const content = String(value ?? '').trim();
    if (content.length > maxLength) fail(400, `Túl hosszú szöveg! (Legfeljebb ${maxLength} karakter lehet.)`);
    return content && `'${content}`;
}
const jsonText = (value, maxLength = JSON_TEXT) => text(JSON.stringify(value), maxLength);

const timestamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19); // UTC, a kliens is így várja
const localDate = () => new Date().toLocaleDateString('hu-HU', { timeZone: TIME_ZONE });
const newId = () => `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

// 10 karakter a könnyen összetéveszthető jelek (0/O, 1/I) nélkül
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRecoveryCode = () =>
    Array.from({ length: 10 }, () => RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)]).join('');

// A kliens a sorok 0-tól számolt sorszámát küldi
function toIndex(value) {
    const index = typeof value === 'string' && value.trim() ? Number(value) : value;
    if (!Number.isInteger(index) || index < 0) fail(400, 'Érvénytelen index');
    return index;
}

const mean = (numbers) => numbers.reduce((sum, number) => sum + number, 0) / numbers.length;
const isFilled = (value) => value !== null && value !== undefined && String(value).trim() !== '';

// { név: érték } a klienstől: legfeljebb 8 rövid név, a megadott határok közti számokkal
const cleanScores = (scores, min, max) =>
    Object.fromEntries(
        Object.entries(isPlainObject(scores) ? scores : {})
            .filter(([name, value]) => name.trim() && name.length <= 40 && isFilled(value))
            .slice(0, 8)
            .map(([name, value]) => [name, clamp(value, min, max)])
    );

/* A részletes értékelés ellenőrzött adatai (a kitöltetlen részek kimaradnak):
   style: az ital pontos fajtája · like: saját típusnál az, amelyikhez hasonlít · mouthfeel, overall: korty, összhatás
   aspects: a típus saját szempontjai · profile: ízprofil 1–5 · aromas: ízjegyek */
function cleanDetails(details) {
    if (!isPlainObject(details)) return {};
    const name = (value) =>
        String(value ?? '')
            .trim()
            .slice(0, 60);
    const aromas = Array.isArray(details.aromas) ? details.aromas.map(name).filter(Boolean).slice(0, 12) : [];
    const clean = {
        style: name(details.style),
        like: name(details.like),
        mouthfeel: isFilled(details.mouthfeel) ? clamp(details.mouthfeel, 0, 10) : null,
        overall: isFilled(details.overall) ? clamp(details.overall, 0, 10) : null,
        aspects: cleanScores(details.aspects, 0, 10),
        profile: cleanScores(details.profile, 1, 5),
        aromas
    };
    const isEmpty = (value) => value === null || value === '' || Object.keys(Object(value)).length === 0;
    return Object.fromEntries(
        Object.entries(clean).filter(([, value]) => typeof value === 'number' || !isEmpty(value))
    );
}

// Ellenőrzött pontok, összeg és átlag. A közös szempontok átlaga 70%, a típus saját szempontjaié 30%;
// ami nincs kitöltve, az kimarad. Ugyanez a képlet van a rating.js-ben (scoreOf).
const ASPECT_WEIGHT = 0.3;
function rate(item) {
    const [look, smell, taste] = [item.look, item.smell, item.taste].map((score) => clamp(score, 0, 10));
    const details = cleanDetails(item.details);
    const base = mean([look, smell, taste, details.mouthfeel, details.overall].filter(isFilled));
    const aspects = Object.values(details.aspects || {});
    const score = aspects.length ? base * (1 - ASPECT_WEIGHT) + mean(aspects) * ASPECT_WEIGHT : base;
    const totalScore = Math.round(score * 3 * 100) / 100; // 30-ból, mint a három alapszempont összege
    return {
        look,
        smell,
        taste,
        totalScore,
        avg: (totalScore / 3).toFixed(2).replace('.', ','),
        details: Object.keys(details).length ? jsonText(details) : ''
    };
}

// { oszlopnév: érték } → táblázatsor az oszlopok sorrendjében
const toRow = (columns, values) => Object.keys(columns).map((column) => values[column] ?? '');

// ============================================================
// 3. GOOGLE TÁBLÁZAT RÉTEG
// ============================================================

// A kliens a függvény élettartama alatt megmarad, így nem kell kérésenként újra hitelesíteni
let spreadsheetsClient;
function spreadsheets() {
    spreadsheetsClient ??= createSheetsClient({
        version: 'v4',
        auth: new googleAuth.GoogleAuth({
            credentials: {
                client_email: process.env.GOOGLE_CLIENT_EMAIL,
                private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n')
            },
            scopes: ['https://www.googleapis.com/auth/spreadsheets']
        })
    }).spreadsheets;
    return spreadsheetsClient;
}
const inSpreadsheet = (params) => ({ spreadsheetId: process.env.SPREADSHEET_ID, ...params });

const columnLetter = (index) => String.fromCharCode(65 + index);
const allColumns = (columns) => `A:${columnLetter(Object.keys(columns).length - 1)}`;
// Sörök és italok a korábbi változataik nélkül: ahol azok nem kellenek, ne is töltődjenek le
const itemColumns = (columns) => `A:${columnLetter(columns.details)}`;

// A munkalapok adatai a nevük szerint. A Táblázat a tartományokban nem különbözteti meg a kis- és nagybetűt
// ('vendég sör teszt'!A:Q is jó), ezért a név itt sem számíthat betűre pontosan.
const titleKey = (title) => title.normalize('NFC').trim().toLowerCase();

async function readSheetList() {
    const { data } = await spreadsheets().get(
        inSpreadsheet({ fields: 'sheets.properties(sheetId,title,gridProperties.columnCount)' })
    );
    const sheets = new Map(
        data.sheets.map(({ properties: { sheetId, title, gridProperties } }) => [
            titleKey(title),
            { sheetId: sheetId ?? 0, columnCount: gridProperties?.columnCount ?? 0 }
        ])
    );
    const find = (title) => sheets.get(titleKey(title));
    return {
        find,
        has: (title) => Boolean(find(title)),
        // Azonosító nélkül a Táblázat a 0-s, vagyis egy másik lapot módosítaná
        idOf: (title) =>
            find(title)?.sheetId ?? fail(500, `A(z) „${title}” munkalap nem található a Google Táblázatban.`)
    };
}

// A régi munkalapok új oszlopai, és azok a lapok, amelyeket a szerver magának hoz létre (OWN_SHEETS)
function missingColumns(list) {
    return [ITEMS.beer, ITEMS.drink, { sheet: SHEET.users, columns: USER }].flatMap(({ sheet, columns }) => {
        const found = list.find(sheet);
        const length = Object.keys(columns).length - (found?.columnCount || Infinity);
        return length > 0 ? { appendDimension: { sheetId: found.sheetId, dimension: 'COLUMNS', length } } : [];
    });
}
function newSheet([title, headers]) {
    const sheetId = crypto.randomInt(1, 2 ** 31 - 1);
    const gridProperties = { rowCount: 1000, columnCount: headers.length, frozenRowCount: 1 };
    const values = headers.map((stringValue) => ({ userEnteredValue: { stringValue } }));
    return [
        { addSheet: { properties: { sheetId, title, gridProperties } } },
        {
            updateCells: {
                start: { sheetId, rowIndex: 0, columnIndex: 0 },
                rows: [{ values }],
                fields: 'userEnteredValue'
            }
        }
    ];
}

// A táblázat hiányzó részeinek pótlása. Minden rész külön kérés, így egy hiba nem viszi magával a többit.
async function addMissingParts() {
    const list = await readSheetList();
    const sheets = Object.entries(OWN_SHEETS).filter(([title]) => !list.has(title));
    for (const requests of [missingColumns(list), ...sheets.map(newSheet)]) {
        try {
            if (requests.length > 0) await applyRequests(requests);
        } catch (error) {
            // Az „already exists” azt jelenti, hogy egy másik kérés közben már létrehozta
            if (!/already exists/i.test(error.message))
                console.error('A táblázat bővítése nem sikerült:', error.message);
        }
    }
}

const isMissingSheet = ({ message }) => /unable to parse range/i.test(message);

// Ha egy művelet hiányzó oszlop vagy munkalap miatt bukik el, pótolja, és újra megpróbálja
async function withAllColumns(request) {
    try {
        return await request();
    } catch (error) {
        if (!isMissingSheet(error) && !/exceeds grid limits/i.test(error.message)) throw error;
        await addMissingParts();
        return request();
    }
}

// Több munkalap olvasása egyetlen kéréssel: readSheets([SHEET.users, 'A:O'], ...) → sorok tömbjei
async function readSheets(...sources) {
    const read = async (list) => {
        const { data } = await spreadsheets().values.batchGet(
            inSpreadsheet({ ranges: list.map(([sheet, range]) => `'${sheet}'!${range}`) })
        );
        return data.valueRanges.map(({ values }) => values || []);
    };
    try {
        return await withAllColumns(() => read(sources));
    } catch (error) {
        // Ha a közösség lapjait nem lehet létrehozni, azok üresek, de a többi funkció ettől még működjön
        const isOwn = ([sheet]) => Object.hasOwn(OWN_SHEETS, sheet);
        const others = sources.filter((source) => !isOwn(source));
        if (!isMissingSheet(error) || others.length === sources.length) throw error;
        const rows = others.length > 0 ? await read(others) : [];
        return sources.map((source) => (isOwn(source) ? [] : rows.shift()));
    }
}
const readSheet = async (sheet, range) => (await readSheets([sheet, range]))[0];

const readUsers = () => readSheet(SHEET.users, allColumns(USER));

// Új sorok a munkalap végére, { oszlopnév: érték } alakból
const appendRecords = (sheet, columns, ...records) =>
    withAllColumns(() =>
        spreadsheets().values.append(
            inSpreadsheet({
                range: `'${sheet}'!${allColumns(columns)}`,
                valueInputOption: 'USER_ENTERED',
                requestBody: { values: records.map((record) => toRow(columns, record)) }
            })
        )
    );

// Egymás melletti cellák írása egy soron belül: { sheet, index, column, values }
const writeCells = (...changes) =>
    withAllColumns(() =>
        spreadsheets().values.batchUpdate(
            inSpreadsheet({
                requestBody: {
                    valueInputOption: 'USER_ENTERED',
                    data: changes.map(({ sheet, index, column, values }) => {
                        const lastColumn = columnLetter(column + values.length - 1);
                        return {
                            range: `'${sheet}'!${columnLetter(column)}${index + 1}:${lastColumn}${index + 1}`,
                            values: [values]
                        };
                    })
                }
            })
        )
    );

// Sorok törlésének utasításai. Alulról felfelé halad, hogy a fentebbi sorszámok ne csússzanak el,
// és ugyanannyi üres sort tesz a lap aljára, hogy a lap mérete ne fogyjon.
function deleteRowRequests(sheetId, indexes) {
    if (indexes.length === 0) return [];
    const blocks = [];
    for (const index of [...indexes].sort((a, b) => b - a)) {
        const block = blocks.at(-1);
        if (block?.startIndex === index + 1) block.startIndex = index;
        else blocks.push({ startIndex: index, endIndex: index + 1 });
    }
    return [
        { appendDimension: { sheetId, dimension: 'ROWS', length: indexes.length } },
        ...blocks.map((block) => ({ deleteDimension: { range: { sheetId, dimension: 'ROWS', ...block } } }))
    ];
}

// Egy kérés összes utasítása egyszerre fut le: vagy mind sikerül, vagy semmi nem változik
const applyRequests = (requests) => spreadsheets().batchUpdate(inSpreadsheet({ requestBody: { requests } }));

async function deleteRows(sheet, indexes) {
    const sheetId = (await readSheetList()).idOf(sheet);
    await applyRequests(deleteRowRequests(sheetId, indexes));
}

// ============================================================
// 4. AZONOSÍTÁS ÉS VÉDELEM
// ============================================================

// --- Próbálkozások korlátozása ---
// Csak a memóriában él, és az IP-címet is csak hashelve, a korlát idejéig tartja meg.
const attempts = new Map();

function limitAttempts(name, who, max, windowMs = 15 * MINUTE) {
    const now = Date.now();
    if (attempts.size > 5000) {
        for (const [key, { resetAt }] of attempts) if (resetAt <= now) attempts.delete(key);
    }
    const key = crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${name}:${who}`).digest('base64');
    const entry = attempts.get(key);
    const current = entry?.resetAt > now ? entry : { count: 0, resetAt: now + windowMs };
    if (current.count >= max) {
        const minutes = Math.ceil((current.resetAt - now) / MINUTE);
        fail(429, `Túl sok próbálkozás! Próbáld újra ${minutes} perc múlva.`);
    }
    current.count++;
    attempts.set(key, current);
    return () => attempts.delete(key); // siker esetén hívandó
}

// --- Jelszavak ---
const PASSWORD_PATTERN = /^(?=.*[0-9])(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]).{8,200}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireStrongPassword(password) {
    if (typeof password !== 'string' || !PASSWORD_PATTERN.test(password)) {
        fail(400, 'A jelszó gyenge! (Min. 8 karakter, 1 szám, 1 spec. karakter)');
    }
}
const hash = (secret) => bcrypt.hash(secret, 10);
const unusablePassword = () => crypto.randomBytes(24).toString('base64'); // csak Google-lel használt fiókhoz
const matchesHash = async (secret, storedHash) =>
    typeof secret === 'string' && Boolean(storedHash) && bcrypt.compare(secret, storedHash);

// Időzítésből sem lehet kitalálni, hány karakter egyezett
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));

// --- A 2FA-kulcs titkosítása a táblázatban (AES-256-GCM) ---
// A kulcs a TWOFA_ENC_KEY változóból jön, ennek hiányában a JWT_SECRET-ből.
const TWOFA_PREFIX = 'enc:v1:';
const twoFactorKey = () => sha256(process.env.TWOFA_ENC_KEY || process.env.JWT_SECRET);

function encrypt2FASecret(secret) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', twoFactorKey(), iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return TWOFA_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}

function decrypt2FASecret(stored) {
    if (!stored?.startsWith(TWOFA_PREFIX)) return stored || ''; // a régi kulcsok még titkosítatlanok
    try {
        const data = Buffer.from(stored.slice(TWOFA_PREFIX.length), 'base64');
        const decipher = crypto.createDecipheriv('aes-256-gcm', twoFactorKey(), data.subarray(0, 12));
        decipher.setAuthTag(data.subarray(12, 28));
        return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
    } catch (error) {
        console.error('2FA kulcs visszafejtési hiba:', error.message);
        return '';
    }
}

// Üres kulccsal bárki tudna érvényes kódot számolni, ezért kulcs nélkül a kód mindig hibás
const isValid2FACode = (code, secret) =>
    Boolean(secret) && /^\d{6}$/.test(String(code)) && authenticator.check(String(code), secret);

// --- Tokenek ---
const signToken = (payload, expiresIn) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn });

function readToken(token) {
    try {
        return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
        return null;
    }
}

// A jelszó ujjlenyomata a munkamenetben: jelszócsere után a korábbi belépések maguktól érvénytelenek
const passwordVersion = (passwordHash) =>
    crypto
        .createHmac('sha256', process.env.JWT_SECRET)
        .update(`jelszó:${passwordHash ?? ''}`)
        .digest('base64url')
        .slice(0, 12);
const createSession = (row) => {
    const session = { email: row[USER.email], name: row[USER.name], v: passwordVersion(row[USER.password]) };
    return signToken(session, SESSION_LENGTH);
};

// A jelszó utáni, még 2FA-kódra váró belépés jegye. A kliens változatlanul visszaküldi (tempEmail),
// munkamenetként viszont nem használható, mert nincs benne "email".
const create2FATicket = (email) => signToken({ pending2FA: email }, '5m');

// --- Felhasználónév ---
const USERNAME_PATTERN = /^[\p{Script=Latin}0-9_.]{3,20}$/u;
const RESERVED_NAMES = /^(admin|moderator|rendszer|segito|support|anonym|anonim|nevtelen|torolt)|sorapp|italapp/;

// Két név akkor is ugyanaz, ha csak ékezetben, nagybetűben, pontban vagy aláhúzásban tér el
const usernameKey = (name) =>
    String(name ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f_.]/g, '')
        .toLowerCase();

function cleanUsername(value) {
    const name = String(value ?? '')
        .trim()
        .replace(/^@/, '')
        .normalize('NFC');
    if (!name) fail(400, 'Adj meg egy felhasználónevet! (Ha nem látod a mezőt, frissítsd az oldalt.)');
    if (!USERNAME_PATTERN.test(name)) {
        fail(400, 'A felhasználónév 3–20 karakter hosszú, betű, szám, pont és aláhúzás lehet benne.');
    }
    if (!/\p{L}/u.test(name)) fail(400, 'Legyen legalább egy betű a felhasználónévben!');
    if (RESERVED_NAMES.test(usernameKey(name))) fail(409, 'Ez a név nem választható, próbálj másikat!');
    return name;
}
const usernameOf = (row) => (USERNAME_PATTERN.test(row[USER.username] || '') ? row[USER.username] : '');
const displayName = (row) => usernameOf(row) || row[USER.name]; // aki még nem választott, annak a megadott neve
const isUsernameTaken = (rows, name, ownIndex) =>
    rows.some((row, i) => i !== ownIndex && usernameKey(usernameOf(row)) === usernameKey(name));

// A rang csak akkor megy ki, ha a gazdája nem kapcsolta ki a Beállításokban
const visibleBadge = (row) => (parseJson(row[USER.settings], {}).showBadge === false ? '' : row[USER.badge] || '');

// Az élő (nem törölt, nem kitiltott) fiókok listája, percenként frissítve
let accounts = { loadedAt: 0 };

function loadAccounts() {
    const username = columnLetter(USER.username);
    const rows = readSheets([SHEET.users, 'B:C'], [SHEET.users, 'N:N'], [SHEET.users, `${username}:${username}`]).then(
        ([users, banned, names]) =>
            new Map(
                users.map(([email, passwordHash], i) => [
                    email,
                    {
                        isBanned: isTrue(banned[i]?.[0]),
                        version: passwordVersion(passwordHash),
                        nameKey: usernameKey(names[i]?.[0])
                    }
                ])
            )
    );
    accounts = { loadedAt: Date.now(), rows };
    rows.catch(() => (accounts = { loadedAt: 0 }));
    return rows;
}

async function requireActiveAccount({ email, v }) {
    // A "v" nélküli token még a frissítés előtti, legfeljebb egy napig él
    const isValid = (account) => account && !account.isBanned && (!v || v === account.version);
    const isFresh = Date.now() - accounts.loadedAt < MINUTE;
    if (isFresh && isValid((await accounts.rows).get(email))) return;

    const account = (await loadAccounts()).get(email); // elutasítás előtt mindig friss adat
    if (isValid(account)) return;
    if (!account) fail(401, 'Ez a fiók már nem létezik.');
    if (account.isBanned) fail(403, BANNED_MESSAGE);
    fail(401, 'A jelszavad megváltozott, kérlek jelentkezz be újra.');
}

async function requireUser(req) {
    const user = readToken(req.headers.authorization?.replace(/^Bearer /, ''));
    if (!user?.email) fail(401, 'A munkameneted lejárt, kérlek jelentkezz be újra.');
    if (!user.isAdmin) await requireActiveAccount(user);
    return user;
}

// A közösségben mindenki a felhasználónevén szerepel, ezért ott kötelező
async function requireUsername({ email }) {
    const hasUsername = async () => Boolean((await accounts.rows)?.get(email)?.nameKey);
    if (await hasUsername()) return;
    await loadAccounts(); // lehet, hogy az imént választotta
    if (!(await hasUsername())) fail(403, 'Ehhez előbb válassz felhasználónevet!', { needsUsername: true });
}

// --- Felhasználó sorának keresése ---
const normalizeEmail = (email) =>
    String(email ?? '')
        .trim()
        .toLowerCase();

// Belépéshez: a pontos egyezés az első, utána a kis- és nagybetűtől független
function findUserIndex(rows, email) {
    const exact = rows.findIndex((row) => row[USER.email] === email);
    if (exact >= 0) return exact;
    const normalized = normalizeEmail(email);
    return normalized ? rows.findIndex((row) => normalizeEmail(row[USER.email]) === normalized) : -1;
}

// A bejelentkezett felhasználó saját sora
async function getOwnAccount(user) {
    const rows = await readUsers();
    const index = rows.findIndex((row) => row[USER.email] === user.email);
    if (index === -1) fail(404, 'Felhasználó nem található.');
    return { rows, index, row: rows[index] };
}
const updateUser = (index, column, ...values) => writeCells({ sheet: SHEET.users, index, column, values });

const readAchievements = (row) => parseJson(row[USER.achievements], { unlocked: [] });
const readStreak = (row) => ({
    current: parseInt(row[USER.streak], 10) || 0,
    longest: parseInt(row[USER.longestStreak], 10) || 0
});

// A kliensnek küldött felhasználói adatok
const toClientUser = (row) => ({
    name: row[USER.name],
    username: usernameOf(row),
    email: row[USER.email],
    has2FA: isTrue(row[USER.twoFactorEnabled]),
    achievements: readAchievements(row),
    badge: row[USER.badge] || '',
    streak: readStreak(row),
    isGoogleLinked: Boolean(row[USER.googleId]),
    settings: parseJson(row[USER.settings], {})
});
const loginResponse = (row) => ({ token: createSession(row), user: toClientUser(row) });

async function createUser({ name, username = '', email, password, googleId = '' }) {
    const recoveryCode = newRecoveryCode();
    const [passwordHash, recoveryHash] = await Promise.all([hash(password), hash(recoveryCode)]);
    const values = {
        name,
        email,
        password: passwordHash,
        twoFactorEnabled: 'FALSE',
        achievements: JSON.stringify({ unlocked: [] }),
        recoveryCode: recoveryHash,
        streak: 0,
        longestStreak: 0,
        googleId,
        username
    };
    const cells = {
        ...values,
        name: text(name, 100),
        email: text(email),
        googleId: text(googleId),
        username: text(username)
    };
    await appendRecords(SHEET.users, USER, cells);
    return { recoveryCode, row: toRow(USER, values) };
}

async function verifyGoogleToken(idToken) {
    try {
        const client = new googleAuth.OAuth2(GOOGLE_CLIENT_ID);
        const ticket = await client.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
        const { sub, email, name, email_verified: isVerified } = ticket.getPayload();
        if (isVerified) return { googleId: sub, email, name: name || email };
    } catch (error) {
        console.warn('Érvénytelen Google token:', error.message);
    }
    return fail(401, 'Sikertelen Google azonosítás. Próbáld újra!');
}

// A korábbi kód számként mentette a Google-azonosítót, így az csonkult ("1,15123E+20")
const isTruncatedId = (stored, googleId) =>
    stored !== googleId && Math.abs(toNumber(stored) / Number(googleId) - 1) < 1e-4;

// --- Heti sorozat (streak) ---
// Év és ISO-hét, pl. "2024-W05"
function getYearWeek(date) {
    const day = new Date(date.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE })); // helyi nap, UTC éjfél
    day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7)); // a hét csütörtökje dönti el az évet
    const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
    const week = Math.ceil(((day - yearStart) / (24 * 60 * MINUTE) + 1) / 7);
    return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

async function updateStreak(user) {
    try {
        const { index, row } = await getOwnAccount(user);
        const thisWeek = getYearWeek(new Date());
        const lastWeek = getYearWeek(new Date(Date.now() - 7 * 24 * 60 * MINUTE));
        const lastActive = row[USER.lastActiveWeek];
        if (lastActive === thisWeek) return;

        const { current, longest } = readStreak(row);
        const streak = lastActive === lastWeek ? current + 1 : 1;
        await updateUser(index, USER.lastActiveWeek, thisWeek, streak, Math.max(streak, longest));
    } catch (error) {
        console.error('Streak frissítési hiba:', error.message); // az értékelés már elmentve, emiatt ne bukjon el
    }
}

// --- Nyilvános profil ---
// Az e-mail-címből képzett azonosító: a cím maga soha nem kerül ki a többi felhasználóhoz
const getPublicId = (email) =>
    crypto.createHmac('sha256', process.env.JWT_SECRET).update(normalizeEmail(email)).digest('hex').slice(0, 12);

const isProfilePublic = (row) => ['true', true].includes(parseJson(row[USER.settings], {}).publicProfileOptIn);

// Az ital pontos fajtája, és saját típusnál az is, amelyikhez hasonlít (a poharához kell)
function drinkStyle(row) {
    const { style, like } = parseJson(row[DRINK.details], {});
    return { type: style || row[DRINK.category] || row[DRINK.type], like };
}

// Sör- és italértékelések e-mail-cím szerint csoportosítva
async function loadRatings() {
    const [beerRows, drinkRows] = await readSheets(
        [SHEET.beers, itemColumns(BEER)],
        [SHEET.drinks, itemColumns(DRINK)]
    );
    const ratings = [
        ...beerRows.map((row) => ({
            kind: 'beer',
            email: row[BEER.email],
            name: row[BEER.beerName],
            type: row[BEER.type],
            location: row[BEER.location],
            avg: toNumber(row[BEER.avg]),
            date: row[BEER.date]
        })),
        ...drinkRows.map((row) => ({
            kind: 'drink',
            email: row[DRINK.email],
            name: row[DRINK.drinkName],
            ...drinkStyle(row),
            avg: toNumber(row[DRINK.avg]),
            date: row[DRINK.date]
        }))
    ].filter(({ email, name }) => email?.includes('@') && name);

    const byEmail = new Map();
    for (const rating of ratings) {
        if (!byEmail.has(rating.email)) byEmail.set(rating.email, []);
        byEmail.get(rating.email).push(rating);
    }
    return (email) => byEmail.get(email) || [];
}

function summarizeProfile(row, ratings) {
    const beerCount = ratings.filter(({ kind }) => kind === 'beer').length;
    const totalCount = ratings.length;
    const average = ratings.reduce((sum, { avg }) => sum + avg, 0) / (totalCount || 1);
    const { current, longest } = readStreak(row);
    return {
        beerCount,
        drinkCount: totalCount - beerCount,
        totalCount,
        avgScore: Number(average.toFixed(2)),
        currentStreak: current,
        longestStreak: longest,
        achievementCount: readAchievements(row).unlocked?.length || 0
    };
}

function mostCommon(values) {
    const counts = new Map();
    for (const value of values) if (value) counts.set(value, (counts.get(value) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// ============================================================
// 5/a. NYILVÁNOS MŰVELETEK (bejelentkezés nélkül)
// ============================================================

const publicActions = {
    // Admin belépés PIN-kóddal
    async GET_DATA({ pin }, ip) {
        const { ADMIN_PIN } = process.env;
        if (!ADMIN_PIN) fail(500, 'Szerver hiba: Nincs beállítva PIN.');
        const clearOwn = limitAttempts('pin', ip, 5);
        const clearAll = limitAttempts('pin', 'mindenki', 30); // sok címről indított próbálgatás ellen
        if (!safeEqual(String(pin).trim(), ADMIN_PIN.trim())) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            fail(401, 'Hibás PIN kód!');
        }
        clearOwn();
        clearAll();

        const rows = await readSheet(SHEET.adminBeers, 'A4:V');
        const beers = rows.flatMap((row) =>
            Object.entries(ADMIN_RATERS).flatMap(([ratedBy, firstColumn]) => {
                const cell = (column) => row[firstColumn + ADMIN_BEER[column]];
                const beerName = cell('beerName');
                if (!beerName?.trim()) return [];
                return {
                    id: `${ratedBy}-${beerName.replace(/\s+/g, '-')}-${cell('date') || ''}`,
                    beerName,
                    type: cell('type') || 'N/A',
                    location: cell('location') || '',
                    beerPercentage: toNumber(cell('percentage')),
                    look: toNumber(cell('look')),
                    smell: toNumber(cell('smell')),
                    taste: toNumber(cell('taste')),
                    totalScore: toNumber(cell('score')),
                    avg: toNumber(cell('avg')),
                    date: cell('date') || null,
                    ratedBy
                };
            })
        );
        const adminToken = signToken({ email: 'admin@sortablazat.hu', name: 'Admin', isAdmin: true }, SESSION_LENGTH);
        return { beers, users: [], adminToken };
    },

    // Gépelés közbeni jelzés; a mentéskor a szerver újra ellenőrzi
    async CHECK_USERNAME({ username }, ip) {
        limitAttempts('username', ip, 200);
        const key = usernameKey(cleanUsername(username));
        const known = await (Date.now() - accounts.loadedAt < MINUTE ? accounts.rows : loadAccounts());
        return { isFree: ![...known.values()].some(({ nameKey }) => nameKey === key) };
    },

    async REGISTER_USER({ name, username, email, password }, ip) {
        if (!String(name ?? '').trim() || !email || !password) fail(400, 'Minden mező kitöltése kötelező!');
        const newUsername = cleanUsername(username);
        const address = normalizeEmail(email);
        if (!EMAIL_PATTERN.test(address)) fail(400, 'Érvénytelen email cím!');
        requireStrongPassword(password);
        limitAttempts('register', ip, 20, 60 * MINUTE);

        const rows = await readUsers();
        if (findUserIndex(rows, address) >= 0) fail(409, 'Ez az e-mail cím már regisztrálva van.');
        if (isUsernameTaken(rows, newUsername)) fail(409, 'Ez a felhasználónév már foglalt, próbálj másikat!');
        const { recoveryCode } = await createUser({
            name: String(name).trim(),
            username: newUsername,
            email: address,
            password
        });
        accounts = { loadedAt: 0 };
        return { message: 'Sikeres regisztráció!', recoveryCode }; // a kód csak most látható utoljára
    },

    async LOGIN_USER({ email, password }, ip) {
        const clearAttempts = limitAttempts('login', `${ip} ${normalizeEmail(email)}`, 10);
        const rows = await readUsers();
        const row = rows[findUserIndex(rows, email)];
        if (!row || !(await matchesHash(password, row[USER.password]))) fail(401, 'Hibás e-mail cím vagy jelszó.');
        clearAttempts();

        if (isTrue(row[USER.banned])) fail(403, BANNED_MESSAGE);
        if (isTrue(row[USER.twoFactorEnabled])) {
            return { require2fa: true, tempEmail: create2FATicket(row[USER.email]) };
        }
        return loginResponse(row);
    },

    // Az "email" mezőben a jelszavas belépéskor kapott jegy érkezik vissza
    async VERIFY_2FA_LOGIN({ email: ticket, token: code }) {
        const email = readToken(ticket)?.pending2FA;
        if (!email) fail(401, 'A belépés lejárt, kérlek add meg újra a jelszavad!');
        const clearAttempts = limitAttempts('2fa', email, 5);

        const row = (await readUsers()).find((user) => user[USER.email] === email);
        if (!row) fail(401, 'Hiba az azonosításban.');
        if (isTrue(row[USER.banned])) fail(403, BANNED_MESSAGE);
        if (!isValid2FACode(code, decrypt2FASecret(row[USER.twoFactorSecret]))) fail(401, 'Érvénytelen 2FA kód!');
        clearAttempts();
        return loginResponse(row);
    },

    async RESET_PASSWORD({ email, recoveryCode, newPassword }, ip) {
        if (!email || !recoveryCode || !newPassword) fail(400, 'Hiányzó adatok!');
        requireStrongPassword(newPassword);
        const clearAttempts = limitAttempts('reset', `${ip} ${normalizeEmail(email)}`, 5);

        const rows = await readUsers();
        const index = findUserIndex(rows, email);
        if (index === -1) fail(404, 'Nincs ilyen felhasználó.');
        const storedHash = rows[index][USER.recoveryCode];
        if (!storedHash) fail(400, 'Ehhez a fiókhoz nincs beállítva helyreállító kód.');
        if (!(await matchesHash(String(recoveryCode).trim().toUpperCase(), storedHash))) {
            fail(401, 'Hibás helyreállító kód!');
        }
        clearAttempts();
        await updateUser(index, USER.password, await hash(newPassword));
        accounts = { loadedAt: 0 };
        await notify({ email: rows[index][USER.email], type: 'password', byCode: true });
        return { message: 'Jelszó sikeresen megváltoztatva! Most már beléphetsz.' };
    },

    // Google belépés: az összekötött fiókba, ennek hiányában új fiókba.
    // Ha az e-mail-címmel már van fiók, de nincs ehhez a Google-fiókhoz kötve, bárki regisztrálhatta. Ezért az első
    // összekötéshez kell a jelszava, vagy a cím igazolt tulajdonosa átveszi: ekkor a régi jelszó és belépés megszűnik.
    async GOOGLE_LOGIN({ token, password, takeOver }, ip) {
        const { googleId, email, name } = await verifyGoogleToken(token);
        const rows = await readUsers();
        const linkedIndex = rows.findIndex((row) => row[USER.googleId] === googleId);
        const index = linkedIndex >= 0 ? linkedIndex : findUserIndex(rows, email);

        if (index === -1) {
            const { row } = await createUser({ name, email, password: unusablePassword(), googleId });
            return { ...loginResponse(row), isNewUser: true };
        }

        const row = rows[index];
        if (isTrue(row[USER.banned])) fail(403, BANNED_MESSAGE);
        if (linkedIndex >= 0) return { ...loginResponse(row), isNewUser: false };

        let recoveryCode;
        if (!isTruncatedId(row[USER.googleId], googleId)) {
            if (isTrue(row[USER.twoFactorEnabled])) {
                fail(
                    403,
                    'Ezt a fiókot kétlépcsős azonosítás védi. Lépj be a jelszavaddal, majd kösd össze a Google-fiókod a beállításokban!'
                );
            }
            if (takeOver === true) {
                recoveryCode = newRecoveryCode();
                const hashes = await Promise.all([hash(unusablePassword()), hash(recoveryCode)]);
                [row[USER.password], row[USER.recoveryCode]] = hashes;
            } else if (password) {
                const clearAttempts = limitAttempts('login', `${ip} ${normalizeEmail(email)}`, 10);
                if (!(await matchesHash(password, row[USER.password]))) fail(401, 'Hibás jelszó.');
                clearAttempts();
            } else {
                fail(
                    409,
                    'Ezzel az e-mail-címmel már van jelszavas fiók. Lépj be a jelszavaddal, majd kösd össze a Google-fiókod a beállításokban!',
                    { needsPassword: true }
                );
            }
        }
        row[USER.googleId] = googleId;
        const cell = (column, value) => ({ sheet: SHEET.users, index, column, values: [value] });
        await writeCells(
            cell(USER.googleId, text(googleId)),
            ...(recoveryCode
                ? [cell(USER.password, row[USER.password]), cell(USER.recoveryCode, row[USER.recoveryCode])]
                : [])
        );
        if (recoveryCode) accounts = { loadedAt: 0 }; // a korábbi belépések azonnal megszűnnek
        return { ...loginResponse(row), isNewUser: false, ...(recoveryCode && { recoveryCode }) };
    },

    async SUBMIT_SUPPORT_TICKET({ name, email, subject, message }, ip) {
        if (!name || !email || !subject || !message) fail(400, 'Minden mező kitöltése kötelező!');
        if (!EMAIL_PATTERN.test(email)) fail(400, 'Érvénytelen email cím!');
        const ticket = {
            date: localDate(),
            name: text(name, 100),
            email: text(email),
            subject: text(subject),
            message: text(message, LONG_TEXT),
            status: TICKET_STATUSES[0]
        };
        limitAttempts('ticket', ip, 10, 60 * MINUTE);
        await appendRecords(SHEET.tickets, TICKET, ticket);
        return { message: 'Hibajelentésed sikeresen elküldve! Hamarosan válaszolunk az emaileden keresztül. 📧' };
    }
};

// ============================================================
// 5/b. FELHASZNÁLÓI MŰVELETEK (érvényes munkamenettel)
// ============================================================

// --- Sörök és italok közös kezelése ---
const ITEMS = {
    beer: {
        label: 'Sör',
        sheet: SHEET.beers,
        columns: BEER,
        nameField: 'beerName',
        percentageField: 'beerPercentage',
        textFields: ['beerName', 'location', 'type'],
        groupField: 'type', // import: név + dátum + ez + pontszám alapján duplikáció
        defaults: {}
    },
    drink: {
        label: 'Ital',
        sheet: SHEET.drinks,
        columns: DRINK,
        nameField: 'drinkName',
        percentageField: 'drinkPercentage',
        textFields: ['drinkName', 'category', 'type', 'location'],
        groupField: 'category',
        defaults: { category: 'Egyéb', type: 'Alkoholos' }
    }
};
const HIDDEN_ITEM_FIELDS = ['userName', 'approved', 'email'];
const TEXT_ITEM_FIELDS = ['date', 'beerName', 'drinkName', 'category', 'type', 'location', 'notes', 'id'];

// Táblázatsor → a kliensnek küldött tétel (a "4,8" számként megy ki, mert a szerkesztő számmezője csak azt fogadja el)
const toItem = (columns, row) =>
    Object.fromEntries(
        Object.entries(columns)
            .filter(([field]) => !HIDDEN_ITEM_FIELDS.includes(field))
            .map(([field, column]) => {
                if (field === 'details') return [field, parseJson(row[column], {})];
                if (field === 'history') return [field, historyCounts(readHistory(columns, row))];
                const isText = TEXT_ITEM_FIELDS.includes(field);
                return [field, isText ? row[column] || '' : toNumber(row[column])];
            })
    );

// Kliensről érkező tétel → ellenőrzött, táblázatba írható rekord
function toItemRecord({ nameField, percentageField, textFields }, item, user, date = timestamp()) {
    if (!String(item[nameField] ?? '').trim()) fail(400, 'A név megadása kötelező!');
    return {
        ...Object.fromEntries(textFields.map((field) => [field, text(item[field])])),
        ...rate(item),
        [percentageField]: clamp(item[percentageField], 0, 100),
        notes: text(item.notes, LONG_TEXT),
        date,
        userName: text(user.name),
        email: text(user.email),
        approved: 'Nem',
        id: text(newId())
    };
}

/* --- Korábbi változatok ---
   A „history” cella: { now: { at, how }, old: [{ at, how, item }] }, időrendben; üres, amíg nem szerkesztették.
   how: first – első értékelés · taste – újrakóstolás · fix – javítás · restore – visszaállítás */
const EDIT_KINDS = ['taste', 'fix', 'restore'];
const MAX_VERSIONS = 20;
const isTasting = ({ how }) => how === 'first' || how === 'taste';

function readHistory(columns, row) {
    const { now, old } = parseJson(row[columns.history], {});
    const versions = Array.isArray(old) ? old.filter((version) => isPlainObject(version?.item)) : [];
    const isEdited = versions.length > 0 && isPlainObject(now);
    return { now: isEdited ? now : { at: row[columns.date] || '', how: 'first' }, old: versions };
}

const historyCell = ({ now, old }) => (old.length ? jsonText({ now, old }) : '');

// A listákhoz elég tudni, hányszor változott és hány kóstolása van
const historyCounts = ({ now, old }) => ({ changes: old.length, tastings: [...old, now].filter(isTasting).length });

// Amit egy változat megőriz a tételből
function versionItem({ columns, textFields, percentageField }, row) {
    const item = toItem(columns, row);
    const fields = [...textFields, percentageField, 'look', 'smell', 'taste', 'notes', 'details'];
    return Object.fromEntries(fields.map((field) => [field, item[field]]));
}
// Ugyanez egy még ki nem írt rekordból: a szövegek előtti aposztrófot a Táblázat sem adja vissza
const recordToVersionItem = (kind, record) =>
    versionItem(
        kind,
        toRow(kind.columns, record).map((value) => (typeof value === 'string' ? value.replace(/^'/, '') : value))
    );

// Változott-e bármi, amit a felhasználó is lát? A mezők és az ízjegyek sorrendje, a szóközök nem számítanak,
// és az sem, ha egy régi ital fajtája most kerül át a kategóriából a részletek közé.
function isSameItem(a, b) {
    const comparable = ({ category, details, ...item }) => ({
        ...item,
        details: { ...details, like: undefined, style: details.style || category }
    });
    const normalize = (value) => {
        if (Array.isArray(value)) return [...value].sort();
        if (typeof value === 'string') return value.trim();
        if (!isPlainObject(value)) return value;
        const names = Object.keys(value).sort();
        return Object.fromEntries(names.map((name) => [name, normalize(value[name])]));
    };
    const [first, second] = [a, b].map((item) => JSON.stringify(normalize(comparable(item))));
    return first === second;
}

// A mostani állapot a régiek közé kerül. Ha már túl sok van, előbb a kijavított hibák vesznek el
// (a javítás lép a kóstolás helyére), aztán a legrégebbi kóstolások; a legelső mindig megmarad.
function addVersion({ now, old }, item, how) {
    const versions = [...old, { ...now, item }];
    const isTooLong = () => versions.length > MAX_VERSIONS || JSON.stringify(versions).length > JSON_TEXT - 200;
    while (versions.length > 1 && isTooLong()) {
        const next = versions.findIndex((version, i) => i > 0 && !isTasting(version));
        if (next === -1) versions.splice(1, 1);
        else {
            const { at, how: replaced } = versions[next - 1];
            versions.splice(next - 1, 2, { ...versions[next], at, how: replaced });
        }
    }
    return { now: { at: timestamp(), how }, old: versions };
}

// JSON mentésből visszatöltött előzmények: csak ellenőrzött adat kerülhet a táblázatba
function importHistory(kind, history, user) {
    const toDate = (value) => (toDay(value) ? `${toDay(value)} 12:00:00` : '');
    const toHow = (how) => (EDIT_KINDS.includes(how) ? how : 'fix');
    const versions = (Array.isArray(history?.old) ? history.old : [])
        .filter((version) => String(version?.item?.[kind.nameField] ?? '').trim() && toDate(version.at))
        .slice(-MAX_VERSIONS)
        .map(({ at, how, item }, i) => ({
            at: toDate(at),
            how: i === 0 ? 'first' : toHow(how),
            item: recordToVersionItem(kind, toItemRecord(kind, item, user))
        }));
    const now = { at: toDate(history?.now?.at) || timestamp(), how: toHow(history?.now?.how) };
    return historyCell({ now, old: versions });
}

// A kliens a saját listáján belüli sorszámot küldi: ebből lesz a munkalap sorának sorszáma.
// Ugyanazzal a kéréssel más munkalapok is olvashatók (others).
async function findOwnRow({ sheet, columns }, user, index, ...sources) {
    const [rows, ...others] = await readSheets([sheet, allColumns(columns)], ...sources);
    const ownRows = rows.flatMap((row, i) => (row[columns.email] === user.email ? { index: i, row } : []));
    const found = ownRows[toIndex(index)] ?? fail(400, 'Érvénytelen index');
    return { ...found, others };
}

async function addItem(kind, body, user) {
    await appendRecords(kind.sheet, kind.columns, toItemRecord(kind, body, user));
    await updateStreak(user);
    return { message: 'Sikeres hozzáadás! (Streak frissítve)' };
}

// how: javítás (ha a kliens nem mond mást), újrakóstolás vagy egy régi változat visszaállítása
async function editItem(kind, body, user) {
    const { sheet, columns, label } = kind;
    const { index, row, others } = await findOwnRow(kind, user, body.index, SHARE_LIST);
    const before = versionItem(kind, row);
    // A böngészőben maradt régi változat nem ismeri a részletes értékelést: ne vesszen el
    const record = toItemRecord(kind, { ...body, details: body.details ?? before.details }, user);
    const how = EDIT_KINDS.includes(body.how) ? body.how : 'fix';
    const isNewVersion = how === 'taste' || !isSameItem(before, recordToVersionItem(kind, record));

    // Csak a szerkeszthető oszlopok (név … jegyzet, részletek, előzmények) változnak, a dátum és az azonosító marad
    const values = toRow(columns, record).slice(columns.userName, columns.notes + 1);
    const lastValues = [record.details];
    if (isNewVersion) lastValues.push(historyCell(addVersion(readHistory(columns, row), before, how)));
    // Ha kint van a közösségben, ott is a javított változat látszik
    const shareIndex = findShare(others[0], user, row[columns.id]);
    const sharedCopy = { ...recordToVersionItem(kind, record), date: row[columns.date], avg: toNumber(record.avg) };
    await writeCells(
        { sheet, index, column: columns.userName, values },
        { sheet, index, column: columns.details, values: lastValues },
        ...(shareIndex >= 0
            ? [{ sheet: SHEET.shares, index: shareIndex, column: SHARE.item, values: [jsonText(sharedCopy)] }]
            : [])
    );
    return {
        message: isNewVersion ? `${label} sikeresen módosítva!` : 'Nem változott semmi, ezért nem készült új változat.',
        isNewVersion,
        isShared: shareIndex >= 0
    };
}

async function deleteItem(kind, body, user) {
    const { index, row, others } = await findOwnRow(kind, user, body.index, SHARE_LIST);
    const shareIndex = findShare(others[0], user, row[kind.columns.id]);
    if (shareIndex >= 0) await writeCells(emptyShare(shareIndex)); // a közösségből is eltűnik
    await deleteRows(kind.sheet, [index]);
    return { message: `${kind.label} sikeresen törölve!` };
}

// A régi, azonosító nélküli sörök pótlólag kapnak egyet, és a fogyasztási napló is ehhez igazodik
async function addMissingBeerIds(rows, user) {
    const newIds = new Map(); // régi, névből és dátumból képzett azonosító → új
    const changes = [];
    rows.forEach((row, index) => {
        if (row[BEER.email] !== user.email || row[BEER.id]) return;
        row[BEER.id] = newId();
        newIds.set(`user-${(row[BEER.beerName] || '').replace(/\s+/g, '-')}-${row[BEER.date] || ''}`, row[BEER.id]);
        changes.push({ sheet: SHEET.beers, index, column: BEER.id, values: [text(row[BEER.id])] });
    });
    if (changes.length === 0) return;

    const consumptions = await readSheet(SHEET.consumptions, allColumns(CONSUMPTION));
    consumptions.forEach((row, index) => {
        const id = row[CONSUMPTION.email] === user.email && newIds.get(row[CONSUMPTION.beerId]);
        if (id) changes.push({ sheet: SHEET.consumptions, index, column: CONSUMPTION.beerId, values: [text(id)] });
    });
    await writeCells(...changes);
}

// --- Importálás ---
// Bármilyen dátumforma (ISO, "2024. 01. 15.", Excel-sorszám) → "2024-01-15", felismerhetetlennél ''
function toDay(value) {
    if (typeof value === 'number') {
        const date = new Date(Date.UTC(1899, 11, 30) + value * 24 * 60 * MINUTE);
        return isNaN(date) ? '' : date.toISOString().slice(0, 10);
    }
    const [, year, month, day] = /^\s*(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})(?!\d)/.exec(value ?? '') || [];
    const date = year && `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    return date && !isNaN(new Date(date)) ? date : '';
}

function selectNewItems(kind, items, existingRows, user) {
    const { columns, nameField, groupField, defaults } = kind;
    const fingerprint = (date, name, group, score) =>
        [toDay(date), name, group, score]
            .map((part) =>
                String(part ?? '')
                    .trim()
                    .toLowerCase()
            )
            .join('|');

    const known = new Set(
        existingRows
            .filter((row) => row[columns.email] === user.email)
            .map((row) =>
                fingerprint(
                    row[columns.date],
                    row[columns[nameField]],
                    row[columns[groupField]],
                    toNumber(row[columns.totalScore])
                )
            )
    );
    const result = { records: [], duplicates: 0, nameless: 0 };
    for (const imported of items) {
        if (!String(imported?.[nameField] ?? '').trim()) {
            result.nameless++;
            continue;
        }
        const item = { ...imported };
        for (const [field, value] of Object.entries(defaults)) item[field] ||= value;
        const day = toDay(item.date);
        const date = day ? `${day} 12:00:00` : timestamp();
        const key = fingerprint(date, item[nameField], item[groupField], rate(item).totalScore);
        if (known.has(key)) {
            result.duplicates++;
            continue;
        }
        known.add(key);
        result.records.push({
            ...toItemRecord(kind, item, user, date),
            history: importHistory(kind, item.history, user)
        });
    }
    return result;
}

// --- Ötletek és ajánlások ---
const VOTABLE = {
    idea: { sheet: SHEET.ideas, columns: IDEA, isHeader: (row) => IDEA_HEADERS.includes(row[0]) },
    recommendation: { sheet: SHEET.recommendations, columns: RECOMMENDATION, isHeader: (row, index) => index === 0 }
};
const REPORTABLE = {
    Sör: { ...ITEMS.beer, isHeader: (row, index) => index === 0 },
    Ital: { ...ITEMS.drink, isHeader: (row, index) => index === 0 },
    Ötlet: { ...VOTABLE.idea, nameField: 'text' },
    Ajánlás: { ...VOTABLE.recommendation, nameField: 'itemName' },
    Megosztás: { sheet: SHEET.shares, columns: SHARE, isHeader: (row) => !isLiveShare(row) }
};

// Tartalom a sorszáma, megosztásnál az azonosítója alapján
async function getContentRow({ sheet, columns, isHeader }, rawIndex, ...sources) {
    const [rows, ...others] = await readSheets([sheet, allColumns(columns)], ...sources);
    const index = columns === SHARE ? rows.findIndex((row) => row[SHARE.id] === rawIndex) : toIndex(rawIndex);
    const row = rows[index];
    if (!row?.length || isHeader(row, index)) fail(404, 'A keresett tartalom nem található.');
    return { index, row, others };
}

async function getOwnRecommendation(rawIndex, user) {
    const { index, row } = await getContentRow(VOTABLE.recommendation, rawIndex);
    if (row[RECOMMENDATION.email] !== user.email) fail(403, 'Csak a saját ajánlásodat módosíthatod vagy törölheted!');
    return index;
}

// Az összes tartalom a hozzá tartozó szavazatokkal és a beküldő nevével, rangjával, a legnépszerűbb elöl.
// Névtelen beküldésnél az sem derülhet ki, hogy barát írta.
async function listContent({ sheet, columns, isHeader }, user, toClient) {
    const [rows, users, friendRows] = await readSheets([sheet, allColumns(columns)], USER_LIST, FRIEND_LIST);
    const authors = new Map(users.map((row) => [row[USER.email], row]));
    const friends = friendStates(friendRows, user.email);
    return rows
        .flatMap((row, index) => {
            if (row.length === 0 || isHeader(row, index)) return [];
            const email = row[columns.email] || '';
            const author = authors.get(email) || [];
            const { isAnonymous, ...content } = toClient(row, index, {
                name: usernameOf(author),
                badge: visibleBadge(author),
                email
            });
            return {
                ...content,
                isMine: email === user.email,
                isFriend: !isAnonymous && friends.get(email) === 'friend',
                voteCount: toNumber(row[columns.votes]),
                hasVoted: parseList(row[columns.voters]).includes(user.email)
            };
        })
        .sort((a, b) => b.voteCount - a.voteCount);
}

// --- Közösség ---
const USER_LIST = [SHEET.users, allColumns(USER)];
const FRIEND_LIST = [SHEET.friends, allColumns(FRIEND)];
const NOTICE_LIST = [SHEET.notices, allColumns(NOTICE)];
const SHARE_LIST = [SHEET.shares, `A:${columnLetter(SHARE.removed)}`]; // a tesztek másolata nélkül
const ALL_SHARES = [SHEET.shares, allColumns(SHARE)];

const isoNow = () => new Date().toISOString();
const isWithin = (date, minutes) => Date.now() - new Date(date) < minutes * MINUTE;

// Amit a megosztó egyenként elrejthet; a név, a típus és az összpontszám mindig látszik
const SHARE_PARTS = ['base', 'aspects', 'profile', 'aromas', 'notes', 'abv', 'place', 'date'];
const partsCell = (parts) => SHARE_PARTS.filter((part) => Array.isArray(parts) && parts.includes(part)).join(', ');
const readParts = (row) => SHARE_PARTS.filter((part) => (row[SHARE.shown] || '').split(', ').includes(part));

const isShare = (row) => Boolean(row[SHARE.id]) && Boolean(row[SHARE.email]?.includes('@'));
const isLiveShare = (row) => isShare(row) && !row[SHARE.removed];
const findShare = (rows, { email }, source) =>
    source
        ? rows.findIndex((row) => isLiveShare(row) && row[SHARE.email] === email && row[SHARE.source] === source)
        : -1;
const shareName = (row) => {
    const item = parseJson(row[SHARE.item], {});
    return String(item.beerName || item.drinkName || '').slice(0, 150);
};
// A sorok a helyükön maradnak (csak kiürülnek), így egyszerre érkező kérések sem tévesztenek sort
const emptyShare = (index) => ({ sheet: SHEET.shares, index, column: 0, values: Object.keys(SHARE).map(() => '') });

// A teszt másolata a megosztáshoz, a korábbi változatok nélkül
const sharedItem = (kind, row) => ({
    ...versionItem(kind, row),
    date: row[kind.columns.date] || '',
    avg: toNumber(row[kind.columns.avg])
});

// Amit a többiek látnak belőle: az elrejtett részek el sem hagyják a szervert
function visibleItem({ nameField, percentageField }, item, parts) {
    const has = (part) => parts.includes(part);
    const { details = {} } = item;
    return {
        [nameField]: item[nameField],
        type: item.type,
        category: item.category,
        avg: item.avg,
        ...(has('base') && { look: item.look, smell: item.smell, taste: item.taste }),
        ...(has('abv') && { [percentageField]: item[percentageField] }),
        ...(has('place') && { location: item.location }),
        ...(has('notes') && { notes: item.notes }),
        ...(has('date') && { date: item.date }),
        details: {
            style: details.style,
            like: details.like,
            ...(has('base') && { mouthfeel: details.mouthfeel, overall: details.overall }),
            ...(has('aspects') && { aspects: details.aspects }),
            ...(has('profile') && { profile: details.profile }),
            ...(has('aromas') && { aromas: details.aromas })
        }
    };
}

function toClientShare(row, user, author) {
    const item = parseJson(row[SHARE.item], null);
    if (!Object.hasOwn(ITEMS, row[SHARE.kind]) || !isPlainObject(item)) return [];
    const isMine = row[SHARE.email] === user.email;
    const parts = readParts(row);
    return {
        id: row[SHARE.id],
        kind: row[SHARE.kind],
        date: row[SHARE.date],
        by: author,
        item: isMine ? item : visibleItem(ITEMS[row[SHARE.kind]], item, parts),
        ...(isMine && { shown: parts, source: row[SHARE.source] }),
        cheers: toNumber(row[SHARE.votes]),
        isCheered: parseList(row[SHARE.voters]).includes(user.email),
        isMine
    };
}

// A többieknek küldhető adatok; kitiltott vagy név nélküli felhasználó nem szerepel a közösségben
const toPerson = (row) => ({ id: getPublicId(row[USER.email]), name: usernameOf(row), badge: visibleBadge(row) });
const isInCommunity = (row) =>
    Boolean(row?.[USER.email]?.includes('@') && usernameOf(row) && !isTrue(row[USER.banned]));
const findPerson = (users, id) =>
    users.find((row) => isInCommunity(row) && getPublicId(row[USER.email]) === String(id)) ??
    fail(404, 'Nincs ilyen felhasználó.');

async function getOwnShare(id, user) {
    const rows = await readSheet(...ALL_SHARES);
    const index = rows.findIndex((row) => isShare(row) && row[SHARE.id] === id && row[SHARE.email] === user.email);
    if (index === -1) fail(404, 'Ez a megosztás már nincs meg.');
    return { rows, index, row: rows[index] };
}

/* --- Barátok: egy párnak egy sora van ---
   Az elutasításról a jelölő nem tud, nála „elküldve” marad. A visszavont, elutasított jelölés megőrzi az
   elutasítást, így visszavonással és újrajelöléssel sem lehet valakit újra és újra zaklatni. */
const FRIEND_STATUS = {
    asked: 'Jelölés',
    friends: 'Barát',
    declined: 'Elutasítva',
    withdrawn: 'Visszavonva',
    declinedAndWithdrawn: 'Elutasítva, visszavonva',
    ended: 'Megszakítva'
};
const findFriendRow = (rows, a, b) =>
    rows.findIndex(
        (row) => (row[FRIEND.from] === a && row[FRIEND.to] === b) || (row[FRIEND.from] === b && row[FRIEND.to] === a)
    );

// Az én szememmel: friend – barát · sent – én jelöltem · asked – ő jelölt engem · '' – semmi
function friendState(row, email) {
    const status = row?.[FRIEND.status];
    const isFromMe = row?.[FRIEND.from] === email;
    if (status === FRIEND_STATUS.friends) return 'friend';
    if (status === FRIEND_STATUS.asked) return isFromMe ? 'sent' : 'asked';
    return status === FRIEND_STATUS.declined && isFromMe ? 'sent' : '';
}
const friendStates = (rows, email) =>
    new Map(
        rows
            .filter((row) => row[FRIEND.from] === email || row[FRIEND.to] === email)
            .map((row) => [row[FRIEND.from] === email ? row[FRIEND.to] : row[FRIEND.from], friendState(row, email)])
    );
const friendCells = (index, record) => ({
    sheet: SHEET.friends,
    index,
    column: 0,
    values: toRow(FRIEND, { ...record, date: text(isoNow()) })
});

/* --- Értesítések ---
   type: ask, friend, share, cheer – másik emberhez kötődik · vote, idea – ajánlás és ötlet
   reported, report-ok, report-bad, report-done – jelentések · cap, password, 2fa, google – fiók */
const PERSON_NOTICES = ['ask', 'friend', 'share', 'cheer'];

// Ha nem sikerül, a művelet attól még kész, ezért csak a naplóba kerül
async function notify(...notices) {
    const records = notices
        .filter(({ email }) => email?.includes('@'))
        .map(({ email, type, actor, ...data }) => ({
            date: text(isoNow()),
            email: text(email),
            type,
            actor: text(actor),
            data: jsonText(data)
        }));
    if (records.length === 0) return;
    try {
        await appendRecords(SHEET.notices, NOTICE, ...records);
    } catch (error) {
        console.error('Értesítés mentési hiba:', error.message);
    }
}

// Ugyanattól az embertől ugyanarról csak egy értesítés jár (pl. ki-be kapcsolt koccintásnál)
const isKnownNotice = (rows, { email, type, actor, ref }) =>
    rows.some(
        (row) =>
            row[NOTICE.email] === email &&
            row[NOTICE.type] === type &&
            row[NOTICE.actor] === actor &&
            parseJson(row[NOTICE.data], {}).ref === ref
    );

const noticeLimit = () => new Date(Date.now() - NOTICE_DAYS * 24 * 60 * MINUTE).toISOString();
const ownNotices = (rows, email) => {
    const limit = noticeLimit();
    return rows
        .filter((row) => row[NOTICE.email] === email && row[NOTICE.date] > limit)
        .slice(-MAX_NOTICES)
        .reverse();
};
const countUnread = (rows, account) =>
    ownNotices(rows, account[USER.email]).filter((row) => row[NOTICE.date] > (account[USER.noticesSeen] || '')).length;

// --- Fiók törlése ---
// Mely munkalap mely oszlopaiban azonosítja e-mail-cím a felhasználót
const PERSONAL_DATA = [
    { sheet: SHEET.users, emails: [USER.email] },
    { sheet: SHEET.beers, emails: [BEER.email] },
    { sheet: SHEET.drinks, emails: [DRINK.email] },
    { sheet: SHEET.ideas, emails: [IDEA.email], votes: IDEA },
    { sheet: SHEET.recommendations, emails: [RECOMMENDATION.email], votes: RECOMMENDATION },
    { sheet: SHEET.consumptions, emails: [CONSUMPTION.email] },
    { sheet: SHEET.tickets, emails: [TICKET.email] },
    { sheet: SHEET.reports, emails: [REPORT.reporter, REPORT.reportedUser] },
    { sheet: SHEET.winners, emails: [WINNER.email] },
    { sheet: SHEET.beerpong, emails: [BEERPONG.email] },
    { sheet: SHEET.shares, emails: [SHARE.email], votes: SHARE },
    { sheet: SHEET.friends, emails: [FRIEND.from, FRIEND.to] },
    { sheet: SHEET.notices, emails: [NOTICE.email, NOTICE.actor] }
];

// A felhasználó szavazatának visszavonása egy másik felhasználó tartalmáról
function withdrawVoteRequest(sheetId, columns, row, rowIndex, email) {
    const voters = parseList(row[columns.voters]);
    if (!voters.includes(email)) return [];
    const votes = Math.max(0, toNumber(row[columns.votes]) - 1);
    const remaining = JSON.stringify(voters.filter((voter) => voter !== email));
    const values = [{ numberValue: votes }, { stringValue: remaining }].map((value) => ({ userEnteredValue: value }));
    return {
        updateCells: {
            start: { sheetId, rowIndex, columnIndex: columns.votes },
            rows: [{ values }],
            fields: 'userEnteredValue'
        }
    };
}

// --- Sörpong ---
async function readBeerpong() {
    try {
        return await readSheet(SHEET.beerpong, allColumns(BEERPONG));
    } catch (error) {
        if (!/Unable to parse range/i.test(error.message)) throw error;
        return fail(
            500,
            `A(z) '${SHEET.beerpong}' munkalap nem található! Hozd létre a Google Táblázatban (üresen is elég).`,
            { missingSheet: true }
        );
    }
}
const isBeerpongRecord = (row, user, type, id) =>
    row[BEERPONG.email] === user.email && row[BEERPONG.type] === type && row[BEERPONG.id] === String(id);

// --- Eredmények: a feltételek a kliens (js.js) ACHIEVEMENTS listájával egyeznek ---
const SECRET_ACHIEVEMENT = 'easter_pince_titka';
const SPIRITS = ['Pálinka', 'Whisky', 'Vodka', 'Rum', 'Gin', 'Likőr', 'Tequila', 'Brandy'];

// Rang → hány eredmény kell hozzá
const BADGES = { Kezdő: 0, Lelkes: 5, Haladó: 10, Ínyenc: 20, Szakértő: 35, Mester: 50, Legenda: 75 };

function getReachedAchievements(beers, drinks) {
    const all = [...beers, ...drinks];
    const some = (matches) => all.some(matches);
    const beerTypes = (pattern) => beers.filter(({ type }) => pattern.test(type)).length;
    const categories = (...names) => drinks.filter(({ category }) => names.includes(category)).length;
    const average = all.reduce((sum, { avg }) => sum + avg, 0) / (all.length || 1);

    const rules = {
        ...Object.fromEntries([1, 5, 10, 25, 50, 100].map((count) => [`cnt_${count}`, beers.length >= count])),
        ...Object.fromEntries([1, 10, 50].map((count) => [`drk_${count}`, drinks.length >= count])),
        ...Object.fromEntries([10, 50, 200].map((count) => [`total_${count}`, all.length >= count])),
        score_max: some(({ avg }) => avg >= 10),
        score_min: some(({ avg }) => avg > 0 && avg < 2),
        score_perf_look: some(({ look }) => look === 10),
        score_perf_smell: some(({ smell }) => smell === 10),
        score_perf_taste: some(({ taste }) => taste === 10),
        avg_high: all.length > 5 && average > 8,
        avg_low: all.length > 5 && average < 4,
        precision: some(({ avg }) => avg % 1 !== 0),
        type_ipa: beerTypes(/ipa/i) >= 3,
        type_lager: beerTypes(/lager|pils|helles|kölsch/i) >= 5,
        type_stout: beerTypes(/stout|porter|barna/i) >= 3,
        type_fruit: beerTypes(/gyüm|meggy|málna/i) >= 3,
        type_biza: beerTypes(/búza|wheat|weiss|weizen|witbier/i) >= 3,
        cat_wine: categories('Bor') >= 3,
        cat_spirit: categories(...SPIRITS) >= 5,
        type_cocktail: categories('Koktél') >= 3,
        type_champagne: categories('Pezsgő') >= 3,
        type_alcohol_free: all.filter(({ type }) => /nem alkoholos|alkoholmentes/i.test(type)).length >= 3
    };
    return Object.keys(rules).filter((id) => rules[id]);
}

const userActions = {
    // --- Fiók ---
    async REFRESH_USER_DATA(body, user) {
        const [users, shares, notices] = await readSheets(USER_LIST, SHARE_LIST, NOTICE_LIST);
        const row = users.find((account) => account[USER.email] === user.email);
        if (!row) fail(404, 'Felhasználó nem található.');
        const { username, streak, achievements, badge, settings } = toClientUser(row);
        const ownShares = shares.filter((share) => isLiveShare(share) && share[SHARE.email] === user.email);
        return {
            username,
            streak,
            achievements,
            badge,
            settings,
            unread: countUnread(notices, row),
            shares: Object.fromEntries(
                ownShares.map((share) => [share[SHARE.source], { id: share[SHARE.id], shown: readParts(share) }])
            )
        };
    },

    async SET_USERNAME({ username }, user) {
        const name = cleanUsername(username);
        const { rows, index, row } = await getOwnAccount(user);
        if (usernameOf(row) === name) return { message: 'Ez most is a felhasználóneved.', username: name };
        if (isUsernameTaken(rows, name, index)) fail(409, 'Ez a felhasználónév már foglalt, próbálj másikat!');
        if (usernameOf(row)) limitAttempts('username-change', user.email, 5, 24 * 60 * MINUTE);
        await updateUser(index, USER.username, text(name));
        accounts = { loadedAt: 0 };
        return { message: 'Felhasználónév elmentve.', username: name };
    },

    async CHANGE_PASSWORD({ oldPassword, newPassword }, user) {
        if (!oldPassword || !newPassword) fail(400, 'Minden mező kitöltése kötelező!');
        requireStrongPassword(newPassword);
        const clearAttempts = limitAttempts('password', user.email, 10);
        const { index, row } = await getOwnAccount(user);
        if (!(await matchesHash(oldPassword, row[USER.password]))) fail(401, 'A jelenlegi jelszó hibás.');
        clearAttempts();
        row[USER.password] = await hash(newPassword);
        await updateUser(index, USER.password, row[USER.password]);
        accounts = { loadedAt: 0 };
        await notify({ email: user.email, type: 'password' });
        // A többi eszköz kilép, ez a böngésző az új tokennel bejelentkezve marad
        return { message: 'Jelszó sikeresen módosítva!', token: createSession(row) };
    },

    async MANAGE_2FA({ subAction, code, secret }, user) {
        if (subAction === 'GENERATE') {
            const newSecret = authenticator.generateSecret(20);
            const qrCode = await QRCode.toDataURL(authenticator.keyuri(user.email, 'Italapp', newSecret));
            return { secret: newSecret, qrCode };
        }
        if (subAction === 'ENABLE') {
            if (!/^[A-Z2-7]{16,64}$/.test(secret) || !isValid2FACode(code, secret)) {
                fail(400, 'Hibás kód! Próbáld újra.');
            }
            const { index, row } = await getOwnAccount(user);
            if (isTrue(row[USER.twoFactorEnabled])) fail(409, 'A 2FA már be van kapcsolva. Előbb kapcsold ki!');
            await updateUser(index, USER.twoFactorSecret, text(encrypt2FASecret(secret)), 'TRUE');
            await notify({ email: user.email, type: '2fa', isOn: true });
            return { message: '2FA sikeresen bekapcsolva!' };
        }
        if (subAction === 'DISABLE') {
            const { index, row } = await getOwnAccount(user);
            const wasOn = isTrue(row[USER.twoFactorEnabled]);
            if (wasOn) {
                // Elveszett telefon esetén a helyreállító kód is jó
                const input = String(code ?? '').trim();
                if (!input)
                    fail(400, 'A kikapcsoláshoz add meg a 2FA kódot! (Ha nem látod a mezőt, frissítsd az oldalt.)');
                const clearAttempts = limitAttempts('2fa-ki', user.email, 5);
                const isValid =
                    isValid2FACode(input, decrypt2FASecret(row[USER.twoFactorSecret])) ||
                    (await matchesHash(input.toUpperCase(), row[USER.recoveryCode]));
                if (!isValid) fail(400, 'Hibás kód! A 2FA bekapcsolva maradt.');
                clearAttempts();
            }
            await updateUser(index, USER.twoFactorSecret, '', 'FALSE');
            if (wasOn) await notify({ email: user.email, type: '2fa', isOn: false });
            return { message: '2FA kikapcsolva.' };
        }
        return fail(400, 'Ismeretlen művelet.');
    },

    async LINK_GOOGLE_ACCOUNT({ token }, user) {
        const { googleId } = await verifyGoogleToken(token);
        const { rows, index } = await getOwnAccount(user);
        const isTaken = rows.some((row, i) => i !== index && row[USER.googleId] === googleId);
        if (isTaken) fail(409, 'Ez a Google fiók már foglalt!');
        await updateUser(index, USER.googleId, text(googleId));
        await notify({ email: user.email, type: 'google', isOn: true });
        return { message: 'Sikeres összekötés! 🎉' };
    },

    async UNLINK_GOOGLE_ACCOUNT(body, user) {
        const { index, row } = await getOwnAccount(user);
        if (!row[USER.googleId]) fail(400, 'Nincs Google fiók összekötve!');
        await updateUser(index, USER.googleId, '');
        await notify({ email: user.email, type: 'google', isOn: false });
        return { message: 'Google fiók kapcsolat sikeresen bontva! 🔌' };
    },

    async SAVE_SETTINGS({ settings }, user) {
        if (!isPlainObject(settings)) fail(400, 'Nincs beállítás adat.');
        const cell = jsonText(settings, LONG_TEXT);
        const { index } = await getOwnAccount(user);
        await updateUser(index, USER.settings, cell);
        return { message: 'Beállítások mentve.' };
    },

    // Az eredményeket a szerver számolja a felhasználó tételeiből; a kliens csak jelzi, hogy ideje ellenőrizni.
    // Kivétel a titkos eredmény: azt a böngészőben lehet megfejteni, ezért csak a kliens tud róla.
    async UPDATE_ACHIEVEMENTS({ achievements, badge }, user) {
        const [users, beerRows, drinkRows] = await readSheets(
            USER_LIST,
            [SHEET.beers, itemColumns(BEER)],
            [SHEET.drinks, itemColumns(DRINK)]
        );
        const index = users.findIndex((row) => row[USER.email] === user.email);
        if (index === -1) fail(404, 'Felhasználó nem található.');
        const row = users[index];
        const own = (columns, rows) =>
            rows.filter((item) => item[columns.email] === user.email).map((item) => toItem(columns, item));

        const stored = readAchievements(row);
        const earned = Array.isArray(stored?.unlocked) ? stored.unlocked : []; // ami egyszer megvan, törlés után is marad
        const reached = getReachedAchievements(own(BEER, beerRows), own(DRINK, drinkRows));
        const claimed = Array.isArray(achievements?.unlocked) ? achievements.unlocked : [];
        if (claimed.some((item) => item?.id === SECRET_ACHIEVEMENT)) reached.push(SECRET_ACHIEVEMENT);
        const fresh = reached.filter((id) => !earned.some((item) => item.id === id));
        const saved = { ...stored, unlocked: [...earned, ...fresh.map((id) => ({ id, date: localDate() }))] };

        const storedBadge = row[USER.badge] || '';
        const newBadge = String(badge ?? storedBadge);
        const isReachedBadge = saved.unlocked.length >= BADGES[newBadge];
        if (newBadge && newBadge !== storedBadge && !isReachedBadge) fail(403, 'Ezt a rangot még nem érted el!');

        if (fresh.length > 0 || newBadge !== storedBadge) {
            await updateUser(index, USER.achievements, jsonText(saved, 2 * LONG_TEXT), text(newBadge, 50));
        }
        if (fresh.length > 0) await notify({ email: user.email, type: 'cap', ids: fresh });
        return { message: 'Achievements sikeresen mentve!', achievements: saved, badge: newBadge };
    },

    // Minden munkalap egyetlen, oszthatatlan művelettel tisztul: félig törölt fiók nem maradhat
    async DELETE_USER(body, { email }) {
        const list = await readSheetList();
        const targets = PERSONAL_DATA.filter(({ sheet }) => list.has(sheet));
        const contents = await readSheets(
            ...targets.map(({ sheet, emails, votes }) => {
                const lastColumn = Math.max(...emails, votes?.voters ?? 0);
                return [sheet, `A:${columnLetter(lastColumn)}`];
            })
        );

        const requests = targets.flatMap(({ sheet, emails, votes }, i) => {
            const sheetId = list.idOf(sheet);
            const rows = contents[i];
            const withdrawn = votes ? rows.flatMap((row, n) => withdrawVoteRequest(sheetId, votes, row, n, email)) : [];
            const ownRows = rows.flatMap((row, n) => (emails.some((column) => row[column] === email) ? n : []));
            return [...withdrawn, ...deleteRowRequests(sheetId, ownRows)];
        });
        if (requests.length > 0) await applyRequests(requests);
        accounts = { loadedAt: 0 };
        return { message: 'Fiók, adatok, ajánlások és leadott szavazatok sikeresen törölve.' };
    },

    // --- Sörök és italok ---
    async GET_USER_BEERS(body, user) {
        const rows = await readSheet(SHEET.beers, allColumns(BEER));
        await addMissingBeerIds(rows, user);
        return rows.filter((row) => row[BEER.email] === user.email).map((row) => toItem(BEER, row));
    },
    async GET_USER_DRINKS(body, user) {
        const rows = await readSheet(SHEET.drinks, allColumns(DRINK));
        return rows.filter((row) => row[DRINK.email] === user.email).map((row) => toItem(DRINK, row));
    },
    ADD_USER_BEER: (body, user) => addItem(ITEMS.beer, body, user),
    ADD_USER_DRINK: (body, user) => addItem(ITEMS.drink, body, user),
    EDIT_USER_BEER: (body, user) => editItem(ITEMS.beer, body, user),
    EDIT_USER_DRINK: (body, user) => editItem(ITEMS.drink, body, user),
    DELETE_USER_BEER: (body, user) => deleteItem(ITEMS.beer, body, user),
    DELETE_USER_DRINK: (body, user) => deleteItem(ITEMS.drink, body, user),

    // Egy tétel összes változata; az utolsó a mostani
    async GET_ITEM_HISTORY({ kind: name, index }, user) {
        const kind = Object.hasOwn(ITEMS, name) ? ITEMS[name] : fail(400, 'Ismeretlen kategória!');
        const { row } = await findOwnRow(kind, user, index);
        const { now, old } = readHistory(kind.columns, row);
        return { versions: [...old, { ...now, item: versionItem(kind, row) }] };
    },
    // A JSON mentéshez: a tételek előzményei a listák sorrendjében, null, ahol nincs
    async GET_ALL_HISTORY(body, user) {
        const kinds = [ITEMS.beer, ITEMS.drink];
        const sheets = await readSheets(...kinds.map(({ sheet, columns }) => [sheet, allColumns(columns)]));
        const [beers, drinks] = kinds.map(({ columns }, i) =>
            sheets[i]
                .filter((row) => row[columns.email] === user.email)
                .map((row) => readHistory(columns, row))
                .map((history) => (history.old.length ? history : null))
        );
        return { beers, drinks };
    },

    async IMPORT_USER_DATA({ beers, drinks }, user) {
        const kinds = [ITEMS.beer, ITEMS.drink];
        const lists = [beers, drinks].map((list) => (Array.isArray(list) ? list : []));
        const count = lists[0].length + lists[1].length;
        if (count === 0) fail(400, 'Nincs importálható adat!');
        if (count > MAX_IMPORT_ROWS) fail(400, `Egyszerre legfeljebb ${MAX_IMPORT_ROWS} tétel importálható!`);

        const existing = await readSheets(...kinds.map(({ sheet, columns }) => [sheet, itemColumns(columns)]));
        const results = kinds.map((kind, i) => selectNewItems(kind, lists[i], existing[i], user));
        for (const [i, { records }] of results.entries()) {
            if (records.length > 0) await appendRecords(kinds[i].sheet, kinds[i].columns, ...records);
        }

        const [beer, drink] = results;
        const nameless = beer.nameless + drink.nameless;
        return {
            message:
                `Sikeres importálás! (+${beer.records.length} sör, +${drink.records.length} ital). ` +
                `${beer.duplicates + drink.duplicates} duplikáció átugorva.` +
                (nameless ? ` ${nameless} sor kimaradt, mert nincs neve.` : '')
        };
    },

    // --- Fogyasztási napló ---
    async ADD_CONSUMPTION({ beerId, beerName, qty, dlPerGlass }, user) {
        const glasses = Number(qty);
        const size = toNumber(dlPerGlass);
        if (!Number.isInteger(glasses) || glasses < 1 || glasses > 100 || size <= 0 || size > 100) {
            fail(400, 'Érvénytelen mennyiség!');
        }
        const ownBeers = (await readSheet(SHEET.beers, itemColumns(BEER))).filter(
            (row) => row[BEER.email] === user.email
        );
        const beer =
            ownBeers.find((row) => beerId && row[BEER.id] === String(beerId)) ||
            ownBeers.find((row) => row[BEER.beerName] === beerName);
        if (!beer) fail(403, 'Ez a sör nem a te listádban szerepel.');

        const entry = {
            date: timestamp(),
            email: text(user.email),
            beerName: text(beer[BEER.beerName]),
            beerId: text(beer[BEER.id] || beerId),
            qty: glasses,
            dlPerGlass: size,
            totalDl: Math.round(glasses * size * 10) / 10,
            abv: toNumber(beer[BEER.beerPercentage])
        };
        await appendRecords(SHEET.consumptions, CONSUMPTION, entry);
        return { message: 'Fogyasztás rögzítve!' };
    },

    async GET_CONSUMPTIONS(body, user) {
        const rows = await readSheet(SHEET.consumptions, allColumns(CONSUMPTION));
        const entries = rows
            .filter((row) => row[CONSUMPTION.email] === user.email)
            .map((row) => ({
                date: row[CONSUMPTION.date],
                beerName: row[CONSUMPTION.beerName],
                beerId: row[CONSUMPTION.beerId],
                qty: toNumber(row[CONSUMPTION.qty]),
                dlPerGlass: toNumber(row[CONSUMPTION.dlPerGlass]),
                totalDl: toNumber(row[CONSUMPTION.totalDl]),
                abv: toNumber(row[CONSUMPTION.abv])
            }));
        const map = {};
        for (const { beerId, qty, totalDl } of entries) {
            map[beerId] ??= { count: 0, totalDl: 0 };
            map[beerId].count += qty;
            map[beerId].totalDl += totalDl;
        }
        return { map, entries };
    },

    // --- Ötletláda ---
    async SUBMIT_IDEA({ ideaText, isAnonymous }, user) {
        const idea = {
            submitter: isAnonymous ? 'Anonymous' : text(user.name),
            text: text(ideaText, LONG_TEXT) || fail(400, 'Az ötlet nem lehet üres!'),
            timestamp: timestamp(),
            status: IDEA_WAITING,
            date: localDate(),
            email: text(user.email) // névtelen ötletnél is kell, hogy a beküldő törölhesse
        };
        await appendRecords(SHEET.ideas, IDEA, idea);
        return { message: 'Köszönjük az ötleted! 💡' };
    },

    GET_ALL_IDEAS: (body, user) =>
        listContent(VOTABLE.idea, user, (row, index, { name, badge, email }) => {
            const isAnonymous = row[IDEA.submitter] === 'Anonymous';
            return {
                index,
                isAnonymous,
                submitter: (!isAnonymous && name) || row[IDEA.submitter] || 'Névtelen',
                idea: row[IDEA.text] || 'Nincs szöveg',
                timestamp: row[IDEA.timestamp] || '',
                status: row[IDEA.status] || IDEA_WAITING,
                date: row[IDEA.date] || '',
                email: user.isAdmin ? email : undefined,
                badge: isAnonymous ? '' : badge
            };
        }),

    // A kliens a saját, még meg nem valósított ötletei közti sorszámot küldi
    async DELETE_USER_IDEA({ index }, user) {
        const rows = await readSheet(SHEET.ideas, allColumns(IDEA));
        const ownPending = rows.flatMap((row, i) =>
            i > 0 && row[IDEA.email] === user.email && row[IDEA.status] !== IDEA_DONE ? i : []
        );
        const target = ownPending[toIndex(index)] ?? fail(400, 'Érvénytelen index vagy már nem törölhető!');
        await deleteRows(SHEET.ideas, [target]);
        return { message: 'Ötlet és a hozzá tartozó szavazatok sikeresen törölve!' };
    },

    // --- Ajánlások ---
    async ADD_RECOMMENDATION({ itemName, itemType, category, description, isAnonymous }, user) {
        if (!itemName || !itemType) fail(400, 'Név és típus kötelező!');
        const recommendation = {
            date: timestamp(),
            name: text(user.name),
            email: text(user.email),
            itemName: text(itemName),
            itemType: text(itemType),
            description: text(description, LONG_TEXT),
            anonymous: isAnonymous ? 'TRUE' : 'FALSE',
            category: text(category || 'Egyéb'),
            edited: 'FALSE'
        };
        await appendRecords(SHEET.recommendations, RECOMMENDATION, recommendation);
        return { message: 'Ajánlás sikeresen beküldve! 📢' };
    },

    // A barátok ajánlásai előre kerülnek, azon belül a szavazatok döntenek
    async GET_RECOMMENDATIONS(body, user) {
        const list = await listContent(VOTABLE.recommendation, user, (row, originalIndex, { name, badge }) => {
            const isAnon = isTrue(row[RECOMMENDATION.anonymous]);
            return {
                originalIndex,
                isAnonymous: isAnon,
                date: (row[RECOMMENDATION.date] || '').slice(0, 10),
                submitter: isAnon ? 'Anonymus 🕵️' : name || row[RECOMMENDATION.name] || 'Ismeretlen',
                badge: isAnon ? '' : badge,
                itemName: row[RECOMMENDATION.itemName],
                type: row[RECOMMENDATION.itemType],
                description: row[RECOMMENDATION.description] || '',
                isAnon,
                category: row[RECOMMENDATION.category] || 'Egyéb',
                isEdited: isTrue(row[RECOMMENDATION.edited])
            };
        });
        return list.sort((a, b) => b.isFriend - a.isFriend);
    },

    async EDIT_RECOMMENDATION({ originalIndex, itemName, itemType, category, description, isAnonymous }, user) {
        if (!itemName || !itemType) fail(400, 'Név és típus kötelező!');
        const values = [
            text(itemName),
            text(itemType),
            text(description, LONG_TEXT),
            isAnonymous ? 'TRUE' : 'FALSE',
            text(category || 'Egyéb'),
            'TRUE' // módosítva
        ];
        const index = await getOwnRecommendation(originalIndex, user);
        await writeCells({ sheet: SHEET.recommendations, index, column: RECOMMENDATION.itemName, values });
        return { message: 'Ajánlás sikeresen módosítva!' };
    },

    async DELETE_USER_RECOMMENDATION({ originalIndex }, user) {
        await deleteRows(SHEET.recommendations, [await getOwnRecommendation(originalIndex, user)]);
        return { message: 'Ajánlás és a hozzá tartozó szavazatok sikeresen törölve!' };
    },

    // --- Szavazás és jelentés ---
    async VOTE_CONTENT({ type, index: rawIndex, isUpvote }, user) {
        const target = Object.hasOwn(VOTABLE, type) ? VOTABLE[type] : fail(400, 'Ismeretlen típus');
        const { sheet, columns } = target;
        const { index, row, others } = await getContentRow(target, rawIndex, NOTICE_LIST);
        const voters = parseList(row[columns.voters]);
        const hasVoted = voters.includes(user.email);
        const voted = typeof isUpvote === 'boolean' ? isUpvote : !hasVoted; // ismételt kérés sem fordítja vissza
        const currentCount = toNumber(row[columns.votes]);
        if (voted === hasVoted) return { message: 'Szavazat rögzítve', newCount: currentCount, voted };

        const newCount = Math.max(0, currentCount + (voted ? 1 : -1));
        const newVoters = voted ? [...voters, user.email] : voters.filter((email) => email !== user.email);
        await writeCells({ sheet, index, column: columns.votes, values: [newCount, jsonText(newVoters)] });

        // A szerző megtudja, hogy szavazatot kapott, de azt nem, hogy kitől
        const name = String(row[type === 'idea' ? IDEA.text : RECOMMENDATION.itemName] || '').slice(0, 150);
        const email = row[columns.email];
        const notice = { email, type: 'vote', actor: user.email, ref: `${type} ${name}`, kind: type, name };
        if (voted && email !== user.email && !isKnownNotice(others[0], notice)) {
            await notify({ ...notice, total: newCount });
        }
        return { message: 'Szavazat rögzítve', newCount, voted };
    },

    async REPORT_CONTENT({ type, contentId, reason }, user) {
        if (!String(reason ?? '').trim()) fail(400, 'Indoklás kötelező!');
        const target = Object.hasOwn(REPORTABLE, type) ? REPORTABLE[type] : fail(400, 'Ismeretlen tartalom típus!');
        limitAttempts('report', user.email, 30, 60 * MINUTE);
        const { index, row, others } = await getContentRow(target, contentId, NOTICE_LIST);
        const reportedUser = row[target.columns.email] || fail(404, 'A jelentett felhasználó nem található.');
        const isShared = target.columns === SHARE;
        const excerpt = isShared ? shareName(row) : String(row[target.columns[target.nameField]] || '').slice(0, 150);
        const report = {
            date: new Date().toLocaleString('hu-HU', { timeZone: TIME_ZONE }),
            reporter: text(user.email),
            type,
            content: text(`#${isShared ? row[SHARE.id] : index} – ${excerpt}`),
            reportedUser: text(reportedUser),
            reason: text(reason, LONG_TEXT),
            status: 'Nyitott'
        };
        await appendRecords(SHEET.reports, REPORT, report);

        // A jelentett ember értesül róla, de azt nem tudja meg, ki jelentette
        const notice = { email: reportedUser, type: 'reported', actor: user.email, ref: `${type} ${excerpt}` };
        if (reportedUser !== user.email && !isKnownNotice(others[0], notice)) {
            await notify({ ...notice, kind: type, name: excerpt });
        }
        return { message: 'Jelentés elküldve a moderátoroknak. Köszönjük az éberséget! 🛡️' };
    },

    // --- Közösség: megosztott tesztek ---
    async GET_COMMUNITY(body, user) {
        const [shares, users, friendRows, notices] = await readSheets(ALL_SHARES, USER_LIST, FRIEND_LIST, NOTICE_LIST);
        const people = new Map(
            users.filter(isInCommunity).map((row) => [row[USER.email], { row, person: toPerson(row) }])
        );
        const posts = shares
            .filter((row) => isLiveShare(row) && people.has(row[SHARE.email]))
            .slice(-MAX_FEED)
            .flatMap((row) => toClientShare(row, user, people.get(row[SHARE.email]).person))
            .reverse();
        const friends = [...friendStates(friendRows, user.email)]
            .filter(([email, state]) => state && people.has(email))
            .map(([email, state]) => ({ ...people.get(email).person, state }));

        // Amit már nem lehet visszavonni, a táblázatból is eltűnik
        const expired = shares.flatMap((row, index) =>
            row[SHARE.email] === user.email && row[SHARE.removed] && !isWithin(row[SHARE.removed], UNDO_MINUTES)
                ? emptyShare(index)
                : []
        );
        if (expired.length > 0) await writeCells(...expired);

        const own = users.find((row) => row[USER.email] === user.email) || [];
        return { posts, friends, unread: countUnread(notices, own) };
    },

    // Egy tesztnek egy megosztása lehet: ha már kint van, csak az változik, mi látszik belőle
    async SHARE_ITEM({ kind: name, index: rawIndex, shown }, user) {
        const kind = Object.hasOwn(ITEMS, name) ? ITEMS[name] : fail(400, 'Ismeretlen kategória!');
        await requireUsername(user);
        const { index, row, others } = await findOwnRow(kind, user, rawIndex, SHARE_LIST, FRIEND_LIST);
        const [shares, friendRows] = others;
        const { sheet, columns, nameField } = kind;
        const parts = text(partsCell(shown));
        const item = jsonText(sharedItem(kind, row));

        const existing = findShare(shares, user, row[columns.id]);
        if (existing >= 0) {
            const cell = (column, value) => ({ sheet: SHEET.shares, index: existing, column, values: [value] });
            await writeCells(cell(SHARE.shown, parts), cell(SHARE.item, item));
            const { [SHARE.id]: id, [SHARE.source]: source } = shares[existing];
            return { message: 'Elmentve.', id, source, isNew: false };
        }

        limitAttempts('share', user.email, 60, 60 * MINUTE);
        const source = row[columns.id] || newId(); // a régi italoknak még nincs azonosítójuk
        if (!row[columns.id]) await writeCells({ sheet, index, column: columns.id, values: [text(source)] });
        const id = newId();
        await appendRecords(SHEET.shares, SHARE, {
            id: text(id),
            date: text(isoNow()),
            email: text(user.email),
            kind: name,
            source: text(source),
            shown: parts,
            item,
            votes: 0
        });
        const friends = [...friendStates(friendRows, user.email)].filter(([, state]) => state === 'friend');
        const testName = String(row[columns[nameField]] || '').slice(0, 150);
        await notify(
            ...friends.map(([email]) => ({ email, type: 'share', actor: user.email, ref: id, name: testName }))
        );
        return { message: 'Kint van a közösségben!', id, source, isNew: true };
    },

    async EDIT_SHARE({ id, shown }, user) {
        const { index } = await getOwnShare(id, user);
        await writeCells({ sheet: SHEET.shares, index, column: SHARE.shown, values: [text(partsCell(shown))] });
        return { message: 'Elmentve.' };
    },

    // Azonnal eltűnik a többiek elől, de egy ideig még visszavonható
    async UNSHARE({ id }, user) {
        const { index, row } = await getOwnShare(id, user);
        if (isLiveShare(row)) {
            await writeCells({ sheet: SHEET.shares, index, column: SHARE.removed, values: [text(isoNow())] });
        }
        return { message: 'Törölted a közösségből.' };
    },
    async RESTORE_SHARE({ id }, user) {
        const { rows, index, row } = await getOwnShare(id, user);
        if (!isLiveShare(row)) {
            const isLate = !isWithin(row[SHARE.removed], UNDO_MINUTES);
            if (isLate || findShare(rows, user, row[SHARE.source]) >= 0) fail(409, 'Ezt már nem lehet visszavonni.');
            await writeCells({ sheet: SHEET.shares, index, column: SHARE.removed, values: [''] });
        }
        return { message: 'Újra kint van a közösségben.' };
    },

    async CHEER_SHARE({ id, isCheered }, user) {
        await requireUsername(user);
        const { index, row, others } = await getContentRow(REPORTABLE.Megosztás, id, NOTICE_LIST);
        const owner = row[SHARE.email];
        if (owner === user.email) fail(400, 'A saját tesztedre nem koccinthatsz.');
        const voters = parseList(row[SHARE.voters]).filter((email) => email !== user.email);
        if (isCheered === true) voters.push(user.email);
        await writeCells({
            sheet: SHEET.shares,
            index,
            column: SHARE.votes,
            values: [voters.length, jsonText(voters)]
        });
        const notice = { email: owner, type: 'cheer', actor: user.email, ref: id };
        if (isCheered === true && !isKnownNotice(others[0], notice)) await notify({ ...notice, name: shareName(row) });
        return { cheers: voters.length, isCheered: isCheered === true };
    },

    // --- Barátok ---
    // Jelölés azonosító vagy felhasználónév alapján; ha ő már jelölt engem, ezzel elfogadom
    async ADD_FRIEND({ id, username }, user) {
        await requireUsername(user);
        limitAttempts('friend', user.email, 60, 60 * MINUTE);
        const [users, rows] = await readSheets(USER_LIST, FRIEND_LIST);
        const key = usernameKey(String(username ?? '').trim());
        const target = id
            ? findPerson(users, id)
            : ((key && users.find((row) => isInCommunity(row) && usernameKey(usernameOf(row)) === key)) ??
              fail(404, 'Nincs ilyen felhasználó.'));
        if (!target) fail(400, 'Írd be, kit jelölnél!');
        const email = target[USER.email];
        if (email === user.email) fail(400, 'Saját magadat nem jelölheted.');

        const index = findFriendRow(rows, user.email, email);
        const row = rows[index];
        const status = row?.[FRIEND.status];
        const isFromMe = row?.[FRIEND.from] === user.email;
        const save = (from, to, newStatus) => {
            const record = { from: text(from), to: text(to), status: newStatus };
            return row
                ? writeCells(friendCells(index, record))
                : appendRecords(SHEET.friends, FRIEND, { ...record, date: text(isoNow()) });
        };
        const answer = (state, isAccepted = false) => ({ person: toPerson(target), state, isAccepted });

        const state = friendState(row, user.email);
        if (state === 'friend' || state === 'sent') return answer(state);

        const wasAsked = !isFromMe && [FRIEND_STATUS.asked, FRIEND_STATUS.declined].includes(status);
        if (wasAsked) {
            await save(email, user.email, FRIEND_STATUS.friends);
            await notify({ email, type: 'friend', actor: user.email });
            return answer('friend', true);
        }
        const isUndo =
            status === FRIEND_STATUS.ended &&
            row[FRIEND.endedBy] === user.email &&
            isWithin(row[FRIEND.date], UNDO_MINUTES);
        if (isUndo) {
            await save(row[FRIEND.from], row[FRIEND.to], FRIEND_STATUS.friends);
            return answer('friend');
        }
        if (isFromMe && status === FRIEND_STATUS.declinedAndWithdrawn) {
            await save(user.email, email, FRIEND_STATUS.declined);
            return answer('sent');
        }
        const isRepeated = isFromMe && status === FRIEND_STATUS.withdrawn && isWithin(row[FRIEND.date], 24 * 60);
        await save(user.email, email, FRIEND_STATUS.asked);
        if (!isRepeated) await notify({ email, type: 'ask', actor: user.email });
        return answer('sent');
    },

    // Barátság vége, a saját jelölés visszavonása vagy a másik jelölésének elutasítása
    async REMOVE_FRIEND({ id }, user) {
        const [users, rows] = await readSheets(USER_LIST, FRIEND_LIST);
        const target = findPerson(users, id);
        const index = findFriendRow(rows, user.email, target[USER.email]);
        const row = rows[index];
        const isFromMe = row?.[FRIEND.from] === user.email;
        const newStatus = {
            [FRIEND_STATUS.friends]: FRIEND_STATUS.ended,
            [FRIEND_STATUS.asked]: isFromMe ? FRIEND_STATUS.withdrawn : FRIEND_STATUS.declined,
            [FRIEND_STATUS.declined]: isFromMe && FRIEND_STATUS.declinedAndWithdrawn
        }[row?.[FRIEND.status]];
        if (newStatus) {
            const [from, to] = row;
            const endedBy = newStatus === FRIEND_STATUS.ended ? text(user.email) : '';
            await writeCells(friendCells(index, { from: text(from), to: text(to), status: newStatus, endedBy }));
        }
        return { person: toPerson(target), state: '' };
    },

    // --- Értesítések ---
    // A megnyitással mind olvasottá válik; a válaszban még látszik, melyik volt új
    async GET_NOTICES(body, user) {
        const [rows, users, friendRows] = await readSheets(NOTICE_LIST, USER_LIST, FRIEND_LIST);
        const ownIndex = users.findIndex((row) => row[USER.email] === user.email);
        if (ownIndex === -1) fail(404, 'Felhasználó nem található.');
        const seen = users[ownIndex][USER.noticesSeen] || '';
        const accountOf = new Map(users.filter(isInCommunity).map((row) => [row[USER.email], row]));
        const own = ownNotices(rows, user.email);

        const notices = own.flatMap((row) => {
            const type = row[NOTICE.type];
            const isPersonal = PERSON_NOTICES.includes(type);
            const actor = accountOf.get(row[NOTICE.actor]);
            if (isPersonal && !actor) return [];
            const { ref, ...data } = parseJson(row[NOTICE.data], {});
            const friendRow = friendRows[findFriendRow(friendRows, user.email, row[NOTICE.actor])];
            return {
                ...data,
                type,
                date: row[NOTICE.date],
                isNew: row[NOTICE.date] > seen,
                ...(isPersonal && { by: toPerson(actor), post: ref }),
                ...(type === 'ask' && { state: friendState(friendRow, user.email) })
            };
        });

        const latest = own[0]?.[NOTICE.date];
        if (latest > seen) await updateUser(ownIndex, USER.noticesSeen, text(latest));
        const limit = noticeLimit();
        const expired = rows.flatMap((row, i) =>
            row[NOTICE.email]?.includes('@') && row[NOTICE.date] < limit ? i : []
        );
        if (expired.length >= 200) await deleteRows(SHEET.notices, expired);
        return { notices };
    },

    // --- Toplista és nyilvános profil ---
    async GET_LEADERBOARD(body, user) {
        const [users, ratingsOf] = await Promise.all([readUsers(), loadRatings()]);
        const leaderboard = users
            .filter((row) => row[USER.name] && row[USER.email]?.includes('@'))
            .filter((row) => !isTrue(row[USER.banned]) && isProfilePublic(row))
            .map((row) => ({
                publicId: getPublicId(row[USER.email]),
                name: displayName(row),
                badge: visibleBadge(row),
                ...summarizeProfile(row, ratingsOf(row[USER.email])),
                isMe: row[USER.email] === user.email
            }))
            .filter(({ totalCount }) => totalCount > 0)
            .sort((a, b) => b.totalCount - a.totalCount || b.avgScore - a.avgScore);
        return { leaderboard };
    },

    async GET_PUBLIC_PROFILE({ publicId }, user) {
        if (!publicId) fail(400, 'Hiányzó profil azonosító.');
        const [users, ratingsOf] = await Promise.all([readUsers(), loadRatings()]);
        const row = users.find((r) => r[USER.email]?.includes('@') && getPublicId(r[USER.email]) === publicId);
        if (!row || isTrue(row[USER.banned])) fail(404, 'A profil nem található.');
        const isMe = row[USER.email] === user.email;
        const isPublic = isProfilePublic(row);
        if (!isPublic && !isMe) fail(403, 'Ez a profil privát. 🔒'); // a tulajdonosa előnézetben láthatja

        const ratings = ratingsOf(row[USER.email]);
        const beers = ratings.filter(({ kind }) => kind === 'beer');
        const drinks = ratings.filter(({ kind }) => kind === 'drink');
        const topThree = (list) =>
            [...list]
                .sort((a, b) => b.avg - a.avg)
                .slice(0, 3)
                .map(({ name, type, like, avg }) => ({ name, type: type || 'N/A', like, avg }));
        const firstDate = ratings
            .map(({ date }) => date)
            .filter(Boolean)
            .sort()[0];
        return {
            name: displayName(row),
            badge: visibleBadge(row),
            isMe,
            isPublic,
            stats: {
                ...summarizeProfile(row, ratings),
                favType: mostCommon(beers.map(({ type }) => type)),
                favLocation: mostCommon(beers.map(({ location }) => location)),
                firstDate: firstDate?.slice(0, 10) ?? null
            },
            topBeers: topThree(beers),
            topDrinks: topThree(drinks)
        };
    },

    // --- Sörpong: mindenki csak a saját sorait éri el ---
    async BEERPONG_GET(body, user) {
        const result = { roster: null, games: [], tournaments: [] };
        const seen = new Set();
        for (const row of await readBeerpong()) {
            const type = row[BEERPONG.type];
            const key = `${type} ${row[BEERPONG.id]}`;
            const data = row[BEERPONG.email] === user.email && !seen.has(key) && parseJson(row[BEERPONG.data], null);
            if (!data) continue;
            seen.add(key);
            if (type === 'roster') result.roster = data;
            else if (type === 'game') result.games.push(data);
            else if (type === 'tournament') result.tournaments.push(data);
        }
        return result;
    },

    // Meglévő azonosítónál felülír, így az ismételten elküldött mentés sem duplikál
    async BEERPONG_SAVE({ type, id, data }, user) {
        if (!['roster', 'game', 'tournament'].includes(type)) fail(400, 'Ismeretlen sörpong adattípus!');
        if (!data || typeof data !== 'object') fail(400, 'Hiányzó vagy hibás adat!');
        const recordId = String(id || (type === 'roster' ? 'roster' : Date.now()));
        const record = {
            email: text(user.email),
            type,
            id: text(recordId),
            date: timestamp(),
            data: jsonText(data)
        };
        const index = (await readBeerpong()).findIndex((row) => isBeerpongRecord(row, user, type, recordId));
        if (index === -1) await appendRecords(SHEET.beerpong, BEERPONG, record);
        else await writeCells({ sheet: SHEET.beerpong, index, column: 0, values: toRow(BEERPONG, record) });
        return { message: 'Sörpong adat mentve! 🏓', id: recordId };
    },

    async BEERPONG_DELETE({ type, id }, user) {
        if (!['game', 'tournament'].includes(type) || !id) fail(400, 'Hiányzó vagy hibás törlési adatok!');
        const indexes = (await readBeerpong()).flatMap((row, i) => (isBeerpongRecord(row, user, type, id) ? i : []));
        if (indexes.length === 0) fail(404, 'A törlendő elem nem található.');
        await deleteRows(SHEET.beerpong, indexes);
        return { message: 'Sikeresen törölve! 🗑️' };
    }
};

// ============================================================
// 5/c. ADMIN MŰVELETEK
// ============================================================

const isClosedReport = (row) => (row[REPORT.status] || '').startsWith(REPORT_CLOSED);
const closeReport = (index, status) => ({ sheet: SHEET.reports, index, column: REPORT.status, values: [status] });

// A jelentett megosztás sorszáma; más tartalomnál vagy ha már nincs kint, -1
const REPORT_CONTENT_PATTERN = /^#(\S+) – (.*)$/s;
function findReportedShare(report, shares) {
    const [, id] = REPORT_CONTENT_PATTERN.exec(report?.[REPORT.content] || '') || [];
    if (report?.[REPORT.type] !== 'Megosztás' || !id) return -1;
    return shares.findIndex((row) => isShare(row) && row[SHARE.id] === id);
}

// A döntésről a jelentett és a jelentő is értesül. result: ok – maradhat · removed – levettük · warned – figyelmeztetés
function notifyAboutReport(report, result, data = {}) {
    if (!report?.[REPORT.reportedUser]) return null;
    const [, , name = ''] = REPORT_CONTENT_PATTERN.exec(report[REPORT.content] || '') || [];
    const details = { kind: report[REPORT.type], name, result, ...data };
    return notify(
        { email: report[REPORT.reportedUser], type: result === 'ok' ? 'report-ok' : 'report-bad', ...details },
        { email: report[REPORT.reporter], type: 'report-done', kind: details.kind, name, result }
    );
}

const adminActions = {
    async GET_SUPPORT_TICKETS() {
        const rows = await readSheet(SHEET.tickets, allColumns(TICKET));
        return rows
            .flatMap((row, originalIndex) => {
                if (row.length === 0 || (originalIndex === 0 && row[TICKET.date] === 'Dátum')) return [];
                const [date, name, email, subject, message, status] = row;
                return { originalIndex, date, name, email, subject, message, status: status || TICKET_STATUSES[0] };
            })
            .reverse();
    },

    // A kliens a hibajegyek állapotát és a bejelentések elvetését is ezzel küldi
    async UPDATE_TICKET_STATUS({ originalIndex, newStatus }) {
        const index = toIndex(originalIndex);
        if (String(newStatus).startsWith(REPORT_CLOSED)) {
            const report = (await readSheet(SHEET.reports, allColumns(REPORT)))[index];
            await writeCells(closeReport(index, text(newStatus, 50)));
            if (report && !isClosedReport(report)) await notifyAboutReport(report, 'ok');
        } else if (TICKET_STATUSES.includes(newStatus)) {
            await writeCells({ sheet: SHEET.tickets, index, column: TICKET.status, values: [newStatus] });
        } else {
            fail(400, 'Ismeretlen státusz!');
        }
        return { message: 'Státusz sikeresen frissítve! ✅' };
    },

    async UPDATE_IDEA_STATUS({ index: rawIndex, newStatus }) {
        const { index, row } = await getContentRow(VOTABLE.idea, rawIndex);
        const status = text(newStatus, 50) || fail(400, 'Hiányzó státusz!');
        await writeCells({ sheet: SHEET.ideas, index, column: IDEA.status, values: [status] });
        if (newStatus === IDEA_DONE && row[IDEA.status] !== IDEA_DONE) {
            await notify({ email: row[IDEA.email], type: 'idea', name: String(row[IDEA.text] || '').slice(0, 150) });
        }
        return { message: 'Státusz sikeresen frissítve! ✅' };
    },

    async GET_MODERATION_TASKS() {
        const rows = await readSheet(SHEET.reports, allColumns(REPORT));
        return rows
            .flatMap((row, index) => {
                if (index === 0 || !row[REPORT.date] || isClosedReport(row)) return [];
                const [date, reporter, type, content, reportedUser, reason, status] = row;
                return { index, date, reporter, type, content, reportedUser, reason, status };
            })
            .reverse();
    },

    // Jelentett megosztás levétele figyelmeztetés nélkül
    async REMOVE_SHARE({ reportIndex }) {
        const index = toIndex(reportIndex);
        const [reports, shares] = await readSheets([SHEET.reports, allColumns(REPORT)], SHARE_LIST);
        const report = reports[index] || [];
        if (isClosedReport(report)) fail(409, 'Ezt a jelentést már lezártad.');
        if (report[REPORT.type] !== 'Megosztás') fail(400, 'Ez a jelentés nem megosztásról szól.');
        const shareIndex = findReportedShare(report, shares);
        await writeCells(
            closeReport(index, `${REPORT_CLOSED} (Levéve)`),
            ...(shareIndex >= 0 ? [emptyShare(shareIndex)] : [])
        );
        await notifyAboutReport(report, 'removed');
        return { message: 'A megosztást levettük a közösségből.' };
    },

    // Figyelmeztetés; a második még érvényes figyelmeztetés kitiltással jár. A jelentett megosztás is lekerül.
    async WARN_USER({ targetEmail, reportIndex }) {
        const [users, reports, shares] = await readSheets(USER_LIST, [SHEET.reports, allColumns(REPORT)], SHARE_LIST);
        const userIndex = users.findIndex((row) => row[USER.email] === targetEmail);
        if (userIndex === -1) fail(404, 'Felhasználó nem található.');
        const report = reportIndex ? toIndex(reportIndex) : null;
        if (report && isClosedReport(reports[report] || [])) fail(409, 'Ezt a jelentést már lezártad.');

        const expiry = new Date();
        expiry.setMonth(expiry.getMonth() - WARNING_MONTHS);
        const warnings = [
            ...parseList(users[userIndex][USER.warnings]).filter(({ date }) => new Date(date) > expiry),
            { date: new Date().toISOString(), reason: 'Admin által jóváhagyott jelentés' }
        ];
        const isBanned = warnings.length >= WARNINGS_UNTIL_BAN;
        const shareIndex = report ? findReportedShare(reports[report], shares) : -1;
        await writeCells(
            {
                sheet: SHEET.users,
                index: userIndex,
                column: USER.warnings,
                values: [jsonText(warnings), isBanned ? 'TRUE' : 'FALSE']
            },
            ...(report ? [closeReport(report, `${REPORT_CLOSED} (Büntetve)`)] : []),
            ...(shareIndex >= 0 ? [emptyShare(shareIndex)] : [])
        );
        accounts = { loadedAt: 0 }; // a kitiltás azonnal életbe lép
        if (report) await notifyAboutReport(reports[report], 'warned', { warnings: warnings.length });
        else await notify({ email: targetEmail, type: 'report-bad', result: 'warned', warnings: warnings.length });
        return {
            message: isBanned
                ? 'Figyelmeztetés kiadva. A felhasználó automatikusan KITILTÁSRA került (2/2). 🚫'
                : 'Figyelmeztetés kiadva.',
            activeWarnings: warnings.length
        };
    }
};

// ============================================================
// 6. BELÉPÉSI PONT
// ============================================================

// A jogosultságot az dönti el, melyik csoportban van a művelet
async function runAction(req) {
    const body = isPlainObject(req.body) ? req.body : {};
    const has = (actions) => Object.hasOwn(actions, body.action);

    if (has(publicActions)) {
        const ip = req.headers['x-real-ip'] || req.headers['x-forwarded-for']?.split(',')[0] || 'ismeretlen';
        return publicActions[body.action](body, ip);
    }
    if (has(userActions)) return userActions[body.action](body, await requireUser(req));
    if (has(adminActions)) {
        const user = await requireUser(req);
        if (!user.isAdmin) fail(403, 'Nincs jogosultságod ehhez a művelethez. 🚫');
        return adminActions[body.action](body);
    }
    return fail(400, 'Ismeretlen művelet.');
}

// Váratlan hibánál a részletek csak a naplóba kerülnek, a felhasználó egy rövid kódot kap, amiből kiderül az oka
function explainError(error) {
    const googleStatus = Number(error.status ?? error.response?.status) || 0;
    if (googleStatus === 429) {
        return { status: 503, message: 'Most túl sokan használják egyszerre az appot. Próbáld újra egy perc múlva!' };
    }
    if (isMissingSheet(error)) {
        const sheets = Object.keys(OWN_SHEETS).join(', ');
        return {
            status: 500,
            message: `Hiányzó munkalap a Google Táblázatban. Hozd létre kézzel, üresen is jó: ${sheets}. (Hibakód: LAP)`
        };
    }
    const code = googleStatus ? `G${googleStatus}` : error.name || 'ISMERETLEN';
    return { status: 500, message: `Szerverhiba történt, kérlek próbáld újra később. (Hibakód: ${code})` };
}

export default async function handler(req, res) {
    if (req.method === 'HEAD') return res.status(204).end(); // a visszaszámláló innen tudja a pontos időt
    if (req.method !== 'POST') return res.status(405).json({ error: `Method ${req.method} Not Allowed` });

    const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
    if (missing.length > 0) {
        console.error('Hiányzó környezeti változók:', missing.join(', '));
        return res.status(500).json({ error: 'Szerveroldali konfigurációs hiba.' });
    }

    res.setHeader('Cache-Control', 'no-store');
    try {
        return res.status(200).json(await runAction(req));
    } catch (error) {
        if (error instanceof ApiError) return res.status(error.status).json({ error: error.message, ...error.details });
        console.error(`API hiba (${req.body?.action}):`, error.stack || error);
        const { status, message } = explainError(error);
        return res.status(status).json({ error: message });
    }
}
