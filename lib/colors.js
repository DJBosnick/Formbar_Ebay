const { now } = require("./db");
const { MarketError } = require("./market");
const { accentSwatch } = require("./accent");
const { Achievements, ACHIEVEMENTS } = require("./achievements");

/**
 * The Color Shop: people buy colors for Market (the mascot) and for Fbay's accent color with
 * digipogs, then wear whichever ones they own. Purple is Fbay's own color, so it's free for both.
 *
 * - Market's colors are hue shifts of ryan's drawing: every pixel keeps its saturation and
 *   lightness and only its hue turns by `turn` degrees (done in the browser, public/js/colors.js).
 *   The picture itself is never redrawn or resized.
 * - Accent colors turn every purple in Fbay's stylesheets to `hue` (an OKLCH hue), keeping each
 *   color's lightness, so text stays as readable as it is in purple (see lib/accent.js).
 * - Paying works like ads: straight to the Formbar pool (poolId in config.js), with the buyer's PIN.
 *   Fbay never holds the digipogs. Each color is bought once and kept for good.
 * - Prices come from colorShop in config.js.
 */

/** Market's colors. `turn` is how far (in degrees) every pixel's hue turns from her purple (HSL). */
const MASCOT_COLORS = {
    purple: { label: "Purple", turn: 0 },
    pink: { label: "Pink", turn: 55 },
    red: { label: "Red", turn: 95 },
    orange: { label: "Orange", turn: 125 },
    gold: { label: "Gold", turn: 150 },
    green: { label: "Green", turn: -150 },
    teal: { label: "Teal", turn: -100 },
    sky: { label: "Sky", turn: -75 },
    blue: { label: "Blue", turn: -45 },
    // Not sold: each is unlocked by an achievement (lib/achievements.js).
    // Effects rather than plain colors (public/js/colors.js): Gold is shiny metal, Aurora drifts
    // through northern-lights colors in waves, Holo is a moving holographic shimmer.
    gold24k: { label: "Solid Gold", turn: "gold", unlock: "first_buy" },
    aurora: { label: "Aurora", turn: "aurora", unlock: "first_gig" },
    holo: { label: "Holo", turn: "holo", unlock: "well_rated" },
    // Cycles through every hue, over and over. Costs twice as much.
    // Not hue turns: every pixel goes grey, dark (Shadow) or light (Ghost). On Ghost her white face turns black.
    black: { label: "Shadow", turn: "black", price: 30 },
    white: { label: "Ghost", turn: "white", price: 30 },
    rainbow: { label: "Rainbow", turn: "rainbow", special: true },
};

/** Accent colors. `hue` is the OKLCH hue Fbay's purples turn to (Fbay purple is 303). */
const ACCENT_COLORS = {
    purple: { label: "Purple", hue: 303 },
    pink: { label: "Pink", hue: 345 },
    red: { label: "Red", hue: 22 },
    orange: { label: "Orange", hue: 50 },
    green: { label: "Green", hue: 145 },
    teal: { label: "Teal", hue: 185 },
    cyan: { label: "Wii Cyan", hue: 225 },
    blue: { label: "Blue", hue: 262 },
    // Not sold: unlocked by achievements (lib/achievements.js).
    // These two glide back and forth between colors (lib/accent.js SWEEPS).
    aurora: { label: "Aurora", hue: "aurora", unlock: "first_sale" },
    sunset: { label: "Sunset", hue: "sunset", unlock: "seller_pro" },
    // Keeps cycling through every hue. Costs twice as much.
    rainbow: { label: "Rainbow", hue: "rainbow", special: true },
};

const KINDS = { mascot: MASCOT_COLORS, accent: ACCENT_COLORS };
const FREE = "purple";
const DEFAULT_PRICES = { mascot: 20, accent: 40 };

/** @param {*} pin */
function pinValue(pin) {
    const p = String(pin ?? "");
    if (!/^\d{4,6}$/.test(p)) throw new MarketError("Enter a 4-6 digit PIN.");
    return p;
}

/**
 * @param {string} kind
 * @param {string} id
 */
function color(kind, id) {
    const list = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
    if (!list) throw new MarketError("Pick Market's color or the accent color.");
    if (!Object.hasOwn(list, id)) throw new MarketError("That color isn't in the shop.", 404);
    return list[id];
}

/** Market's main purple (HSL 270, 80%, 60%) with its hue turned, as a hex color. */
/** The OKLCH hue Fbay's purples turn to at Formhire with its free accent: green (like the shop's green). */
const FORMHIRE_HUE = 145;

