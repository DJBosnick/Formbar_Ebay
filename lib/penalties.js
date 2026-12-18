// Automatic penalties for not paying.
//
// - Shill bidding (winning an Fbay auction and not paying) or not paying for anything on Fbay or
//   Formhire puts a 1-star rating on the user's account. It counts in their star rating on both
//   sites and shows in their reviews, from "Fbay" or "Formhire".
// - Not paying on Formhire (an order, or a request whose winner wasn't picked in time) also bans
//   the user from Formhire for a week (Admin.banFromFormhire). They can still pay what they owe.

const { now } = require("./db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS auto_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    site TEXT NOT NULL CHECK (site IN ('fbay', 'formhire')),
    kind TEXT NOT NULL,
    ref_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (kind, ref_id)
);
CREATE INDEX IF NOT EXISTS auto_ratings_user ON auto_ratings (user_id);

`;

/** How long not paying on Formhire bans you from it. */
const FORMHIRE_UNPAID_BAN_DAYS = 7;

/** The 1-star ratings the system gives, by kind. */
const KINDS = {
    shill: {
        site: "fbay",
        reason: (t) => `Shill bidding: won "${t}" and didn't pay.`,
    },
    unpaid: { site: "fbay", reason: (t) => `Didn't pay for "${t}".` },
    formhire_order: {
        site: "formhire",
        reason: (t) => `Didn't pay for the Formhire order "${t}".`,
    },
    formhire_request: {
        site: "formhire",
        reason: (t) => `Didn't pay the reward for the Formhire request "${t}".`,
    },
};

class Penalties {
    /** @param {{db: import("node:sqlite").DatabaseSync}} deps */
    constructor({ db }) {
        this.db = db;
        this.db.exec(SCHEMA);
    }

    /**
     * Give a user a 1-star rating for not paying. Only one per sale, order or request.
     * @param {number} userId
     * @param {keyof KINDS} kind
     * @param {number} refId - The listing, order or request.
     * @param {string} title - What it was, for the reason.
     * @returns {boolean} Whether a new rating was added.
     */
    rate(userId, kind, refId, title) {
        const k = KINDS[kind];
        if (!k || !Number.isSafeInteger(Number(userId)) || Number(userId) <= 0) return false;
        const r = this.db
            .prepare("INSERT OR IGNORE INTO auto_ratings (user_id, site, kind, ref_id, title, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .run(userId, k.site, kind, refId, String(title || "").slice(0, 120), k.reason(title).slice(0, 200), now());
        return r.changes > 0;
    }

    /** @param {number} userId @returns {number} */
    count(userId) {
        return this.db.prepare("SELECT COUNT(*) AS n FROM auto_ratings WHERE user_id = ?").get(userId).n;
    }

    /**
     * The 1-star ratings, shaped like reviews.
     * @param {number} userId
     */
    list(userId, limit = 30) {
        return this.db
            .prepare("SELECT * FROM auto_ratings WHERE user_id = ? ORDER BY id DESC LIMIT ?")
            .all(userId, limit)
            .map((r) => ({
                stars: 1,
                auto: true,
                kind: r.kind,
                site: r.site,
                title: r.title,
                reason: r.reason,
                createdAt: r.created_at,
            }));
    }
}

module.exports = { Penalties, FORMHIRE_UNPAID_BAN_DAYS };
