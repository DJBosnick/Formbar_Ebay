// The loading screen: the logo drops in, the mascot hops, the Wii's ring of dots turns, and the
// bar follows what has really loaded. Tips change every few seconds. It zooms away when done.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { soundFiles } from "../lib/sound.js";
import { Spinner } from "../ui/bits.jsx";

const LOADING_MIN_MS = 5000;

const TIPS = [
    "Bids cost nothing until you win. If someone outbids you, nothing is charged.",
    "Your PIN only goes to Formbar when you approve a payment, and is never saved.",
    "Tap Watch on a listing to keep an eye on it from My Fbay.",
    "Add Buy It Now items to your cart and buy them all with one PIN.",
    "Bids in the last 30 seconds of an auction add 30 more seconds.",
    "Turn on dark mode in Settings.",
    "Listed items are held safely by Fbay until they sell.",
    "Sellers can accept or decline your offers, and you can withdraw one while it is waiting.",
    "Auction winners have a day to pay for what they won.",
    "Rate the other side after a sale so others know who to trust.",
    "Trade offers can include items and digipogs together.",
    "My Fbay, Deliveries shows everything Fbay has sent you.",
    'Sellers who take offers show "or Best Offer" on their listings.',
];

/**
 * @param {{boot: (loader: {step: Function, files: Function}) => Promise<void>, onDone: () => void}} props
 */
export default function Splash({ boot, onDone }) {
    const [status, setStatus] = useState("Starting up...");
    const [shown, setShown] = useState(0);
    const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
    const work = useRef({ total: 4 + 4 + soundFiles().length + 8, done: 0, finished: false, started: 0 });
    const started = useRef(false);
    // The parent re-renders while loading; keep the latest callbacks without restarting anything.
    const done = useRef(onDone);
    done.current = onDone;

    // Run the loading steps once.
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        const w = work.current;
        w.started = performance.now();
        const loader = {
            async step(text, fn, weight = 1) {
                setStatus(text);
                try {
                    return await fn();
                } finally {
                    w.done += weight;
                }
            },
            async files(text, urls) {
                setStatus(text);
                await Promise.all(
                    urls.map((url) =>
                        fetch(url)
                            .then((r) => r.blob())
                            .catch(() => null)
                            .finally(() => (w.done += 1))
                    )
                );
            },
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
        boot(loader).finally(() => {
            setStatus("Ready!");
            w.done = w.total;
            w.finished = true;
        });
    }, []);

    // The bar eases toward the real progress, and never finishes before LOADING_MIN_MS.
    useEffect(() => {
        let raf;
        let value = 0;
        const tick = () => {
            const w = work.current;
            const real = w.total ? w.done / w.total : 0;
            const timeCap = Math.min(1, (performance.now() - w.started) / LOADING_MIN_MS);
            const target = w.finished ? timeCap : Math.min(real, timeCap, 0.99);
            value += (target - value) * 0.12;
            if (target - value < 0.002) value = target;
            setShown(value);
            if (w.finished && value >= 1) return done.current();
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    useEffect(() => {
        const t = setInterval(() => setTip((i) => (i + 1) % TIPS.length), 3500);
        return () => clearInterval(t);
    }, []);

    return (
        <motion.div className="splash" role="status" aria-live="polite" exit={{ opacity: 0, scale: 1.08, transition: { duration: 0.6, ease: "easeInOut" } }}>
            <div className="hero">
                <motion.img className="logo" src="/img/fbay-logo.svg" alt="fbay" initial={{ y: -80, opacity: 0, scale: 0.7 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 180, damping: 11 }} />
                <motion.img
                    className="mascot"
                    src="/img/mascot"
                    alt=""
                    initial={{ x: 60, opacity: 0, rotate: 20 }}
                    animate={{ x: 0, opacity: 1, rotate: 0, y: [0, -14, 0] }}
                    transition={{ x: { type: "spring", delay: 0.35 }, opacity: { delay: 0.35 }, rotate: { type: "spring", delay: 0.35 }, y: { repeat: Infinity, duration: 1.1, delay: 0.9, ease: "easeInOut", repeatDelay: 0.6 } }}
                />
            </div>
            <motion.div initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.5 }}>
                <Spinner />
            </motion.div>
            <AnimatePresence mode="wait">
                <motion.div key={status} className="loading-text" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
                    {status}
                </motion.div>
            </AnimatePresence>
            <motion.div className="loading-row" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
                <div className="progress loading-bar">
                    <div style={{ width: `${(shown * 100).toFixed(1)}%` }} />
                </div>
                <span className="loading-percent">{Math.floor(shown * 100)}%</span>
            </motion.div>
            <div className="tip">
                <b>Tip:</b>{" "}
                <AnimatePresence mode="wait">
                    <motion.span key={tip} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                        {TIPS[tip]}
                    </motion.span>
                </AnimatePresence>
            </div>
        </motion.div>
    );
}
