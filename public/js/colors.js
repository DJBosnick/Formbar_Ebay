// Colors from the Color Shop: Market's color (the mascot) and Fbay's accent color.
//
// Market's colors are hue shifts of her own pictures: every pixel keeps its saturation, lightness
// and transparency, and only its hue turns. The pictures are never redrawn or resized; the shifted
// copies are made here in the browser and used in place of the originals.
// The accent color comes from the server: it sends Fbay's stylesheets with every purple turned to
// the signed-in person's color (lib/accent.js), so changing it only means loading them again.

const STORAGE_KEY = "fbay.colors";

/** @type {Map<string, Promise<string>>} "<src>|<turn>" -> URL of the shifted copy */
const shifted = new Map();

/**
 * A copy of a picture with every pixel's hue turned by `turn` degrees (HSL), nothing else changed.
 * @param {string} src - Same-site picture URL.
 * @param {number} turn - Degrees; 0 gives back the original.
 * @returns {Promise<string>} URL of the copy.
 */
export function hueShifted(src, turn) {
    turn = ((Math.round(turn) % 360) + 360) % 360;
    if (!turn) return Promise.resolve(src);
    const key = `${src}|${turn}`;
    if (!shifted.has(key)) {
        shifted.set(
            key,
            new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => {
                    const canvas = document.createElement("canvas");
                    canvas.width = img.naturalWidth;
                    canvas.height = img.naturalHeight;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0);
                    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    shiftPixels(data.data, turn / 360);
                    ctx.putImageData(data, 0, 0);
                    canvas.toBlob((blob) => (blob ? resolve(URL.createObjectURL(blob)) : reject(new Error("Couldn't recolor"))), "image/png");
                };
                img.onerror = () => reject(new Error(`Couldn't load ${src}`));
                img.src = src;
            }).catch((err) => {
                shifted.delete(key);
                throw err;
            })
        );
    }
    return shifted.get(key);
}

/**
 * Turn the hue of every pixel in RGBA data, keeping its saturation, lightness and alpha.
 * @param {Uint8ClampedArray} px
 * @param {number} turn - Fraction of a full turn (0-1).
 */
function shiftPixels(px, turn) {
    for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const r = px[i] / 255;
        const g = px[i + 1] / 255;
        const b = px[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        if (!d) continue; // greys, black and white have no hue
        const l = (max + min) / 2;
        const s = d / (1 - Math.abs(2 * l - 1));
        let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h = (h / 6 + turn + 1) % 1;
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
        const m = l - c / 2;
        const seg = Math.floor(h * 6);
        const [rr, gg, bb] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg] || [c, x, 0];
        px[i] = Math.round((rr + m) * 255);
        px[i + 1] = Math.round((gg + m) * 255);
        px[i + 2] = Math.round((bb + m) * 255);
    }
}

/** @typedef {{mascot: string, accent: string, mascotTurn: number|"rainbow"}} Wearing */

/** What this browser last wore, so Market shows up in her color before Fbay answers. */
export function savedColors() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        return saved && (typeof saved.mascotTurn === "number" || saved.mascotTurn === "rainbow") ? saved : { mascot: "purple", accent: "purple", mascotTurn: 0 };
    } catch {
        return { mascot: "purple", accent: "purple", mascotTurn: 0 };
    }
}

let current = savedColors();

/** The colors on right now. */
export function currentColors() {
    return current;
}

/**
 * Put on these colors: Market changes color everywhere, and the stylesheets (and logo) are loaded
 * again in the new accent color when it changed.
 * Fires "fbay:colors" on window.
 * @param {Wearing} wearing
 */
export function applyColors(wearing) {
    if (!wearing) return;
    const before = current;
    current = { mascot: wearing.mascot, accent: wearing.accent, mascotTurn: wearing.mascotTurn === "rainbow" ? "rainbow" : Number(wearing.mascotTurn) || 0 };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    if (before.accent !== current.accent) reloadAccent(current.accent);
    if (before.mascotTurn !== current.mascotTurn || before.accent !== current.accent) window.dispatchEvent(new CustomEvent("fbay:colors", { detail: current }));
    paintFavicon();
}

/** Load Fbay's stylesheets and logo again, so they come back in the new accent color. */
function reloadAccent(accent) {
    const bust = (url) => {
        const u = new URL(url, location.href);
        if (u.origin !== location.origin) return null;
        u.searchParams.set("accent", accent);
        return u.pathname + u.search;
    };
    document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
        const href = bust(link.href);
        if (!href) return;
        // Swap in the new sheet once it's loaded, so the page never flashes unstyled.
        const next = link.cloneNode();
        next.href = href;
        next.onload = () => link.remove();
        link.after(next);
    });
    document.querySelectorAll('img[src*="/img/fbay-logo.svg"]').forEach((img) => (img.src = bust(img.src)));
}

/** The tab's little Market picture, in her color. */
function paintFavicon() {
    const icon = document.querySelector('link[rel="icon"]');
    if (!icon) return;
    hueShifted("/img/mascot", current.mascotTurn === "rainbow" ? 0 : current.mascotTurn)
        .then((url) => (icon.href = url))
        .catch(() => {});
}

/** The logo's address in the current accent color. */
export function logoUrl() {
    return current.accent === "purple" ? "/img/fbay-logo.svg" : `/img/fbay-logo.svg?accent=${current.accent}`;
}
