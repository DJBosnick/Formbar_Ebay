const { now } = require("./db");
const { MarketError } = require("./market");
const { parseDesignId, designImage } = require("./designs");

/**
 * Formverr: Fbay's services marketplace. People offer a service (a "gig"), such as working on
 * someone's Formbar game or drawing them something, and others order it for digipogs.
 *
 * Money works the Fbay way: Fbay never holds digipogs.
 * - Ordering only checks the buyer's PIN and balance. Nothing is charged.
 * - The seller does the work and sends a delivery.
 * - The buyer approves the delivery and pays with their PIN: the seller gets the price minus the
 *   Fbay sales tax, and the tax goes to the Fbay pool, the same as a Buy It Now purchase.
 * - The buyer can ask for changes instead, which sends the order back to the seller.
 * - A buyer who doesn't pay within `paymentHours` of a delivery can be reported by the seller,
 *   which puts an "unpaid" mark on the buyer's Formverr profile.
 */

const CATEGORIES = {
    games: "Formbar Games",
    art: "Drawings & Art",
    sprites: "Sprites & Game Art",
    coding: "Coding & Bots",
    music: "Music & Sounds",
    other: "Other",
};

const LIMITS = {
    title: 80,
    description: 1500,
    requirements: 500,
    message: 1000,
    link: 300,
    maxPrice: 100000,
    maxDays: 30,
    maxGigs: 20,
    maxOpenOrders: 10,
};

/** How an order goes: each status and who can do what in it. */
const STATUS_LABELS = {
    requested: "Waiting for the seller",
    active: "In progress",
    delivered: "Delivered",
    completed: "Completed",
    cancelled: "Cancelled",
    declined: "Declined",
    unpaid: "Not paid",
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS formverr_gigs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    delivery_days INTEGER NOT NULL,
    picture TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_formverr_gigs_seller ON formverr_gigs (seller_id);

CREATE TABLE IF NOT EXISTS formverr_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gig_id INTEGER NOT NULL,
    buyer_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    price INTEGER NOT NULL,
    delivery_days INTEGER NOT NULL,
    requirements TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'requested',
    due_at TEXT,
    delivered_at TEXT,
    pay_by TEXT,
    completed_at TEXT,
    tax INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_formverr_orders_buyer ON formverr_orders (buyer_id);
CREATE INDEX IF NOT EXISTS idx_formverr_orders_seller ON formverr_orders (seller_id);

CREATE TABLE IF NOT EXISTS formverr_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    author_id INTEGER,
    kind TEXT NOT NULL DEFAULT 'message',
    text TEXT NOT NULL DEFAULT '',
    link TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_formverr_messages_order ON formverr_messages (order_id);

CREATE TABLE IF NOT EXISTS formverr_reviews (
    order_id INTEGER PRIMARY KEY,
    gig_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL,
    buyer_id INTEGER NOT NULL,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_formverr_reviews_gig ON formverr_reviews (gig_id);
`;

/** @param {*} pin */
function pinValue(pin) {
    const p = String(pin ?? "");
    if (!/^\d{4,6}$/.test(p)) throw new MarketError("Enter a 4-6 digit PIN.");
    return p;
}

/**
 * @param {*} value
 * @param {string} name
 * @param {number} max
 * @param {{required?: boolean}} [opts]
 */
function text(value, name, max, { required = false } = {}) {
    const t = String(value ?? "").replace(/\r\n/g, "\n").trim();
    if (required && !t) throw new MarketError(`${name} can't be empty.`);
    if (t.length > max) throw new MarketError(`${name} can be at most ${max} characters.`);
    return t;
}

/** @param {*} value @param {string} name @param {number} min @param {number} max */
function whole(value, name, min, max) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) throw new MarketError(`${name} must be a whole number from ${min} to ${max}.`);
    return n;
}

