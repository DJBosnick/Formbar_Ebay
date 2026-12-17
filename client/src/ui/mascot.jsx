// Fbay's mascot, the little shopping bag, all over the place: a buddy in the corner who reacts to
// what you do, a peek over the top of pop-ups, and the "your item is on its way" animation.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Art } from "./bits.jsx";

const SRC = "/img/mascot";

/**
 * Moves the mascot can do. Each is a motion animation of the same picture.
 * idle: bobs gently. hop: jumps with a squash on landing. wave: rocks side to side.
 * sad: droops and sways slowly. cheer: keeps hopping and spinning a little.
 */
const MOODS = {
    idle: { animate: { y: [0, -5, 0], rotate: 0, scaleY: 1, scaleX: 1 }, transition: { y: { repeat: Infinity, duration: 2.4, ease: "easeInOut" } } },
    hop: {
        animate: { y: [0, 4, -30, 0, -8, 0], scaleY: [1, 0.82, 1.1, 0.88, 1.04, 1], scaleX: [1, 1.12, 0.94, 1.1, 0.98, 1], rotate: 0 },
        transition: { duration: 0.75, times: [0, 0.12, 0.42, 0.68, 0.84, 1], ease: "easeOut" },
    },
    wave: { animate: { rotate: [0, -12, 10, -8, 6, 0], y: [0, -6, 0, -4, 0, 0] }, transition: { duration: 1.1, ease: "easeInOut" } },
    sad: { animate: { rotate: [-6, -10, -6], y: 6, scaleY: 0.92, scaleX: 1.04 }, transition: { rotate: { repeat: Infinity, duration: 2.6, ease: "easeInOut" }, default: { duration: 0.4 } } },
    cheer: {
        animate: { y: [0, -34, 0, -22, 0], rotate: [0, -10, 0, 10, 0], scaleY: [1, 1.08, 0.86, 1.05, 1] },
        transition: { duration: 1, repeat: Infinity, repeatDelay: 0.35, ease: "easeOut" },
    },
};

/** The mascot doing one of its moves. */
export function Mascot({ mood = "idle", size = 80, className = "", style, ...props }) {
    const m = MOODS[mood] || MOODS.idle;
    return (
        <motion.img
            src={SRC}
            alt=""
            draggable={false}
            className={`mascot-sprite ${className}`}
            style={{ width: size, height: size, transformOrigin: "50% 92%", ...style }}
            animate={m.animate}
            transition={m.transition}
            {...props}
        />
    );
}

/* The buddy in the corner: anything can make it react or say something. */

let buddy = { mood: "idle", line: "", n: 0 };
const subs = new Set();
const emit = () => subs.forEach((fn) => fn());
let quietTimer;

/**
 * Make the corner mascot react, and maybe say something in a speech bubble.
 * @param {keyof MOODS} mood
 * @param {string} [line]
 * @param {number} [ms] - How long before it goes back to bobbing.
 */
export function mascotSay(mood, line = "", ms = 2600) {
    buddy = { mood, line, n: buddy.n + 1 };
    emit();
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
        buddy = { mood: "idle", line: "", n: buddy.n + 1 };
        emit();
    }, ms);
}

const TIPS = [
    "Bids cost nothing until you win!",
    "Your PIN only ever goes to Formbar.",
    "Add things to your cart and buy them all with one PIN.",
    "Bids in the last 30 seconds add 30 more seconds.",
    "Try the promo code box at checkout!",
    "Rate the other side after a deal.",
    "Watch a listing to find it in My Fbay.",
];

