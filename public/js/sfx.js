// Wii-style sound effects. Files live in /sounds (copied from the project's sound pack).

import { getSettings } from "./settings.js";

const SOUNDS = {
    start: { src: "/sounds/WII-START.wav", volume: 0.7 },
    welcome: { src: "/sounds/Welcome.wav", volume: 0.6 },
    hover: { src: "/sounds/Reverberate_Sound.wav", volume: 0.3 },
    click: { src: "/sounds/Click.wav", volume: 0.6 },
    click2: { src: "/sounds/Click2.wav", volume: 0.6 },
    select: { src: "/sounds/BOARD_SELECT.wav", volume: 0.55 },
    open: { src: "/sounds/Open.wav", volume: 0.55 },
    close: { src: "/sounds/Close.wav", volume: 0.55 },
    error: { src: "/sounds/Error.wav", volume: 0.45 },
    errorPopup: { src: "/sounds/Error_With_Message_Popup.wav", volume: 0.45 },
    notify: { src: "/sounds/Notification.wav", volume: 0.4 },
    success: { src: "/sounds/COPY-FINISH.wav", volume: 0.65 },
    purchaseComplete: { src: "/sounds/SE_DOWNLOAD_COMPLETE.wav", volume: 0.65 },
    page: { src: "/sounds/Page_Flip2.wav", volume: 0.55 },
    pageShort: { src: "/sounds/Page_flip_short.wav", volume: 0.55 },
    reverb: { src: "/sounds/Reverberate_Sound.wav", volume: 0.5 },
    homeOpen: { src: "/sounds/home/Sample_0000.wav", volume: 0.5 },
    homeClose: { src: "/sounds/home/Sample_0002.wav", volume: 0.5 },
    keyBack: { src: "/sounds/keyboard/Sample_0012.wav", volume: 0.5 },
    keyOk: { src: "/sounds/keyboard/Sample_0020.wav", volume: 0.5 },
    laugh: { src: "/sounds/elux_laugh.mp3", volume: 0.9 },
    textShow: { src: "/sounds/text_show.mp3", volume: 0.9 },
    // 3DS eShop sounds, used by the React pages for the moments they were made for.
    addCart: { src: "/sounds/eshop/add-wishlist.wav", volume: 0.55 },
    removeCart: { src: "/sounds/eshop/sub-wishlist.wav", volume: 0.55 },
    decide: { src: "/sounds/eshop/decide.wav", volume: 0.55 },
    ok: { src: "/sounds/eshop/ok.wav", volume: 0.5 },
    cancel: { src: "/sounds/eshop/cancel.wav", volume: 0.5 },
    candyDrop: { src: "/sounds/eshop/candy-drop.wav", volume: 0.45 },
    downloadComplete: { src: "/sounds/eshop/download-complete.wav", volume: 0.6 },
    charaThanks: { src: "/sounds/eshop/chara-thanks.wav", volume: 0.5 },
    charaComplete: { src: "/sounds/eshop/chara-complete.wav", volume: 0.5 },
    charaDeleted: { src: "/sounds/eshop/chara-deleted.wav", volume: 0.5 },
    charaJump: { src: "/sounds/eshop/chara-jump.wav", volume: 0.45 },
    charaJumpRoll: { src: "/sounds/eshop/chara-jump-roll.wav", volume: 0.45 },
    charaBow: { src: "/sounds/eshop/chara-bow.wav", volume: 0.45 },
    charaDrop: { src: "/sounds/eshop/chara-drop.wav", volume: 0.45 },
    charaHello: { src: "/sounds/eshop/chara-hello.wav", volume: 0.5 },
    // The character's own sounds for poking her and for each of her motions. They're a few seconds
    // long, so they load the first time they play instead of on the loading screen.
    charaPoke: { src: "/sounds/eshop/chara-poke.wav", volume: 0.8, lazy: true },
    charaMotion0: { src: "/sounds/eshop/chara-motion-0.wav", volume: 0.9, lazy: true },
    charaMotion1: { src: "/sounds/eshop/chara-motion-1.wav", volume: 0.9, lazy: true },
    charaMotion2: { src: "/sounds/eshop/chara-motion-2.wav", volume: 0.9, lazy: true },
    charaMotion3: { src: "/sounds/eshop/chara-motion-3.wav", volume: 0.9, lazy: true },
    charaMotion4: { src: "/sounds/eshop/chara-motion-4.wav", volume: 0.9, lazy: true },
    charaMotion5: { src: "/sounds/eshop/chara-motion-5.wav", volume: 0.9, lazy: true },
    charaMotion6: { src: "/sounds/eshop/chara-motion-6.wav", volume: 0.9, lazy: true },
    charaMotion7: { src: "/sounds/eshop/chara-motion-7.wav", volume: 0.9, lazy: true },
    charaMotion8: { src: "/sounds/eshop/chara-motion-8.wav", volume: 0.9, lazy: true },
    chargeMoney: { src: "/sounds/eshop/charge-money.wav", volume: 0.55 },
    slideLeft: { src: "/sounds/eshop/slide-left.wav", volume: 0.45 },
    slideRight: { src: "/sounds/eshop/slide-right.wav", volume: 0.45 },
    iconSelect: { src: "/sounds/eshop/icon-select.wav", volume: 0.3 },
    codeOk: { src: "/sounds/eshop/code-ok.wav", volume: 0.55 },
    radio: { src: "/sounds/eshop/radio.wav", volume: 0.45 },
    setStar: { src: "/sounds/eshop/set-star.wav", volume: 0.5 },
    vote: { src: "/sounds/eshop/vote.wav", volume: 0.55 },
    waitEnd: { src: "/sounds/eshop/wait-end.wav", volume: 0.45 },
    numUp: { src: "/sounds/eshop/num-up.wav", volume: 0.4 },
    numDown: { src: "/sounds/eshop/num-down.wav", volume: 0.4 },
};

