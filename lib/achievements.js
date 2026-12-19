const { now } = require("./db");

/**
 * Achievements: things people do on Fbay and Formhire that unlock Color Shop colors for free.
 * Each one is a fixed goal worked out from what's already in the database (sales, purchases,
 * ratings, finished Formhire jobs), so there's nothing random and nothing to farm separately.
 * Once earned it's saved in `achievements` and kept for good, even if (say) a rating is removed.
 *
 * `reward` names the color each one unlocks: `kind` is "mascot" or "accent", `color` an id in
 * lib/colors.js whose `unlock` points back here. They're listed easiest first; the big goals were
 * raised in Dec 2026 so their colors take real work. Anyone who earned one under the old, lower
 * goal keeps it.
 */
const ACHIEVEMENTS = {
    first_buy: { label: "First Purchase", text: "Buy something on Fbay.", goal: 1, stat: "buys", reward: { kind: "mascot", color: "gold24k" } },
    first_sale: { label: "First Sale", text: "Sell something on Fbay.", goal: 1, stat: "sales", reward: { kind: "accent", color: "aurora" } },
    first_gig: { label: "First Gig", text: "Finish a Formhire job, or win a Formhire request.", goal: 1, stat: "gigs", reward: { kind: "mascot", color: "aurora" } },
    open_shop: { label: "Open for Business", text: "Offer a service on Formhire.", goal: 1, stat: "services", reward: { kind: "accent", color: "jade" } },
    ask_away: { label: "Ask Away", text: "Post a request on Formhire.", goal: 1, stat: "requests", reward: { kind: "accent", color: "citrus" } },
    auction_win: { label: "Going, Going, Gone", text: "Win 3 auctions on Fbay.", goal: 3, stat: "auctionWins", reward: { kind: "mascot", color: "storm" } },
    trader: { label: "Trader", text: "Finish 3 trades on Fbay, as either side.", goal: 3, stat: "trades", reward: { kind: "accent", color: "royal" } },
    critic: { label: "Critic", text: "Rate 10 sellers you bought from.", goal: 10, stat: "ratingsGiven", reward: { kind: "accent", color: "twilight" } },
    well_rated: { label: "Well Rated", text: "Get 15 ratings from buyers.", goal: 15, stat: "ratings", reward: { kind: "mascot", color: "holo" } },
    five_stars: { label: "Five Stars", text: "Get 15 five-star ratings on Fbay or Formhire.", goal: 15, stat: "fiveStars", reward: { kind: "mascot", color: "pearl" } },
    big_spender: { label: "Big Spender", text: "Buy 25 things on Fbay.", goal: 25, stat: "buys", reward: { kind: "mascot", color: "copper" } },
    seller_pro: { label: "Seller Pro", text: "Sell 25 things on Fbay.", goal: 25, stat: "sales", reward: { kind: "accent", color: "sunset" } },
    gig_master: { label: "Gig Master", text: "Finish 20 Formhire jobs or won requests.", goal: 20, stat: "gigs", reward: { kind: "mascot", color: "toxic" } },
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
     * @returns {Record<string, number>} buys, sales, ratings, gigs, auctionWins, trades, ratingsGiven, services, requests, fiveStars
     */
    stats(userId) {
        const n = (sql, ...args) => this.db.prepare(sql).get(...args).n;
        let gigs = 0;
        let services = 0;
        let requests = 0;
        let fiveStars = n("SELECT COUNT(*) AS n FROM feedback WHERE to_id = ? AND stars = 5", userId);
        if (this.hasTable("formhire_gigs")) services = n("SELECT COUNT(*) AS n FROM formhire_gigs WHERE seller_id = ?", userId);
        if (this.hasTable("formhire_requests")) requests = n("SELECT COUNT(*) AS n FROM formhire_requests WHERE poster_id = ?", userId);
        if (this.hasTable("formhire_reviews")) fiveStars += n("SELECT COUNT(*) AS n FROM formhire_reviews WHERE seller_id = ? AND stars = 5", userId);
        if (this.hasTable("formhire_orders")) gigs += n("SELECT COUNT(*) AS n FROM formhire_orders WHERE seller_id = ? AND status = 'completed'", userId);
        if (this.hasTable("formhire_requests") && this.hasTable("formhire_entries")) {
            gigs += n("SELECT COUNT(*) AS n FROM formhire_requests r JOIN formhire_entries e ON e.id = r.winner_entry_id WHERE r.status = 'completed' AND e.author_id = ?", userId);
        }
        return {
            buys: n("SELECT COUNT(*) AS n FROM listings WHERE winner_id = ? AND status IN ('sold', 'traded')", userId),
            sales: n("SELECT COUNT(*) AS n FROM listings WHERE seller_id = ? AND status IN ('sold', 'traded')", userId),
            ratings: n("SELECT COUNT(*) AS n FROM feedback WHERE to_id = ?", userId),
            gigs,
            auctionWins: n("SELECT COUNT(*) AS n FROM listings WHERE winner_id = ? AND type = 'auction' AND status = 'sold'", userId),
            trades: n("SELECT COUNT(*) AS n FROM listings WHERE type = 'trade' AND status = 'traded' AND (seller_id = ? OR winner_id = ?)", userId, userId),
            ratingsGiven: n("SELECT COUNT(*) AS n FROM feedback WHERE from_id = ?", userId),
            services,
            requests,
            fiveStars,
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
            const a = ACHIEVEMENTS[key];
            this.market?.notify(userId, "achievement", `Achievement unlocked: ${a.label}!${a.reward ? " A new color is waiting for you in the Color Shop." : ""}`);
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
            reward: a.reward ?? null,
        }));
    }
}

module.exports = { Achievements, ACHIEVEMENTS };
