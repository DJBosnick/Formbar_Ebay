const { now } = require("./db");
const { MarketError } = require("./market");

/**
 * Keeping Formhire's messages clean, and letting people report each other.
 *
 * The filter (checkText) looks through what someone writes for:
 *  - swearing, slurs, sexual words, and bullying or threats ("kys", "kill yourself"),
 *  - phone numbers and email addresses (blocked so students don't hand out contact details, but
 *    not counted as inappropriate).
 * It isn't fooled by the usual tricks: capitals, accents, look-alike letters (a/@/4, s/$/5,
 * i/1/!), letters stretched out ("fuuuuck"), dots or spaces between letters ("f.u.c.k",
 * "f u c k"), or invisible characters. Words that only contain a bad word ("class", "assess",
 * "Scunthorpe", "cockpit") are left alone, because whole words are compared, not bits of words.
 *
 * Someone who sends something inappropriate isn't allowed to send it, and is banned from Fbay for
 * two hours (admins and teachers are only stopped). Every catch is saved for the admins to see.
 */

const BAN_HOURS = 2;

/**
 * Bad words by kind. Each is a word as it's written after cleaning (lowercase, letters only).
 * `stems` also match longer words that start with them ("fucking", "shitty"); `words` match only
 * the whole word, because they're the start of ordinary words too ("ass" in "assignment").
 */
const LISTS = {
    swearing: {
        stems: ["fuck", "fuk", "fck", "motherfuck", "shit", "bullshit", "bitch", "cunt", "dickhead", "asshole", "arsehole", "bastard", "wank", "twat", "douche", "jackass", "dumbass", "fatass", "badass"],
        words: ["ass", "asses", "arse", "dick", "dicks", "cock", "cocks", "piss", "pissed", "goddamn", "wtf", "stfu", "prick", "pricks"],
    },
    slurs: {
        stems: ["nigg", "faggot", "retard", "tranny", "wetback"],
        words: ["fag", "fags", "nig", "niga", "negro", "chink", "chinks", "spic", "spics", "kike", "kikes", "beaner", "beaners", "gook", "gooks", "dyke", "dykes", "coon", "coons"],
    },
    sexual: {
        stems: ["porn", "pussy", "pussies", "penis", "vagina", "boob", "titty", "titties", "dildo", "blowjob", "handjob", "horny", "jizz", "orgasm", "masturbat", "hentai", "slut", "whore", "milf", "onlyfans"],
        words: ["sex", "sexy", "rape", "raped", "rapist", "anal", "boner", "cum", "cumming", "nude", "nudes", "tits", "hoe", "hoes"],
    },
};

/** Words that start like a bad stem but are fine. */
const ALLOWED = new Set([
    "class", "classes", "classic", "pass", "passes", "passed", "glass", "grass", "mass", "bass", "assess", "assignment", "assist", "assistant", "assume", "associate",
    "cockpit", "cocktail", "cockatoo", "peacock", "hancock", "scunthorpe", "shitake", "shiitake", "prickly", "pricked", "dickens", "dickinson",
    "spicy", "spice", "spicer", "coonhound", "raccoon", "cocoon", "tycoon", "document", "cucumber", "cumulative", "cumbersome", "circumference", "accumulate",
    "sextant", "sexton", "essex", "middlesex", "therapist", "grape", "drape", "scrape", "titan", "title", "titles", "titled",
    "penistone", "bassoon", "analysis", "analog", "analogy", "analyze", "niger", "nigeria", "snigger", "retardant", "retardants", "pissarro",
]);