/** How far a sound's pitch may shift each time it plays (playback speed; 1 is unchanged). */
const PITCH_MIN = 0.94;
const PITCH_MAX = 1.06;

const keyboardSample = (n) => `/sounds/keyboard/Sample_${n}.wav`;

// The real keyboard clicks; a random one plays for each key press.
const KEY_SOUNDS = ["0000", "0005", "0007", "0008"].map((n) => ({ src: keyboardSample(n), volume: 0.45 }));

// Two-tone telephone keypad beeps, used only while typing a password; picked at random.
const PHONE_SOUNDS = ["0017", "0018"].map(keyboardSample);

// Every sound is scaled by this, so the whole set stays quiet and balanced.
// Settings volume 50 (the default) gives the original quiet level of 20%.
const sfxMaster = () => (getSettings().sfx ? (0.4 * getSettings().sfxVolume) / 100 : 0);

// Background music, one track per kind of screen (app.js trackForHash picks it):
//  loading  - the loading screen
//  shopping - home and the shop
//  cart     - the cart and checkout
//  listing  - a listing's page
//  selling  - putting an item up for sale
//  rating   - a user's profile, with their ratings
//  myFbay   - My Fbay and the Color Shop
//  other    - sign-in, settings, admin and everything else
//  formhire* - Formhire's three tracks (home and browse, a service, orders)
// Each loops quietly under the sound effects once audio is allowed, and they fade into each other.
const MUSIC_TRACKS = {
    loading: "/music/loading.mp3",
    shopping: "/music/shopping.mp3",
    cart: "/music/cart.mp3",
    listing: "/music/listing.mp3",
    selling: "/music/selling.mp3",
    rating: "/music/rating.mp3",
    other: "/music/other.mp3",
    myFbay: "/music/my-fbay.mp3",
    // Formhire's own music: shopping, a service and its form, requests, orders and settings.
    formhireShopping: "/music/formhire/shopping.mp3",
    formhireService: "/music/formhire/service.mp3",
    formhireRequests: "/music/formhire/requests.mp3",
    formhireOrders: "/music/formhire/orders.mp3",
    formhireSettings: "/music/formhire/settings.mp3",
    // Formhire's jingle, for its loading screen. It plays once instead of looping.
    formhireJingle: "/music/formhire/jingle.mp3",
};
/** Tracks that play once through: the next track waits for one to finish instead of cutting it off. */
const JINGLES = new Set(["formhireJingle"]);
/** The track the page wants once the jingle playing now has finished. */
let afterJingle = null;
/** The track playing on the loading screen. */
let loadingTrack = "loading";
// Settings volume 50 (the default) gives a music volume of 0.15.
const musicVolume = () => (0.3 * getSettings().musicVolume) / 100;
const musicAllowed = () => !muted && !silenced && unlocked && !document.hidden && getSettings().music;
const MUSIC_DELAY_MS = 300;
const MUSIC_FADE_MS = 700;
/** @type {Record<string, HTMLAudioElement>} */
const musicPlayers = {};
/** @type {keyof MUSIC_TRACKS} */
let currentTrack = "loading";
// The loading track keeps playing until the loading screen goes away (loadingDone()); the page's
// own track waits in pendingTrack until then.
let onLoadingScreen = true;
/** @type {keyof MUSIC_TRACKS|null} */
let pendingTrack = null;

