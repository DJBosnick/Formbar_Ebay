// My Fbay: what you're selling and buying, offers, deliveries, ads and ratings. The tab highlight
// slides between tabs and each tab's content slides in.
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { ago, cover, fmt, offerText, pogs } from "../lib/format.js";
import { go } from "../lib/router.js";
import { play } from "../lib/sound.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { secureAction } from "../lib/flows.jsx";
import { Art, Avatar, FeedbackBadge, Icon, ListingTitle, Spinner } from "../ui/bits.jsx";
import { confirm, errorDialog } from "../ui/dialogs.jsx";
import { ListingRow, stagger } from "../ui/listing.jsx";
import { FeedbackList, QuickReview, RatingBreakdown } from "../ui/ratings.jsx";
import { toast } from "../ui/toasts.jsx";
import { MascotEmpty } from "../ui/mascot.jsx";
import { PageHead } from "../shell/Shell.jsx";
import ErrorScreen from "./ErrorScreen.jsx";

const AD_STATUS_TEXT = { pending: "Waiting for approval", approved: "Approved: pay to start", live: "Running", finished: "Finished", declined: "Declined", stopped: "Stopped by an admin", canceled: "Canceled" };
const AD_STATUS_PILL = { pending: "pending", approved: "accepted", live: "active", finished: "done", declined: "declined", stopped: "removed", canceled: "canceled" };
const PROMO_STATUS_TEXT = { running: "Running", finished: "Finished", ended_early: "Listing ended" };
const PROMO_STATUS_PILL = { running: "active", finished: "done", ended_early: "canceled" };
const adSize = (s) => `${s.width} × ${s.height} px`;

/** "Item #3" style names for what a delivery carried. */
const payloadText = (payload, names = {}) =>
    Object.entries(payload || {})
        .map(([k, v]) => (k === "0" ? pogs(v) : `${fmt(v)}x ${names[k] || `Item #${k}`}`))
        .join(" + ");

const rowIn = {
    hidden: { opacity: 0, y: 14 },
    show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } },
};

function Rows({ list, empty, icon, children }) {
    if (!list.length) return <MascotEmpty>{empty}</MascotEmpty>;
    return (
        <motion.div className="listing-list" variants={stagger(0.05)} initial="hidden" animate="show">
            {children || list.map((l) => <ListingRow key={l.id} l={l} />)}
        </motion.div>
    );
}

function OfferRow({ o, asSeller, act }) {
    return (
        <motion.div className="offer card" style={{ borderWidth: 2 }} variants={rowIn} layout>
            <div>
                <a href={`#/listing/${o.listingId}`}>
                    <b>{o.listingTitle}</b>
                </a>
                <div className="what">
                    {offerText(o)}
                    {asSeller ? ` from ${o.buyer.displayName}` : ""}
                </div>
                {o.message && <div className="muted">“{o.message}”</div>}
            </div>
            <div className="row">
                <span className={`status-pill ${o.status}`}>{o.status}</span>
                {asSeller && o.status === "pending" && (
                    <>
                        <button className="btn small primary" onClick={async () => (await confirm("Accept this offer?", <p>The deal will complete and all other offers will be returned.</p>)) && act(`/offers/${o.id}/accept`, "Deal done!")}>
                            Accept
                        </button>
                        <button className="btn small danger" onClick={() => act(`/offers/${o.id}/reject`, "Offer declined.")}>
                            Decline
                        </button>
                    </>
                )}
                {!asSeller && o.status === "pending" && (
                    <button className="btn small" onClick={() => act(`/offers/${o.id}/withdraw`, "Offer withdrawn.")}>
                        Withdraw
                    </button>
                )}
            </div>
        </motion.div>
    );
}

function Offers({ list, asSeller, act, empty }) {
    if (!list.length) return <MascotEmpty>{empty}</MascotEmpty>;
    return (
        <motion.div variants={stagger(0.05)} initial="hidden" animate="show">
            {list.map((o) => (
                <OfferRow key={o.id} o={o} asSeller={asSeller} act={act} />
            ))}
        </motion.div>
    );
}

