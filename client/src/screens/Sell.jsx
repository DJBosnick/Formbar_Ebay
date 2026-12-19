// Sell an item in three steps: pick it from your inventory, pick how to sell it, then the details.
// The steps slide sideways (back slides the other way) and the step bar fills in.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { mascotReact } from "../../../public/js/mascot.js";
import { api } from "../lib/api.js";
import { CATEGORY_LABELS, fmt, pogs, TYPE_LABELS } from "../lib/format.js";
import { go } from "../lib/router.js";
import { play } from "../lib/sound.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { secureAction } from "../lib/flows.jsx";
import { Art, Icon, Spinner } from "../ui/bits.jsx";
import { errorDialog } from "../ui/dialogs.jsx";
import { PrivateTag, stagger } from "../ui/listing.jsx";
import { PageHead } from "../shell/Shell.jsx";
import { Mascot, MascotEmpty } from "../ui/mascot.jsx";

const LENGTHS = [
    [5, "5 minutes"],
    [15, "15 minutes"],
    [60, "1 hour"],
    [360, "6 hours"],
    [1440, "1 day"],
    [4320, "3 days"],
    [10080, "7 days"],
];

const slide = {
    enter: (dir) => ({ opacity: 0, x: dir * 90 }),
    center: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 280, damping: 28 } },
    leave: (dir) => ({ opacity: 0, x: dir * -90, transition: { duration: 0.16 } }),
};

const pop = {
    hidden: { opacity: 0, scale: 0.8, y: 14 },
    show: { opacity: 1, scale: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 20 } },
};

function StepBar({ step }) {
    return (
        <div className="steps">
            {[1, 2, 3].map((n) => (
                <span key={n} style={{ position: "relative", overflow: "hidden" }}>
                    <motion.i style={{ position: "absolute", inset: 0, background: "var(--accent)", borderRadius: 99, transformOrigin: "left" }} initial={false} animate={{ scaleX: n <= step ? 1 : 0 }} transition={{ type: "spring", stiffness: 200, damping: 26 }} />
                </span>
            ))}
        </div>
    );
}

function PickItem({ onPick }) {
    const { data, error } = useLoad(() => api("GET", "/inventory"), []);
    if (error) return <div className="empty">{error.message}</div>;
    if (!data)
        return (
            <div className="empty">
                <Spinner />
                Loading your inventory...
            </div>
        );
    return (
        <>
            <div className="section-title">Your Formbar inventory</div>
            {data.items.length ? (
                <motion.div className="inv-grid" variants={stagger(0.05)} initial="hidden" animate="show">
                    {data.items.map((it) => (
                        <motion.button key={it.id} className="card hoverable inv-card" variants={pop} whileHover={{ y: -6, scale: 1.03 }} whileTap={{ scale: 0.95 }} onClick={() => onPick(it)}>
                            <Art item={it} qty={it.quantity} />
                            <div>{it.name}</div>
                            <div className="muted" style={{ fontWeight: 400 }}>
                                You have {fmt(it.quantity)}
                            </div>
                        </motion.button>
                    ))}
                </motion.div>
            ) : (
                <MascotEmpty mood="sad">
                    Your Formbar inventory is empty.
                    <br />
                    Earn items in class, then come back to sell them.
                </MascotEmpty>
            )}
        </>
    );
}

const TYPES = [
    ["sale", "cart", "Buy It Now", "Set a price. First buyer gets it. You can allow offers too."],
    ["auction", "gavel", "Auction", "Set a starting bid and a time. Highest bid wins."],
    ["trade", "swap", "Trade", "Say what you want. People offer items or digipogs."],
];

function PickType({ item, onPick }) {
    return (
        <>
            <div className="row" style={{ marginBottom: 18 }}>
                <Art item={item} qty={item.quantity} />
                <Mascot mood="hop" size={64} style={{ order: 2, marginLeft: "auto" }} />
                <div>
                    <h2 style={{ margin: 0 }}>{item.name}</h2>
                    <div className="muted">{item.description}</div>
                </div>
            </div>
            <motion.div className="type-pick" variants={stagger(0.08)} initial="hidden" animate="show">
                {TYPES.map(([type, icon, label, text]) => (
                    <motion.button key={type} className="btn" data-sfx="radio" variants={pop} whileHover="hover" whileTap={{ scale: 0.95 }} onClick={() => onPick(type)}>
                        <motion.span className="ico" variants={{ hover: { rotate: [0, -12, 10, -5, 0], scale: 1.12, transition: { duration: 0.5 } } }}>
                            <Icon name={icon} size={56} />
                        </motion.span>
                        {label}
                        <small>{text}</small>
                    </motion.button>
                ))}
            </motion.div>
        </>
    );
}

