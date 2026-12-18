// Fbay's mascot, put together from her own pictures in public/img/mascot-rig: her blank body (with
// her bow), her two feet, and the eyes and mouths cut from her face sheet (public/img/mascot-faces.png).
// Every piece is used exactly as drawn: they're only ever moved and turned, never stretched or
// squashed, and the whole mascot is only ever scaled evenly. She moves with CSS animations
// (fbay.css, "Mascot rig") and changes faces from here by swapping her eyes and mouth.
// She makes the eShop character's sounds but never shows text: no speech bubbles, ever.
//
// Her color comes from the Color Shop (colors.js): her pictures are hue shifted, never redrawn.
//
// Moves: idle, squish, walk, hop, cheer, bow, wave, sad, dizzy, sleep.

import { play } from "./sfx.js";
import { getSettings } from "./settings.js";
import { hueShifted, currentColors } from "./colors.js";

const PARTS = "/img/mascot-rig";

/**
 * Her eyes and mouths, and where each sits on her body (in picture pixels from the body's top-left
 * corner). The open eyes and the "w" mouth sit exactly where they are in her original picture; the
 * others are centred on the same spots.
 */
const EYES = { open: [18, 39], closed: [16, 35], x: [21, 35] };
const MOUTHS = { w: [5, 60], o: [14, 58], smile: [12, 64] };

/** Her faces: which eyes and which mouth. */
const FACES = {
    happy: ["open", "w"],
    content: ["closed", "smile"],
    bowing: ["closed", "w"],
    surprised: ["open", "o"],
    sleepy: ["closed", "o"],
    dizzy: ["x", "o"],
};

/** The face each move wears. */
const MOVE_FACES = { idle: "happy", squish: "content", walk: "happy", hop: "happy", cheer: "content", bow: "bowing", wave: "happy", sad: "surprised", dizzy: "dizzy", sleep: "sleepy" };

/** The eShop character sound for each move. */
const MOVE_SOUNDS = { squish: "charaMotion0", wave: "charaMotion1", cheer: "charaMotion2", bow: "charaMotion3", hop: "charaMotion4", dizzy: "charaMotion6", sad: "charaMotion8" };

/** Her sounds for being picked up and thrown, a hard landing, and being poked (clicked). */
const GRAB_SOUND = "charaMotion7";
const CRASH_SOUND = "charaMotion5";
const POKE_SOUND = "charaPoke";

/** The one of her sounds playing right now: a new one cuts it off, so they never pile up. */
let voice = null;

/** @param {string} name */
function say(name) {
    if (voice) voice.pause();
    voice = play(name);
}

/** Moves that play once and then settle back to idle (in ms). */
const ONE_SHOT = { squish: 1500, hop: 750, bow: 1100, wave: 1200 };

/** The whole picture is 91 x 120 pixels: the body on top, the feet below, each placed where it was drawn. */
const RIG_WIDTH = 91;

const img = (cls, file, [x, y], data = "") => `<img class="${cls}" src="${PARTS}/${file}.png" data-part="${PARTS}/${file}.png" alt="" draggable="false" style="left:${x}px;top:${y}px"${data}>`;

const RIG_HTML = `<span class="m-stage" aria-hidden="true">
    <i class="m-shadow"></i>
    ${img("m-part m-foot m-foot-l", "foot-l", [22, 92])}
    ${img("m-part m-foot m-foot-r", "foot-r", [59, 92])}
    <span class="m-part m-body" style="left:8px;top:1px">
        ${img("m-bag", "body-blank", [0, 0])}
        ${Object.entries(EYES).map(([k, at]) => img("m-eyes", `eyes-${k}`, at, ` data-eyes="${k}"`)).join("")}
        ${Object.entries(MOUTHS).map(([k, at]) => img("m-mouth", `mouth-${k}`, at, ` data-mouth="${k}"`)).join("")}
    </span>
</span>`;

/**
 * One mascot on the page. Change what she's doing with move() and her face with face(); she says
 * hello (sound and mouth only) with talk().
 */
export class MascotRig {
    /**
     * @param {{size?: number, move?: string, quiet?: boolean, className?: string}} [opts]
     *   size: how wide, in screen pixels; she's scaled evenly to it.
     */
    constructor({ size = 80, move = "idle", quiet = true, className = "", turn = null } = {}) {
        this.el = document.createElement("span");
        this.el.className = `mascot-rig ${className}`.trim();
        this.el.innerHTML = RIG_HTML;
        this.setTurn(turn);
        this.setSize(size);
        this.timers = new Set();
        this.alive = true;
        this.move(move, { quiet });
        this.scheduleBlink();
    }