/** The mascot in the bottom corner of every page. Click it for a tip. */
export function MascotBuddy() {
    const state = useSyncExternalStore((fn) => (subs.add(fn), () => subs.delete(fn)), () => buddy);
    const tip = useRef(Math.floor(Math.random() * TIPS.length));
    return (
        <motion.div className="mascot-buddy" initial={{ y: 140 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 200, damping: 16, delay: 0.4 }}>
            <AnimatePresence>
                {state.line && (
                    <motion.div
                        key={state.n}
                        className="mascot-bubble"
                        initial={{ opacity: 0, scale: 0.5, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.8, y: 6, transition: { duration: 0.15 } }}
                        transition={{ type: "spring", stiffness: 500, damping: 22 }}
                    >
                        {state.line}
                    </motion.div>
                )}
            </AnimatePresence>
            <button
                type="button"
                className="mascot-button"
                aria-label="Fbay's mascot: tap for a tip"
                data-sfx="select"
                onClick={() => {
                    tip.current = (tip.current + 1) % TIPS.length;
                    mascotSay("wave", TIPS[tip.current], 3400);
                }}
            >
                <Mascot key={state.n} mood={state.mood} size={72} whileHover={{ scale: 1.1, rotate: -6 }} />
            </button>
        </motion.div>
    );
}

/** The mascot peeking over the top edge of a pop-up, from behind it. */
export function Peeker({ mood = "idle" }) {
    return (
        <motion.div
            className="mascot-peek"
            initial={{ y: 70, rotate: 12 }}
            animate={{ y: 0, rotate: mood === "sad" ? -8 : 0 }}
            exit={{ y: 70, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 260, damping: 15, delay: 0.18 }}
        >
            <Mascot mood={mood === "cheer" ? "cheer" : mood === "sad" ? "sad" : "idle"} size={78} />
        </motion.div>
    );
}

const CUBE_COLORS = ["#ff7eb6", "#9b4dea", "#43b02a", "#ffb02e", "#30b6e8", "#f25c54"];

/**
 * "Your item is on its way": coloured cubes drop into the item one at a time and stack up, while
 * the mascot peeks out from behind it. When `done`, the rest fall in and the mascot jumps.
 * @param {{item: Object, done: boolean}} props
 */
export function FillAnimation({ item, done }) {
    const total = 16;
    const [count, setCount] = useState(0);
    useEffect(() => {
        const t = setInterval(() => setCount((c) => (done ? Math.min(total, c + 2) : Math.min(total - 2, c + 1))), done ? 45 : 260);
        return () => clearInterval(t);
    }, [done]);
    return (
        <div className="fill-anim">
            <motion.div className="fill-peek" initial={{ x: -10, rotate: -18, opacity: 0 }} animate={{ x: 96, rotate: done ? 0 : 14, opacity: 1 }} transition={{ type: "spring", stiffness: 160, damping: 12, delay: 0.25 }}>
                <Mascot mood={done ? "hop" : "idle"} size={86} />
            </motion.div>
            <motion.div className="fill-box" animate={done && count >= total ? { scale: [1, 1.12, 1] } : {}} transition={{ duration: 0.35 }}>
                <Art item={item} />
                <motion.div className="fill-cubes" aria-hidden="true" animate={{ opacity: done && count >= total ? 0 : 1 }} transition={{ delay: 0.25, duration: 0.3 }}>
                    {Array.from({ length: count }, (_, i) => (
                        <motion.i
                            key={i}
                            style={{ background: CUBE_COLORS[i % CUBE_COLORS.length], gridRow: 4 - Math.floor(i / 4), gridColumn: (i % 4) + 1 }}
                            initial={{ y: -150 - (i % 4) * 8, scaleY: 1, opacity: 0.9 }}
                            animate={{ y: 0, scaleY: [1, 1, 0.7, 1], opacity: 1 }}
                            transition={{ y: { type: "spring", stiffness: 520, damping: 26 }, scaleY: { duration: 0.42, times: [0, 0.55, 0.75, 1] } }}
                        />
                    ))}
                </motion.div>
            </motion.div>
        </div>
    );
}

/** An empty list, with the mascot waving next to the message. */
export function MascotEmpty({ children, mood = "wave" }) {
    return (
        <motion.div className="empty mascot-empty" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
            <Mascot mood={mood} size={84} style={{ margin: "0 auto 8px" }} />
            <div>{children}</div>
        </motion.div>
    );
}
