// The home menu, laid out like the Wii Shop Channel's: three big tiles, a wide button, a row of
// pills, and Cart / your digipogs / Shopping Guide along the bottom. Everything pops in.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { cover, fmt, timeLeft } from "../lib/format.js";
import { Art, Countdown, Icon, ListingTitle, Points } from "../ui/bits.jsx";
import { SalePrice, Shelf, stagger } from "../ui/listing.jsx";
import { Mascot } from "../ui/mascot.jsx";
import { helpDialog } from "../shell/Shell.jsx";

const pop = {
    hidden: { opacity: 0, scale: 0.82, y: 16 },
    show: { opacity: 1, scale: 1, y: 0, transition: { type: "spring", stiffness: 330, damping: 21 } },
    hover: { scale: 1.03, y: -2, transition: { type: "spring", stiffness: 400, damping: 18 } },
};

const wiggle = {
    rest: { rotate: 0, scale: 1 },
    hover: { rotate: [0, -9, 8, -4, 0], scale: 1.08, transition: { duration: 0.5 } },
};

function Tile({ href, icon, label, tip }) {
    const [hover, setHover] = useState(false);
    return (
        <motion.a
            className="wii-tile"
            href={href}
            data-sfx="select"
            variants={pop}
            whileHover="hover"
            whileTap={{ scale: 0.96 }}
            onHoverStart={() => setHover(true)}
            onHoverEnd={() => setHover(false)}
            onFocus={() => setHover(true)}
            onBlur={() => setHover(false)}
        >
            <AnimatePresence>
                {hover && (
                    <motion.span
                        className="wii-tip"
                        initial={{ opacity: 0, y: 10, scale: 0.6, x: "-50%" }}
                        animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }}
                        exit={{ opacity: 0, y: 6, scale: 0.8, x: "-50%", transition: { duration: 0.12 } }}
                        transition={{ type: "spring", stiffness: 520, damping: 20 }}
                    >
                        {tip}
                    </motion.span>
                )}
            </AnimatePresence>
            <motion.span className="wii-tile-icon" variants={wiggle}>
                <Icon name={icon} size={54} />
            </motion.span>
            {label}
        </motion.a>
    );
}

const press = { whileHover: { scale: 1.03 }, whileTap: { scale: 0.96 } };

const priceText = (l) => (l.type === "trade" ? "Open to trades" : l.type === "auction" ? `${fmt(l.currentBid ?? l.startPrice)} Digipogs · ${timeLeft(l.endsAt)} left` : `${fmt(l.price)} Digipogs`);