/** Formhire's own colors, which its free "purple" stands for: his green, and its green accent. */
const FORMHIRE_SWATCH = { mascot: "#5cf08f", accent: accentSwatch(FORMHIRE_HUE) };

function mascotSwatch(turn) {
    if (turn === "rainbow") return "conic-gradient(#eb4747, #ebeb47, #47eb47, #47ebeb, #4747eb, #eb47eb, #eb4747)";
    if (turn === "black") return "#3a3a3a";
    if (turn === "white") return "#f2f2f2";
    if (turn === "gold") return "linear-gradient(135deg, #7a4f00, #f5c400 40%, #fff3b0 55%, #d99a00 75%, #7a4f00)";
    if (turn === "aurora") return "linear-gradient(160deg, #31e8a0, #22c7d8, #5b7cff, #b25cff)";
    if (turn === "holo") return "linear-gradient(135deg, #ffb3e6, #b3d9ff, #b3ffd9, #fff2b3, #e0b3ff)";
    const h = (((270 + turn) % 360) + 360) % 360;
    const [s, l] = [0.8, 0.6];
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** The two Color Shops: each site has its own colors on, but a color bought in one is owned in both. */
const SITES = { fbay: "color_wearing", formhire: "color_wearing_formhire" };

/** @param {*} site @returns {"fbay"|"formhire"} */
function siteOf(site) {
    return site === "formhire" ? "formhire" : "fbay";
}

/**
 * The accent hue someone is wearing at a site, for lib/accent.js.
 * @param {string} id
 * @param {"fbay"|"formhire"} [site]
 */
function accentHue(id, site = "fbay") {
    if (!Object.hasOwn(ACCENT_COLORS, id) || id === FREE) return siteOf(site) === "formhire" ? FORMHIRE_HUE : ACCENT_COLORS[FREE].hue;
    return ACCENT_COLORS[id].hue;
}

class ColorShop {
    /**
     * @param {Object} opts
     * @param {import("./market").Market} opts.market
     * @param {import("./formbar").FormbarClient} opts.formbar
     * @param {{mascot?: number, accent?: number, allColors?: number[]}} [opts.prices] - Digipogs for
     *   each color that isn't free, and the user IDs that own every color.
     */
    constructor({ market, formbar, prices = {} }) {
        this.market = market;
        this.formbar = formbar;
        this.db = market.db;
        this.achievements = new Achievements({ db: this.db, market });
        // People who own every color (config.js colorShop.allColors).
        this.allColors = new Set((Array.isArray(prices.allColors) ? prices.allColors : []).map(Number));
        this.prices = {};
        for (const kind of Object.keys(KINDS)) {
            const p = Number(prices[kind] ?? DEFAULT_PRICES[kind]);
            this.prices[kind] = Number.isInteger(p) && p >= 0 ? p : DEFAULT_PRICES[kind];
        }
    }

    /** @param {string} kind @param {string} id */
    price(kind, id) {
        if (id === FREE || KINDS[kind][id]?.unlock) return 0;
        if (Number.isInteger(KINDS[kind][id]?.price)) return KINDS[kind][id].price;
        return KINDS[kind][id]?.special ? this.prices[kind] * 2 : this.prices[kind];
    }

    /**
     * The colors someone has on at a site (purple, the free colors, when signed out). mascotTurn is
     * how far Market's hue turns ("rainbow" when it keeps cycling). At Formhire the free purple
     * means Formhire's own green.
     * @param {number|null} userId
     * @param {"fbay"|"formhire"} [site]
     * @returns {{mascot: string, accent: string, mascotTurn: number|"rainbow"}}
     */
    wearing(userId, site = "fbay") {
        const row = userId ? this.db.prepare(`SELECT mascot, accent FROM ${SITES[siteOf(site)]} WHERE user_id = ?`).get(userId) : null;
        const mascot = row && Object.hasOwn(MASCOT_COLORS, row.mascot) ? row.mascot : FREE;
        const accent = row && Object.hasOwn(ACCENT_COLORS, row.accent) ? row.accent : FREE;
        return { mascot, accent, mascotTurn: MASCOT_COLORS[mascot].turn };
    }

    /** @param {number} userId @param {string} kind @param {string} id */
    owns(userId, kind, id) {
        if (userId && this.allColors.has(Number(userId))) return true;
        const unlock = KINDS[kind]?.[id]?.unlock;
        if (unlock) return this.achievements.has(userId, unlock);
        if (this.price(kind, id) === 0) return true;
        return Boolean(userId && this.db.prepare("SELECT 1 FROM color_owned WHERE user_id = ? AND kind = ? AND color = ?").get(userId, kind, id));
    }

    /**
     * Everything in a site's shop, and (when signed in) what this person owns and wears there.
     * At Formhire the free colors are Formhire's own green.
     * @param {number|null} userId
     * @param {"fbay"|"formhire"} [site]
     */
    catalog(userId, site = "fbay") {
        site = siteOf(site);
        this.achievements.check(userId);
        const list = (kind) =>
            Object.entries(KINDS[kind]).map(([id, c]) => ({
                id,
                ...c,
                ...(c.unlock ? { unlock: { id: c.unlock, label: ACHIEVEMENTS[c.unlock].label, text: ACHIEVEMENTS[c.unlock].text } } : {}),
                ...(site === "formhire" && id === FREE ? { label: "Formhire Green" } : {}),
                swatch: site === "formhire" && id === FREE ? FORMHIRE_SWATCH[kind] : kind === "accent" ? accentSwatch(c.hue) : mascotSwatch(c.turn),
                price: this.price(kind, id),
                owned: userId ? this.owns(userId, kind, id) : id === FREE,
            }));
        return { site, mascot: list("mascot"), accent: list("accent"), wearing: this.wearing(userId, site) };
    }

    /**
     * Buy a color (with the buyer's PIN) and put it on right away at the site it was bought from.
     * It's then owned at both sites.
     * @param {import("./market").Actor} actor
     * @param {string} kind - "mascot" or "accent".
     * @param {string} id
     * @param {string} pin
     * @param {"fbay"|"formhire"} [site]
     */
    async buy(actor, kind, id, pin, site = "fbay") {
        const c = color(kind, id);
        const price = this.price(kind, id);
        const p = price ? pinValue(pin) : null;
        await this.market.withLock(`colors:${actor.id}`, async () => {
            if (this.owns(actor.id, kind, id)) return;
            if (c.unlock) throw new MarketError(`${c.label} can't be bought. Earn the ${ACHIEVEMENTS[c.unlock].label} achievement to unlock it.`, 403);
            const poolId = this.market.taxPoolId;
            if (!poolId) throw new MarketError("The Color Shop is closed: no pool is set up (poolId in config.js).", 503);
            const balance = await this.formbar.balance(actor.auth, actor.id);
            if (balance < price) throw new MarketError(`${c.label} costs ${price} digipogs, but you only have ${balance}.`);
            // Record the color first, so nobody can pay without getting it; it's taken back if the
            // payment doesn't go through.
            this.db
                .prepare("INSERT OR IGNORE INTO color_owned (user_id, kind, color, price, exchange_id, bought_at) VALUES (?, ?, ?, ?, NULL, ?)")
                .run(actor.id, kind, id, price, now());
            let exchangeId;
            try {
                exchangeId = await this.formbar.transfer({
                    auth: actor.auth,
                    fromId: actor.id,
                    pin: p,
                    toId: poolId,
                    toType: "pool",
                    offer: { 0: price },
                    reason: `Fbay Color Shop: ${c.label} ${kind === "mascot" ? "for the mascot" : "accent color"}`,
                });
            } catch (err) {
                this.db.prepare("DELETE FROM color_owned WHERE user_id = ? AND kind = ? AND color = ?").run(actor.id, kind, id);
                throw err;
            }
            this.db.prepare("UPDATE color_owned SET exchange_id = ? WHERE user_id = ? AND kind = ? AND color = ?").run(exchangeId ?? null, actor.id, kind, id);
        });
        return this.wear(actor.id, kind, id, site);
    }

    /**
     * Put on a color this person owns, at one site.
     * @param {number} userId
     * @param {string} kind
     * @param {string} id
     * @param {"fbay"|"formhire"} [site]
     */
    wear(userId, kind, id, site = "fbay") {
        site = siteOf(site);
        color(kind, id);
        if (!this.owns(userId, kind, id)) {
            const unlock = KINDS[kind][id].unlock;
            throw new MarketError(unlock ? `Earn the ${ACHIEVEMENTS[unlock].label} achievement to unlock this color.` : "Buy this color first.", 403);
        }
        const next = { ...this.wearing(userId, site), [kind]: id };
        this.db
            .prepare(`INSERT INTO ${SITES[site]} (user_id, mascot, accent, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET mascot = excluded.mascot, accent = excluded.accent, updated_at = excluded.updated_at`)
            .run(userId, next.mascot, next.accent, now());
        return this.catalog(userId, site);
    }
}

module.exports = { ColorShop, MASCOT_COLORS, ACCENT_COLORS, accentHue };
