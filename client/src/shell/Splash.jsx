// The loading screen: the logo drops in, the mascot hops, the Wii's ring of dots turns, and the
// bar follows what has really loaded (downloads by their real size in bytes). Tips change every
// few seconds. There is no minimum time: it zooms away as soon as everything is loaded.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { preloadFiles } from "../../../public/js/preload.js";
import { Spinner } from "../ui/bits.jsx";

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
    // Shares of the bar (out of 100): main.jsx gives the two quick server steps 5 each and the
    // downloads 90, since they are nearly all the wait. partial is the running step's progress.
    const work = useRef({ total: 100, done: 0, partial: 0, finished: false });
    const started = useRef(false);
    // The parent re-renders while loading; keep the latest callbacks without restarting anything.
    const done = useRef(onDone);
    done.current = onDone;

    // Run the loading steps once.
    useEffect(() => {
        if (started.current) return;
        started.current = true;
        const w = work.current;
        const loader = {
            async step(text, fn, weight = 1) {
                setStatus(text);
                try {
                    return await fn();
                } finally {
                    w.done += weight;
                }
            },
            /** Download files into the browser cache; the bar moves with the bytes downloaded. */
            async files(text, urls, weight) {
                setStatus(text);
                await preloadFiles(urls, (fraction) => (w.partial = fraction * weight));
                w.partial = 0;
                w.done += weight;
            },
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
        boot(loader).finally(() => {
            setStatus("Ready!");
            w.partial = 0;
            w.done = w.total;
            w.finished = true;
            // A hidden or covered window may not run animation frames, so the bar's last stretch can
            // stall; never keep a finished page waiting on it for more than half a second.
            setTimeout(() => done.current(), 500);
        });
    }, []);

    // The bar only eases toward the real progress (so it doesn't jump), and never runs ahead of it.
    useEffect(() => {
        let raf;
        let value = 0;
        const tick = () => {
            const w = work.current;
            const real = w.total ? (w.done + w.partial) / w.total : 0;
            const target = w.finished ? 1 : Math.min(real, 0.99);
            value += (target - value) * 0.25;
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