/** What this item (or, failing that, its category) recently sold for, from /price-check. */
function PriceCheck({ item, category, onUse }) {
    const [check, setCheck] = useState(null);
    useEffect(() => {
        let live = true;
        api("GET", `/price-check?itemId=${encodeURIComponent(item.id)}&category=${encodeURIComponent(category)}`)
            .then((c) => live && setCheck(c))
            .catch(() => {});
        return () => {
            live = false;
        };
    }, [item.id, category]);
    if (!check) return null;
    const range = (c) =>
        c.low === c.high ? (
            <>{pogs(c.typical)} each</>
        ) : (
            <>
                {pogs(c.low)} to {pogs(c.high)} each, usually about <b>{pogs(c.typical)}</b>
            </>
        );
    const times = (n) => (n === 1 ? "once" : `${n} times`);
    const pick = check.item || check.category;
    return (
        <div className="full price-check" aria-live="polite">
            <Icon name="tag" size={22} />
            <div>
                <b className="price-check-title">Price check</b>
                <p>
                    {check.item ? (
                        <>
                            <b>{item.name}</b> sold {times(check.item.count)} in the last {check.days} days for {range(check.item)}.
                        </>
                    ) : check.category ? (
                        <>
                            No {item.name} sold in the last {check.days} days. Other {CATEGORY_LABELS[category] || "items"} sold {times(check.category.count)} for {range(check.category)}.
                        </>
                    ) : (
                        <>Nothing like this sold in the last {check.days} days, so there's no price to compare yet.</>
                    )}
                </p>
            </div>
            {pick && onUse && (
                <button type="button" className="btn small" onClick={() => onUse(pick.typical)}>
                    Use {fmt(pick.typical)}
                </button>
            )}
        </div>
    );
}