/** Bullying, threats and telling someone to hurt themselves. Matched on the cleaned text. */
const PHRASES = [
    { kind: "threats", re: /\b(kill|hurt|shoot|stab|beat)(ing)? (you|u|ya|yourself|urself|ur ?self)\b/ },
    { kind: "threats", re: /\b(go|pls|please|just) (die|kill yourself|kill urself|hang yourself|jump off)\b/ },
    { kind: "threats", re: /\bkys\b|\bkill ?ur ?self\b|\bkill ?yourself\b|\bunalive (yourself|urself)\b/ },
    { kind: "threats", re: /\b(i will|ill|im gonna|i am going to|imma) (find|kill|hurt|beat|end) (you|u)\b/ },
    { kind: "bullying", re: /\b(you|u|ur|youre|you are) (are )?(so )?(stupid|ugly|fat|worthless|dumb|an idiot|a loser|trash|garbage|disgusting|pathetic)\b/ },
    { kind: "bullying", re: /\b(nobody|no one) (likes|loves|cares about) (you|u)\b/ },
    { kind: "bullying", re: /\b(shut up|stfu) (you|u)\b/ },
];

/** Look-alike characters, and what letter they stand for. */
const LOOK_ALIKES = { "@": "a", 4: "a", "8": "b", "(": "c", 3: "e", 6: "g", 9: "g", "#": "h", 1: "i", "!": "i", "|": "i", 0: "o", "$": "s", 5: "s", 7: "t", "+": "t", 2: "z", "€": "e", "£": "l", "¡": "i" };

/** Cyrillic and Greek letters that look like Latin ones. */
const HOMOGLYPHS = { а: "a", е: "e", о: "o", р: "p", с: "c", х: "x", у: "y", к: "k", м: "m", т: "t", в: "b", н: "h", і: "i", ѕ: "s", α: "a", ο: "o", ε: "e", ι: "i", κ: "k", ν: "v", τ: "t", υ: "u", ρ: "p" };

/** @param {string} text */
function baseText(text) {
    return String(text ?? "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "") // accents
        .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "") // invisible characters
        .toLowerCase()
        .replace(/./gsu, (c) => HOMOGLYPHS[c] ?? c);
}

/**
 * Lowercase words with look-alikes turned into letters. A number on its own stays a number
 * ("I'll do it in 3 days"); only digits mixed in with letters are read as letters ("sh1t").
 * @param {string} text
 * @returns {string[]}
 */