    /** @param {number} size - How wide, in screen pixels. */
    setSize(size) {
        this.el.style.setProperty("--m-k", String(size / RIG_WIDTH));
    }

    /**
     * Her color: how far her pictures' hues turn, in degrees. null follows the Color Shop color
     * being worn (the shop's previews set their own).
     * @param {number|null} turn
     */
    setTurn(turn) {
        if (turn === null || turn === undefined) delete this.el.dataset.turn;
        else this.el.dataset.turn = String(turn);
        paintRig(this.el, turn ?? currentColors().mascotTurn);
    }

    /** @param {() => void} fn @param {number} ms */
    later(fn, ms) {
        const t = setTimeout(() => {
            this.timers.delete(t);
            if (this.alive) fn();
        }, ms);
        this.timers.add(t);
        return t;
    }

    /**
     * Show one of her faces.
     * @param {keyof FACES} name
     */
    face(name) {
        if (!FACES[name]) name = "happy";
        this.currentFace = name;
        [this.el.dataset.eyes, this.el.dataset.mouth] = FACES[name];
    }

    /**
     * Start a move. One-shot moves (squish, hop, bow, wave) settle back into `then` (idle by default).
     * @param {string} name
     * @param {{quiet?: boolean, then?: string, face?: string}} [opts]
     */
    move(name, { quiet = false, then = "idle", face } = {}) {
        if (!MOVE_FACES[name]) name = "idle";
        clearTimeout(this.settleTimer);
        clearTimeout(this.squishTimer);
        // Restart the animation even when it's the same move again.
        this.el.dataset.move = "";
        void this.el.offsetWidth;
        this.el.dataset.move = name;
        this.currentMove = name;
        this.face(face || MOVE_FACES[name]);
        if (!quiet && MOVE_SOUNDS[name]) say(MOVE_SOUNDS[name]);
        if (ONE_SHOT[name]) this.settleTimer = this.later(() => this.move(then, { quiet: true }), ONE_SHOT[name]);
        // Standing around, every so often she does a happy little squish-down-and-pop-up.
        if (name === "idle") this.squishTimer = this.later(() => this.currentMove === "idle" && this.move("squish", { quiet: true }), 7000 + Math.random() * 9000);
    }

    /** Shut her eyes for a moment (only while they're open). */
    blink(ms = 140) {
        if (this.el.dataset.eyes !== "open") return;
        this.el.dataset.eyes = "closed";
        this.later(() => this.el.dataset.eyes === "closed" && this.face(this.currentFace), ms);
    }

    /** Blink every few seconds, sometimes twice. */
    scheduleBlink() {
        this.later(() => {
            this.blink();
            if (Math.random() < 0.25) this.later(() => this.blink(), 260);
            this.scheduleBlink();
        }, 1800 + Math.random() * 3400);
    }

    /**
     * Say something in the eShop character's voice: her mouth opens and shuts along with it and
     * she gives a little bounce. Never any text.
     * @param {string|null} [sound] - Which of her sounds (her poke by default); null for none.
     */
    talk(sound = POKE_SOUND) {
        if (sound) say(sound);
        this.el.classList.remove("talking");
        void this.el.offsetWidth;
        this.el.classList.add("talking");
        this.later(() => this.el.classList.remove("talking"), 700);
        const face = this.currentFace;
        // While bowing she keeps her "w" mouth; and an "o" mouth is already open.
        if (FACES[face][1] === "o" || this.currentMove === "bow") return;
        let n = 0;
        const flap = () => {
            if (this.currentFace !== face) return;
            this.el.dataset.mouth = n % 2 ? FACES[face][1] : "o";
            if (++n < 6) this.later(flap, 110 + Math.random() * 60);
            else this.face(face);
        };
        flap();
    }

    destroy() {
        this.alive = false;
        for (const t of this.timers) clearTimeout(t);
        this.timers.clear();
        this.el.remove();
    }
}

/**
 * Show a mascot's pictures hue shifted by `turn` degrees (the originals at 0). "rainbow" keeps
 * cycling through every hue (see the rainbow loop below).
 * @param {HTMLElement} el - A .mascot-rig.
 * @param {number|"rainbow"} turn
 */
function paintRig(el, turn) {
    // On Formhire, Market (in her usual purple) is green with a blue bow.
    if (turn === 0 && document.documentElement.dataset.site === "formhire" && !el.dataset.turn) turn = "formhire";
    el.dataset.painting = String(turn);
    if (turn === "rainbow") return startRainbow();
    el.querySelectorAll("img[data-part]").forEach((part) => {
        hueShifted(part.dataset.part, turn)
            .then((url) => {
                if (el.dataset.painting === String(turn)) part.src = url;
            })
            .catch(() => {});
    });
}

