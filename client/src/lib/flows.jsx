// Things that move digipogs or items: confirm, PIN, "Please wait...", then the result.
import { useState } from "react";
import { motion } from "motion/react";
import { api } from "./api.js";
import { cover, fmt, pogs } from "./format.js";
import { go } from "./router.js";
import { play } from "./sound.js";
import { Art, ListingTitle } from "../ui/bits.jsx";
import { Actions, confirm, dialog, errorDialog, openModal, pinPad, progress } from "../ui/dialogs.jsx";
import { toast } from "../ui/toasts.jsx";

/** A big check mark that draws itself, for "Done!" pop-ups. */
export function DoneMark() {
    return (
        <motion.svg className="done-mark" viewBox="0 0 52 52" width="78" height="78" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 14 }}>
            <motion.circle cx="26" cy="26" r="23" fill="none" strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45 }} />
            <motion.path d="M15 27l7 7 15-16" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.35, duration: 0.35 }} />
        </motion.svg>
    );
}

/**
 * Confirm, ask for the PIN, show "Please wait..." while it runs, then show how it went.
 * @returns {Promise<any|null>} The API result, or null if cancelled or it failed.
 */
export async function secureAction({ confirmTitle, confirmBody, pinText, waitTitle, run, doneTitle, doneText, doneSound = "charaComplete", after, item }) {
    if (confirmTitle && !(await confirm(confirmTitle, confirmBody))) return null;
    const pin = await pinPad(pinText);
    if (!pin) return null;
    const wait = progress(waitTitle, "Talking to Formbar. Please don't close this page.", { item });
    try {
        const result = await run(pin);
        await wait.finish();
        play(doneSound);
        await dialog({
            mascot: "cheer",
            title: typeof doneTitle === "function" ? doneTitle(result) : doneTitle,
            sound: null,
            body: (
                <>
                    <DoneMark />
                    <p>{typeof doneText === "function" ? doneText(result) : doneText}</p>
                </>
            ),
        });
        after?.(result);
        return result;
    } catch (err) {
        wait.close();
        await errorDialog(err);
        return null;
    }
}

/** Send people who aren't signed in to the sign-in page. @returns {boolean} signed in */
export function requireLogin(user) {
    if (user) return true;
    go(`#/login?next=${encodeURIComponent(location.hash || "#/")}`);
    return false;
}

/** Bid on an auction: a plain bid, or a max bid (Fbay bids for you up to it). */
export async function bidFlow(l, amount, isMax, user, after) {
    if (!requireLogin(user)) return;
    const raising = isMax && l.highBidder?.id === user.id;
    const min = raising ? Math.max(l.nextMinBid, (l.myMaxBid ?? 0) + 1) : l.nextMinBid;
    if (!Number.isInteger(amount) || amount < min) return errorDialog(`Your ${isMax ? "max bid" : "bid"} must be at least ${pogs(min)}.`, "Check your bid");
    return secureAction({
        confirmTitle: raising ? "Raise your max bid?" : isMax ? "Place this max bid?" : "Place this bid?",
        confirmBody: isMax ? (
            <>
                <p>
                    Your max bid on <b>
                        <ListingTitle l={l} />
                    </b>: <b>{pogs(amount)}</b>.
                </p>
                <p className="muted">Fbay bids for you, only as much as it takes to keep you on top. Nobody else sees your max. Nothing is charged now.</p>
            </>
        ) : (
            <>
                <p>
                    Bid <b>{pogs(amount)}</b> on <b>
                        <ListingTitle l={l} />
                    </b>?
                </p>
                <p className="muted">Nothing is charged now. If you win, you'll have time to pay. Your PIN confirms you mean it.</p>
            </>
        ),
        pinText: "Confirm your bid with your PIN.",
        waitTitle: "Placing your bid...",
        item: cover(l),
        run: (pin) => api("POST", `/listings/${l.id}/bid`, { amount, pin, max: isMax }),
        doneTitle: (r) => (r.highBidder?.id === user.id ? "You're the high bidder!" : "You were outbid right away"),
        doneText: (r) =>
            r.highBidder?.id === user.id
                ? isMax
                    ? `The bid is ${pogs(r.currentBid)}, and your max is ${pogs(r.myMaxBid ?? amount)}. We'll bid for you up to that.`
                    : `Your bid of ${pogs(amount)} is in. We'll let you know if you're outbid.`
                : `Another bidder's max bid is higher than ${pogs(amount)}, so the bid is now ${pogs(r.currentBid)}.`,
        doneSound: "charaComplete",
        after,
    });
}

