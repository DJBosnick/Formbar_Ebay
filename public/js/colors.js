// Colors from the Color Shops: the mascot's color and the accent color. Fbay and Formhire each
// have their own shop, with their own colors on (a color bought in one is owned in both).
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
 * @param {number|"black"|"white"} turn - Degrees; 0 gives back the original. "black" and "white"
 *   make it grey instead (see monoPixels).
 * @returns {Promise<string>} URL of the copy.
 */
export function hueShifted(src, turn) {
    if (turn === "black" || turn === "white") return recolored(src, turn, (px) => monoPixels(px, turn === "white"));
    // The moving effects, as their first frame (the mascot animates them: see effectFrame).
    if (Object.hasOwn(EFFECTS, turn)) return effectFrame(src, turn, 0);
    if (Object.hasOwn(STILLS, turn)) return recolored(src, turn, STILLS[turn]);
    turn = ((Math.round(turn) % 360) + 360) % 360;
    if (!turn) return Promise.resolve(src);
    return recolored(src, turn, (px) => shiftPixels(px, turn / 360));
}

/**
 * A recolored copy of a picture, made once and reused.
 * @param {string} src
 * @param {number|string} tag - What makes this copy different from others of the same picture.
 * @param {(px: Uint8ClampedArray, width: number, height: number) => void} paint
 * @returns {Promise<string>} URL of the copy.
 */
