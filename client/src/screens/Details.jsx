// A listing, laid out like the Wii Shop Channel's Details screen: the item in a card with a tab,
// big two-line buttons, then Back / your digipogs / More Details.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { ago, CATEGORY_LABELS, fmt, offerText, pogs, TYPE_LABELS } from "../lib/format.js";
import { go, goBack } from "../lib/router.js";
import { play } from "../lib/sound.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { bidFlow, discountFlow, pogOfferFlow, promoteFlow, quick, requireLogin, tagsFlow, tradeOfferFlow } from "../lib/flows.jsx";
import { Art, Countdown, FeedbackBadge, Icon, ListingTitle, Points, Spinner } from "../ui/bits.jsx";
import { confirm, errorDialog } from "../ui/dialogs.jsx";
import { PrivateTag, PromotedTag, SalePrice, TagChip } from "../ui/listing.jsx";
import { toast } from "../ui/toasts.jsx";
import { AdBanner, PageHead } from "../shell/Shell.jsx";
import { StarPicker } from "../ui/ratings.jsx";
import { mascotSay } from "../ui/mascot.jsx";
import ErrorScreen from "./ErrorScreen.jsx";

const btnPop = {
    hidden: { opacity: 0, y: 20, scale: 0.85 },
    show: (i = 0) => ({ opacity: 1, y: 0, scale: 1, transition: { delay: 0.25 + i * 0.08, type: "spring", stiffness: 340, damping: 20 } }),
};

/** A big two-line button like the Wii Shop's "Download / 500 Wii Points". */
function BigButton({ top, bottom, alt, i, sfx = "select", ...props }) {
    return (
        <motion.button className={`dt-btn${alt ? " alt" : ""}`} data-sfx={sfx} variants={btnPop} custom={i} initial="hidden" animate="show" whileHover={{ scale: 1.03, y: -1 }} whileTap={{ scale: 0.97 }} {...props}>
            <span className="dt-btn-top">{top}</span>
            <span className="dt-btn-bottom">{bottom}</span>
        </motion.button>
    );
}

/** A value that flashes when it changes (a new bid coming in, say). */
function Flash({ value, children }) {
    const first = useRef(true);
    const changed = !first.current;
    first.current = false;
    return (
        <motion.span key={value} style={{ display: "inline-block" }} initial={changed ? { scale: 1.5, color: "#43b02a" } : false} animate={{ scale: 1, color: "inherit" }} transition={{ type: "spring", stiffness: 300, damping: 14 }}>
            {children}
        </motion.span>
    );
}

function Gallery({ l }) {
    const [i, setI] = useState(0);
    const photo = l.photos[i];
    return (
        <div className="gallery dt-art">
            <AnimatePresence mode="wait">
                <motion.div key={i} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.03 }} transition={{ duration: 0.2 }}>
                    <Art item={photo ? { ...l.item, image: photo.url } : l.item} big qty={l.quantity} />
                </motion.div>
            </AnimatePresence>
            {l.photos.length > 1 && (
                <div className="gallery-thumbs">
                    {l.photos.map((p, n) => (
                        <motion.button key={n} className={`gallery-thumb${n === i ? " active" : ""}`} aria-label={`Photo ${n + 1}`} onClick={() => setI(n)} whileHover={{ y: -3 }} whileTap={{ scale: 0.92 }}>
                            <img src={p.thumb} alt="" />
                        </motion.button>
                    ))}
                </div>
            )}
        </div>
    );
}

function RatingForm({ l, after }) {
    const [stars, setStars] = useState(0);
    const [comment, setComment] = useState("");
    const [busy, setBusy] = useState(false);
    return (
        <motion.div className="panel review-form" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <h3>Rate {l.isSeller ? l.winner.displayName : l.seller.displayName}</h3>
            <StarPicker onPick={setStars} />
            <input className="field" placeholder="Say something about the deal (optional)" style={{ width: "100%", marginTop: 10 }} maxLength={200} value={comment} onChange={(e) => setComment(e.target.value)} />
            <div style={{ marginTop: 10 }}>
                <button
                    className="btn primary"
                    disabled={!stars || busy}
                    onClick={async () => {
                        setBusy(true);
                        try {
                            await api("POST", `/listings/${l.id}/feedback`, { rating: stars, comment });
                            play("reverb");
                            toast("Thanks for your rating!", "", { sound: false });
                            after();
                        } catch (err) {
                            setBusy(false);
                            errorDialog(err);
                        }
                    }}
                >
                    Submit rating
                </button>
            </div>
        </motion.div>
    );
}