function OfferForm({ l, close }) {
    const [amount, setAmount] = useState(Math.max(1, Math.round(l.price * 0.8)));
    const [message, setMessage] = useState("");
    return (
        <>
            <div className="dialog-body">
                <p>
                    Asking price: <b>{pogs(l.price)}</b>
                </p>
                <div className="form-grid">
                    <label className="full">
                        Your offer (digipogs)
                        <input className="field" type="number" min="1" max={l.price - 1} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
                    </label>
                    <label className="full">
                        Message (optional)
                        <input className="field" maxLength={300} placeholder="e.g. Would you take this?" value={message} onChange={(e) => setMessage(e.target.value)} />
                    </label>
                </div>
                <p className="muted">Nothing is charged now. If the seller accepts, you pay to complete the deal.</p>
            </div>
            <Actions close={close} actions={[{ label: "Cancel", value: null }, { label: "Next", primary: true, onClick: () => close({ pogs: Number(amount), message }) }]} />
        </>
    );
}

/** Offer digipogs below the asking price. */
export async function pogOfferFlow(l, user, after) {
    if (!requireLogin(user)) return;
    const values = await openModal({ title: "Make an offer", left: true, content: (close) => <OfferForm l={l} close={close} /> });
    if (!values) return;
    return secureAction({
        confirmTitle: "Send this offer?",
        confirmBody: (
            <p>
                Offer <b>{pogs(values.pogs)}</b> for <b>
                        <ListingTitle l={l} />
                    </b>?
            </p>
        ),
        pinText: `Hold ${pogs(values.pogs)} for your offer.`,
        waitTitle: "Sending your offer...",
        item: cover(l),
        run: (pin) => api("POST", `/listings/${l.id}/offers`, { ...values, pin }),
        doneTitle: "Offer sent!",
        doneText: `${l.seller.displayName} has been told about your offer.`,
        doneSound: "charaComplete",
        after,
    });
}

function TradeForm({ l, inventory, close }) {
    const [qty, setQty] = useState({});
    const [extra, setExtra] = useState(0);
    const [message, setMessage] = useState("");
    return (
        <>
            <div className="dialog-body">
                <p>
                    {l.seller.displayName} is looking for: <b>{l.tradeWants}</b>
                </p>
                <div className="section-title">Pick items to offer</div>
                {inventory.length ? (
                    <div className="inv-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))" }}>
                        {inventory.map((it) => (
                            <motion.div
                                key={it.id}
                                className={`card inv-card${qty[it.id] > 0 ? " selected" : ""}`}
                                whileTap={{ scale: 0.95 }}
                                onClick={(e) => {
                                    if (e.target.tagName === "INPUT") return;
                                    setQty((q) => ({ ...q, [it.id]: q[it.id] > 0 ? 0 : 1 }));
                                    play("click2");
                                }}
                            >
                                <Art item={it} qty={it.quantity} />
                                <div>{it.name}</div>
                                <input className="field" type="number" min="0" max={it.quantity} value={qty[it.id] || 0} onChange={(e) => setQty((q) => ({ ...q, [it.id]: Number(e.target.value) }))} style={{ minHeight: 38, padding: "4px 8px" }} />
                            </motion.div>
                        ))}
                    </div>
                ) : (
                    <p className="muted">Your inventory is empty. You can still offer digipogs.</p>
                )}
                <div className="form-grid" style={{ marginTop: 14 }}>
                    <label>
                        Add digipogs (optional)
                        <input className="field" type="number" min="0" value={extra} onChange={(e) => setExtra(e.target.value)} />
                    </label>
                    <label>
                        Message (optional)
                        <input className="field" maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} />
                    </label>
                </div>
                <p className="muted">Offered items are held by Fbay until the seller answers and come right back if declined.</p>
            </div>
            <Actions
                close={close}
                actions={[
                    { label: "Cancel", value: null },
                    {
                        label: "Next",
                        primary: true,
                        onClick: () =>
                            close({
                                items: Object.entries(qty)
                                    .filter(([, n]) => n > 0)
                                    .map(([id, n]) => ({ itemId: Number(id), quantity: n })),
                                pogs: Number(extra) || 0,
                                message,
                            }),
                    },
                ]}
            />
        </>
    );
}

/** Offer items (and digipogs) for a trade listing. */
export async function tradeOfferFlow(l, user, after) {
    if (!requireLogin(user)) return;
    let inventory;
    try {
        inventory = (await api("GET", "/inventory")).items;
    } catch (err) {
        return errorDialog(err);
    }
    const values = await openModal({ title: "Make a trade offer", left: true, content: (close) => <TradeForm l={l} inventory={inventory} close={close} /> });
    if (!values) return;
    const names = Object.fromEntries(inventory.map((i) => [i.id, i.name]));
    const summary = [values.pogs ? pogs(values.pogs) : null, ...values.items.map((i) => `${i.quantity}x ${names[i.itemId]}`)].filter(Boolean).join(" + ");
    if (!summary) return errorDialog("Pick at least one item or add some digipogs.", "Nothing offered");
    return secureAction({
        confirmTitle: "Send this trade offer?",
        confirmBody: (
            <p>
                Offer <b>{summary}</b> for <b>
                        <ListingTitle l={l} />
                    </b>?
            </p>
        ),
        pinText: "Send your offer to Fbay.",
        waitTitle: "Sending your offer...",
        item: cover(l),
        run: (pin) => api("POST", `/listings/${l.id}/offers`, { ...values, pin }),
        doneTitle: "Trade offer sent!",
        doneText: `${l.seller.displayName} has been told about your offer.`,
        doneSound: "charaComplete",
        after,
    });
}

