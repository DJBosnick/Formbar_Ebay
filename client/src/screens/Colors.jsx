// The Color Shop: buy colors for Market (the mascot) and for Fbay's accent color, then wear them.
// Market's colors are hue shifts of her own pictures (public/js/colors.js); the accent color comes
// back from the server in Fbay's stylesheets (lib/accent.js).
import { useState } from "react";
import { motion } from "motion/react";
import { api } from "../lib/api.js";
import { play } from "../lib/sound.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { secureAction } from "../lib/flows.jsx";
import { pogs } from "../lib/format.js";
import { applyColors } from "../../../public/js/colors.js";
import { mascotReact } from "../../../public/js/mascot.js";
import { errorDialog } from "../ui/dialogs.jsx";
import { Spinner } from "../ui/bits.jsx";
import { stagger } from "../ui/listing.jsx";
import { Mascot } from "../ui/mascot.jsx";
import { PageHead } from "../shell/Shell.jsx";
import ErrorScreen from "./ErrorScreen.jsx";

const cardIn = {
    hidden: { opacity: 0, y: 16, scale: 0.94 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 320, damping: 24 } },
};

function ColorCard({ kind, c, picked, wearing, onPick }) {
    return (
        <motion.button
            type="button"
            className={`color-card${picked ? " picked" : ""}`}
            aria-pressed={picked}
            variants={cardIn}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.96 }}
            data-sfx="select"
            onClick={onPick}
        >
            {kind === "mascot" ? (
                <span className="color-card-market">
                    <Mascot size={58} turn={c.turn} quiet />
                </span>
            ) : (
                <span className="color-card-accent" style={{ "--sw": c.swatch }}>
                    <i />
                    <b>Buy It Now</b>
                </span>
            )}
            <span className="color-card-name">{c.label}</span>
            {wearing ? <span className="color-tag wearing">Wearing</span> : c.owned ? <span className="color-tag owned">Owned</span> : <span className="color-tag">{pogs(c.price)}</span>}
        </motion.button>
    );
}

export default function Colors() {
    const { user, refreshMe } = useApp();
    const { data: shop, error, reload } = useLoad(() => api("GET", "/colors"), [user?.id]);
    const [pick, setPick] = useState(null);
    if (error) return <ErrorScreen error={error} />;
    if (!shop) {
        return (
            <>
                <PageHead title="Color Shop" back />
                <main id="view">
                    <Spinner />
                </main>
            </>
        );
    }
    const kind = pick?.kind || "mascot";
    const picked = shop[kind].find((c) => c.id === (pick?.id || shop.wearing.mascot)) || shop.mascot[0];
    const isWearing = (k, id) => shop.wearing[k] === id;
    const wornTurn = shop.mascot.find((c) => c.id === shop.wearing.mascot)?.turn ?? 0;

    const put = (result) => {
        applyColors(result.wearing);
        reload();
        refreshMe().catch(() => {});
        mascotReact("bought");
    };
    const wear = async () => {
        try {
            put(await api("POST", `/colors/${kind}/${picked.id}/wear`));
            play("charaComplete");
        } catch (err) {
            errorDialog(err);
        }
    };
    const buy = () =>
        secureAction({
            confirmTitle: `Buy ${picked.label}?`,
            confirmBody: (
                <p>
                    {kind === "mascot" ? "Market will be " : "Fbay's accent color will be "}
                    <b>{picked.label}</b> for <b>{pogs(picked.price)}</b>. You keep it for good and can switch back any time.
                </p>
            ),
            pinText: `Enter your Formbar PIN to pay ${pogs(picked.price)}.`,
            waitTitle: "Buying...",
            run: (pin) => api("POST", `/colors/${kind}/${picked.id}/buy`, { pin }),
            doneTitle: "It's yours!",
            doneText: `${picked.label} is on now.`,
            after: put,
        });

    return (
        <>
            <PageHead title="Color Shop" back />
            <main id="view">
                <div className="color-shop">
                    <motion.div className="panel color-stage" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
                        <div className="color-stage-market" style={kind === "accent" && picked.swatch.startsWith("#") ? { "--stage": picked.swatch } : undefined}>
                            <Mascot key={`${kind}-${picked.id}`} size={150} mood="hop" turn={kind === "mascot" ? picked.turn : wornTurn} quiet />
                        </div>
                        <div className="color-stage-info">
                            <div className="muted">{kind === "mascot" ? "Market in" : "Accent color"}</div>
                            <h2>{picked.label}</h2>
                            <p className="muted">
                                {kind === "mascot"
                                    ? "Market wears this color everywhere on Fbay: in the corner, on pop-ups, and on the tab."
                                    : "Buttons, tiles, borders and the logo all change to this color. Dark mode changes too."}
                            </p>
                            <div className="row">
                                {!user ? (
                                    <a className="btn primary" href={`#/login?next=${encodeURIComponent("#/colors")}`}>
                                        Sign in to buy colors
                                    </a>
                                ) : isWearing(kind, picked.id) ? (
                                    <button className="btn" disabled>
                                        You're wearing {picked.label}
                                    </button>
                                ) : picked.owned ? (
                                    <button className="btn primary" onClick={wear}>
                                        Wear {picked.label}
                                    </button>
                                ) : (
                                    <button className="btn primary" onClick={buy}>
                                        Buy for {pogs(picked.price)}
                                    </button>
                                )}
                            </div>
                            {user && (
                                <p className="muted color-stage-note">
                                    Colors you buy are yours to keep, and switching between them is free.
                                    {picked.price && !picked.owned ? " Digipogs go to the Fbay pool." : ""}
                                </p>
                            )}
                        </div>
                    </motion.div>
                    {[
                        ["mascot", "Market's Colors"],
                        ["accent", "Accent Colors"],
                    ].map(([k, title]) => (
                        <div key={k}>
                            <div className="section-title">{title}</div>
                            <motion.div className="color-grid" variants={stagger(0.04, 0.1)} initial="hidden" animate="show">
                                {shop[k].map((c) => (
                                    <ColorCard key={c.id} kind={k} c={c} picked={kind === k && picked.id === c.id} wearing={isWearing(k, c.id)} onPick={() => setPick({ kind: k, id: c.id })} />
                                ))}
                            </motion.div>
                        </div>
                    ))}
                </div>
            </main>
        </>
    );
}