export default function Details({ id }) {
    const app = useApp();
    const { user, digipogs, config, liveTick, refreshMe, setMe } = app;
    const counted = useRef(false);
    const { data: l, error, reload } = useLoad(() => {
        const q = counted.current ? "" : "?view=1";
        counted.current = true;
        return api("GET", `/listings/${id}${q}`);
    }, [id, liveTick]);
    const [more, setMore] = useState(false);
    const [bid, setBid] = useState("");
    const [isMax, setIsMax] = useState(false);
    useEffect(() => {
        if (l?.nextMinBid && (!bid || Number(bid) < l.nextMinBid)) setBid(String(l.nextMinBid));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [l?.nextMinBid]);

    if (error) return <ErrorScreen error={error} />;
    if (!l)
        return (
            <>
                <PageHead title="Details" />
                <main id="view">
                    <Spinner />
                </main>
            </>
        );

    const done = () => {
        reload();
        refreshMe().catch(() => {});
    };
    const active = l.status === "active";
    const canAct = active && !l.isSeller;
    const me = user;

    // Big buttons and the notes under them.
    let actions = null;
    let notes = null;
    let statusPanel = null;
    if (l.status === "awaiting_payment") {
        const due = new Date(l.payBy);
        if (l.isWinner) {
            actions = <BigButton top="Pay Now" bottom={`${fmt(l.finalPrice)} Digipogs`} onClick={() => go(`#/checkout/pay/${l.id}`)} />;
            notes = (
                <p className="muted">
                    <b>You won!</b> Pay by {due.toLocaleString()} (<Countdown ends={l.payBy} /> left).
                </p>
            );
        } else if (l.isSeller) {
            statusPanel = (
                <div className="panel">
                    <h3>Waiting for payment</h3>
                    <p style={{ fontSize: 18 }}>
                        <b>{l.winner.displayName}</b> owes <b>{pogs(l.finalPrice)}</b>. They have until {due.toLocaleString()}.
                    </p>
                    {l.canCancelUnpaid && (
                        <button
                            className="btn danger"
                            onClick={async () => {
                                if (!(await confirm("Cancel this sale?", <p>{l.winner.displayName} didn't pay. The item goes back to your inventory.</p>, "Cancel Sale", "Keep Waiting"))) return;
                                quick(() => api("POST", `/listings/${l.id}/cancel-unpaid`), "Sale canceled. Your item is on its way back.", done);
                            }}
                        >
                            Cancel Unpaid Sale
                        </button>
                    )}
                </div>
            );
        } else {
            statusPanel = (
                <div className="panel">
                    <h3>Sold, pending payment</h3>
                    <p style={{ fontSize: 18 }}>
                        Won by <b>{l.winner.displayName}</b> for <b>{pogs(l.finalPrice)}</b>.
                    </p>
                </div>
            );
        }
    } else if (!active) {
        const outcome =
            l.status === "sold" || l.status === "traded"
                ? `${l.status === "traded" ? "Traded" : "Sold"} to ${l.winner.displayName}${l.finalPrice ? ` for ${pogs(l.finalPrice)}` : ""}.`
                : l.status === "refunded"
                  ? `Sold to ${l.winner.displayName} for ${pogs(l.finalPrice)}. An Fbay admin refunded ${pogs(l.refundedAmount)} to the buyer.`
                  : l.status === "removed"
                    ? `An Fbay admin removed this listing.${l.removedReason ? ` Reason: ${l.removedReason}` : ""}`
                    : l.status === "canceled"
                      ? "The seller ended this listing."
                      : l.status === "unpaid"
                        ? `${l.winner?.displayName || "The winner"} didn't pay in time, so the sale was canceled.`
                        : "This auction ended with no bids.";
        statusPanel = (
            <motion.div className="panel" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
                <h3>This listing has ended</h3>
                <p style={{ fontSize: 18 }}>{outcome}</p>
                {l.canRequestRefund && (
                    <a className="btn" href={`/#/listing/${l.id}`}>
                        Refund Request
                    </a>
                )}
            </motion.div>
        );
    } else if (l.type === "sale") {
        const priceLine = l.discountPercent ? (
            <>
                <s>{fmt(l.originalPrice)}</s> {fmt(l.price)} Digipogs
            </>
        ) : (
            `${fmt(l.price)} Digipogs`
        );
        actions = canAct ? (
            <>
                <BigButton i={0} top="Buy It Now" bottom={priceLine} onClick={() => requireLogin(me) && go(`#/checkout/buy/${l.id}`)} />
                <BigButton
                    i={1}
                    top={
                        <>
                            <Icon name="cart" size={22} /> {l.inCart ? "In Cart" : "Add to Cart"}
                        </>
                    }
                    bottom={l.inCart ? "Go to your cart" : priceLine}
                    onClick={async () => {
                        if (!requireLogin(me)) return;
                        if (l.inCart) return go("#/cart");
                        try {
                            const cart = await api("POST", `/cart/${l.id}`);
                            setMe((m) => ({ ...m, cartCount: cart.count }));
                            play("reverb");
                            mascotSay("hop", "Added to your cart!", 2400);
                            toast("Added to your cart", `${l.title}. ${cart.count} item${cart.count === 1 ? "" : "s"} in your cart.`, { sound: false });
                            reload();
                        } catch (err) {
                            errorDialog(err);
                        }
                    }}
                />
                {l.acceptOffers && <BigButton i={2} alt sfx="open" top="Make Offer" bottom="Name your price" onClick={() => pogOfferFlow(l, me, done)} />}
            </>
        ) : (
            <div className="dt-price">
                <SalePrice l={l} />
            </div>
        );
        const bits = [l.discountPercent ? `${l.discountPercent}% off the regular price.` : "", l.quantity > 1 ? `For all ${l.quantity}.` : "", l.acceptOffers ? `The seller is open to offers.${l.pendingOffers ? ` ${l.pendingOffers} offer${l.pendingOffers === 1 ? "" : "s"} waiting.` : ""}` : ""].filter(Boolean);
        notes = bits.length ? <p className="muted">{bits.join(" ")}</p> : null;
    } else if (l.type === "auction") {
        const winning = Boolean(me && l.highBidder?.id === me.id);
        const hasMax = Boolean(l.myMaxBid && l.myMaxBid > (l.currentBid ?? 0));
        const raising = isMax && winning;
        const min = raising ? Math.max(l.nextMinBid, (l.myMaxBid ?? 0) + 1) : l.nextMinBid;
        actions = canAct ? (
            <>
                <motion.div className="dt-bid" variants={btnPop} initial="hidden" animate="show">
                    <input className="field" type="number" min={min} step="1" value={bid} onChange={(e) => setBid(e.target.value)} aria-label="Your bid" />
                    <BigButton i={0} top={raising ? "Raise Max Bid" : isMax ? "Place Max Bid" : "Place Bid"} bottom={`${fmt(min)} or more`} onClick={() => bidFlow(l, Number(bid), isMax, me, done)} />
                </motion.div>
                {l.price && l.bidCount === 0 ? <BigButton i={1} top="Buy It Now" bottom={`${fmt(l.price)} Digipogs`} onClick={() => requireLogin(me) && go(`#/checkout/buy/${l.id}`)} /> : null}
            </>
        ) : null;
        notes = (
            <>
                <AnimatePresence mode="wait">
                    {winning ? (
                        <motion.p key="win" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                            <b style={{ color: "var(--good)" }}>You're winning.</b>
                            {hasMax && (
                                <>
                                    {" "}
                                    Your max bid is <b>{pogs(l.myMaxBid)}</b> (only you can see it).
                                </>
                            )}
                        </motion.p>
                    ) : l.myMaxBid ? (
                        <motion.p key="out" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} exit={{ opacity: 0 }}>
                            <b style={{ color: "var(--bad)" }}>You've been outbid.</b>
                        </motion.p>
                    ) : null}
                </AnimatePresence>
                {canAct && (
                    <>
                        <label className="check">
                            <input type="checkbox" checked={isMax} onChange={(e) => setIsMax(e.target.checked)} /> Make this my max bid <span className="muted">(Fbay bids for you, only as much as it takes to keep you on top, up to this amount. Nobody else sees it.)</span>
                        </label>
                        <p className="muted">Enter {fmt(min)} or more. Nothing is charged now. If you win, you pay when the auction ends.</p>
                    </>
                )}
            </>
        );
    } else {
        actions = canAct ? <BigButton i={0} sfx="open" top="Make Trade Offer" bottom="Offer items or digipogs" onClick={() => tradeOfferFlow(l, me, done)} /> : null;
        notes = l.pendingOffers ? (
            <p className="muted">
                {l.pendingOffers} offer{l.pendingOffers === 1 ? "" : "s"} waiting.
            </p>
        ) : null;
    }

    const facts = [
        [
            "Seller",
            <>
                <a href={`#/user/${l.seller.id}`}>{l.seller.displayName}</a> <FeedbackBadge fb={l.seller.feedback} />
            </>,
        ],
        [
            "Item",
            <>
                {l.item.name}
                {l.quantity > 1 && <span className="muted"> × {l.quantity}</span>}
            </>,
        ],
    ];
    if (l.type === "auction" && active) {
        facts.push(
            [
                l.currentBid != null ? "Current bid" : "Starting bid",
                <b>
                    <Flash value={l.currentBid ?? l.startPrice}>{pogs(l.currentBid ?? l.startPrice)}</Flash>
                </b>,
            ],
            ["Time left", <Countdown ends={l.endsAt} />],
            [
                "Bids",
                <>
                    <Flash value={l.bidCount}>{l.bidCount}</Flash>
                    {l.highBidder && (
                        <span className="muted">
                            {" "}
                            · leading: {l.highBidder.displayName}
                            {me && l.highBidder.id === me.id ? " (you!)" : ""}
                        </span>
                    )}
                </>,
            ]
        );
    }
    if (l.type === "trade") facts.push(["Looking for", l.tradeWants]);
    facts.push([
        "Listed",
        <>
            {ago(l.createdAt)} <span className="muted">in {CATEGORY_LABELS[l.category] || l.category}</span>
        </>,
    ]);

    const sellerTools =
        l.isSeller && active ? (
            <div className="panel">
                <h3>Your listing</h3>
                <p className="muted">Your item is held safely by Fbay. Ending the listing sends it back to your inventory{l.type === "auction" ? " (only before the first bid)" : ""}.</p>
                <div className="row">
                    {l.type === "sale" && (
                        <button className="btn" onClick={() => discountFlow(l, done)}>
                            {l.discountPercent ? "Change Discount" : "Add Discount"}
                        </button>
                    )}
                    <button className="btn" onClick={() => tagsFlow(l, config, Boolean(me?.admin), done)}>
                        {l.tags.length ? "Edit Tags" : "Add Tags"}
                    </button>
                    {config.promote && !l.private && (
                        <button className="btn" onClick={() => promoteFlow(l, config, done)}>
                            {l.promotion?.running ? "Add Impressions" : "Promote Listing"}
                        </button>
                    )}
                    <button
                        className="btn danger"
                        disabled={l.type === "auction" && l.bidCount > 0}
                        onClick={async () => {
                            if (!(await confirm("End this listing?", <p>{l.title} will go back to your Formbar inventory and any offers will be returned.</p>, "End Listing", "Keep It"))) return;
                            quick(() => api("POST", `/listings/${l.id}/cancel`), "Listing ended. Your item is on its way back.", done);
                        }}
                    >
                        End Listing
                    </button>
                </div>
            </div>
        ) : null;

    const adminTools = me?.admin ? (
        <div className="panel">
            <h3>
                <Icon name="shield" size={18} /> Admin
            </h3>
            <div className="row">
                <button className="btn" onClick={() => tagsFlow(l, config, true, done)}>
                    Tag Listing
                </button>
                <a className="btn" href={`/#/listing/${l.id}`}>
                    Remove or Refund (classic page)
                </a>
            </div>
        </div>
    ) : null;

    const offersPanel = l.offers.length ? (
        <div className="panel">
            <h3>{l.isSeller ? "Offers" : "Your offers"}</h3>
            {l.offers.map((o) => (
                <motion.div className="offer" key={o.id} layout initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
                    <div>
                        {l.isSeller && (
                            <div>
                                {o.buyer.displayName} <FeedbackBadge fb={o.buyer.feedback} />
                            </div>
                        )}
                        <div className="what">{offerText(o)}</div>
                        {o.message && <div className="muted">“{o.message}”</div>}
                        <div className="muted" style={{ fontSize: 13 }}>
                            {ago(o.createdAt)}
                        </div>
                    </div>
                    <div className="row">
                        <span className={`status-pill ${o.status}`}>{o.status}</span>
                        {l.isSeller && o.status === "pending" && active && (
                            <>
                                <button
                                    className="btn small primary"
                                    onClick={async () => {
                                        if (!(await confirm("Accept this offer?", <p>{o.buyer.displayName} gets {l.title} and you get {offerText(o)}. All other offers will be returned.</p>))) return;
                                        quick(() => api("POST", `/offers/${o.id}/accept`), "Deal done! Everything is being delivered.", done, "success");
                                    }}
                                >
                                    Accept
                                </button>
                                <button className="btn small danger" onClick={() => quick(() => api("POST", `/offers/${o.id}/reject`), "Offer declined. It is being returned to the buyer.", done)}>
                                    Decline
                                </button>
                            </>
                        )}
                        {!l.isSeller && o.status === "pending" && (
                            <button className="btn small" onClick={() => quick(() => api("POST", `/offers/${o.id}/withdraw`), "Offer withdrawn. Your stuff is on its way back.", done)}>
                                Withdraw
                            </button>
                        )}
                    </div>
                </motion.div>
            ))}
        </div>
    ) : null;

    const chips = [l.private && <PrivateTag key="p" />, l.promoted && <PromotedTag key="pr" />, ...(l.tags || []).map((k) => <TagChip key={k} k={k} link />)].filter(Boolean);

    return (
        <>
            <PageHead
                title="Details"
                right={
                    me && !l.isSeller ? (
                        <motion.button
                            className="btn"
                            whileTap={{ scale: 0.92 }}
                            onClick={async () => {
                                await api("POST", `/listings/${l.id}/watch`, { on: !l.watching });
                                play(l.watching ? "close" : "reverb");
                                reload();
                            }}
                        >
                            <motion.span key={String(l.watching)} style={{ display: "inline-flex" }} initial={{ scale: 0.3, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 400, damping: 12 }}>
                                <Icon name={l.watching ? "star" : "starOutline"} size={20} />
                            </motion.span>{" "}
                            {l.watching ? "Watching" : "Watch"}
                        </motion.button>
                    ) : null
                }
            />
            <AdBanner page="listing" />
            <main id="view">
                <div className="dt">
                    <motion.div className="dt-card" initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}>
                        <motion.span className="dt-tab" initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>
                            {TYPE_LABELS[l.type]}
                        </motion.span>
                        <div className="dt-top">
                            <Gallery l={l} />
                            <div className="dt-facts">
                                {chips.length > 0 && <div className="row dt-chips">{chips}</div>}
                                <dl className="kv">
                                    {facts.map(([k, v], n) => (
                                        <motion.div key={k} style={{ display: "contents" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 + n * 0.05 }}>
                                            <dt>{k}</dt>
                                            <dd>{v}</dd>
                                        </motion.div>
                                    ))}
                                </dl>
                            </div>
                        </div>
                        <motion.h2 className="dt-title" initial={{ opacity: 0, letterSpacing: "0.12em" }} animate={{ opacity: 1, letterSpacing: "0em" }} transition={{ delay: 0.2, duration: 0.5 }}>
                            <ListingTitle l={l} />
                        </motion.h2>
                    </motion.div>
                    {statusPanel}
                    {actions && <div className="dt-actions">{actions}</div>}
                    {notes && <div className="dt-notes">{notes}</div>}
                    {sellerTools}
                    {adminTools}
                    {offersPanel}
                    {l.canLeaveFeedback && <RatingForm l={l} after={done} />}
                    <div className="dt-foot">
                        <motion.button className="wii-foot-btn" type="button" data-sfx="close" onClick={() => goBack("#/shop")} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                            Back
                        </motion.button>
                        {me ? <Points value={digipogs} /> : <span />}
                        <motion.button className="wii-foot-btn" type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                            {more ? "Fewer Details" : "More Details"}
                        </motion.button>
                    </div>
                    <AnimatePresence>
                        {more && (
                            <motion.div className="dt-more" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} style={{ overflow: "hidden" }} onAnimationComplete={(d) => d.height === "auto" && window.scrollBy({ top: 240, behavior: "smooth" })}>
                                <div className="panel">
                                    <h3>About this item</h3>
                                    {l.description && <p style={{ whiteSpace: "pre-wrap", fontSize: 17 }}>{l.description}</p>}
                                    <p className="muted" style={{ marginBottom: 0 }}>
                                        <b>{l.item.name}</b>
                                        {l.item.description ? ` — ${l.item.description}` : ""}
                                    </p>
                                    <p className="muted" style={{ fontSize: 14, marginBottom: 0 }}>
                                        {l.views} view{l.views === 1 ? "" : "s"} · {l.watchers} watching
                                        {l.type === "auction" ? ` · Ends ${new Date(l.endsAt).toLocaleString()}` : ""}
                                    </p>
                                </div>
                                {l.type === "auction" && l.bids.length > 0 && (
                                    <div className="panel">
                                        <h3>Bid history</h3>
                                        <table className="simple">
                                            <tbody>
                                                <tr>
                                                    <th>Bidder</th>
                                                    <th>Bid</th>
                                                    <th>When</th>
                                                </tr>
                                                {l.bids.map((b, n) => (
                                                    <motion.tr key={n} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: n * 0.04 }}>
                                                        <td>{b.bidder.displayName}</td>
                                                        <td>
                                                            <b>{fmt(b.amount)}</b>
                                                            {b.auto && <span className="muted"> (automatic)</span>}
                                                        </td>
                                                        <td className="muted">{ago(b.createdAt)}</td>
                                                    </motion.tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </main>
        </>
    );
}
