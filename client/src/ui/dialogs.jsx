// Wii-style pop-ups: dialogs, confirm, the red error pop-up, the PIN pad and "Please wait...".
// They open from anywhere with a function call and pop in with a spring.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { errorCode } from "../lib/format.js";
import { play, phoneKey } from "../lib/sound.js";
import { Icon, Spinner } from "./bits.jsx";
import { FillAnimation, Peeker } from "./mascot.jsx";

let modals = [];
// A pop-up button plays its own eShop OK or Cancel sound, so closing stays quiet right after.
let quietUntil = 0;
let nextId = 1;
const subs = new Set();
const emit = () => subs.forEach((fn) => fn());
const subscribe = (fn) => (subs.add(fn), () => subs.delete(fn));

/**
 * Open a pop-up. `content(close)` draws its insides; `close(value)` resolves the promise.
 * `mascot` is how the mascot peeking over the top looks ("idle", "sad", "cheer"), or false for none.
 * @param {{title?: string, left?: boolean, className?: string, dismissable?: boolean, sound?: string|null, mascot?: string|false, content: (close: (v: any) => void) => React.ReactNode}} opts
 * @returns {Promise<any>}
 */
export function openModal(opts) {
    return new Promise((resolve) => {
        const id = nextId++;
        const close = (value) => {
            if (!modals.some((m) => m.id === id)) return;
            if (performance.now() > quietUntil) play("close");
            modals = modals.filter((m) => m.id !== id);
            emit();
            resolve(value);
        };
        if (opts.sound !== null) play(opts.sound || "open");
        modals = [...modals, { dismissable: true, mascot: "idle", ...opts, id, close }];
        emit();
    });
}

/** Buttons along the bottom of a pop-up. */
export function Actions({ actions, close }) {
    return (
        <div className="actions">
            {actions.map((a, i) => (
                <motion.button
                    key={i}
                    className={`btn${a.primary ? " primary" : ""}${a.danger ? " danger" : ""}`}
                    disabled={a.disabled}
                    data-sfx={a.primary ? "ok" : "cancel"}
                    onClick={() => {
                        quietUntil = performance.now() + 250;
                        a.onClick ? a.onClick() : close(a.value);
                    }}
                    whileTap={{ scale: 0.95 }}
                    autoFocus={a.primary}
                >
                    {a.label}
                </motion.button>
            ))}
        </div>
    );
}

/**
 * A plain pop-up with a title, a body and buttons.
 * @returns {Promise<any>} The pressed button's value, or null when dismissed.
 */
export function dialog({ title = "", body = null, actions = [{ label: "OK", value: true, primary: true }], left, className, dismissable = true, sound, mascot }) {
    return openModal({
        title,
        left,
        className,
        dismissable,
        sound,
        ...(mascot !== undefined && { mascot }),
        content: (close) => (
            <>
                <div className="dialog-body">{body}</div>
                {actions.length > 0 && <Actions actions={actions} close={close} />}
            </>
        ),
    });
}

/** Two-button "Is this OK?" question. @returns {Promise<boolean>} */
export async function confirm(title, body, yes = "Yes", no = "No") {
    const v = await dialog({ title, body, actions: [{ label: no, value: false }, { label: yes, value: true, primary: true }] });
    return v === true;
}

/**
 * The red error pop-up, with the error code when given the Error from api().
 * @param {Error|string} error
 * @param {string} [title]
 */
export async function errorDialog(error, title = "") {
    const message = typeof error === "string" ? error : error?.message || "Something went wrong.";
    const code = typeof error === "string" ? "" : errorCode(error?.status, message);
    play("errorPopup");
    await dialog({
        title,
        className: "error-dialog",
        sound: null,
        mascot: "sad",
        body: (
            <>
                {code && (
                    <motion.p className="error-code" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 }}>
                        Error Code: {code}
                    </motion.p>
                )}
                <motion.p className="error-text" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.22 }}>
                    {message}
                </motion.p>
            </>
        ),
        actions: [{ label: "OK", value: true }],
    });
}

function shuffledDigits() {
    const digits = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
    const random = new Uint32Array(1);
    for (let i = digits.length - 1; i > 0; i--) {
        const range = i + 1;
        const limit = Math.floor(0x100000000 / range) * range;
        let value;
        do {
            crypto.getRandomValues(random);
            value = random[0];
        } while (value >= limit);
        const j = value % range;
        [digits[i], digits[j]] = [digits[j], digits[i]];
    }
    return digits;
}

