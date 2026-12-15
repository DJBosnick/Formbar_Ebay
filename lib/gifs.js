const crypto = require("node:crypto");
const { now } = require("./db");
const { StockError } = require("./stock");

/**
 * GIFs on listings. Tenor shut its search API down on June 30, 2026, so sellers find a GIF on
 * tenor.com (or giphy.com) themselves and paste its link. Only links to those sites' own GIF
 * servers are accepted, never any other site, so nobody can put a picture from anywhere on Fbay
 * or use a picture link to see who looks at a listing.
 *
 * A GIF is saved in the stock_photos table (provider "gif") under an ID like "gif:3fa2...", and
 * then goes on a listing exactly like a library photo.
 */

/** Sites whose GIF servers are allowed, and the hosts those servers use. */
const GIF_SITES = {
    Tenor: { home: "https://tenor.com/", hosts: ["media.tenor.com", "media1.tenor.com", "c.tenor.com"] },
    GIPHY: { home: "https://giphy.com/", hosts: ["media.giphy.com", "media0.giphy.com", "media1.giphy.com", "media2.giphy.com", "media3.giphy.com", "media4.giphy.com", "i.giphy.com"] },
};
const GIF_ID_PATTERN = /^gif:[a-f0-9]{24}$/;
const MAX_URL_LENGTH = 500;

/**
 * @param {string} host
 * @returns {string|null} The site ("Tenor" or "GIPHY") whose GIF server this is.
 */
function gifSiteFor(host) {
    for (const [name, site] of Object.entries(GIF_SITES)) if (site.hosts.includes(host)) return name;
    return null;
}

/**
 * Whether a saved URL is still one Fbay accepts as a GIF.
 * @param {string} url
 * @returns {boolean}
 */
function isGifUrl(url) {
    try {
        const u = new URL(url);
        return u.protocol === "https:" && !u.username && !u.password && !u.port && Boolean(gifSiteFor(u.hostname)) && /\.gif$/i.test(u.pathname);
    } catch {
        return false;
    }
}

/**
 * Turn what someone pasted into a direct GIF link on Tenor's or GIPHY's GIF server.
 * @param {unknown} input
 * @returns {{url: string, site: string}}
 */
function checkGifLink(input) {
    let raw = String(input ?? "").trim();
    if (!raw) throw new StockError("Paste the GIF's link.");
    if (raw.length > MAX_URL_LENGTH) throw new StockError("That link is too long.");
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
    let u;
    try {
        u = new URL(raw);
    } catch {
        throw new StockError("That doesn't look like a link. Paste the GIF's link, starting with https://");
    }
    const host = u.hostname.toLowerCase();
    // A GIPHY page link ("giphy.com/gifs/happy-cat-AbC123") becomes its GIF: the ID is the last part.
    if ((host === "giphy.com" || host === "www.giphy.com") && u.pathname.startsWith("/gifs/")) {
        const id = u.pathname.replace(/\/+$/, "").split("/").pop().split("-").pop();
        if (/^[A-Za-z0-9]{5,40}$/.test(id)) return { url: `https://i.giphy.com/${id}.gif`, site: "GIPHY" };
    }
    // A Tenor page link ("tenor.com/view/...") is a web page, not the GIF itself.
    if (host === "tenor.com" || host.endsWith(".tenor.com") && !gifSiteFor(host)) {
        throw new StockError("That's a link to Tenor's page, not the GIF itself. On tenor.com, right-click the GIF and choose Copy Image Address (on a phone, press and hold it), then paste that.");
    }
    if (u.protocol === "http:" && gifSiteFor(host)) u.protocol = "https:";
    const url = u.toString();
    if (!isGifUrl(url)) {
        throw new StockError("GIFs have to come from Tenor or GIPHY. Paste a link to a .gif on media.tenor.com or giphy.com.");
    }
    return { url, site: gifSiteFor(host) };
}

class Gifs {
    /** @param {{db: import("node:sqlite").DatabaseSync}} opts */
    constructor({ db }) {
        this.db = db;
    }

    /**
     * Save a pasted GIF link so it can go on a listing.
     * @param {unknown} link
     * @returns {import("./stock").StockPhoto & {gif: true}}
     */
    add(link) {
        const { url, site } = checkGifLink(link);
        const id = `gif:${crypto.createHash("sha256").update(url).digest("hex").slice(0, 24)}`;
        this.db
            .prepare(
                `INSERT INTO stock_photos (id, provider, thumb_url, full_url, alt, credit_name, credit_url, source_name, source_url, license, download_url, created_at)
                 VALUES (?, 'gif', ?, ?, 'GIF', '', '', ?, ?, '', '', ?) ON CONFLICT(id) DO NOTHING`
            )
            .run(id, url, url, site, GIF_SITES[site].home, now());
        return { id, thumb: url, url, alt: "GIF", credit: null, source: { name: site, url: GIF_SITES[site].home }, license: "", gif: true };
    }
}

module.exports = { Gifs, checkGifLink, isGifUrl, GIF_ID_PATTERN };
