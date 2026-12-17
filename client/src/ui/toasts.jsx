// Little messages that slide in at the corner and leave on their own.
import { useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { play } from "../lib/sound.js";

let toasts = [];
let nextId = 1;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn());

/**
 * @param {string} title
 * @param {string} [text]
 * @param {{error?: boolean, sound?: boolean}} [opts]
 */
export function toast(title, text = "", opts = {}) {
    const id = nextId++;
    toasts = [...toasts, { id, title, text, error: opts.error }];
    emit();
    if (opts.sound !== false) play(opts.error ? "error" : "notify");
    setTimeout(() => {
        toasts = toasts.filter((t) => t.id !== id);
        emit();
    }, 5200);
}

export function Toasts() {
    const list = useSyncExternalStore((fn) => (subs.add(fn), () => subs.delete(fn)), () => toasts);
    return (
        <div id="toasts">
            <AnimatePresence>
                {list.map((t) => (
                    <motion.div
                        key={t.id}
                        layout
                        className={`toast${t.error ? " error" : ""}`}
                        initial={{ x: 140, opacity: 0, scale: 0.9 }}
                        animate={{ x: 0, opacity: 1, scale: 1 }}
                        exit={{ x: 140, opacity: 0, transition: { duration: 0.25 } }}
                        transition={{ type: "spring", stiffness: 380, damping: 28 }}
                    >
                        <b>{t.title}</b>
                        {t.text}
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
}