const cache = new Map();
let muted = localStorage.getItem("fbay.muted") === "1";
// Set by silenceAll(): nothing plays again until the page is reloaded.
let silenced = false;
/** Sound effects playing right now, so silenceAll() can cut them off. */
const playing = new Set();
let unlocked = false;
let lastHover = 0;

/**
 * Pick a random entry from a list.
 * @template T
 * @param {T[]} list
 * @returns {T}
 */
const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * Get (and cache) the base audio element for a file.
 * @param {string} src
 * @returns {HTMLAudioElement}
 */
function base(src) {
    if (!cache.has(src)) {
        const a = new Audio(src);
        a.preload = "auto";
        cache.set(src, a);
    }
    return cache.get(src);
}

/**
 * Play a sound by name. Overlapping plays use clones so rapid clicks all sound.
 * @param {keyof SOUNDS} name
 * @param {{volume?: number, evenWhenSilenced?: boolean}} [opts] - evenWhenSilenced plays it after
 *   silenceAll() (the mute button still wins).
 */
export function play(name, opts = {}) {
    const def = SOUNDS[name];
    if (!def || muted || (silenced && !opts.evenWhenSilenced) || !unlocked) return null;
    return playSrc(def.src, opts.volume ?? def.volume);
}

/**
 * @param {string} src
 * @param {number} volume
 */
function playSrc(src, volume) {
    const node = base(src).cloneNode();
    const level = volume * sfxMaster();
    if (level <= 0) return null;
    node.volume = Math.max(0, Math.min(1, level));
    // Each time a sound plays, its pitch shifts a little up or down at random (about a semitone
    // either way), so hearing the same one over and over doesn't get annoying.
    node.preservesPitch = false;
    node.playbackRate = PITCH_MIN + Math.random() * (PITCH_MAX - PITCH_MIN);
    playing.add(node);
    node.addEventListener("ended", () => playing.delete(node), { once: true });
    node.play().catch(() => playing.delete(node));
    return node;
}

/** Let sound play again after silenceAll(), and pick the music back up. */
export function unsilence() {
    silenced = false;
    startMusic();
}

/** Stop every sound and all music at once, and keep the page silent until unsilence() or a reload. */
export function silenceAll() {
    silenced = true;
    stopMusic();
    for (const node of playing) node.pause();
    playing.clear();
    document.querySelectorAll("audio, video").forEach((el) => el.pause());
}

/** Key click for typing and the PIN pad. */
export function key() {
    if (muted || silenced || !unlocked) return;
    const sound = pickRandom(KEY_SOUNDS);
    playSrc(sound.src, sound.volume);
}

/** Telephone keypad beep, for password fields. */
export function phoneKey() {
    if (muted || silenced || !unlocked) return;
    playSrc(pickRandom(PHONE_SOUNDS), 0.45);
}

