// Fbay's mascot, the little shopping bag: peeking over the top of pop-ups, waving on empty pages,
// and the "your item is on its way" animation.
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { play } from "../lib/sound.js";
import { MascotRig } from "../../../public/js/mascot.js";
import { Art } from "./bits.jsx";

/**
 * The mascot, made from her own picture cut into body and feet (public/js/mascot.js), each piece
 * only moved and turned. Moves: idle, squish, walk, hop, cheer, bow, wave, sad, dizzy, sleep.
 * Plays the move's character sound unless `quiet`. She never shows text; clicking her makes her
 * hop and say hello in her voice only. `size` is how wide she is, in pixels. `turn` gives her a
 * Color Shop color of her own (degrees of hue shift); left out, she wears the one you have on.
 */
export function Mascot({ mood = "idle", size = 80, className = "", style, quiet = false, turn = null }) {
    const holder = useRef(null);
    const rig = useRef(null);
    useEffect(() => {
        rig.current = new MascotRig({ size, move: mood, quiet: true, turn });
        holder.current.appendChild(rig.current.el);
        rig.current.el.addEventListener("click", () => {
            rig.current?.move("hop", { quiet: true });
            rig.current?.talk();
        });
        return () => rig.current?.destroy();
        // The rig is made once; mood and size changes are applied below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        rig.current?.move(mood, { quiet });
    }, [mood, quiet]);
    useEffect(() => {
        rig.current?.setSize(size);
    }, [size]);
    useEffect(() => {
        rig.current?.setTurn(turn);
    }, [turn]);
    return <span ref={holder} className={`mascot-sprite ${className}`} style={{ display: "inline-block", lineHeight: 0, ...style }} />;
}
/** The mascot peeking over the top edge of a pop-up, from behind it. */
export function Peeker({ mood = "idle" }) {
    // It springs up from behind the pop-up with a hop (or slumps, when sad).
    useEffect(() => {
        const t = setTimeout(() => play(mood === "sad" ? "charaDrop" : mood === "cheer" ? "charaJumpRoll" : "charaJump"), 180);
        return () => clearTimeout(t);
    }, [mood]);
    return (
        <motion.div
            className="mascot-peek"
            initial={{ y: 70, rotate: 12 }}
            animate={{ y: 0, rotate: mood === "sad" ? -8 : 0 }}
            exit={{ y: 70, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 260, damping: 15, delay: 0.18 }}
        >
            <Mascot mood={mood === "cheer" ? "cheer" : mood === "sad" ? "sad" : "idle"} size={78} quiet />
        </motion.div>
    );
}

const CUBE_COLORS = ["#ff7eb6", "#9b4dea", "#43b02a", "#ffb02e", "#30b6e8", "#f25c54"];

/**
 * "Your item is on its way": a row of coloured cubes keeps dropping into the item while the
 * mascot peeks out from behind it. When `done`, the box fills up and the mascot jumps.
 * @param {{item: Object, done: boolean}} props
 */
export function FillAnimation({ item, done }) {
    const total = 16;
    const [count, setCount] = useState(0);
    // The eShop's own sounds: candy dropping in, then "download complete" as the box pops.
    useEffect(() => play("candyDrop"), []);
    useEffect(() => {
        if (!done) return;
        play("charaJump");
        const t = setTimeout(() => play("downloadComplete"), 300);
        return () => clearTimeout(t);
    }, [done]);
    // While waiting, one row of cubes drops in over and over: Formbar doesn't say how far along it
    // is, so the box doesn't fill up as if it knew. It fills only once the transfer has really finished.
    useEffect(() => {
        const t = setInterval(() => setCount((c) => (done ? Math.min(total, c + 2) : (c % 4) + 1)), done ? 45 : 260);
        return () => clearInterval(t);
    }, [done]);
    return (
        <div className="fill-anim">
            <motion.div className="fill-peek" initial={{ x: -10, rotate: -18, opacity: 0 }} animate={{ x: 96, rotate: done ? 0 : 14, opacity: 1 }} transition={{ type: "spring", stiffness: 160, damping: 12, delay: 0.25 }}>
                <Mascot mood={done ? "hop" : "idle"} size={86} quiet />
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
    // The mascot "says" the message, in the eShop character's voice.
    useEffect(() => play("charaHello"), []);
    return (
        <motion.div className="empty mascot-empty" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
            <Mascot mood={mood} size={84} style={{ margin: "0 auto 8px" }} quiet />
            <div>{children}</div>
        </motion.div>
    );
}
