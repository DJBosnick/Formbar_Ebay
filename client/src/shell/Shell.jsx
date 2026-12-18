// The frame around every screen: the top bar with the menu, the page header, the ad space,
// and the bottom bar with your digipogs.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { ago } from "../lib/format.js";
import { go, goBack, useRoute } from "../lib/router.js";
import { isMuted, play, setMuted } from "../lib/sound.js";
import { useApp } from "../lib/store.jsx";
import { Icon, Points } from "../ui/bits.jsx";
import { dialog } from "../ui/dialogs.jsx";

const NAV = [
    { href: "#/", label: "Home", match: [""] },
    { href: "#/shop", label: "Shop", match: ["shop", "listing", "cart", "user", "checkout"] },
    { href: "#/sell", label: "Sell", match: ["sell"], signedIn: true },
    { href: "#/my", label: "My Fbay", match: ["my"], signedIn: true },
    { href: "#/colors", label: "Color Shop", match: ["colors"] },
    { href: "#/admin", label: "Admin", match: ["admin"], admin: true },
];

/** A round button in the top bar that bounces when pressed. */
function TopButton({ children, badge, ...props }) {
    return (
        <motion.button className="icon-btn" whileHover={{ y: -2 }} whileTap={{ scale: 0.88 }} transition={{ type: "spring", stiffness: 500, damping: 20 }} {...props}>
            {children}
            <AnimatePresence>
                {badge > 0 && (
                    <motion.span className="badge" key={badge} initial={{ scale: 0 }} animate={{ scale: [0, 1.4, 1] }} exit={{ scale: 0 }} transition={{ duration: 0.35 }}>
                        {badge > 9 ? "9+" : badge}
                    </motion.span>
                )}
            </AnimatePresence>
        </motion.button>
    );
}