/** Hover blip, throttled so sweeping across a list is not a buzz. */
export function hover() {
    const t = performance.now();
    if (t - lastHover < 70) return;
    lastHover = t;
    play("hover");
}

/**
 * Every sound effect file, so the loading screen can fetch them all up front.
 * @returns {string[]}
 */
export function soundFiles() {
    return [...new Set([...Object.values(SOUNDS).filter((d) => !d.lazy).map((d) => d.src), ...KEY_SOUNDS.map((k) => k.src), ...PHONE_SOUNDS])];
}

/**
 * The file for a music track.
 * @param {keyof MUSIC_TRACKS} name
 * @returns {string}
 */
export function musicFile(name) {
    return MUSIC_TRACKS[name] || MUSIC_TRACKS.shopping;
}

/** Browsers only allow audio after a user gesture; the first click or key press calls this. */
export function unlock() {
    if (unlocked) return;
    unlocked = true;
    for (const def of Object.values(SOUNDS)) base(def.src);
    for (const src of [...KEY_SOUNDS.map((k) => k.src), ...PHONE_SOUNDS]) base(src);
    for (const name of JINGLES) musicPlayer(name);
    setTimeout(startMusic, MUSIC_DELAY_MS);
}

/**
 * The audio element for a music track (created on first use).
 * @param {keyof MUSIC_TRACKS} name
 * @returns {HTMLAudioElement}
 */
function musicPlayer(name) {
    if (!musicPlayers[name]) {
        const audio = new Audio(MUSIC_TRACKS[name]);
        audio.loop = !JINGLES.has(name);
        // When a jingle finishes, the page's own track comes in.
        if (JINGLES.has(name))
            audio.addEventListener("ended", () => {
                if (currentTrack !== name || !afterJingle) return;
                const next = afterJingle;
                afterJingle = null;
                switchTrack(next);
            });
        audio.preload = "auto";
        audio.volume = musicVolume();
        musicPlayers[name] = audio;
    }
    return musicPlayers[name];
}

/**
 * Smoothly change a track's volume. Uses a timer rather than animation frames so it also
 * finishes in a background tab.
 * @param {HTMLAudioElement} audio
 * @param {number} to
 * @param {() => void} [done]
 */
function fadeTo(audio, to, done) {
    clearInterval(audio.fadeTimer);
    const from = audio.volume;
    const startedAt = performance.now();
    audio.fadeTimer = setInterval(() => {
        const k = Math.min(1, (performance.now() - startedAt) / MUSIC_FADE_MS);
        audio.volume = from + (to - from) * k;
        if (k >= 1) {
            clearInterval(audio.fadeTimer);
            done?.();
        }
    }, 30);
}

/** Start (or resume) the current music track, unless sound is off. */
function startMusic() {
    if (!musicAllowed()) return;
    const audio = musicPlayer(currentTrack);
    clearInterval(audio.fadeTimer);
    audio.volume = musicVolume();
    audio.play().catch(() => {});
}

/** Pause all music (each track resumes from the same spot). */
function stopMusic() {
    for (const audio of Object.values(musicPlayers)) {
        clearInterval(audio.fadeTimer);
        audio.pause();
    }
}

/**
 * Switch the background music, fading the old track out and the new one in.
 * @param {keyof MUSIC_TRACKS} name - One of MUSIC_TRACKS.
 */
export function setMusicTrack(name) {
    if (!MUSIC_TRACKS[name]) return;
    if (onLoadingScreen && name !== loadingTrack) {
        pendingTrack = name;
        return;
    }
    // A jingle that's playing finishes first.
    const jingle = JINGLES.has(currentTrack) ? musicPlayers[currentTrack] : null;
    if (jingle && !jingle.paused && !jingle.ended && name !== currentTrack) {
        afterJingle = name;
        return;
    }
    switchTrack(name);
}