/** A delivery link: http(s) only. */
function linkValue(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return null;
    if (raw.length > LIMITS.link) throw new MarketError(`Links can be at most ${LIMITS.link} characters.`);
    let url;
    try {
        url = new URL(raw);
    } catch {
        throw new MarketError("That link isn't a web address.");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new MarketError("Links have to start with https://.");
    return url.href;
}

const addHours = (hours) => new Date(Date.now() + hours * 3600 * 1000).toISOString();

class Formverr {
    /**
     * @param {Object} opts
     * @param {import("./market").Market} opts.market
     * @param {import("./formbar").FormbarClient} opts.formbar
     * @param {import("./moderation").Moderation} [opts.moderation] - Checks what people write (see lib/moderation.js).
     */
    constructor({ market, formbar, moderation = null }) {
        this.market = market;
        this.moderation = moderation;
        this.formbar = formbar;
        this.db = market.db;
        this.db.exec(SCHEMA);
    }

    /* Gigs */

    /**
     * Stop inappropriate text before it's saved (and ban whoever wrote it, see lib/moderation.js).
     * @param {import("./market").Actor} actor
     * @param {string[]} texts
     * @param {string} place
     */
    async screen(actor, texts, place) {
        if (this.moderation) await this.moderation.screen(actor, texts, `Formverr ${place}`);
    }

    /** @param {Object} row */
    presentGig(row) {
        const rating = this.db.prepare("SELECT AVG(stars) AS avg, COUNT(*) AS n FROM formverr_reviews WHERE gig_id = ?").get(row.id);
        const d = parseDesignId(row.picture) || { symbol: "star", color: "yellow" };
        return {
            id: row.id,
            title: row.title,
            description: row.description,
            category: row.category,
            categoryLabel: CATEGORIES[row.category] || CATEGORIES.other,
            price: row.price,
            deliveryDays: row.delivery_days,
            picture: row.picture,
            image: designImage(d.symbol, d.color),
            status: row.status,
            seller: { id: row.seller_id, displayName: this.market.userName(row.seller_id), avatar: this.market.userAvatar(row.seller_id) },
            rating: { average: rating.n ? Math.round(rating.avg * 10) / 10 : null, count: rating.n },
            orders: this.db.prepare("SELECT COUNT(*) AS n FROM formverr_orders WHERE gig_id = ? AND status = 'completed'").get(row.id).n,
            createdAt: row.created_at,
        };
    }

    /** @param {number} gigId */
    gigRow(gigId) {
        const row = this.db.prepare("SELECT * FROM formverr_gigs WHERE id = ?").get(Number(gigId));
        if (!row || row.status === "removed") throw new MarketError("That service doesn't exist anymore.", 404);
        return row;
    }

    /**
     * Search the services that are up.
     * @param {{q?: string, category?: string, sort?: string, sellerId?: number}} [query]
     */
    browse(query = {}) {
        const where = ["status = 'active'"];
        const args = [];
        const q = String(query.q ?? "").trim().slice(0, 80);
        if (q) {
            where.push("(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
            const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
            args.push(like, like);
        }
        if (query.category && Object.hasOwn(CATEGORIES, query.category)) {
            where.push("category = ?");
            args.push(query.category);
        }
        if (query.sellerId) {
            where.push("seller_id = ?");
            args.push(Number(query.sellerId));
        }
        const order = { cheap: "price ASC, id DESC", fast: "delivery_days ASC, id DESC", new: "id DESC" }[query.sort] || "id DESC";
        const rows = this.db.prepare(`SELECT * FROM formverr_gigs WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT 120`).all(...args);
        let gigs = rows.map((r) => this.presentGig(r));
        if (query.sort === "top") gigs = gigs.sort((a, b) => (b.rating.average ?? 0) - (a.rating.average ?? 0) || b.orders - a.orders);
        return { gigs, categories: CATEGORIES };
    }

    /**
     * One service, with its reviews.
     * @param {number} gigId
     * @param {number|null} viewerId
     */
    detail(gigId, viewerId) {
        const row = this.gigRow(gigId);
        if (row.status !== "active" && row.seller_id !== viewerId) throw new MarketError("This service is paused right now.", 404);
        const reviews = this.db
            .prepare("SELECT * FROM formverr_reviews WHERE gig_id = ? ORDER BY created_at DESC LIMIT 30")
            .all(row.id)
            .map((r) => ({ stars: r.stars, text: r.text, buyer: { id: r.buyer_id, displayName: this.market.userName(r.buyer_id) }, createdAt: r.created_at }));
        const more = this.db.prepare("SELECT * FROM formverr_gigs WHERE seller_id = ? AND id != ? AND status = 'active' ORDER BY id DESC LIMIT 4").all(row.seller_id, row.id);
        return { gig: this.presentGig(row), reviews, mine: row.seller_id === viewerId, moreFromSeller: more.map((r) => this.presentGig(r)), seller: this.sellerSummary(row.seller_id) };
    }

    /** @param {number} sellerId */
    sellerSummary(sellerId) {
        const r = this.db.prepare("SELECT AVG(stars) AS avg, COUNT(*) AS n FROM formverr_reviews WHERE seller_id = ?").get(sellerId);
        const done = this.db.prepare("SELECT COUNT(*) AS n FROM formverr_orders WHERE seller_id = ? AND status = 'completed'").get(sellerId).n;
        const unpaid = this.db.prepare("SELECT COUNT(*) AS n FROM formverr_orders WHERE buyer_id = ? AND status = 'unpaid'").get(sellerId).n;
        return {
            id: sellerId,
            displayName: this.market.userName(sellerId),
            avatar: this.market.userAvatar(sellerId),
            rating: { average: r.n ? Math.round(r.avg * 10) / 10 : null, count: r.n },
            completed: done,
            unpaid,
        };
    }

    /** A seller's Formverr page: their services and reviews. */
    profile(userId) {
        const id = Number(userId);
        const reviews = this.db
            .prepare("SELECT r.*, g.title FROM formverr_reviews r JOIN formverr_gigs g ON g.id = r.gig_id WHERE r.seller_id = ? ORDER BY r.created_at DESC LIMIT 30")
            .all(id)
            .map((r) => ({ stars: r.stars, text: r.text, gigTitle: r.title, gigId: r.gig_id, buyer: { id: r.buyer_id, displayName: this.market.userName(r.buyer_id) }, createdAt: r.created_at }));
        return { seller: this.sellerSummary(id), gigs: this.browse({ sellerId: id }).gigs, reviews };
    }

    /**
     * @param {Object} input
     * @returns {Object} Clean gig fields.
     */
    gigFields(input) {
        const category = String(input.category ?? "");
        if (!Object.hasOwn(CATEGORIES, category)) throw new MarketError("Pick a category.");
        const picture = String(input.picture ?? "design:star:yellow");
        if (!parseDesignId(picture)) throw new MarketError("Pick a symbol and color for the picture.");
        return {
            title: text(input.title, "The title", LIMITS.title, { required: true }),
            description: text(input.description, "The description", LIMITS.description, { required: true }),
            category,
            price: whole(input.price, "The price", 1, LIMITS.maxPrice),
            delivery_days: whole(input.deliveryDays, "Delivery time", 1, LIMITS.maxDays),
            picture,
        };
    }

    /** @param {import("./market").Actor} actor @param {Object} input */
    async createGig(actor, input = {}) {
        const f = this.gigFields(input);
        await this.screen(actor, [f.title, f.description], "service");
        const count = this.db.prepare("SELECT COUNT(*) AS n FROM formverr_gigs WHERE seller_id = ? AND status != 'removed'").get(actor.id).n;
        if (count >= LIMITS.maxGigs) throw new MarketError(`You can offer up to ${LIMITS.maxGigs} services. Remove one first.`);
        this.market.rememberUser(actor.id, actor.displayName);
        const t = now();
        const result = this.db
            .prepare("INSERT INTO formverr_gigs (seller_id, title, description, category, price, delivery_days, picture, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)")
            .run(actor.id, f.title, f.description, f.category, f.price, f.delivery_days, f.picture, t, t);
        return this.presentGig(this.gigRow(Number(result.lastInsertRowid)));
    }

    /** Only the seller can change their own service. */
    ownGig(actor, gigId) {
        const row = this.gigRow(gigId);
        if (row.seller_id !== actor.id) throw new MarketError("Only the seller can change this service.", 403);
        return row;
    }

    /** @param {import("./market").Actor} actor @param {number} gigId @param {Object} input */
    async updateGig(actor, gigId, input = {}) {
        const row = this.ownGig(actor, gigId);
        const f = this.gigFields(input);
        await this.screen(actor, [f.title, f.description], `service #${row.id}`);
        this.db
            .prepare("UPDATE formverr_gigs SET title = ?, description = ?, category = ?, price = ?, delivery_days = ?, picture = ?, updated_at = ? WHERE id = ?")
            .run(f.title, f.description, f.category, f.price, f.delivery_days, f.picture, now(), row.id);
        return this.presentGig(this.gigRow(row.id));
    }

    /**
     * Pause, restart or remove a service. Orders already placed carry on either way.
     * @param {import("./market").Actor} actor
     * @param {number} gigId
     * @param {"active"|"paused"|"removed"} status
     */
    setGigStatus(actor, gigId, status) {
        if (!["active", "paused", "removed"].includes(status)) throw new MarketError("Unknown status.");
        const row = this.ownGig(actor, gigId);
        this.db.prepare("UPDATE formverr_gigs SET status = ?, updated_at = ? WHERE id = ?").run(status, now(), row.id);
        return { ok: true, status };
    }

    /* Orders */

    /** @param {number} orderId */
    orderRow(orderId) {
        const row = this.db.prepare("SELECT * FROM formverr_orders WHERE id = ?").get(Number(orderId));
        if (!row) throw new MarketError("That order doesn't exist.", 404);
        return row;
    }

    /** The buyer or seller of an order, or a 403. */
    partyOrder(actor, orderId) {
        const row = this.orderRow(orderId);
        if (row.buyer_id !== actor.id && row.seller_id !== actor.id) throw new MarketError("This isn't your order.", 403);
        return row;
    }

    /** @param {Object} row @param {number} viewerId */
    presentOrder(row, viewerId, { withMessages = false } = {}) {
        const gig = this.db.prepare("SELECT picture FROM formverr_gigs WHERE id = ?").get(row.gig_id);
        const d = parseDesignId(gig?.picture) || { symbol: "star", color: "yellow" };
        const review = this.db.prepare("SELECT stars, text FROM formverr_reviews WHERE order_id = ?").get(row.id);
        const out = {
            id: row.id,
            gigId: row.gig_id,
            title: row.title,
            image: designImage(d.symbol, d.color),
            price: row.price,
            tax: this.market.taxFor(row.price),
            deliveryDays: row.delivery_days,
            requirements: row.requirements,
            status: row.status,
            statusLabel: STATUS_LABELS[row.status] || row.status,
            role: row.seller_id === viewerId ? "seller" : "buyer",
            buyer: { id: row.buyer_id, displayName: this.market.userName(row.buyer_id) },
            seller: { id: row.seller_id, displayName: this.market.userName(row.seller_id) },
            dueAt: row.due_at,
            deliveredAt: row.delivered_at,
            payBy: row.pay_by,
            completedAt: row.completed_at,
            createdAt: row.created_at,
            review: review ? { stars: review.stars, text: review.text } : null,
            canReportUnpaid: row.seller_id === viewerId && row.status === "delivered" && row.pay_by && row.pay_by < now(),
        };
        if (withMessages) {
            out.messages = this.db
                .prepare("SELECT * FROM formverr_messages WHERE order_id = ? ORDER BY id")
                .all(row.id)
                .map((m) => ({ id: m.id, kind: m.kind, text: m.text, link: m.link, author: m.author_id ? { id: m.author_id, displayName: this.market.userName(m.author_id) } : null, mine: m.author_id === viewerId, createdAt: m.created_at }));
        }
        return out;
    }

    /** @param {number} orderId @param {number|null} authorId @param {string} kind @param {string} body @param {string|null} [link] */
    addMessage(orderId, authorId, kind, body, link = null) {
        this.db.prepare("INSERT INTO formverr_messages (order_id, author_id, kind, text, link, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(orderId, authorId, kind, body, link, now());
    }

    /** @param {Object} row @param {string} status @param {Object} [extra] - More columns to set. */
    setOrder(row, status, extra = {}) {
        const cols = { status, updated_at: now(), ...extra };
        const keys = Object.keys(cols);
        this.db.prepare(`UPDATE formverr_orders SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => cols[k]), row.id);
        return this.orderRow(row.id);
    }

    /** My orders, as a buyer and as a seller. */
    myOrders(actor) {
        const list = (col) => this.db.prepare(`SELECT * FROM formverr_orders WHERE ${col} = ? ORDER BY updated_at DESC LIMIT 100`).all(actor.id).map((r) => this.presentOrder(r, actor.id));
        const gigs = this.db
            .prepare("SELECT * FROM formverr_gigs WHERE seller_id = ? AND status != 'removed' ORDER BY id DESC")
            .all(actor.id)
            .map((r) => this.presentGig(r));
        const buying = list("buyer_id");
        const selling = list("seller_id");
        const open = (o) => ["requested", "active", "delivered"].includes(o.status);
        return {
            buying,
            selling,
            gigs,
            todo: {
                buyer: buying.filter((o) => o.status === "delivered").length,
                seller: selling.filter((o) => o.status === "requested" || o.status === "active").length,
            },
            open: buying.filter(open).length + selling.filter(open).length,
        };
    }

    /** @param {import("./market").Actor} actor @param {number} orderId */
    order(actor, orderId) {
        return this.presentOrder(this.partyOrder(actor, orderId), actor.id, { withMessages: true });
    }

    /**
     * Order a service. Checks the buyer's PIN and balance; nothing is charged until the buyer
     * approves the delivery.
     * @param {import("./market").Actor} actor
     * @param {number} gigId
     * @param {{requirements?: string, pin?: string}} input
     */
    async placeOrder(actor, gigId, input = {}) {
        const row = this.gigRow(gigId);
        if (row.status !== "active") throw new MarketError("This service is paused right now.");
        if (row.seller_id === actor.id) throw new MarketError("You can't order your own service.");
        const requirements = text(input.requirements, "What you need", LIMITS.requirements, { required: true });
        const pin = pinValue(input.pin);
        await this.screen(actor, [requirements], `order for service #${row.id}`);
        const open = this.db.prepare("SELECT COUNT(*) AS n FROM formverr_orders WHERE buyer_id = ? AND status IN ('requested', 'active', 'delivered')").get(actor.id).n;
        if (open >= LIMITS.maxOpenOrders) throw new MarketError(`You have ${open} orders going already. Finish one first.`);
        await this.market.checkCanPay(actor, pin, row.price);
        this.market.rememberUser(actor.id, actor.displayName);
        const t = now();
        const result = this.db
            .prepare("INSERT INTO formverr_orders (gig_id, buyer_id, seller_id, title, price, delivery_days, requirements, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)")
            .run(row.id, actor.id, row.seller_id, row.title, row.price, row.delivery_days, requirements, t, t);
        const id = Number(result.lastInsertRowid);
        this.addMessage(id, actor.id, "requirements", requirements);
        this.market.notify(row.seller_id, "formverr_order", `Formverr: ${actor.displayName} ordered "${row.title}" for ${row.price} digipogs.`);
        return this.order(actor, id);
    }

    /**
     * The seller accepts or declines a new order.
     * @param {import("./market").Actor} actor
     * @param {number} orderId
     * @param {"accept"|"decline"} action
     */
    respond(actor, orderId, action) {
        const row = this.partyOrder(actor, orderId);
        if (row.seller_id !== actor.id) throw new MarketError("Only the seller can accept or decline an order.", 403);
        if (row.status !== "requested") throw new MarketError("This order has already been answered.");
        if (action === "accept") {
            this.setOrder(row, "active", { due_at: addHours(row.delivery_days * 24) });
            this.addMessage(row.id, null, "system", `${actor.displayName} started the order. Delivery is due in ${row.delivery_days} day${row.delivery_days === 1 ? "" : "s"}.`);
            this.market.notify(row.buyer_id, "formverr_order", `Formverr: ${actor.displayName} started working on "${row.title}".`);
        } else if (action === "decline") {
            this.setOrder(row, "declined");
            this.addMessage(row.id, null, "system", `${actor.displayName} declined the order. Nothing was charged.`);
            this.market.notify(row.buyer_id, "formverr_order", `Formverr: ${actor.displayName} declined your order for "${row.title}". Nothing was charged.`);
        } else throw new MarketError("Accept or decline.");
        return this.order(actor, row.id);
    }

    /**
     * Either side cancels before anything is delivered. Nothing was charged, so nothing is refunded.
     */
    cancel(actor, orderId) {
        const row = this.partyOrder(actor, orderId);
        if (!["requested", "active"].includes(row.status)) throw new MarketError("Only an order that hasn't been delivered can be cancelled.");
        this.setOrder(row, "cancelled");
        this.addMessage(row.id, null, "system", `${actor.displayName} cancelled the order. Nothing was charged.`);
        const other = actor.id === row.buyer_id ? row.seller_id : row.buyer_id;
        this.market.notify(other, "formverr_order", `Formverr: ${actor.displayName} cancelled the order for "${row.title}".`);
        return this.order(actor, row.id);
    }

    /** A chat message on an open order. */
    async message(actor, orderId, body) {
        const row = this.partyOrder(actor, orderId);
        const t = text(body, "Your message", LIMITS.message, { required: true });
        if (["cancelled", "declined"].includes(row.status)) throw new MarketError("This order is closed.");
        await this.screen(actor, [t], `order #${row.id}`);
        this.addMessage(row.id, actor.id, "message", t);
        this.db.prepare("UPDATE formverr_orders SET updated_at = ? WHERE id = ?").run(now(), row.id);
        const other = actor.id === row.buyer_id ? row.seller_id : row.buyer_id;
        this.market.notify(other, "formverr_message", `Formverr: ${actor.displayName} sent a message about "${row.title}".`);
        return this.order(actor, row.id);
    }

    /** The seller sends the finished work: a note and an optional link. */
    async deliver(actor, orderId, input = {}) {
        const row = this.partyOrder(actor, orderId);
        if (row.seller_id !== actor.id) throw new MarketError("Only the seller can deliver.", 403);
        if (row.status !== "active") throw new MarketError("This order isn't in progress.");
        const note = text(input.text, "The delivery note", LIMITS.message, { required: true });
        const link = linkValue(input.link);
        await this.screen(actor, [note, link || ""], `order #${row.id}`);
        this.addMessage(row.id, actor.id, "delivery", note, link);
        this.setOrder(row, "delivered", { delivered_at: now(), pay_by: addHours(this.market.paymentHours) });
        this.market.notify(row.buyer_id, "formverr_order", `Formverr: "${row.title}" was delivered! Check it and pay ${row.price} digipogs.`);
        return this.order(actor, row.id);
    }

    /** The buyer wants changes: back to the seller. */
    async askForChanges(actor, orderId, body) {
        const row = this.partyOrder(actor, orderId);
        if (row.buyer_id !== actor.id) throw new MarketError("Only the buyer can ask for changes.", 403);
        if (row.status !== "delivered") throw new MarketError("You can ask for changes once the work is delivered.");
        const t = text(body, "What to change", LIMITS.message, { required: true });
        await this.screen(actor, [t], `order #${row.id}`);
        this.addMessage(row.id, actor.id, "revision", t);
        this.setOrder(row, "active", { pay_by: null });
        this.market.notify(row.seller_id, "formverr_order", `Formverr: ${actor.displayName} asked for changes on "${row.title}".`);
        return this.order(actor, row.id);
    }

    /**
     * The buyer approves the delivery and pays: the seller gets the price minus the Fbay sales tax,
     * the tax goes to the pool. A review (1-5 stars) is optional.
     */
    async approve(actor, orderId, input = {}) {
        const pin = pinValue(input.pin);
        const stars = input.stars == null || input.stars === "" ? null : whole(input.stars, "Stars", 1, 5);
        const review = text(input.review, "Your review", 500);
        await this.screen(actor, [review], `review on order #${orderId}`);
        return this.market.withLock(`formverr-order:${orderId}`, async () => {
            const row = this.partyOrder(actor, orderId);
            if (row.buyer_id !== actor.id) throw new MarketError("Only the buyer can approve and pay.", 403);
            if (row.status !== "delivered" && row.status !== "unpaid") throw new MarketError("There's nothing to pay on this order.");
            const tax = this.market.taxFor(row.price);
            const balance = await this.formbar.balance(actor.auth, actor.id);
            if (balance < row.price) throw new MarketError(`You need ${row.price} digipogs but only have ${balance}.`);
            await this.formbar.transfer({
                auth: actor.auth,
                fromId: actor.id,
                pin,
                toId: row.seller_id,
                offer: { 0: row.price - tax },
                reason: `Formverr: ${row.title}`,
            });
            // The seller is paid. Record that before anything else can fail.
            this.setOrder(row, "completed", { completed_at: now(), tax });
            if (tax > 0) {
                try {
                    await this.formbar.transfer({ auth: actor.auth, fromId: actor.id, pin, toId: this.market.taxPoolId, toType: "pool", offer: { 0: tax }, reason: `Fbay sales tax: Formverr ${row.title}` });
                } catch (err) {
                    console.warn(`[fbay] Formverr sales tax of ${tax} for order ${row.id} failed: ${err.message}`);
                }
            }
            if (stars) {
                this.db
                    .prepare("INSERT OR REPLACE INTO formverr_reviews (order_id, gig_id, seller_id, buyer_id, stars, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
                    .run(row.id, row.gig_id, row.seller_id, row.buyer_id, stars, review, now());
            }
            this.addMessage(row.id, null, "system", `${actor.displayName} approved the delivery and paid ${row.price} digipogs.`);
            this.market.notify(row.seller_id, "formverr_paid", `Formverr: ${actor.displayName} approved "${row.title}" and paid you ${row.price - tax} digipogs!`);
            return this.order(actor, row.id);
        });
    }

    /** The buyer leaves (or changes) a review after paying. */
    async review(actor, orderId, input = {}) {
        const row = this.partyOrder(actor, orderId);
        if (row.buyer_id !== actor.id) throw new MarketError("Only the buyer can review.", 403);
        if (row.status !== "completed") throw new MarketError("You can review once the order is paid.");
        const stars = whole(input.stars, "Stars", 1, 5);
        const body = text(input.review, "Your review", 500);
        await this.screen(actor, [body], `review on order #${row.id}`);
        this.db
            .prepare("INSERT OR REPLACE INTO formverr_reviews (order_id, gig_id, seller_id, buyer_id, stars, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .run(row.id, row.gig_id, row.seller_id, row.buyer_id, stars, body, now());
        return this.order(actor, row.id);
    }

    /** The seller reports a buyer who didn't pay in time. */
    reportUnpaid(actor, orderId) {
        const row = this.partyOrder(actor, orderId);
        if (row.seller_id !== actor.id) throw new MarketError("Only the seller can report this.", 403);
        if (row.status !== "delivered") throw new MarketError("Only a delivered order can be reported.");
        if (!row.pay_by || row.pay_by > now()) throw new MarketError("The buyer still has time to pay.");
        this.setOrder(row, "unpaid");
        this.addMessage(row.id, null, "system", `${actor.displayName} reported that this order wasn't paid. The buyer can still pay it.`);
        this.market.notify(row.buyer_id, "formverr_order", `Formverr: you didn't pay for "${row.title}" in time, so it's marked unpaid on your profile. You can still pay it.`);
        return this.order(actor, row.id);
    }
}

module.exports = { Formverr, FORMVERR_CATEGORIES: CATEGORIES, FORMVERR_LIMITS: LIMITS };