function Details({ item, type, form, setForm }) {
    const { config } = useApp();
    const f = form;
    const set = (k) => (e) => setForm({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
    const max = config.maxSellerTags;
    const tags = f.tags || [];
    return (
        <form className="form-grid" onSubmit={(e) => e.preventDefault()}>
            <label className="full">
                Title
                <input className="field" maxLength={80} placeholder={item.name} value={f.title || ""} onChange={set("title")} />
            </label>
            <label>
                Quantity (you have {fmt(item.quantity)})
                <input className="field" type="number" min="1" max={item.quantity} value={f.quantity ?? 1} onChange={set("quantity")} />
            </label>
            <label>
                Category
                <select className="field" value={f.category || Object.keys(CATEGORY_LABELS)[0]} onChange={set("category")}>
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                            {v}
                        </option>
                    ))}
                </select>
            </label>
            {type === "sale" && (
                <>
                    <label>
                        Price (digipogs)
                        <input className="field" type="number" min="1" value={f.price ?? 100} onChange={set("price")} />
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={f.acceptOffers ?? true} onChange={set("acceptOffers")} /> Accept offers (Best Offer)
                    </label>
                </>
            )}
            {type === "auction" && (
                <>
                    <label>
                        Starting bid
                        <input className="field" type="number" min="1" value={f.startPrice ?? 50} onChange={set("startPrice")} />
                    </label>
                    <label>
                        Bid increment
                        <input className="field" type="number" min="1" value={f.minIncrement ?? 5} onChange={set("minIncrement")} />
                    </label>
                    <label>
                        Auction length
                        <select className="field" value={f.durationMinutes ?? 1440} onChange={set("durationMinutes")}>
                            {LENGTHS.map(([v, t]) => (
                                <option key={v} value={v}>
                                    {t}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Buy It Now price (optional)
                        <input className="field" type="number" min="2" placeholder="none" value={f.buyNowPrice ?? ""} onChange={set("buyNowPrice")} />
                    </label>
                </>
            )}
            {type !== "trade" && <PriceCheck item={item} category={f.category || Object.keys(CATEGORY_LABELS)[0]} onUse={type === "sale" ? (price) => setForm({ ...f, price }) : null} />}
            {type === "trade" && (
                <label className="full">
                    What do you want in trade?
                    <input className="field" maxLength={300} placeholder="e.g. Golden Pog, or any pass" value={f.tradeWants || ""} onChange={set("tradeWants")} />
                </label>
            )}
            <div className="full">
                <div className="photos-label">
                    Tags <span className="muted">(up to {max}, optional)</span>
                </div>
                <div className="tag-picker">
                    {Object.entries(config.tags || {})
                        .filter(([, t]) => !t.adminOnly)
                        .map(([k, t]) => {
                            const on = tags.includes(k);
                            return (
                                <motion.label key={k} className="tag-option" animate={on ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ duration: 0.25 }}>
                                    <input type="checkbox" checked={on} disabled={!on && tags.length >= max} onChange={() => setForm({ ...f, tags: on ? tags.filter((x) => x !== k) : [...tags, k] })} />{" "}
                                    <span className="type-chip tag" style={{ background: t.color }}>
                                        {t.label}
                                    </span>
                                </motion.label>
                            );
                        })}
                </div>
            </div>
            <label className="full">
                Description
                <textarea className="field" maxLength={2000} placeholder="Tell buyers about it" value={f.description || ""} onChange={set("description")} />
            </label>
            <label className="check full">
                <input type="checkbox" checked={Boolean(f.private)} onChange={set("private")} /> Private listing <span className="muted">(only the user IDs you pick can see it)</span>
            </label>
            <AnimatePresence initial={false}>
                {f.private && (
                    <motion.label className="full" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                        Who can see it (user IDs, separated by commas, up to {config.maxAllowedViewers})
                        <input className="field" placeholder="e.g. 12, 34" autoFocus value={f.allowedIds || ""} onChange={set("allowedIds")} />
                    </motion.label>
                )}
            </AnimatePresence>
            <p className="muted full photo-note">Pictures can be added on the classic Sell page for now. Without one, the item's own picture is used.</p>
        </form>
    );
}

export default function Sell() {
    const { config } = useApp();
    const [s, setS] = useState({ step: 1, dir: 1, form: {} });
    if (!config?.tradingEnabled)
        return (
            <>
                <PageHead title="Sell an Item" />
                <main id="view">
                    <div className="empty">
                        <span className="ico">
                            <Icon name="warning" size={44} />
                        </span>
                        Selling is switched off until Fbay's escrow account on Formbar is set up.
                    </div>
                </main>
            </>
        );

    const next = (changes) => {
        play("slideLeft");
        setS((x) => ({ ...x, ...changes, step: x.step + 1, dir: 1 }));
    };
    const back = () => {
        play("slideRight");
        if (s.step > 1) setS((x) => ({ ...x, step: x.step - 1, dir: -1 }));
        else go("#/");
    };

    const listIt = async () => {
        const f = s.form;
        const it = s.item;
        const tags = f.tags || [];
        const isPrivate = Boolean(f.private);
        const allowedIds = isPrivate ? (f.allowedIds || "").split(/[\s,]+/).filter(Boolean) : [];
        if (isPrivate && !allowedIds.length) return errorDialog("Add at least one user ID who can see this private listing.");
        const quantity = Number(f.quantity ?? 1);
        const input = {
            type: s.type,
            itemId: it.id,
            title: f.title || "",
            quantity,
            category: f.category || Object.keys(CATEGORY_LABELS)[0],
            description: f.description || "",
            tags,
            private: isPrivate,
            allowedIds,
            ...(s.type === "sale" && { price: f.price ?? 100, acceptOffers: f.acceptOffers ?? true }),
            ...(s.type === "auction" && { startPrice: f.startPrice ?? 50, minIncrement: f.minIncrement ?? 5, durationMinutes: f.durationMinutes ?? 1440, buyNowPrice: f.buyNowPrice || "" }),
            ...(s.type === "trade" && { tradeWants: f.tradeWants || "" }),
        };
        const title = f.title || (quantity > 1 ? `${it.name} x${quantity}` : it.name);
        const terms =
            s.type === "sale" ? (
                <>
                    for <b>{pogs(input.price)}</b>
                    {input.acceptOffers ? " or best offer" : ""}
                </>
            ) : s.type === "auction" ? (
                <>
                    as an auction starting at <b>{pogs(input.startPrice)}</b>
                </>
            ) : (
                <>
                    for trade (wants: <b>{input.tradeWants}</b>)
                </>
            );
        const result = await secureAction({
            confirmTitle: "List this item?",
            confirmBody: (
                <>
                    <Art item={it} qty={quantity} />
                    <p>
                        List <b>{title}</b> {terms}?
                    </p>
                    {isPrivate && (
                        <p>
                            <PrivateTag /> Only you and user{allowedIds.length === 1 ? "" : "s"} <b>{allowedIds.join(", ")}</b> will be able to see it.
                        </p>
                    )}
                    <p className="muted">The item moves from your Formbar inventory to Fbay, which holds it until it sells. End the listing any time{s.type === "auction" ? " before the first bid" : ""} to get it back.</p>
                </>
            ),
            pinText: "Send your item to Fbay.",
            waitTitle: "Sending your item to Fbay...",
            item: it,
            run: (pin) => api("POST", "/listings", { ...input, photos: [], pin }),
            doneTitle: "Your item is listed!",
            doneText: (
                <>
                    <b>{title}</b> is now on Fbay.
                </>
            ),
        });
        if (result) {
            mascotReact("listed");
            go(`#/listing/${result.id}`);
        }
    };

    const titles = ["Sell · Step 1 of 3: Choose an item", "Sell · Step 2 of 3: How to sell", `Sell · Step 3 of 3: ${TYPE_LABELS[s.type] || ""} details`];
    return (
        <>
            <PageHead
                title={titles[s.step - 1]}
                back={s.step > 1 ? back : undefined}
                right={
                    s.step === 3 && (
                            <motion.button className="btn primary glow-pulse" data-sfx="decide" onClick={listIt} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 400, damping: 15 }} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.95 }}>
                                List Item
                            </motion.button>
                    )
                }
            />
            <main id="view">
                <StepBar step={s.step} />
                <div className="sell-steps">
                    <AnimatePresence mode="wait" custom={s.dir} initial={false}>
                        <motion.div key={s.step} custom={s.dir} variants={slide} initial="enter" animate="center" exit="leave">
                            {s.step === 1 && <PickItem onPick={(item) => next({ item, form: {} })} />}
                            {s.step === 2 && <PickType item={s.item} onPick={(type) => next({ type })} />}
                            {s.step === 3 && <Details item={s.item} type={s.type} form={s.form} setForm={(form) => setS((x) => ({ ...x, form }))} />}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </main>
        </>
    );
}
