// Pieces for showing listings: the list rows (Popular Titles style), the small tiles, tags.
import { useRef } from "react";
import { animate, motion, useMotionValue } from "motion/react";
import { fmt, cover, TYPE_LABELS } from "../lib/format.js";
import { useApp } from "../lib/store.jsx";
import { Art, Countdown, FeedbackBadge, Icon, ListingTitle } from "./bits.jsx";

/** "90 Digipogs", or the crossed-out regular price and the discount. */
export function SalePrice({ l }) {
    if (!l.discountPercent)
        return (
            <>
                <b>{fmt(l.price)}</b> Digipogs
            </>
        );
    return (
        <>
            <s className="muted">{fmt(l.originalPrice)}</s> <b>{fmt(l.price)}</b> Digipogs <span className="type-chip sale">{l.discountPercent}% off</span>
        </>
    );
}

/** A tag in its own colour; clicking it shows every listing with that tag. */
export function TagChip({ k, link }) {
    const { config } = useApp();
    const t = config?.tags?.[k];
    if (!t) return null;
    const chip = (
        <span className="type-chip tag" style={{ background: t.color }}>
            {t.label}
        </span>
    );
    return link ? (
        <a href={`#/shop?tag=${encodeURIComponent(k)}`} className="tag-link">
            {chip}
        </a>
    ) : (
        chip
    );
}

export const PromotedTag = () => (
    <span className="type-chip promoted" title="The seller paid to show this listing at the top">
        Promoted
    </span>
);

export const PrivateTag = () => (
    <span className="type-chip private" title="Only people the seller picked can see this listing">
        <Icon name="lock" size={14} /> Private
    </span>
);

const row = {
    hidden: { opacity: 0, x: 48 },
    show: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 260, damping: 26 } },
};

/** One row of the shop list, sliding in from the right like the Wii Shop's title list. */
export function ListingRow({ l }) {
    const { user } = useApp();
    let price;
    if (l.type === "sale") price = <SalePrice l={l} />;
    else if (l.type === "auction")
        price = (
            <>
                <b>{fmt(l.currentBid ?? l.startPrice)}</b> Digipogs
            </>
        );
    else price = <b>Open to trades</b>;
    if (l.status !== "active" && l.finalPrice != null && l.winner)
        price = (
            <>
                Sold for <b>{fmt(l.finalPrice)}</b>
            </>
        );
    return (
        <motion.a variants={row} layout="position" className={`card hoverable listing-card${l.promoted ? " promoted" : ""}`} href={`#/listing/${l.id}`} whileHover={{ x: 6 }} whileTap={{ scale: 0.985 }}>
            <Art item={cover(l)} qty={l.quantity} />
            <div className="info">
                <div className="title">
                    <ListingTitle l={l} />
                </div>
                <div className="meta">
                    <div className="seller">
                        {l.seller.displayName} <FeedbackBadge fb={l.seller.feedback} />
                    </div>
                    <div>
                        {l.private && <PrivateTag />} {l.promoted && <PromotedTag />} <span className={`type-chip ${l.type}`}>{TYPE_LABELS[l.type]}</span>{" "}
                        {(l.tags || []).map((k) => (
                            <TagChip key={k} k={k} />
                        ))}
                        {l.status !== "active" && <span className="type-chip status">{l.status.replace("_", " ")}</span>}
                        {l.status === "awaiting_payment" && user && l.winner?.id === user.id ? (
                            <b style={{ color: "var(--bad)" }}>
                                {" "}
                                Pay by <Countdown ends={l.payBy} />
                            </b>
                        ) : l.type === "auction" ? (
                            <>
                                {" "}
                                <Countdown ends={l.endsAt} /> left · {l.bidCount} bid{l.bidCount === 1 ? "" : "s"}
                            </>
                        ) : l.type === "sale" && l.acceptOffers ? (
                            <span className="muted"> or Best Offer</span>
                        ) : l.type === "trade" ? (
                            <span className="muted"> Wants: {l.tradeWants}</span>
                        ) : null}
                    </div>
                </div>
                <div className="bottom-row">
                    <span className="muted">{l.watchers ? `${l.watchers} watching` : ""}</span>
                    <span className="price">{price}</span>
                </div>
            </div>
        </motion.a>
    );
}

const tile = {
    hidden: { opacity: 0, y: 18, scale: 0.92 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 320, damping: 22 } },
};

/** Small tile used on the home screen. */
export function MiniCard({ l, onHover }) {
    return (
        <motion.a variants={tile} className="card hoverable mini-card" href={`#/listing/${l.id}`} draggable={false} data-hover-sfx="iconSelect" whileHover={{ y: -5, scale: 1.03 }} whileTap={{ scale: 0.96 }} onHoverStart={onHover} onFocus={onHover}>
            <Art item={cover(l)} qty={l.quantity} />
            <div className="t">
                <ListingTitle l={l} />
            </div>
            <div className="p">
                {l.type === "trade" ? (
                    "Trade"
                ) : l.type === "auction" ? (
                    <>
                        {fmt(l.currentBid ?? l.startPrice)} · <Countdown ends={l.endsAt} />
                    </>
                ) : (
                    <SalePrice l={l} />
                )}
            </div>
        </motion.a>
    );
}

/** Children appear one after another. */
export const stagger = (gap = 0.06, delay = 0) => ({ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } });

/**
 * A shelf like the 3DS eShop's: a row of tiles you drag (or page with the arrows) sideways, and
 * it glides to a stop. Tiles spring in one after another.
 * @param {{title: string, list: Object[], onHover?: (l: Object) => void}} props
 */
export function Shelf({ title, list, onHover }) {
    const viewport = useRef(null);
    const track = useRef(null);
    const x = useMotionValue(0);
    const dragged = useRef(false);
    const page = (dir) => {
        const room = viewport.current.offsetWidth;
        const min = Math.min(0, room - track.current.scrollWidth);
        animate(x, Math.max(min, Math.min(0, x.get() - dir * (room - 120))), { type: "spring", stiffness: 240, damping: 30 });
    };
    return (
        <div className="ending-strip shelf">
            <div className="section-title">{title}</div>
            <motion.button type="button" className="shelf-arrow left" aria-label="Scroll left" data-sfx="slideRight" onClick={() => page(-1)} whileHover={{ x: -3 }} whileTap={{ scale: 0.9 }}>
                ◀
            </motion.button>
            <div className="shelf-viewport" ref={viewport}>
                <motion.div
                    ref={track}
                    className="shelf-track"
                    style={{ x }}
                    drag="x"
                    dragConstraints={viewport}
                    dragElastic={0.14}
                    dragTransition={{ power: 0.28, timeConstant: 280 }}
                    onDragStart={() => (dragged.current = true)}
                    onDragEnd={() => setTimeout(() => (dragged.current = false), 0)}
                    onClickCapture={(e) => {
                        if (!dragged.current) return;
                        e.preventDefault();
                        e.stopPropagation();
                    }}
                    variants={stagger(0.05, 0.25)}
                    initial="hidden"
                    animate="show"
                >
                    {list.map((l) => (
                        <MiniCard key={l.id} l={l} onHover={() => onHover?.(l)} />
                    ))}
                </motion.div>
            </div>
            <motion.button type="button" className="shelf-arrow right" aria-label="Scroll right" data-sfx="slideLeft" onClick={() => page(1)} whileHover={{ x: 3 }} whileTap={{ scale: 0.9 }}>
                ▶
            </motion.button>
        </div>
    );
}
