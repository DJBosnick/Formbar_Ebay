// Formatting helpers shared by every screen (the same rules as the classic pages).

/** @param {number} n @returns {string} e.g. "1,500" */
export const fmt = (n) => Number(n || 0).toLocaleString("en-US");

/** @param {number} n @returns {string} e.g. "1,500 Digipogs" */
export const pogs = (n) => `${fmt(n)} Digipog${Number(n) === 1 ? "" : "s"}`;

/**
 * Time left until an ISO date, short form ("2h 5m").
 * @param {string} iso
 * @returns {string}
 */
export function timeLeft(iso) {
    const ms = new Date(iso).getTime() - Date.now();
    if (ms <= 0) return "Ended";
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
    return `${sec}s`;
}

/**
 * "5 min ago" style.
 * @param {string} iso
 * @returns {string}
 */
export function ago(iso) {
    const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
    return new Date(iso).toLocaleDateString();
}

/**
 * Stable hash of a string, for picking colours and error codes.
 * @param {string} str
 * @returns {number}
 */
export function hash(str) {
    let h = 2166136261;
    for (const ch of String(str)) {
        h ^= ch.codePointAt(0);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/**
 * A six-digit error code, like the Wii Shop Channel's: the HTTP status (000 when Fbay couldn't be
 * reached, 999 for a problem in the page itself) and three digits from the message.
 * @param {number|undefined} status
 * @param {string} message
 * @returns {string}
 */
export function errorCode(status, message) {
    const s = status === undefined || status === null ? 999 : Math.min(Math.max(Math.trunc(Number(status)) || 0, 0), 999);
    return String(s).padStart(3, "0") + String(hash(message) % 1000).padStart(3, "0");
}

export const CATEGORY_LABELS = {
    collectibles: "Collectibles",
    passes: "Passes & Tickets",
    powerups: "Power-ups",
    shares: "Pool Shares",
    cosmetics: "Cosmetics",
    food: "Snacks & Food",
    other: "Other",
};

export const TYPE_LABELS = { sale: "Buy It Now", auction: "Auction", trade: "Trade" };

/**
 * The picture to show for a listing: its first photo, or the item's own picture.
 * @param {Object} l - Listing.
 * @returns {Object}
 */
export const cover = (l) => (l.photos?.length ? { ...l.item, image: l.photos[0].thumb, gif: l.photos[0].gif } : l.item);

/**
 * What an offer is made of, like "50 Digipogs + 2x Rubber Duck".
 * @param {Object} o - Offer.
 * @returns {string}
 */
export const offerText = (o) => [o.pogs ? pogs(o.pogs) : null, ...o.items.map((i) => `${i.quantity}x ${i.name}`)].filter(Boolean).join(" + ");