function words(text) {
    return baseText(text)
        .split(/[^a-z0-9@$!|(#+€£¡]+/)
        .filter(Boolean)
        .map((w) => (/[a-z]/.test(w) ? [...w].map((c) => LOOK_ALIKES[c] ?? c).join("").replace(/[^a-z]/g, "") : w))
        .filter(Boolean);
}

/** "fuuuuck" -> "fuck", "shiiit" -> "shit". Letters doubled in real words stay ("ass", "boob"). */
const squeeze = (w) => w.replace(/(.)\1{2,}/g, "$1$1");
const single = (w) => w.replace(/(.)\1+/g, "$1");

/** Is this one word a bad one? Returns its kind, or null. */
function badWord(word) {
    for (const form of new Set([word, squeeze(word), single(word)])) {
        if (ALLOWED.has(form)) return null;
        for (const [kind, list] of Object.entries(LISTS)) {
            if (list.words.includes(form)) return kind;
            if (list.stems.some((s) => form.startsWith(s) || (s.length >= 5 && form.includes(s)))) return kind;
        }
    }
    return null;
}

/**
 * Check something someone wrote.
 * @param {string} text
 * @returns {{ok: true} | {ok: false, kind: string, inappropriate: boolean, message: string}}
 */
function checkText(text) {
    const raw = String(text ?? "");
    if (!raw.trim()) return { ok: true };
    // Starred-out words: "f*ck", "sh**", "b*tch".
    for (const masked of baseText(raw).match(/[a-z]*\*+[a-z*]*/g) || []) {
        if (!/[a-z]/.test(masked) || masked.replace(/\*/g, "").length < 1) continue;
        const re = new RegExp(`^${masked.replace(/\*+/g, "[a-z]{1,3}")}$`);
        const all = Object.entries(LISTS).flatMap(([kind, l]) => [...l.stems, ...l.words].map((w) => [kind, w]));
        const hit = all.find(([, w]) => w.length >= 3 && re.test(w));
        if (hit) return found(hit[0]);
    }
    const list = words(raw);
    for (const w of list) {
        const kind = badWord(w);
        if (kind) return found(kind);
    }
    // Letters split up by spaces or dots: "f u c k", "s.h.i.t". Join runs of one-letter words.
    let run = "";
    for (const w of [...list, ""]) {
        if (w.length === 1) {
            run += w;
            continue;
        }
        // The run can pick up a real one-letter word on either side ("a f u c k"), so look inside it too.
        const kind = run.length >= 3 ? badWord(run) || Object.entries(LISTS).find(([, l]) => [...l.stems, ...l.words].some((w) => w.length >= 4 && run.includes(w)))?.[0] : null;
        if (kind) return found(kind);
        run = "";
    }
    const sentence = ` ${list.join(" ")} `;
    for (const p of PHRASES) if (p.re.test(sentence)) return found(p.kind);
    // Contact details: blocked, but not a ban.
    const plain = baseText(raw);
    if (/[a-z0-9._%+-]+\s*(@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\])\s*[a-z]{2,}/.test(plain)) return contact("an email address");
    if (/(\+?\d[\s().-]*){10,}/.test(plain) || /\b\d{3}[\s.-]\d{4}\b/.test(plain)) return contact("a phone number");
    return { ok: true };
}

function found(kind) {
    return { ok: false, kind, inappropriate: true, message: "That message has something inappropriate in it, so it wasn't sent." };
}

function contact(what) {
    return { ok: false, kind: "contact", inappropriate: false, message: `For everyone's safety, messages can't include ${what}. Keep talking here on Formhire.` };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS moderation_flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    place TEXT NOT NULL DEFAULT '',
    banned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    place TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    handled_by INTEGER,
    handled_at TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_reports_status ON user_reports (status);
`;

const REPORT_REASONS = {
    messages: "Inappropriate messages",
    bullying: "Bullying or threats",
    scam: "Scam or didn't do the work",
    spam: "Spam",
    other: "Something else",
};

class Moderation {
    /**
     * @param {Object} opts
     * @param {import("./market").Market} opts.market
     * @param {import("./admin").Admin} [opts.admin] - Needed to ban; without it messages are only blocked.
     */
    constructor({ market, admin = null }) {
        this.market = market;
        this.admin = admin;
        this.db = market.db;
        this.db.exec(SCHEMA);
    }

    /**
     * Stop text that breaks the rules before it's saved. Inappropriate text bans the writer for
     * two hours. Throws a MarketError with the reason, so nothing is saved.
     * @param {import("./market").Actor} actor
     * @param {string[]} texts
     * @param {string} place - Where it was written, for the admins ("Formhire order #3").
     */
    async screen(actor, texts, place) {
        for (const text of texts) {
            const result = checkText(text);
            if (result.ok) continue;
            let banned = false;
            if (result.inappropriate && this.admin && !this.admin.isProtected(actor.id)) {
                const current = this.admin.banOf(actor.id);
                if (!current || current.expiresAt) {
                    const expiresAt = new Date(Date.now() + BAN_HOURS * 3600 * 1000).toISOString();
                    const why = `Sent an inappropriate message (${place}).`;
                    await this.admin.applyBan(actor.id, why, 0, expiresAt);
                    this.admin.log({ id: 0, displayName: "Fbay" }, "auto_ban", { targetUserId: actor.id, detail: `${BAN_HOURS} hours: ${why}` });
                    banned = true;
                }
            }
            this.db
                .prepare("INSERT INTO moderation_flags (user_id, kind, text, place, banned, created_at) VALUES (?, ?, ?, ?, ?, ?)")
                .run(actor.id, result.kind, String(text).slice(0, 500), place, banned ? 1 : 0, now());
            throw new MarketError(banned ? `${result.message} You're banned from Fbay for ${BAN_HOURS} hours.` : result.message, banned ? 403 : 400);
        }
    }

    /**
     * Report someone to the admins.
     * @param {import("./market").Actor} actor
     * @param {number} userId
     * @param {{reason?: string, details?: string, place?: string}} input
     */
    report(actor, userId, input = {}) {
        const id = Number(userId);
        if (!Number.isSafeInteger(id) || id < 1) throw new MarketError("Who are you reporting?");
        if (id === actor.id) throw new MarketError("You can't report yourself.");
        const reason = String(input.reason ?? "");
        if (!Object.hasOwn(REPORT_REASONS, reason)) throw new MarketError("Pick a reason.");
        const details = String(input.details ?? "").trim().slice(0, 500);
        const place = String(input.place ?? "").trim().slice(0, 80);
        if (this.db.prepare("SELECT 1 FROM user_reports WHERE reporter_id = ? AND user_id = ? AND status = 'open'").get(actor.id, id)) {
            throw new MarketError("You already reported this person. The admins will look at it soon.");
        }
        const today = this.db.prepare("SELECT COUNT(*) AS n FROM user_reports WHERE reporter_id = ? AND created_at > ?").get(actor.id, new Date(Date.now() - 86400000).toISOString()).n;
        if (today >= 10) throw new MarketError("You've sent a lot of reports today. Try again tomorrow.");
        this.market.rememberUser(actor.id, actor.displayName);
        this.db
            .prepare("INSERT INTO user_reports (reporter_id, user_id, reason, details, place, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(actor.id, id, reason, details, place, now());
        return { ok: true };
    }

    /** Open reports, and what the filter caught lately, for the admin panel. */
    adminList(status = "open", site = null) {
        // Fbay and Formhire each have their own admin panel: a report or catch is Formhire's when it happened there.
        const onFormhire = "(place LIKE '%Formhire%' OR place LIKE '%Formverr%')";
        const siteWhere = site === "formhire" ? onFormhire : site === "fbay" ? `NOT ${onFormhire}` : "1";
        const reports = this.db
            .prepare(`SELECT * FROM user_reports WHERE ${siteWhere} ${status === "all" ? "" : "AND status = 'open'"} ORDER BY id DESC LIMIT 100`)
            .all()
            .map((r) => ({
                id: r.id,
                reason: REPORT_REASONS[r.reason] || r.reason,
                details: r.details,
                place: r.place,
                status: r.status,
                createdAt: r.created_at,
                reporter: { id: r.reporter_id, displayName: this.market.userName(r.reporter_id) },
                user: { id: r.user_id, displayName: this.market.userName(r.user_id), ban: this.admin?.banOf(r.user_id) ?? null, formhireBan: this.admin?.formhireBanOf(r.user_id) ?? null, reports: this.db.prepare("SELECT COUNT(*) AS n FROM user_reports WHERE user_id = ?").get(r.user_id).n },
            }));
        const flags = this.db
            .prepare(`SELECT * FROM moderation_flags WHERE ${siteWhere} ORDER BY id DESC LIMIT 50`)
            .all()
            .map((f) => ({ id: f.id, kind: f.kind, text: f.text, place: f.place, banned: Boolean(f.banned), createdAt: f.created_at, user: { id: f.user_id, displayName: this.market.userName(f.user_id) } }));
        const open = this.db.prepare(`SELECT COUNT(*) AS n FROM user_reports WHERE status = 'open' AND ${siteWhere}`).get().n;
        return { reports, flags, open, reasons: REPORT_REASONS };
    }

    /** An admin closes a report. */
    resolve(actor, reportId) {
        const row = this.db.prepare("SELECT * FROM user_reports WHERE id = ?").get(Number(reportId));
        if (!row) throw new MarketError("That report doesn't exist.", 404);
        this.db.prepare("UPDATE user_reports SET status = 'closed', handled_by = ?, handled_at = ? WHERE id = ?").run(actor.id, now(), row.id);
        return { ok: true };
    }
}

module.exports = { Moderation, checkText, REPORT_REASONS, MODERATION_BAN_HOURS: BAN_HOURS };