function AdsTab({ config }) {
    const { data, reload } = useLoad(() => api("GET", "/ads/mine"), []);
    if (!data) return <Spinner />;
    const { ads, promotions = [] } = data;
    const runningPromos = promotions.filter((p) => p.status === "running").length;
    const runningAds = ads.filter((a) => a.status === "live").length;
    const pay = (a) =>
        secureAction({
            confirmTitle: "Start this ad?",
            confirmBody: (
                <p>
                    <b>{a.title}</b>: {fmt(a.impressions)} impressions. Pay the other half, <b>{pogs(a.due)}</b>, to Formbar pool #{config.taxPoolId} to start it.
                </p>
            ),
            pinText: `Enter your Formbar PIN to pay ${fmt(a.due)} digipogs.`,
            waitTitle: "Paying for your ad...",
            run: (pin) => api("POST", `/ads/${a.id}/pay`, { pin }),
            doneTitle: "Your ad is running!",
            doneText: `${a.title} will be shown ${fmt(a.impressions)} times.`,
            doneSound: "chargeMoney",
            after: reload,
        });
    const cancel = async (a) => {
        if (!(await confirm("Cancel this ad?", <p>It won't be shown. What you already paid isn't refunded.</p>, "Cancel Ad", "Keep It"))) return;
        try {
            await api("POST", `/ads/${a.id}/cancel`);
            play("charaDeleted");
            reload();
        } catch (err) {
            errorDialog(err);
        }
    };
    return (
        <>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <p className="muted" style={{ margin: 0 }}>
                    Advertise on Fbay: a banner across the top ({adSize(config.ads.slots.banner)}), or an ad down the left or right side ({adSize(config.ads.slots.left)}). {fmt(config.ads.pogsPerImpression)} digipogs per impression. You can also promote your own
                    listings from their pages.
                </p>
                <a className="btn primary big" href="/#/my/ads?make=banner" title="Opens the ad maker on the classic page">
                    <Icon name="star" size={22} /> Make an Ad
                </a>
            </div>
            <p>
                <b>Running now:</b> {runningAds} ad{runningAds === 1 ? "" : "s"} and {runningPromos} promoted listing{runningPromos === 1 ? "" : "s"}.
            </p>
            <div className="section-title">Promoted listings</div>
            {promotions.length ? (
                <motion.div variants={stagger(0.05)} initial="hidden" animate="show">
                    {[...promotions]
                        .sort((a, b) => (b.status === "running") - (a.status === "running"))
                        .map((p) => (
                            <motion.div className="panel ad-row" key={p.id} variants={rowIn}>
                                <a className="art-link" href={`#/listing/${p.listing.id}`} aria-label={p.listing.title}>
                                    <Art item={cover(p.listing)} qty={p.listing.quantity} />
                                </a>
                                <div className="ad-info">
                                    <h3>
                                        <a href={`#/listing/${p.listing.id}`}>
                                            <ListingTitle l={p.listing} />
                                        </a>{" "}
                                        <span className={`status-pill ${PROMO_STATUS_PILL[p.status]}`}>{PROMO_STATUS_TEXT[p.status]}</span>
                                    </h3>
                                    <div>
                                        {fmt(p.impressions - p.impressionsLeft)} of {fmt(p.impressions)} impressions shown · {pogs(p.spent)} paid
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                </motion.div>
            ) : (
                <div className="empty">You haven't promoted any listings yet. Open one of your active listings and tap Promote Listing.</div>
            )}
            <div className="section-title">Ads</div>
            {ads.length ? (
                <motion.div variants={stagger(0.05)} initial="hidden" animate="show">
                    {ads.map((a) => {
                        const slot = config.ads.slots[a.slot];
                        return (
                            <motion.div className="panel ad-row" key={a.id} variants={rowIn}>
                                <div className={`ad-preview ${a.slot === "banner" ? "wide" : "tall"}`}>
                                    <img src={a.image} alt="" />
                                </div>
                                <div className="ad-info">
                                    <h3>
                                        {a.title} <span className={`status-pill ${AD_STATUS_PILL[a.status] || ""}`}>{AD_STATUS_TEXT[a.status] || a.status}</span>
                                    </h3>
                                    <div className="muted">
                                        {slot?.label || a.slot}
                                        {slot ? ` (${adSize(slot)})` : ""}
                                    </div>
                                    <div>
                                        {fmt(a.impressions - a.impressionsLeft)} of {fmt(a.impressions)} impressions shown · {fmt(a.clicks)} click{a.clicks === 1 ? "" : "s"}
                                    </div>
                                    {a.note && <div className="muted">Admin note: {a.note}</div>}
                                    <div className="row" style={{ marginTop: 8 }}>
                                        {a.status === "approved" && (
                                            <button className="btn primary small" onClick={() => pay(a)}>
                                                Pay {fmt(a.due)} &amp; Start
                                            </button>
                                        )}
                                        {["pending", "approved"].includes(a.status) && (
                                            <button className="btn small danger" onClick={() => cancel(a)}>
                                                Cancel
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </motion.div>
                        );
                    })}
                </motion.div>
            ) : (
                <div className="empty">You haven't made any ads yet.</div>
            )}
        </>
    );
}

export default function My({ tab }) {
    const { user, config, liveTick, refreshMe } = useApp();
    const { data, error, reload } = useLoad(() => api("GET", "/my"), [liveTick]);
    if (error) return <ErrorScreen error={error} />;
    if (!data || !user)
        return (
            <>
                <PageHead title="My Fbay" />
                <main id="view">
                    <Spinner />
                </main>
            </>
        );

    const act = async (path, msg) => {
        try {
            await api("POST", path);
            play("reverb");
            toast("Done", msg, { sound: false });
            refreshMe().catch(() => {});
            reload();
        } catch (err) {
            errorDialog(err);
        }
    };

    const tabs = {
        selling: "Selling",
        buying: `Buying${data.toPay.length ? ` (${data.toPay.length} to pay)` : ""}`,
        review: `Awaiting Review${data.awaitingReview.length ? ` (${data.awaitingReview.length})` : ""}`,
        ads: "Ads",
        offers: `Offers${data.offersReceived.length ? ` (${data.offersReceived.length})` : ""}`,
        watching: "Watching",
        deliveries: "Deliveries",
        feedback: "Ratings",
    };
    const current = tabs[tab] ? tab : "selling";

    let body;
    if (current === "selling") body = <Rows list={data.selling} empty="You haven't listed anything yet." icon="box" />;
    else if (current === "buying")
        body = (
            <>
                {data.toPay.length > 0 && (
                    <>
                        <div className="section-title">Waiting for you to pay</div>
                        <Rows list={data.toPay} />
                    </>
                )}
                <div className="section-title">Bidding</div>
                {data.bidding.length ? (
                    <motion.div className="listing-list" variants={stagger(0.05)} initial="hidden" animate="show">
                        {data.bidding.map((l) => (
                            <div key={l.id} className="bid-state-row">
                                <motion.span className={`bid-state ${l.highBidder?.id === user.id ? "winning" : "outbid"}`} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", delay: 0.2 }}>
                                    {l.highBidder?.id === user.id ? "Winning" : "Outbid"}
                                </motion.span>
                                <ListingRow l={l} />
                            </div>
                        ))}
                    </motion.div>
                ) : (
                    <MascotEmpty>No active bids.</MascotEmpty>
                )}
                <div className="section-title">Won &amp; bought</div>
                <Rows list={data.won} empty="Nothing yet. Go find something!" />
                <div className="section-title">Your offers</div>
                <Offers list={data.myOffers} act={act} empty="No offers." />
            </>
        );
    else if (current === "offers") body = <Offers list={data.offersReceived} asSeller act={act} empty="No offers waiting." />;
    else if (current === "watching") body = <Rows list={data.watching} empty="Tap Watch on a listing to keep an eye on it." icon="star" />;
    else if (current === "deliveries")
        body = data.deliveries.length ? (
            <>
                <p className="muted">Everything Fbay sends to your Formbar inventory: items you bought, payments for things you sold, and refunds.</p>
                <table className="simple">
                    <tbody>
                        <tr>
                            <th>What</th>
                            <th>For</th>
                            <th>Status</th>
                            <th />
                        </tr>
                        {data.deliveries.map((d, i) => (
                            <motion.tr key={d.id} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                                <td>
                                    <b>{payloadText(d.payload, data.itemNames)}</b>
                                </td>
                                <td>
                                    {d.reason.replace(/^Fbay: /, "")}
                                    <div className="muted" style={{ fontSize: 12 }}>
                                        {ago(d.createdAt)}
                                    </div>
                                </td>
                                <td>
                                    <span className={`status-pill ${d.status}`}>{d.status === "done" ? "delivered" : d.status}</span>
                                    {d.lastError && d.status !== "done" && (
                                        <div className="muted" style={{ fontSize: 12 }}>
                                            {d.lastError}
                                        </div>
                                    )}
                                </td>
                                <td>
                                    {d.status === "failed" && (
                                        <button
                                            className="btn small"
                                            onClick={async () => {
                                                await api("POST", `/payouts/${d.id}/retry`);
                                                toast("Retrying delivery", "", { sound: false });
                                                setTimeout(reload, 1500);
                                            }}
                                        >
                                            Retry
                                        </button>
                                    )}
                                </td>
                            </motion.tr>
                        ))}
                    </tbody>
                </table>
            </>
        ) : (
            <MascotEmpty>No deliveries yet.</MascotEmpty>
        );
    else if (current === "review")
        body = data.awaitingReview.length ? (
            <>
                <p className="muted" style={{ marginTop: 0 }}>
                    How did these go? Your review helps other shoppers know who to trust.
                </p>
                <motion.div variants={stagger(0.06)} initial="hidden" animate="show">
                    <AnimatePresence>
                        {data.awaitingReview.map((l) => (
                            <motion.div className="panel review-item" key={l.id} variants={rowIn} initial="hidden" animate="show" exit={{ opacity: 0, x: 80, transition: { duration: 0.25 } }}>
                                <ListingRow l={l} />
                                <QuickReview l={l} after={reload} />
                            </motion.div>
                        ))}
                    </AnimatePresence>
                </motion.div>
            </>
        ) : (
            <MascotEmpty mood="hop">You're all caught up. Things you buy show up here until you review them.</MascotEmpty>
        );
    else if (current === "ads") body = <AdsTab config={config} />;
    else if (current === "feedback") {
        const p = data.profile;
        body = (
            <>
                <div className="panel">
                    <div className="row">
                        <Avatar name={p.displayName} url={p.avatar} />
                        <div>
                            <h2 style={{ margin: 0 }}>
                                {p.displayName} <FeedbackBadge fb={p.summary} />
                            </h2>
                            <div className="muted">{p.itemsSold} sold</div>
                        </div>
                    </div>
                    <RatingBreakdown fb={p.summary} />
                </div>
                {data.feedbackToLeave.length > 0 && (
                    <>
                        <div className="section-title">Still to rate</div>
                        <div className="row">
                            {data.feedbackToLeave.map((f) => (
                                <a key={f.id} className="chip clickable" href={`#/listing/${f.id}`}>
                                    {f.title}
                                </a>
                            ))}
                        </div>
                    </>
                )}
                <div className="section-title">Ratings about you</div>
                <FeedbackList list={p.feedback} />
            </>
        );
    }

    return (
        <>
            <PageHead title="My Fbay" />
            <main id="view">
                <div className="filters my-tabs">
                    <div className="tabs">
                        {Object.entries(tabs).map(([k, v]) => (
                            <button key={k} className={`tab${k === current ? " active" : ""}`} data-sfx="pageShort" onClick={() => go(`#/my/${k}`)}>
                                {k === current && <motion.span className="tab-pill" layoutId="my-tab" transition={{ type: "spring", stiffness: 450, damping: 32 }} />}
                                <span className="tab-text">{v}</span>
                            </button>
                        ))}
                    </div>
                </div>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={current} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ type: "spring", stiffness: 320, damping: 30 }}>
                        {body}
                    </motion.div>
                </AnimatePresence>
            </main>
        </>
    );
}