function recolored(src, tag, paint) {
    const key = `${src}|${tag}`;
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
                    paint(data.data, canvas.width, canvas.height);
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
 * The Black and White colors: every pixel goes grey, keeping how light it is compared with the
 * rest (darker for Black, lighter for White), and its transparency. The white face stays white on
 * Black and turns black on White, so it still shows.
 * @param {Uint8ClampedArray} px
 * @param {boolean} white
 */
function monoPixels(px, white) {
    for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const r = px[i] / 255;
        const g = px[i + 1] / 255;
        const b = px[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;
        const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
        // The face: white (or nearly) and colorless.
        const face = l > 0.85 && s < 0.25;
        // Market's pink bow (hue about 290-300, just past her purple body's 260-280) goes the
        // other way: white on Shadow, black on Ghost.
        let h = 0;
        if (max !== min) {
            const d = max - min;
            h = (((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 6) % 6) * 60;
        }
        const bow = !face && s > 0.25 && h >= 283 && h < 340;
        const light = (x) => 0.6 + x * 0.42;
        const dark = (x) => x * 0.38;
        const v = face ? (white ? 1 - l : l) : bow ? (white ? dark(l) : light(l)) : white ? light(l) : dark(l);
        px[i] = px[i + 1] = px[i + 2] = Math.round(Math.min(1, v) * 255);
    }
}

/**
 * Recolor every pixel through HSL: `fn` gets each one's hue (0-1), saturation, lightness and
 * position, and gives back a new [hue, saturation, lightness], or null to leave it. Transparency
 * is always kept.
 * @param {Uint8ClampedArray} px
 * @param {number} w
 * @param {(h: number, s: number, l: number, x: number, y: number) => number[]|null} fn
 */
function mapPixels(px, w, fn) {
    for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const r = px[i] / 255;
        const g = px[i + 1] / 255;
        const b = px[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        const l = (max + min) / 2;
        const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
        let h = 0;
        if (d) h = (((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 6) % 6) / 6;
        const p = i / 4;
        const out = fn(h, s, l, p % w, Math.floor(p / w));
        if (!out) continue;
        const [hh, ss, ll] = [((out[0] % 1) + 1) % 1, Math.max(0, Math.min(1, out[1])), Math.max(0, Math.min(1, out[2]))];
        const c = (1 - Math.abs(2 * ll - 1)) * ss;
        const x = c * (1 - Math.abs(((hh * 6) % 2) - 1));
        const m = ll - c / 2;
        const [rr, gg, bb] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(hh * 6)] || [c, x, 0];
        px[i] = Math.round((rr + m) * 255);
        px[i + 1] = Math.round((gg + m) * 255);
        px[i + 2] = Math.round((bb + m) * 255);
    }
}

/** The face: white (or nearly) and colorless. Effects leave it as it is. */
const isFace = (s, l) => l > 0.85 && s < 0.25;

/**
 * Solid Gold, one pixel: the body turns to polished gold, darker shades going to deep bronze and
 * the lightest to a pale shine, and the bow to a rich ruby so it still stands out. `glint` (0-1)
 * brightens it, for the shine that sweeps across.
 */
function goldColor(h, s, l, glint) {
    // Market's bow is the pink part (hue about 283-340 degrees).
    const bow = s > 0.25 && h * 360 >= 283 && h * 360 < 340;
    if (bow) return [350 / 360, 0.85, l * 0.8 + glint * 0.25];
    // Stretch the shading so the metal has real highlights and shadows. A bit darker overall, so
    // her white face stands out.
    const ll = Math.min(0.85, Math.max(0.1, (l - 0.5) * 1.6 + 0.44));
    return [(38 + ll * 14) / 360, 0.95 - ll * 0.25, Math.min(0.95, ll + glint * 0.4)];
}

/**
 * The moving mascot effects. Each is a loop of `frames` pictures, shown `ms` apart; the mascot
 * steps through them (public/js/mascot.js). `paint` makes frame `i` of a picture.
 */
/**
 * The special colors that stand still but aren't a single hue. Each recolors a picture's pixels.
 * The white face stays as it is, except on Negative.
 */
const STILLS = {
    // Soft and light, the same colors with most of their strength taken out.
    pastel: (px, w) => mapPixels(px, w, (h, s, l) => (isFace(s, l) ? null : [h, s * 0.5, 0.6 + l * 0.22])),
    // Glowing electric cyan at full strength, with the bow in hot pink.
    neon: (px, w) =>
        mapPixels(px, w, (h, s, l) => {
            if (isFace(s, l)) return null;
            const bow = s > 0.25 && h * 360 >= 283 && h * 360 < 340;
            return [(bow ? 320 : 182) / 360, 1, Math.min(0.75, 0.38 + l * 0.4)];
        }),
    // An old photo: everything in warm browns.
    sepia: (px, w) => mapPixels(px, w, (h, s, l) => (isFace(s, l) ? [38 / 360, 0.35, 0.88] : [32 / 360, 0.45, 0.15 + l * 0.7])),
    // A photo negative: every color flipped, the face too.
    negative: (px) => {
        for (let i = 0; i < px.length; i += 4) {
            if (!px[i + 3]) continue;
            px[i] = 255 - px[i];
            px[i + 1] = 255 - px[i + 1];
            px[i + 2] = 255 - px[i + 2];
        }
    },
    // Pink at the top fading to sky blue at the bottom.
    duotone: (px, w, ht) => mapPixels(px, w, (h, s, l, x, y) => (isFace(s, l) ? null : [(320 - (y / ht) * 115) / 360, 0.8, l])),
    // Polished chrome: cool silver with strong highlights.
    silver: (px, w) =>
        mapPixels(px, w, (h, s, l) => {
            if (isFace(s, l)) return null;
            const ll = Math.min(0.92, Math.max(0.12, (l - 0.5) * 1.8 + 0.5));
            return [215 / 360, 0.12, ll];
        }),
};

/** Waves of hue from `low` to `high` degrees drifting up through her, brighter at each crest. */
const waves = (low, high, sat, i, n) => (px, w, ht) =>
    mapPixels(px, w, (h, s, l, x, y) => {
        if (isFace(s, l)) return null;
        const wave = Math.sin((y / ht) * Math.PI * 2 - (i / n) * Math.PI * 2 + (x / w) * 1.5);
        return [((low + high) / 2 + (wave * (high - low)) / 2) / 360, Math.max(sat, s), Math.min(0.85, l + Math.max(0, wave) * 0.08)];
    });

/** A steady pseudo-random number (0-1) for a pixel, so stars stay put between frames. */
const noise = (x, y) => {
    const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return v - Math.floor(v);
};

export const EFFECTS = {
    // Molten: red, orange and yellow waves rolling up.
    lava: { frames: 24, ms: 100, paint: (i, n) => waves(0, 50, 0.9, i, n) },
    // Deep sea blue to bright cyan, rolling up.
    ocean: { frames: 24, ms: 120, paint: (i, n) => waves(185, 235, 0.8, i, n) },
    // Deep space: dark violet and blue, with stars that twinkle in and out.
    galaxy: {
        frames: 16,
        ms: 140,
        paint: (i, n) => (px, w, ht) =>
            mapPixels(px, w, (h, s, l, x, y) => {
                if (isFace(s, l)) return null;
                const star = noise(x, y);
                if (star > 0.965) {
                    const twinkle = 0.5 + 0.5 * Math.sin((i / n) * Math.PI * 2 + star * 400);
                    return [0, 0, 0.55 + twinkle * 0.45];
                }
                const swirl = 0.5 + 0.5 * Math.sin((x / w) * 3 + (y / ht) * 2 + (i / n) * Math.PI * 2);
                return [(250 + swirl * 40) / 360, 0.75, 0.12 + l * 0.35 + swirl * 0.06];
            }),
    },
    // Solid Gold: polished gold with a bright glint that sweeps across her now and then.
    gold: {
        frames: 30,
        ms: 70,
        paint: (i, n) => (px, w, ht) =>
            mapPixels(px, w, (h, s, l, x, y) => {
                if (isFace(s, l)) return null;
                // The glint is a diagonal band crossing in the first half of the loop; the
                // second half is a pause.
                const at = (i / n) * 2 - 0.3;
                const d = Math.abs((x / w + y / ht) / 2 - at);
                return goldColor(h, s, l, Math.max(0, 1 - d / 0.12));
            }),
    },
    // Northern lights: waves of green, teal, blue and violet drifting up through her.
    aurora: {
        frames: 24,
        ms: 120,
        paint: (i, n) => (px, w, ht) =>
            mapPixels(px, w, (h, s, l, x, y) => {
                if (isFace(s, l)) return null;
                const wave = Math.sin((y / ht) * Math.PI * 2 - (i / n) * Math.PI * 2 + (x / w) * 1.5);
                // Green to teal to blue (130-220 degrees), a little brighter at each wave's crest.
                return [(175 + wave * 45) / 360, Math.max(0.75, s), Math.min(0.85, l + Math.max(0, wave) * 0.08)];
            }),
    },
    // Holographic foil: soft rainbow bands sliding across her at an angle, a bit pearly.
    holo: {
        frames: 18,
        ms: 90,
        paint: (i, n) => (px, w, ht) =>
            mapPixels(px, w, (h, s, l, x, y) => {
                if (isFace(s, l)) return null;
                return [(x / w + y / ht) * 0.6 + i / n, 0.85, Math.min(0.8, 0.42 + l * 0.38)];
            }),
    },
};

/**
 * Frame `i` of a moving effect for one picture, made once and reused.
 * @param {string} src
 * @param {string} effect - A key of EFFECTS.
 * @param {number} i
 * @returns {Promise<string>}
 */
export function effectFrame(src, effect, i) {
    const e = EFFECTS[effect];
    return recolored(src, `${effect}:${i}`, e.paint(i, e.frames));
}

/**
 * Turn the hue of every pixel in RGBA data, keeping its saturation, lightness and alpha.
 * @param {Uint8ClampedArray} px
 * @param {number|((hue: number) => number)} turn - Fraction of a full turn (0-1), or one per pixel
 *   from its hue (0-1).
 */
function shiftPixels(px, turn) {
    const turnFor = typeof turn === "function" ? turn : () => turn;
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
        h = (h + 6) % 6 / 6;
        h = (h + turnFor(h) + 2) % 1;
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

/** @typedef {{mascot: string, accent: string, mascotTurn: number|"rainbow"|"black"|"white"}} Wearing */

/** Mascot colors that aren't hue turns. */
const NAMED_TURNS = ["rainbow", "black", "white", "gold", "aurora", "holo", "lava", "ocean", "galaxy", "pastel", "neon", "sepia", "negative", "duotone", "silver"];

/** @typedef {"fbay"|"formhire"} Site */

/** @param {Site} site */
const storageKey = (site) => (site === "formhire" ? `${STORAGE_KEY}.formhire` : STORAGE_KEY);

/**
 * What this browser last wore at a site, so the mascot shows up in its color before Fbay answers.
 * @param {Site} [site]
 * @returns {Wearing}
 */
export function savedColors(site = "fbay") {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey(site)) || "null");
        return saved && (typeof saved.mascotTurn === "number" || NAMED_TURNS.includes(saved.mascotTurn)) ? saved : { mascot: "purple", accent: "purple", mascotTurn: 0 };
    } catch {
        return { mascot: "purple", accent: "purple", mascotTurn: 0 };
    }
}