/**
 * Run a quick action (no PIN) and say how it went.
 * @param {() => Promise<any>} fn
 * @param {string} okText
 * @param {() => void} [after]
 */
export async function quick(fn, okText, after, sound = "reverb") {
    try {
        await fn();
        play(sound);
        toast("Done", okText, { sound: false });
        after?.();
    } catch (err) {
        errorDialog(err);
    }
}

function NumberForm({ label, start, min, max, hint, close, ok }) {
    const [v, setV] = useState(String(start));
    return (
        <>
            <div className="dialog-body">
                <label>
                    {label}
                    <input className="field" type="number" min={min} max={max} step="1" value={v} onChange={(e) => setV(e.target.value)} autoFocus />
                </label>
                {hint && <p className="muted">{hint}</p>}
            </div>
            <Actions close={close} actions={[{ label: "Cancel", value: null }, { label: ok, primary: true, onClick: () => close(Number(v)) }]} />
        </>
    );
}

/** Sellers: set a percentage discount. */
export async function discountFlow(l, after) {
    const percent = await openModal({
        title: "Set a discount",
        left: true,
        content: (close) => <NumberForm label="Percent off" start={l.discountPercent} min={0} max={99} ok="Save Discount" hint={`Regular price: ${fmt(l.originalPrice)} digipogs. Set to 0% to remove the discount.`} close={close} />,
    });
    if (percent === null || percent === undefined) return;
    if (!Number.isInteger(percent) || percent < 0 || percent > 99) return errorDialog("Enter a whole discount from 0% to 99%.");
    return quick(() => api("POST", `/listings/${l.id}/discount`, { percent }), percent ? "Discount updated." : "Discount removed.", after);
}

function TagsForm({ l, config, admin, close }) {
    const [picked, setPicked] = useState(l.tags);
    const max = config.maxSellerTags;
    const sellerPicked = picked.filter((k) => !config.tags[k]?.adminOnly);
    return (
        <>
            <div className="dialog-body">
                <p className="muted">{admin ? "As an admin you can use any tag, as many as you like." : `Pick up to ${max} tags that describe your listing.`}</p>
                <div className="tag-picker">
                    {Object.entries(config.tags || {})
                        .filter(([, t]) => admin || !t.adminOnly)
                        .map(([k, t]) => {
                            const on = picked.includes(k);
                            return (
                                <label key={k} className="tag-option">
                                    <input type="checkbox" checked={on} disabled={!admin && !on && sellerPicked.length >= max} onChange={() => setPicked((p) => (on ? p.filter((x) => x !== k) : [...p, k]))} />{" "}
                                    <span className="type-chip tag" style={{ background: t.color }}>
                                        {t.label}
                                    </span>
                                </label>
                            );
                        })}
                </div>
            </div>
            <Actions close={close} actions={[{ label: "Cancel", value: null }, { label: "Save Tags", primary: true, onClick: () => close(admin ? picked : picked.filter((k) => !config.tags[k]?.adminOnly)) }]} />
        </>
    );
}

/** Sellers (and admins): pick a listing's tags. */
export async function tagsFlow(l, config, admin, after) {
    const tags = await openModal({ title: admin && !l.isSeller ? "Tag this listing (admin)" : "Tags", left: true, content: (close) => <TagsForm l={l} config={config} admin={admin} close={close} /> });
    if (tags) return quick(() => api("POST", `/listings/${l.id}/tags`, { tags }), "Tags saved.", after);
}

/** Sellers: pay digipogs to show a listing at the top of browse and search. */
export async function promoteFlow(l, config, after) {
    const { pogsPerImpression, maxImpressions } = config.promote;
    const n = await openModal({
        title: "Promote this listing",
        left: true,
        content: (close) => <NumberForm label="How many impressions?" start={100} min={1} max={maxImpressions} ok="Continue" hint={`${fmt(pogsPerImpression)} digipogs per impression, paid now to Formbar pool #${config.taxPoolId}.`} close={close} />,
    });
    if (n === null || n === undefined) return;
    if (!Number.isInteger(n) || n < 1 || n > maxImpressions) return errorDialog(`Enter a whole number of impressions from 1 to ${fmt(maxImpressions)}.`);
    return secureAction({
        confirmTitle: "Promote this listing?",
        confirmBody: (
            <p>
                Pay <b>{pogs(n * pogsPerImpression)}</b> for <b>{fmt(n)}</b> impressions of <b>
                        <ListingTitle l={l} />
                    </b>.
            </p>
        ),
        pinText: "Enter your Formbar PIN to pay for the promotion.",
        waitTitle: "Promoting...",
        run: (pin) => api("POST", `/listings/${l.id}/promote`, { impressions: n, pin }),
        doneTitle: "Promoted!",
        doneText: "Your listing now shows at the top for everyone else.",
        doneSound: "chargeMoney",
        after,
    });
}