/** Like the 3DS eShop's news ticker: new and ending listings scroll by along the menu. */
function Ticker({ fresh, ending }) {
    const items = [...fresh.slice(0, 5).map((l) => ["New", l]), ...ending.slice(0, 4).map((l) => ["Ending soon", l])];
    if (!items.length) return null;
    return (
        <motion.div className="ticker" variants={pop} aria-label="What's new on Fbay">
            <div className="ticker-track" style={{ animation: `ticker ${8 + items.length * 4}s linear infinite` }}>
                {items.map(([label, l], i) => (
                    <a key={i} href={`#/listing/${l.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                        <b>{label}:</b> {l.title} · {priceText(l)}
                    </a>
                ))}
            </div>
        </motion.div>
    );
}

/**
 * The Spotlight: one listing shown big, like the 3DS eShop's top screen. It changes on its own
 * every few seconds, and shows whichever tile on the shelves below the pointer is on.
 */
function Spotlight({ list, focused }) {
    const [i, setI] = useState(0);
    useEffect(() => {
        if (focused || list.length < 2) return;
        const t = setInterval(() => setI((n) => (n + 1) % list.length), 4500);
        return () => clearInterval(t);
    }, [focused, list.length]);
    const l = focused || list[i % Math.max(1, list.length)];
    if (!l) return null;
    return (
        <div className="ending-strip">
            <div className="section-title">Spotlight</div>
            <div className="panel" style={{ padding: 0, overflow: "hidden" }}>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.a
                        key={l.id}
                        href={`#/listing/${l.id}`}
                        className="spotlight"
                        data-sfx="select"
                        initial={{ opacity: 0, x: 40 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -30 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    >
                        <motion.div initial={{ scale: 0.85, rotate: -3 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }}>
                            <Art item={cover(l)} big qty={l.quantity} />
                        </motion.div>
                        <div>
                            <div className="spotlight-label">{focused ? (l.type === "auction" ? "Ending Soon" : "Just Listed") : "Popular Right Now"}</div>
                            <h2>
                                <ListingTitle l={l} />
                            </h2>
                            <div className="muted">Sold by {l.seller.displayName}</div>
                            <div style={{ marginTop: 8, fontSize: 18 }}>
                                {l.type === "sale" ? (
                                    <SalePrice l={l} />
                                ) : l.type === "auction" ? (
                                    <>
                                        <b>{fmt(l.currentBid ?? l.startPrice)}</b> Digipogs · <Countdown ends={l.endsAt} /> left
                                    </>
                                ) : (
                                    <b>Open to trades</b>
                                )}
                            </div>
                            {!focused && list.length > 1 && (
                                <div className="spotlight-dots">
                                    {list.map((x, n) => (
                                        <i key={x.id} className={n === i % list.length ? "on" : ""} />
                                    ))}
                                </div>
                            )}
                        </div>
                        <Mascot mood="wave" size={74} quiet />
                    </motion.a>
                </AnimatePresence>
            </div>
        </div>
    );
}

export default function Home() {
    const { user, digipogs, cartCount, config, toPay, liveTick } = useApp();
    const strips = useLoad(() => Promise.all([api("GET", "/listings?type=auction&sort=ending&pageSize=12"), api("GET", "/listings?sort=newest&pageSize=12"), api("GET", "/listings?sort=popular&pageSize=6")]), [liveTick]);
    const [ending, fresh, popular] = strips.data || [{ listings: [] }, { listings: [] }, { listings: [] }];
    const [focused, setFocused] = useState(null);
    return (
        <main id="view">
            <div className="home">
                <motion.div className="wii-menu" variants={stagger(0.07)} initial="hidden" animate="show">
                    <motion.div className="wii-menu-head" variants={{ hidden: { opacity: 0, y: -14 }, show: { opacity: 1, y: 0 } }}>
                        <h1 className="wii-menu-title">
                            <motion.img className="wii-menu-logo" src="/img/fbay-logo.svg" alt="fbay" initial={{ rotate: -8, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 12, delay: 0.1 }} />
                            <span>Marketplace</span>
                        </h1>
                        <span className="wii-menu-hello">{user ? `Welcome back, ${user.displayName}!` : "The marketplace for your Formbar inventory"}</span>
                        <motion.img className="wii-menu-mascot" src="/img/mascot" alt="" animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }} />
                    </motion.div>
                    <motion.div className="wii-tiles" variants={stagger(0.09)}>
                        <Tile href="#/shop?type=sale" icon="cart" label="Buy It Now" tip="Fixed price items" />
                        <Tile href="#/shop?type=auction&sort=ending" icon="gavel" label="Auctions" tip="Bid to win" />
                        <Tile href="#/shop?type=trade" icon="swap" label="Trades" tip="Swap items with others" />
                    </motion.div>
                    <motion.a className="wii-wide" href="#/shop" data-sfx="select" variants={pop} {...press}>
                        Start Shopping
                    </motion.a>
                    <motion.div className="wii-pills" variants={stagger(0.06)}>
                        <motion.a className="wii-pill-btn" href="#/my" variants={pop} {...press}>
                            My Fbay
                        </motion.a>
                        <motion.a className="wii-pill-btn" href="#/sell" variants={pop} {...press}>
                            Sell an Item
                        </motion.a>
                        <motion.a className="wii-pill-btn" href="#/settings" variants={pop} {...press}>
                            Settings
                        </motion.a>
                    </motion.div>
                    <Ticker fresh={fresh.listings} ending={ending.listings} />
                    <motion.div className="wii-menu-foot" variants={pop}>
                        <motion.a className="wii-foot-btn" href="#/cart" {...press}>
                            Cart{cartCount ? ` (${cartCount})` : ""}
                        </motion.a>
                        {user ? (
                            <Points value={digipogs} />
                        ) : (
                            <motion.a className="wii-foot-btn" href="#/login" {...press}>
                                Sign In
                            </motion.a>
                        )}
                        <motion.button className="wii-foot-btn" type="button" onClick={() => helpDialog(config)} {...press}>
                            Shopping Guide
                        </motion.button>
                    </motion.div>
                </motion.div>
                {config && !config.tradingEnabled && (
                    <div className="panel" style={{ textAlign: "center", maxWidth: 560 }}>
                        <b>Buying and selling are switched off for now.</b>
                        <br />
                        <span className="muted">Fbay's escrow account on Formbar hasn't been set up yet.</span>
                    </div>
                )}
                {toPay > 0 && (
                    <motion.a className="panel home-alert" href="#/my/buying" animate={{ scale: [1, 1.02, 1] }} transition={{ repeat: Infinity, duration: 1.8 }}>
                        <b>
                            {toPay} {toPay === 1 ? "item is" : "items are"} waiting for you to pay.
                        </b>{" "}
                        Pay now in My Fbay ›
                    </motion.a>
                )}
                <Spotlight list={popular.listings} focused={focused} />
                {ending.listings.length > 0 && <Shelf title="Ending Soon" list={ending.listings} onHover={setFocused} />}
                {fresh.listings.length > 0 && <Shelf title="Just Listed" list={fresh.listings} onHover={setFocused} />}
            </div>
        </main>
    );
}