function PinPad({ subtitle, close }) {
    const [pin, setPin] = useState("");
    const [flash, setFlash] = useState(null);
    const keys = useRef(null);
    if (!keys.current) {
        const d = shuffledDigits();
        keys.current = [...d.slice(0, 9), "clear", d[9], "back"];
    }
    const pinRef = useRef(pin);
    pinRef.current = pin;
    const press = (k) => {
        if (k === "back") {
            setPin((p) => p.slice(0, -1));
            play("keyBack");
        } else if (k === "clear") {
            setPin("");
            play("keyBack");
        } else if (pinRef.current.length < 6) {
            setPin((p) => p + k);
            phoneKey();
        }
        setFlash(k);
        setTimeout(() => setFlash(null), 120);
    };
    useEffect(() => {
        const onKey = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const k = /^\d$/.test(e.key) ? e.key : e.key === "Backspace" ? "back" : e.key === "Delete" ? "clear" : null;
            if (k) {
                e.preventDefault();
                press(k);
            } else if (e.key === "Enter") {
                e.preventDefault();
                if (pinRef.current.length >= 4) close(pinRef.current);
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
        <>
            <div className="dialog-body">
                <p className="muted">{subtitle}</p>
                <div className="pin-display">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                        <span key={i} className={`${i >= 4 ? "optional" : ""}${i < pin.length ? " filled" : ""}`}>
                            <AnimatePresence>
                                {i < pin.length && <motion.i className="pin-dot" initial={{ scale: 0 }} animate={{ scale: [0, 1.35, 1] }} exit={{ scale: 0 }} transition={{ duration: 0.25 }} />}
                            </AnimatePresence>
                        </span>
                    ))}
                </div>
                <p className="muted pin-hint">Formbar PINs are 4 to 6 digits.</p>
                <div className="keypad">
                    {keys.current.map((k, i) => (
                        <motion.button
                            key={k}
                            className={`btn${flash === k ? " pressed" : ""}`}
                            data-sfx="none"
                            onClick={() => press(k)}
                            initial={{ opacity: 0, scale: 0.6 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.05 + i * 0.025, type: "spring", stiffness: 500, damping: 22 }}
                            whileTap={{ scale: 0.88 }}
                        >
                            {k === "back" ? <Icon name="back" size={28} /> : k === "clear" ? "C" : k}
                        </motion.button>
                    ))}
                </div>
            </div>
            <Actions
                close={close}
                actions={[
                    { label: "Cancel", value: null },
                    { label: "OK", primary: true, disabled: pin.length < 4, onClick: () => close(pin) },
                ]}
            />
        </>
    );
}

/**
 * The on-screen number pad for the Formbar PIN, with shuffled keys. The PIN goes straight to
 * Formbar and is never saved.
 * @returns {Promise<string|null>}
 */
export function pinPad(subtitle = "Enter your Formbar PIN to confirm.") {
    return openModal({ title: "Enter PIN", content: (close) => <PinPad subtitle={subtitle} close={close} /> });
}

function Progress({ title, text, done, item }) {
    const [pct, setPct] = useState(4);
    useEffect(() => {
        const t = setInterval(() => setPct((p) => Math.min(92, p + (95 - p) * 0.18)), 180);
        return () => clearInterval(t);
    }, []);
    if (item)
        return (
            <div className="dialog-body">
                <FillAnimation item={item} done={done} />
                <p className="muted">{text}</p>
            </div>
        );
    return (
        <div className="dialog-body">
            <p className="muted">{text}</p>
            <Spinner />
            <div className="progress">
                <motion.div animate={{ width: `${done ? 100 : pct}%` }} transition={{ duration: done ? 0.3 : 0.18 }} />
            </div>
        </div>
    );
}

/**
 * Wii Shop style "Please wait..." with the dot ring and a filling bar. Given the item being
 * bought or sent, it shows the item filling up with cubes while the mascot peeks out instead.
 * @param {string} title
 * @param {string} [text]
 * @param {{item?: Object}} [opts]
 * @returns {{finish: () => Promise<void>, close: () => void}}
 */
export function progress(title, text = "Please wait...", { item } = {}) {
    const opened = Date.now();
    let closeFn;
    let setDone;
    const Body = () => {
        const [done, sd] = useState(false);
        setDone = sd;
        return <Progress title={title} text={text} done={done} item={item} />;
    };
    openModal({
        title,
        dismissable: false,
        sound: null,
        mascot: false,
        content: (close) => {
            closeFn = close;
            return <Body />;
        },
    });
    return {
        async finish() {
            // Let the cubes drop for a moment even when Formbar answers right away.
            if (item) await new Promise((r) => setTimeout(r, Math.max(0, 1700 - (Date.now() - opened))));
            setDone?.(true);
            if (!item) play("waitEnd");
            await new Promise((r) => setTimeout(r, item ? 1150 : 380));
            closeFn?.(null);
        },
        close() {
            closeFn?.(null);
        },
    };
}

/** Where every pop-up is drawn. Put it once at the root. */
export function DialogHost() {
    const list = useSyncExternalStore(subscribe, () => modals);
    useEffect(() => {
        document.documentElement.classList.toggle("modal-open", list.length > 0);
        const onKey = (e) => {
            const top = list[list.length - 1];
            if (e.key === "Escape" && top?.dismissable) top.close(null);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [list]);
    return (
        <AnimatePresence>
            {list.map((m) => (
                <motion.div
                    key={m.id}
                    className="overlay"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 0.18 } }}
                    onMouseDown={(e) => e.target === e.currentTarget && m.dismissable && m.close(null)}
                >
                    <motion.div
                        className="dialog-wrap"
                        initial={{ scale: 0.8, opacity: 0, y: 24 }}
                        animate={{ scale: 1, opacity: 1, y: 0 }}
                        exit={{ scale: 0.9, opacity: 0, y: 10, transition: { duration: 0.16 } }}
                        transition={{ type: "spring", stiffness: 420, damping: 26 }}
                    >
                        {m.mascot && <Peeker mood={m.mascot} />}
                        <div className={`dialog${m.left ? " left" : ""}${m.className ? ` ${m.className}` : ""}`} role="dialog" aria-modal="true">
                            {m.title && <h2>{m.title}</h2>}
                            {m.content(m.close)}
                        </div>
                    </motion.div>
                </motion.div>
            ))}
        </AnimatePresence>
    );
}