/** The colors on at each site: Fbay and Formhire each have their own Color Shop. */
const worn = { fbay: savedColors("fbay"), formhire: savedColors("formhire") };

/** @returns {Site} */
const siteNow = () => (document.documentElement.dataset.site === "formhire" ? "formhire" : "fbay");

/** The colors on right now, at the site showing. */
export function currentColors() {
    return worn[siteNow()];
}

/**
 * Put on these colors at a site: its mascot changes color everywhere, and the stylesheets (and
 * logo) are loaded again in the new accent color when it changed.
 * Fires "fbay:colors" on window when it's the site showing.
 * @param {Wearing} wearing
 * @param {Site} [site]
 */
export function applyColors(wearing, site = "fbay") {
    if (!wearing) return;
    const before = worn[site];
    const next = { mascot: wearing.mascot, accent: wearing.accent, mascotTurn: NAMED_TURNS.includes(wearing.mascotTurn) ? wearing.mascotTurn : Number(wearing.mascotTurn) || 0, accentHue: wearing.accentHue };
    worn[site] = next;
    localStorage.setItem(storageKey(site), JSON.stringify(next));
    const accentChanged = accentKey(before) !== accentKey(next);
    if (accentChanged) reloadAccent();
    if (site === siteNow() && (before.mascotTurn !== next.mascotTurn || accentChanged)) window.dispatchEvent(new CustomEvent("fbay:colors", { detail: next }));
    if (site === "fbay") paintFavicon();
}

/** What makes an accent different from another: its id, and its hue for the color wheel. */
const accentKey = (w) => (w.accent === "custom" ? `custom${w.accentHue}` : w.accent);

/** Load the stylesheets and logo again, so they come back in the new accent colors. */
function reloadAccent() {
    // The server colors each sheet for its own site; this only makes the address new.
    const accent = `${accentKey(worn.fbay)}.${accentKey(worn.formhire)}`;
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
    hueShifted("/img/mascot", worn.fbay.mascotTurn === "rainbow" ? 0 : worn.fbay.mascotTurn)
        .then((url) => (icon.href = url))
        .catch(() => {});
}

/** The logo's address in the current accent color. */
export function logoUrl() {
    return worn.fbay.accent === "purple" ? "/img/fbay-logo.svg" : `/img/fbay-logo.svg?accent=${accentKey(worn.fbay)}`;
}
