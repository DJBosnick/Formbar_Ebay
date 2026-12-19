const { now } = require("./db");

/**
 * Achievements: things people do on Fbay and Formhire that unlock Color Shop colors for free.
 * Each one is a fixed goal worked out from what's already in the database (sales, purchases,
 * ratings, finished Formhire jobs), so there's nothing random and nothing to farm separately.
 * Once earned it's saved in `achievements` and kept for good, even if (say) a rating is removed.
 *
 * `reward` names the color it unlocks: `kind` is "mascot" or "accent", `color` an id in
 * lib/colors.js whose `unlock` points back here.
 */
const ACHIEVEMENTS = {
    first_buy: { label: "First Purchase", text: "Buy something on Fbay.", goal: 1, stat: "buys", reward: { kind: "mascot", color: "gold24k" } },
    first_sale: { label: "First Sale", text: "Sell something on Fbay.", goal: 1, stat: "sales", reward: { kind: "accent", color: "aurora" } },
    first_gig: { label: "First Gig", text: "Finish a Formhire job, or win a Formhire request.", goal: 1, stat: "gigs", reward: { kind: "mascot", color: "aurora" } },
    well_rated: { label: "Well Rated", text: "Get 5 ratings from buyers.", goal: 5, stat: "ratings", reward: { kind: "mascot", color: "holo" } },
    seller_pro: { label: "Seller Pro", text: "Sell 10 things on Fbay.", goal: 10, stat: "sales", reward: { kind: "accent", color: "sunset" } },
};

class Achievements {
    /**
     * @param {Object} opts
     * @param {import("node:sqlite").DatabaseSync} opts.db
     * @param {{notify: Function}} [opts.market] - For telling people when they earn one.
     */
    constructor({ db, market = null }) {
        this.db = db;
        this.market = market;
        db.exec(`CREATE TABLE IF NOT EXISTS achievements (
            user_id INTEGER NOT NULL,
            achievement TEXT NOT NULL,
            earned_at TEXT NOT NULL,
            PRIMARY KEY (user_id, achievement)
        )`);
    }

    /** Whether a table exists (the Formhire tables only exist once Formhire has started). */
    hasTable(name) {
        return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
    }

    /**
     * Counts each goal is measured against.
     * @param {number} userId
     * @returns {{buys: number, sales: number, ratings: number, gigs: number}}
     */
    stats(userId) {
        const n = (sql, ...args) => this.db.prepare(sql).get(...args).n;
        let gigs = 0;
        if (this.hasTable("formhire_orders")) gigs += n("SELECT COUNT(*) AS n FROM formhire_orders WHERE seller_id = ? AND status = 'completed'", userId);
        if (this.hasTable("formhire_requests") && this.hasTable("formhire_entries")) {
            gigs += n("SELECT COUNT(*) AS n FROM formhire_requests r JOIN formhire_entries e ON e.id = r.winner_entry_id WHERE r.status = 'completed' AND e.author_id = ?", userId);
        }
        return {
            buys: n("SELECT COUNT(*) AS n FROM listings WHERE winner_id = ? AND status IN ('sold', 'traded')", userId),
            sales: n("SELECT COUNT(*) AS n FROM listings WHERE seller_id = ? AND status IN ('sold', 'traded')", userId),
            ratings: n("SELECT COUNT(*) AS n FROM feedback WHERE to_id = ?", userId),
            gigs,
        };
    }

    /**
     * Save any achievement this person has newly reached, and tell them about it.
     * @param {number|null} userId
     * @returns {string[]} The ones just earned.
     */
    check(userId) {
        if (!userId) return [];
        const have = new Set(this.db.prepare("SELECT achievement FROM achievements WHERE user_id = ?").all(userId).map((r) => r.achievement));
        if (have.size === Object.keys(ACHIEVEMENTS).length) return [];
        const stats = this.stats(userId);
        const earned = [];
        const insert = this.db.prepare("INSERT OR IGNORE INTO achievements (user_id, achievement, earned_at) VALUES (?, ?, ?)");
        for (const [key, a] of Object.entries(ACHIEVEMENTS)) {
            if (have.has(key) || stats[a.stat] < a.goal) continue;
            if (insert.run(userId, key, now()).changes) earned.push(key);
        }
        for (const key of earned) {
            this.market?.notify(userId, "achievement", `Achievement unlocked: ${ACHIEVEMENTS[key].label}! A new color is waiting for you in the Color Shop.`);
        }
        return earned;
    }

    /** @param {number|null} userId @param {string} key */
    has(userId, key) {
        return Boolean(userId && this.db.prepare("SELECT 1 FROM achievements WHERE user_id = ? AND achievement = ?").get(userId, key));
    }

    /**
     * Every achievement, with this person's progress (checked first, so it's up to date).
     * @param {number|null} userId
     */
    list(userId) {
        this.check(userId);
        const stats = userId ? this.stats(userId) : null;
        const earned = new Map(userId ? this.db.prepare("SELECT achievement, earned_at FROM achievements WHERE user_id = ?").all(userId).map((r) => [r.achievement, r.earned_at]) : []);
        return Object.entries(ACHIEVEMENTS).map(([id, a]) => ({
            id,
            label: a.label,
            text: a.text,
            goal: a.goal,
            progress: stats ? Math.min(a.goal, stats[a.stat]) : 0,
            earned: earned.has(id),
            earnedAt: earned.get(id) ?? null,
            reward: a.reward,
        }));
    }
}

module.exports = { Achievements, ACHIEVEMENTS };
