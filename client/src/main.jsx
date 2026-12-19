// Fbay in React: the loading screen, then the top bar, the current screen (sliding in and out like
// the Wii Shop Channel's pages), pop-ups and toasts.
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, renewSignIn, setLoginEnabled } from "./lib/api.js";
import { go, useRoute } from "./lib/router.js";
import * as sfx from "./lib/sound.js";
import { startBuddy, mascotReact } from "../../public/js/mascot.js";
import { AppProvider, useApp } from "./lib/store.jsx";
import { DialogHost, dialog, errorDialog } from "./ui/dialogs.jsx";
import { Toasts, toast } from "./ui/toasts.jsx";
import { Icon } from "./ui/bits.jsx";
import { ago } from "./lib/format.js";
import { BottomBar, TopBar } from "./shell/Shell.jsx";
import Splash from "./shell/Splash.jsx";
import Home from "./screens/Home.jsx";
import Shop from "./screens/Shop.jsx";
import Details from "./screens/Details.jsx";
import Cart from "./screens/Cart.jsx";
import Checkout from "./screens/Checkout.jsx";
import Login from "./screens/Login.jsx";
import My from "./screens/My.jsx";
import Profile from "./screens/Profile.jsx";
import Settings from "./screens/Settings.jsx";
import Colors from "./screens/Colors.jsx";
import Sell from "./screens/Sell.jsx";
import Classic from "./screens/Classic.jsx";
import ErrorScreen from "./screens/ErrorScreen.jsx";
import "./motion.css";

const PUBLIC_PAGES = ["", "shop", "listing", "user", "login", "settings", "colors"];
// Pages that show your digipogs in their own bottom row.
const OWN_POINTS = ["", "checkout", "listing"];

/** Which music goes with a page (the same as the classic pages). */
const MUSIC_BY_PAGE = { "": "shopping", shop: "shopping", cart: "cart", checkout: "cart", listing: "listing", sell: "selling", user: "rating", my: "myFbay", colors: "myFbay" };
const trackFor = (page) => MUSIC_BY_PAGE[page] || "other";

/** One key per screen: changing tabs or filters inside a screen doesn't swap the whole page. */
const pageKey = ({ hash, page }) => (["shop", "my", "admin"].includes(page) ? page : hash.split("?")[0]);

/** Quick, like the 3DS eShop: a short slide and fade in, a shorter fade out. */
const pageMotion = {
    initial: { opacity: 0, x: 36 },
    animate: { opacity: 1, x: 0, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } },
    exit: { opacity: 0, x: -24, transition: { duration: 0.13, ease: "easeIn" } },
};

function Screen({ route }) {
    const { parts, params, page } = route;
    switch (page) {
        case "":
            return <Home />;
        case "shop":
            return <Shop params={params} />;
        case "listing":
            return <Details id={Number(parts[1])} />;
        case "cart":
            return <Cart />;
        case "checkout":
            return <Checkout parts={parts.slice(1)} />;
        case "login":
            return <Login params={params} />;
        case "my":
            return <My tab={parts[1] || "selling"} params={params} />;
        case "user":
            return <Profile id={Number(parts[1])} />;
        case "settings":
            return <Settings />;
        case "colors":
            return <Colors />;
        case "sell":
            return <Sell />;
        case "admin":
            return <Classic title="Admin" hash={route.hash} />;
        default:
            return <ErrorScreen error={Object.assign(new Error("There's no page at this address."), { status: 404 })} />;
    }
}

const SEEN_ANNOUNCEMENT_KEY = "fbay.seenAnnouncement";

/** An announcement from an admin, once per browser. */
function showAnnouncement(a) {
    const id = Number(a?.id);
    if (!Number.isSafeInteger(id) || id <= (Number(localStorage.getItem(SEEN_ANNOUNCEMENT_KEY)) || 0)) return;
    localStorage.setItem(SEEN_ANNOUNCEMENT_KEY, String(id));
    dialog({
        title: "Announcement",
        sound: "notify",
        body: (
            <div className="announcement">
                <motion.span className="ico" initial={{ rotate: -20, scale: 0.5 }} animate={{ rotate: [0, -12, 12, -6, 0], scale: 1 }} transition={{ duration: 0.7 }}>
                    <Icon name="speaker" size={40} />
                </motion.span>
                <p className="announcement-text">{a.message}</p>
                <p className="muted">
                    From {a.from?.displayName || "an Fbay admin"} · {ago(a.createdAt)}
                </p>
            </div>
        ),
    });
}

/**
 * The scrolling banner an admin put up: a thin strip above the top bar (same look as the classic
 * pages). It hides itself when its time is up.
 * @param {{banner: {message: string, endsAt: string}|null, onEnd: () => void}} props
 */