/** @param {keyof MUSIC_TRACKS} name */
function switchTrack(name) {
    afterJingle = null;
    if (name === currentTrack) return;
    const previous = musicPlayers[currentTrack];
    currentTrack = name;
    if (previous && !previous.paused) {
        fadeTo(previous, 0, () => {
            previous.pause();
            previous.volume = musicVolume();
        });
    }
    if (!musicAllowed()) return;
    const next = musicPlayer(name);
    next.volume = 0;
    next.play().catch(() => {});
    fadeTo(next, musicVolume());
}

/**
 * A loading screen is showing again (switching between Fbay and Formhire): play the loading
 * track from the top until loadingDone(), then go on to the page's own track. A jingle plays to
 * its end first.
 * @param {keyof MUSIC_TRACKS} [track] - "loading", or "formhireJingle" for Formhire's.
 */
export function loadingStart(track = "loading") {
    const page = afterJingle || pendingTrack || currentTrack;
    onLoadingScreen = false;
    if (musicPlayers[track] && currentTrack !== track) musicPlayers[track].currentTime = 0;
    loadingTrack = track;
    switchTrack(track);
    onLoadingScreen = true;
    pendingTrack = page === "loading" || JINGLES.has(page) ? null : page;
}

/**
 * The loading screen is gone: fade from the loading track to the page's own.
 * @param {keyof MUSIC_TRACKS} [name] - The page's track, if setMusicTrack hasn't been told it yet.
 */
export function loadingDone(name) {
    if (!onLoadingScreen) return;
    onLoadingScreen = false;
    const next = name || pendingTrack;
    pendingTrack = null;
    if (next) setMusicTrack(next);
}

// Apply music changes from the Settings screen right away.
window.addEventListener("fbay:settings", () => (musicAllowed() ? startMusic() : stopMusic()));

// Pause the music while the tab is hidden, and pick it back up when the shopper returns.
document.addEventListener("visibilitychange", () => (document.hidden ? stopMusic() : startMusic()));

export function isMuted() {
    return muted;
}

/**
 * @param {boolean} value
 */
export function setMuted(value) {
    muted = value;
    localStorage.setItem("fbay.muted", value ? "1" : "0");
    if (muted) stopMusic();
    else startMusic();
}

/**
 * Wire up hover/click/typing sounds for the whole page with event delegation.
 * Elements can pick a click sound with data-sfx="select" (or "none").
 */
export function attachGlobalSounds() {
    let lastHoverTarget = null;
    document.addEventListener("mouseover", (e) => {
        const el = e.target.closest("button, a, .card.hoverable, [data-hover]");
        if (el && el !== lastHoverTarget && !el.disabled) {
            // data-hover-sfx picks another hover sound, like the eShop blip on shelf tiles.
            if (el.dataset.hoverSfx) play(el.dataset.hoverSfx);
            else hover();
        }
        lastHoverTarget = el;
    });
    document.addEventListener(
        "click",
        (e) => {
            const el = e.target.closest("button, a, [data-sfx]");
            if (!el || el.disabled) return;
            const sfx = el.dataset.sfx || (el.classList.contains("hoverable") ? "select" : "click");
            if (sfx !== "none") play(sfx);
        },
        true
    );
    // Number fields tick up or down when stepped with the arrows or the spin buttons.
    let lastTyped = 0;
    const numbers = new WeakMap();
    document.addEventListener("focusin", (e) => e.target instanceof HTMLInputElement && e.target.type === "number" && numbers.set(e.target, Number(e.target.value)));
    document.addEventListener("input", (e) => {
        const t = e.target;
        if (!(t instanceof HTMLInputElement) || t.type !== "number") return;
        const before = numbers.get(t);
        const now = Number(t.value);
        numbers.set(t, now);
        if (performance.now() - lastTyped < 80 || before === undefined || now === before) return;
        play(now > before ? "numUp" : "numDown");
    });
    document.addEventListener("keydown", (e) => {
        const t = e.target;
        if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") lastTyped = performance.now();
        if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
        if (e.key === "Backspace") play("keyBack");
        else if (e.key === "Enter") play("keyOk");
        else if (e.key.length === 1) (t.type === "password" ? phoneKey : key)();
    });
}