export function TopBar() {
    const { user, unread, cartCount, toPay, config, setMe } = useApp();
    const { page } = useRoute();
    const [drawer, setDrawer] = useState(null);
    const [muted, setMutedState] = useState(isMuted());
    const bar = useRef(null);

    useEffect(() => {
        if (!drawer) return;
        const away = (e) => !e.target.closest(".drawer, #btn-notifications") && setDrawer(null);
        document.addEventListener("click", away);
        return () => document.removeEventListener("click", away);
    }, [drawer]);
    useEffect(() => setDrawer(null), [page]);

    const toggleDrawer = async () => {
        if (drawer) {
            setDrawer(null);
            play("homeClose");
            return;
        }
        play("homeOpen");
        const data = await api("GET", "/notifications");
        setDrawer(data.notifications);
        if (data.unread) {
            await api("POST", "/notifications/read");
            setMe((m) => ({ ...m, unread: 0 }));
        }
    };

    const links = NAV.filter((n) => (!n.signedIn || user) && (!n.admin || user?.admin));
    return (
        <header className="topbar" ref={bar}>
            <a className="brand" href="#/" title="Fbay home" data-sfx="homeClose">
                <motion.img className="mini-logo" src="/img/fbay-logo.svg" alt="fbay home" whileHover={{ rotate: [0, -4, 4, 0], scale: 1.06 }} transition={{ duration: 0.4 }} />
            </a>
            <nav className="mainnav" aria-label="Main menu">
                {links.map((n) => {
                    const active = n.match.includes(page);
                    return (
                        <a key={n.href} className={`navlink${active ? " active" : ""}`} href={n.href} aria-current={active ? "page" : undefined}>
                            {active && <motion.span className="nav-pill" layoutId="nav-pill" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                            <span className="nav-text">
                                {n.label}
                                {n.href === "#/my" && toPay > 0 && <span className="nav-badge">{toPay}</span>}
                            </span>
                        </a>
                    );
                })}
                {!user && page !== "login" && (
                    <a className="navlink signin" href="#/login">
                        Sign In
                    </a>
                )}
            </nav>
            <div className="topbar-right">
                {user && (
                    <TopButton id="btn-notifications" title="Notifications" aria-label="Notifications" data-sfx="none" badge={unread} onClick={toggleDrawer}>
                        <Icon name="bell" size={26} />
                    </TopButton>
                )}
                {user && (
                    <TopButton title="Cart" aria-label="Cart" badge={cartCount} onClick={() => go("#/cart")}>
                        <Icon name="cart" size={30} />
                    </TopButton>
                )}
                <TopButton
                    className="icon-btn sound-toggle"
                    title="Sound on/off"
                    aria-label="Sound on/off"
                    onClick={() => {
                        setMuted(!muted);
                        setMutedState(!muted);
                        play("click");
                    }}
                >
                    <Icon name={muted ? "mute" : "speaker"} size={30} />
                </TopButton>
                <TopButton title="Settings" aria-label="Settings" onClick={() => go("#/settings")}>
                    <motion.span style={{ display: "flex" }} whileHover={{ rotate: 90 }} transition={{ type: "spring", stiffness: 200, damping: 12 }}>
                        <Icon name="gear" size={30} />
                    </motion.span>
                </TopButton>
                <TopButton title="How Fbay works" aria-label="How Fbay works" onClick={() => helpDialog(config)}>
                    ?
                </TopButton>
            </div>
            <AnimatePresence>
                {drawer && (
                    <motion.div
                        className="drawer"
                        initial={{ opacity: 0, y: -12, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.97, transition: { duration: 0.15 } }}
                        transition={{ type: "spring", stiffness: 420, damping: 30 }}
                        style={{ transformOrigin: "top right" }}
                    >
                        {drawer.length ? (
                            drawer.map((n, i) => (
                                <motion.a
                                    key={n.id ?? i}
                                    className={`notif${n.read ? "" : " unread"}`}
                                    href={n.listingId ? `#/listing/${n.listingId}` : "#/my"}
                                    initial={{ opacity: 0, x: 16 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: 0.04 * i }}
                                >
                                    {n.text}
                                    <time>{ago(n.createdAt)}</time>
                                </motion.a>
                            ))
                        ) : (
                            <div className="empty" style={{ padding: 24 }}>
                                No notifications yet.
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    );
}

/** "How Fbay works", from the ? button. */
export function helpDialog(config) {
    const c = config || {};
    dialog({
        title: "How Fbay works",
        left: true,
        body: (
            <ul className="help-list">
                <li>
                    <b>Buy It Now</b>: pay the price and the item is yours. Some sellers take <b>offers</b>.
                </li>
                <li>
                    <b>Cart</b>: add Buy It Now items to your cart and buy them all at once with one PIN.
                </li>
                <li>
                    <b>Auctions</b>: highest bid when time runs out wins. Bids in the last 30 seconds add 30 more seconds.
                </li>
                <li>
                    <b>Trades</b>: offer items from your inventory (and digipogs if you like).
                </li>
                <li>
                    <b>Escrow keeps everyone honest.</b> Listed items are held by Fbay until a deal finishes, then delivered to your Formbar inventory.
                </li>
                <li>
                    <b>Digipogs are only paid once, when a deal is made.</b> Winners have {c.paymentHours} hours to pay.
                </li>
                <li>
                    Every purchase includes a <b>{c.taxPercent}% Fbay sales tax</b> paid into Formbar pool #{c.taxPoolId}.
                </li>
                <li>
                    Every payment needs your <b>Formbar PIN</b>. It goes straight to Formbar and is never saved.
                </li>
            </ul>
        ),
    });
}

/**
 * The page's header: Back, the title, and the page's main action.
 * @param {{title: string, back?: string|boolean|(() => void), backLabel?: string, right?: React.ReactNode}} props
 */
export function PageHead({ title, back, backLabel = "Back", right }) {
    useEffect(() => {
        document.title = `${title} - Fbay`;
    }, [title]);
    return (
        <div className="pagehead">
            {back && (
                <div className="left">
                    <motion.button className="btn back" data-sfx="close" onClick={() => (typeof back === "function" ? back() : back === true ? goBack() : go(back))} whileTap={{ scale: 0.95 }}>
                        <span aria-hidden="true">‹</span> {backLabel}
                    </motion.button>
                </div>
            )}
            <motion.h1 className="page-title" initial={{ opacity: 0, x: -18 }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 300, damping: 26 }}>
                {title}
            </motion.h1>
            {right && <div className="right">{right}</div>}
        </div>
    );
}

/** The banner ad for this page, or the "Advertise here" space. */
export function AdBanner({ page }) {
    const [ad, setAd] = useState(undefined);
    useEffect(() => {
        if (["login", "admin"].includes(page)) return setAd(null);
        let alive = true;
        api("GET", "/ads/serve?slots=banner")
            .then((r) => alive && setAd(r.ads.find((a) => a.slot === "banner") || false))
            .catch(() => alive && setAd(false));
        return () => {
            alive = false;
        };
    }, [page]);
    if (ad === null || ad === undefined) return null;
    return (
        <motion.div className="ad-banner" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            {ad ? (
                <a className="ad" href={`/api/ads/${ad.id}/click`} target="_blank" rel="noopener noreferrer sponsored" title={ad.title}>
                    <img src={ad.image} alt={ad.title} />
                    <span className="ad-tag">Ad</span>
                </a>
            ) : (
                <a className="ad-invite" href="/#/my/ads?make=banner">
                    Advertise here
                </a>
            )}
        </motion.div>
    );
}

/** Your digipogs along the bottom, on pages that don't show them themselves. */
export function BottomBar() {
    const { user, digipogs } = useApp();
    if (!user) return null;
    return (
        <footer className="bottombar">
            <Points value={digipogs} />
        </footer>
    );
}