function Ticker({ banner, onEnd }) {
    useEffect(() => {
        if (!banner) return;
        const left = new Date(banner.endsAt).getTime() - Date.now();
        if (left <= 0) return onEnd();
        // setTimeout can't wait more than about 24.8 days.
        if (left > 2 ** 31 - 1) return;
        const t = setTimeout(onEnd, left);
        return () => clearTimeout(t);
    }, [banner]);
    if (!banner) return null;
    return (
        <div className="ticker" role="marquee" title={banner.message} style={{ "--ticker-seconds": `${Math.max(12, Math.round(banner.message.length * 0.28))}s` }}>
            <div className="ticker-track">
                <span>{banner.message}</span>
                <span aria-hidden="true">{banner.message}</span>
            </div>
        </div>
    );
}

function App() {
    const app = useApp();
    const route = useRoute();
    const [booted, setBooted] = useState(false);
    const [bootError, setBootError] = useState(null);
    const [banner, setBanner] = useState(null);
    const lastHash = useRef(null);

    // Live events that show something: notifications, announcements and the scrolling banner.
    useEffect(
        () =>
            app.onLive((msg) => {
                if (msg.type === "notification") toast("Fbay", msg.text);
                else if (msg.type === "announcement") showAnnouncement(msg);
                else if (msg.type === "banner") setBanner(msg.banner);
            }),
        [app.onLive]
    );

    // Music for the page, and back to the top of a new page.
    useEffect(() => {
        if (!booted) return;
        sfx.setMusicTrack(trackFor(route.page));
        startBuddy();
        if (lastHash.current !== route.hash) mascotReact("page");
        if (lastHash.current !== null && lastHash.current.split("?")[0] !== route.hash.split("?")[0]) window.scrollTo({ top: 0 });
        lastHash.current = route.hash;
    }, [booted, route.hash, route.page]);

    // Guests only see the public pages.
    useEffect(() => {
        if (booted && app.config && !app.user && !PUBLIC_PAGES.includes(route.page)) go(`#/login?next=${encodeURIComponent(route.hash)}`);
    }, [booted, app.user, app.config, route.page, route.hash]);

    /** What the loading screen waits for, step by step. */
    const boot = async (loader) => {
        sfx.attachGlobalSounds();
        const unlock = () => sfx.unlock();
        document.addEventListener("pointerdown", unlock, { once: true, capture: true });
        document.addEventListener("keydown", unlock, { once: true, capture: true });
        try {
            const config = await loader.step("Connecting to Fbay...", () => api("GET", "/config"), 5);
            setLoginEnabled(config.formbarLoginEnabled);
            app.setConfig(config);
            const me = await loader.step("Checking your sign-in...", () => app.refreshMe().catch(() => ({})), 5);
            if (!me.user && renewSignIn()) return;
            const hash = location.hash || "#/";
            if (!me.user && !["#/login", "#/shop", "#/listing", "#/settings"].some((p) => hash.startsWith(p))) location.hash = "#/login";
            const page = (location.hash || "#/").slice(2).split(/[/?]/)[0];
            await loader.files("Loading sounds and music...", [...sfx.soundFiles(), sfx.musicFile(trackFor(page))], 90);
            api("GET", "/announcements")
                .then(({ announcements }) => announcements?.[0] && showAnnouncement(announcements[0]))
                .catch(() => {});
            api("GET", "/banner")
                .then((r) => setBanner(r.banner))
                .catch(() => {});
        } catch (err) {
            setBootError(err);
        }
    };

    const showChrome = booted && !bootError;
    return (
        <>
            <AnimatePresence>{!booted && <Splash key="splash" boot={boot} onDone={() => {
                sfx.loadingDone(trackFor(route.page));
                setBooted(true);
            }} />}</AnimatePresence>
            {showChrome && <Ticker banner={banner} onEnd={() => setBanner(null)} />}
            {showChrome || bootError ? (
                <div id="app">
                    {app.config && <TopBar />}
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div key={pageKey(route)} className="page" {...pageMotion}>
                            {bootError ? <ErrorScreen error={bootError} /> : <Screen route={route} />}
                        </motion.div>
                    </AnimatePresence>
                    {!OWN_POINTS.includes(route.page) && <BottomBar />}
                </div>
            ) : null}
            <DialogHost />
            <Toasts />
        </>
    );
}

// API errors nobody caught show up as the red Error Code pop-up.
window.addEventListener("unhandledrejection", (e) => {
    const err = e.reason;
    if (err && typeof err.status === "number" && err.status !== 401) {
        e.preventDefault();
        errorDialog(err);
    }
});

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <MotionConfig reducedMotion="user">
            <AppProvider>
                <App />
            </AppProvider>
        </MotionConfig>
    </StrictMode>
);