/* Rainbow Market: one loop for every rainbow mascot on the page. Her pictures are hue shifted in
   RAINBOW_STEP-degree steps (made once, then reused) and she steps through them. */
const RAINBOW_STEP = 20;
const RAINBOW_MS = 110;
/** @type {Map<string, string>} "<part>|<turn>" -> URL, once it's made */
const rainbowReady = new Map();
let rainbowTimer = 0;
let rainbowAt = 0;
let rainbowIdle = 0;

function startRainbow() {
    if (rainbowTimer) return;
    rainbowTimer = setInterval(() => {
        const rigs = document.querySelectorAll('.mascot-rig[data-painting="rainbow"]');
        // Stop once no rainbow mascot has been on the page for a few seconds.
        if (!rigs.length && ++rainbowIdle > 30) {
            rainbowIdle = 0;
            clearInterval(rainbowTimer);
            rainbowTimer = 0;
            return;
        }
        if (rigs.length) rainbowIdle = 0;
        rainbowAt = (rainbowAt + RAINBOW_STEP) % 360;
        rigs.forEach((el) =>
            el.querySelectorAll("img[data-part]").forEach((part) => {
                const key = `${part.dataset.part}|${rainbowAt}`;
                const url = rainbowReady.get(key);
                if (url) part.src = url;
                else if (!rainbowReady.has(key)) {
                    rainbowReady.set(key, "");
                    hueShifted(part.dataset.part, rainbowAt).then((u) => rainbowReady.set(key, u), () => rainbowReady.delete(key));
                }
            })
        );
    }, RAINBOW_MS);
}

// Switching between Fbay and Formhire repaints her too.
window.addEventListener("fbay:site", () => {
    document.querySelectorAll(".mascot-rig:not([data-turn])").forEach((el) => paintRig(el, currentColors().mascotTurn));
});

// When the worn color changes, every mascot that follows it changes too.
window.addEventListener("fbay:colors", (e) => {
    document.querySelectorAll(".mascot-rig:not([data-turn])").forEach((el) => paintRig(el, e.detail.mascotTurn));
});

/**
 * The HTML for a mascot to drop into a page's markup; it comes to life on its own (see below).
 * @param {{size?: number, move?: string, sound?: string, className?: string}} [opts]
 * @returns {string}
 */
export function mascotHTML({ size = 80, move = "idle", sound = "", className = "" } = {}) {
    return `<span class="mascot-slot ${className}" data-size="${size}" data-move="${move}" data-sound="${sound}"></span>`;
}

/**
 * Turn every mascotHTML() placeholder inside root into a live mascot.
 * @param {ParentNode} [root]
 */
export function mountMascots(root = document) {
    root.querySelectorAll(".mascot-slot:not([data-ready])").forEach((slot) => {
        slot.dataset.ready = "1";
        const rig = new MascotRig({ size: Number(slot.dataset.size) || 80, move: slot.dataset.move, quiet: true });
        slot.appendChild(rig.el);
        if (slot.dataset.sound) say(slot.dataset.sound);
        // Clicking her says hello (her voice only).
        rig.el.addEventListener("click", () => {
            rig.move("hop", { quiet: true });
            rig.talk();
        });
    });
}

/* The buddy: the mascot that keeps you company in the corner while you browse. You can grab her
   and fling her around: she flies, bounces off the edges of the window, and lands on the floor. */

let buddy = null;
let idleTimer = 0;
let wanderTimer = 0;
const IDLE_SLEEP_MS = 45_000;
const BUDDY_SIZE = 64;
const FLOOR_GAP = 8;
const GRAVITY = 2600; // px/s²
const BOUNCE = 0.55; // how much speed she keeps when she hits an edge
const FRICTION = 0.82; // how much sideways speed she keeps when she bounces on the floor

const buddyWanted = () => getSettings().mascot !== false;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where her box can go: inside the window, standing on the floor at the lowest. */
function bounds() {
    const r = buddy.rig.el.getBoundingClientRect();
    return { maxX: window.innerWidth - r.width - 4, floor: window.innerHeight - r.height - FLOOR_GAP };
}

