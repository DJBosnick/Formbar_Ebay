// Fbay in React: the loading screen, then the top bar, the current screen (sliding in and out like
// the Wii Shop Channel's pages), pop-ups and toasts.
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, renewSignIn, setLoginEnabled } from "./lib/api.js";
import { go, useRoute } from "./lib/router.js";
import * as sfx from "./lib/sound.js";
import { AppProvider, useApp } from "./lib/store.jsx";
import { DialogHost, dialog, errorDialog } from "./ui/dialogs.jsx";
import { Toasts, toast } from "./ui/toasts.jsx";
import { Icon } from "./ui/bits.jsx";
import { MascotBuddy, mascotSay } from "./ui/mascot.jsx";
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
import Sell from "./screens/Sell.jsx";
import Classic from "./screens/Classic.jsx";
import ErrorScreen from "./screens/ErrorScreen.jsx";
import "./motion.css";

const PUBLIC_PAGES = ["", "shop", "listing", "user", "login", "settings"];
// Pages that show your digipogs in their own bottom row.
const OWN_POINTS = ["", "checkout", "listing"];

/** Which music goes with a page (the same as the classic pages). */
const trackFor = (page) => (["login", "settings", "admin"].includes(page) ? "login" : page === "sell" ? "listing" : "shopping");

/** One key per screen: changing tabs or filters inside a screen doesn't swap the whole page. */
const pageKey = ({ hash, page }) => (["shop", "my", "admin"].includes(page) ? page : hash.split("?")[0]);

/** Quick, like the 3DS eShop: a short slide and fade in, a shorter fade out. */
const pageMotion = {
    initial: { opacity: 0, x: 36 },
    animate: { opacity: 1, x: 0, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } },
    exit: { opacity: 0, x: -24, transition: { duration: 0.13, ease: "easeIn" } },
};

/** What the mascot says the first time you open each page. */
const GREETINGS = {
    shop: "Happy hunting!",
    cart: "Ready to check out?",
    checkout: "Almost yours!",
    my: "Here's everything you've got going on.",
    settings: "Make yourself at home.",
    user: "Say hi!",
};

/** How the mascot reacts to a live notification. */
function reactTo(msg) {
    const kind = msg.kind || "";
    if (kind === "outbid") mascotSay("sad", "You were outbid!", 3000);
    else if (kind === "won") mascotSay("cheer", "It's all yours!", 3200);
    else if (kind === "pay") mascotSay("cheer", "You won! Time to pay.", 3200);
    else if (["sold", "awaiting_payment"].includes(kind)) mascotSay("cheer", "You made a sale!", 3200);
    else if (kind === "bid") mascotSay("hop", "Someone bid on your auction!", 3000);
    else if (kind.startsWith("offer")) mascotSay("hop", "News about an offer!", 3000);
    else mascotSay("hop", "You've got news!", 2600);
}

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

function App() {
    const app = useApp();
    const route = useRoute();
    const [booted, setBooted] = useState(false);
    const [bootError, setBootError] = useState(null);
    const lastHash = useRef(null);

    // Live events that show something: notifications and announcements.
    useEffect(
        () =>
            app.onLive((msg) => {
                if (msg.type === "notification") {
                    toast("Fbay", msg.text);
                    reactTo(msg);
                }
                else if (msg.type === "announcement") showAnnouncement(msg);
            }),
        [app.onLive]
    );

    // Music for the page, and back to the top of a new page. The mascot says hello to each page once.
    const greeted = useRef(new Set());
    useEffect(() => {
        if (!booted) return;
        sfx.setMusicTrack(trackFor(route.page));
        if (!greeted.current.has(route.page)) {
            greeted.current.add(route.page);
            const line = route.page === "" ? (app.user ? `Welcome back, ${app.user.displayName.split(" ")[0]}!` : "Welcome to Fbay!") : GREETINGS[route.page];
            if (line) setTimeout(() => mascotSay("wave", line, 2800), 450);
        }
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
            const config = await loader.step("Connecting to Fbay...", () => api("GET", "/config"), 4);
            setLoginEnabled(config.formbarLoginEnabled);
            app.setConfig(config);
            const me = await loader.step("Checking your sign-in...", () => app.refreshMe().catch(() => ({})), 4);
            if (!me.user && renewSignIn()) return;
            const hash = location.hash || "#/";
            if (!me.user && !["#/login", "#/shop", "#/listing", "#/settings"].some((p) => hash.startsWith(p))) location.hash = "#/login";
            await loader.files("Loading sounds...", sfx.soundFiles());
            await loader.step("Loading music...", () => fetch(sfx.musicFile(trackFor((location.hash || "#/").slice(2).split(/[/?]/)[0]))).then((r) => r.blob()).catch(() => null), 8);
            api("GET", "/announcements")
                .then(({ announcements }) => announcements?.[0] && showAnnouncement(announcements[0]))
                .catch(() => {});
        } catch (err) {
            setBootError(err);
        }
    };

    const showChrome = booted && !bootError;
    return (
        <>
            <AnimatePresence>{!booted && <Splash key="splash" boot={boot} onDone={() => setBooted(true)} />}</AnimatePresence>
            {showChrome || bootError ? (
                <div id="app">
                    {app.config && <TopBar />}
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div key={pageKey(route)} className="page" {...pageMotion}>
                            {bootError ? <ErrorScreen error={bootError} /> : <Screen route={route} />}
                        </motion.div>
                    </AnimatePresence>
                    {!OWN_POINTS.includes(route.page) && <BottomBar />}
                    <MascotBuddy />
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