/** Put her at (x, y), the top-left corner of her box, in window pixels. */
function place(x, y) {
    buddy.x = x;
    buddy.y = y;
    buddy.home.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

/** Keep her inside the window (when it's resized, or before she's thrown). */
function keepInside() {
    if (!buddy || buddy.flying || buddy.held) return;
    const { maxX, floor } = bounds();
    buddy.home.style.transition = "";
    place(Math.min(Math.max(4, buddy.x), maxX), floor);
}

/** Put the buddy on the page (once), or take her away if she's turned off in Settings. */
export function startBuddy() {
    if (!buddyWanted()) return stopBuddy();
    if (buddy) return;
    const home = document.createElement("div");
    home.className = "mascot-buddy";
    const rig = new MascotRig({ size: BUDDY_SIZE, move: "idle" });
    home.appendChild(rig.el);
    document.body.appendChild(home);
    buddy = { home, rig, x: 0, y: 0, vx: 0, vy: 0, held: false, flying: false, spin: 0 };
    const { maxX, floor } = bounds();
    place(maxX - 14, floor);
    rig.el.addEventListener("pointerdown", grab);
    // Double-click her and she bows.
    rig.el.addEventListener("dblclick", () => {
        if (buddy && !buddy.flying) bowThanks(rig);
    });
    // She hops in from below the first time she shows up.
    home.classList.add("enter");
    rig.later(() => home.classList.remove("enter"), 700);
    planWander();
    resetIdle();
}

export function stopBuddy() {
    if (!buddy) return;
    clearTimeout(idleTimer);
    clearTimeout(wanderTimer);
    cancelAnimationFrame(buddy.frame);
    buddy.rig.destroy();
    buddy.home.remove();
    buddy = null;
}

/**
 * Pick her up. Moving the pointer carries her; letting go throws her with the speed she was
 * moving at. A press that barely moves is a click: she hops and says hello.
 * @param {PointerEvent} e
 */
function grab(e) {
    if (!buddy || e.button > 0) return;
    e.preventDefault();
    const b = buddy;
    cancelAnimationFrame(b.frame);
    b.flying = false;
    b.held = true;
    b.home.style.transition = "";
    b.home.classList.add("held");
    const el = b.rig.el;
    el.setPointerCapture(e.pointerId);
    const offX = e.clientX - b.x;
    const offY = e.clientY - b.y;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragged = false;
    // Recent pointer positions, to work out how fast she's being thrown.
    let trail = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    wake();

    const onMove = (ev) => {
        if (!dragged && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
            dragged = true;
            b.rig.move("dizzy", { quiet: true });
            say(GRAB_SOUND);
        }
        if (!dragged) return;
        const { maxX, floor } = bounds();
        place(Math.min(Math.max(0, ev.clientX - offX), maxX), Math.min(Math.max(0, ev.clientY - offY), floor));
        const now = performance.now();
        trail.push({ x: ev.clientX, y: ev.clientY, t: now });
        trail = trail.filter((p) => now - p.t < 100);
    };
    const onUp = () => {
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerup", onUp);
        el.removeEventListener("pointercancel", onUp);
        b.held = false;
        b.home.classList.remove("held");
        if (!dragged) {
            b.rig.move("hop", { quiet: true });
            b.rig.talk();
            return;
        }
        const first = trail[0];
        const last = trail[trail.length - 1];
        const dt = Math.max(16, last.t - first.t) / 1000;
        const cap = 3200;
        b.vx = Math.max(-cap, Math.min(cap, (last.x - first.x) / dt));
        b.vy = Math.max(-cap, Math.min(cap, (last.y - first.y) / dt));
        fly();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
}

/** Let her fly: gravity pulls her down, and she bounces off the walls, the ceiling and the floor. */
function fly() {
    const b = buddy;
    b.flying = true;
    b.spin = 0;
    let last = performance.now();
    const step = (now) => {
        if (buddy !== b) return;
        const dt = Math.min(0.033, (now - last) / 1000);
        last = now;
        const { maxX, floor } = bounds();
        b.vy += GRAVITY * dt;
        let x = b.x + b.vx * dt;
        let y = b.y + b.vy * dt;
        if (x < 0 || x > maxX) {
            x = x < 0 ? 0 : maxX;
            b.vx = -b.vx * BOUNCE;
            if (Math.abs(b.vx) > 250) play(POKE_SOUND);
        }
        if (y < 0) {
            y = 0;
            b.vy = -b.vy * BOUNCE;
        }
        if (y >= floor) {
            y = floor;
            const hit = b.vy;
            b.vy = -b.vy * BOUNCE;
            b.vx *= FRICTION;
            if (hit > 500 && hit <= 900) play(POKE_SOUND);
            // Slow enough: she's landed.
            if (Math.abs(b.vy) < 220) {
                place(x, floor);
                land(hit);
                return;
            }
        }
        // She tumbles as she flies, turning with how fast she's going sideways.
        b.spin += b.vx * dt * 0.6;
        b.rig.el.style.rotate = `${b.spin}deg`;
        place(x, y);
        b.frame = requestAnimationFrame(step);
    };
    b.frame = requestAnimationFrame(step);
}

/** Back on her feet: a squish if she came down hard, otherwise straight back to standing. */
function land(speed) {
    const b = buddy;
    b.flying = false;
    b.vx = 0;
    b.vy = 0;
    b.rig.el.style.rotate = "";
    if (speed > 900) {
        say(CRASH_SOUND);
        b.rig.move("squish", { quiet: true });
        b.rig.later(() => b.rig.currentMove !== "dizzy" && b.rig.move("dizzy", { quiet: true }), 1500);
        b.rig.later(() => b.rig.currentMove === "dizzy" && b.rig.move("idle", { quiet: true }), 3300);
    } else {
        b.rig.move("squish", { quiet: true });
    }
    resetIdle();
}

/** Every so often she strolls a little way along the floor, then idles again. */
function planWander() {
    clearTimeout(wanderTimer);
    wanderTimer = setTimeout(() => {
        if (!buddy) return;
        if (!calm() && buddy.rig.currentMove === "idle" && !buddy.held && !buddy.flying && !document.hidden) {
            const { maxX, floor } = bounds();
            const to = Math.min(maxX, Math.max(4, buddy.x + (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 160)));
            const steps = Math.abs(to - buddy.x);
            if (steps > 30) {
                buddy.rig.move("walk", { quiet: true });
                const ms = steps * 14;
                buddy.home.style.transition = `transform ${ms}ms linear`;
                place(to, floor);
                buddy.rig.later(() => {
                    if (!buddy) return;
                    buddy.home.style.transition = "";
                    if (buddy.rig.currentMove === "walk") buddy.rig.move("idle", { quiet: true });
                }, ms);
            }
        }
        planWander();
    }, 9000 + Math.random() * 14000);
}

/** After a while with nothing happening she dozes off; anything you do wakes her up. */
function resetIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => buddy && !buddy.held && !buddy.flying && buddy.rig.move("sleep", { quiet: true }), IDLE_SLEEP_MS);
}

function wake() {
    if (buddy?.rig.currentMove === "sleep") buddy.rig.move("hop", { quiet: true });
    resetIdle();
}

window.addEventListener("resize", keepInside);
/** A bow, with a thank-you in her voice. @param {MascotRig} rig */
function bowThanks(rig) {
    rig.move("bow");
    rig.later(() => rig.currentMove === "bow" && rig.talk(null), 250);
}

/**
 * The buddy reacts to something that just happened. No text, only moves and her voice.
 * @param {"page"|"cart"|"bought"|"error"|"hello"|"thanks"|"bye"} what
 */
export function mascotReact(what) {
    if (!buddy || buddy.held || buddy.flying) return;
    wake();
    const rig = buddy.rig;
    switch (what) {
        case "page":
            // A little squish when you change pages; no sound, so she never gets in the way.
            if (rig.currentMove === "idle") rig.move("squish", { quiet: true });
            break;
        case "cart":
            rig.move("hop");
            break;
        case "bought":
            // A cheer, then a thank-you bow.
            rig.move("cheer");
            rig.talk(null);
            rig.later(() => rig.currentMove === "cheer" && bowThanks(rig), 2600);
            break;
        case "listed":
            bowThanks(rig);
            break;
        case "thanks":
            bowThanks(rig);
            break;
        case "error":
            rig.move("dizzy");
            rig.later(() => rig.currentMove === "dizzy" && rig.move("idle", { quiet: true }), 3200);
            break;
        case "hello":
            rig.move("wave");
            rig.talk(null);
            break;
        case "bye":
            rig.move("sad");
            rig.later(() => rig.currentMove === "sad" && rig.move("idle", { quiet: true }), 2400);
            break;
    }
}

// Any mascotHTML() placeholder that shows up on the page comes to life on its own.
new MutationObserver((records) => {
    if (records.some((r) => r.addedNodes.length)) mountMascots(document);
}).observe(document.documentElement, { childList: true, subtree: true });

window.addEventListener("fbay:settings", () => (buddyWanted() ? startBuddy() : stopBuddy()));
["pointerdown", "keydown"].forEach((type) => window.addEventListener(type, () => buddy && resetIdle(), { passive: true, capture: true }));
