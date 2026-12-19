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
import { Icon, Spinner } from "../ui/bits.jsx";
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
            {wearing ? (
                <span className="color-tag wearing">Wearing</span>
            ) : c.owned ? (
                <span className="color-tag owned">Owned</span>
            ) : c.unlock ? (
                <span className="color-tag locked">
                    <Icon name="lock" size={13} /> Achievement
                </span>
            ) : (
                <span className="color-tag">{pogs(c.price)}</span>
            )}
        </motion.button>
    );
}

/** Each achievement with progress, and a swatch of the color it unlocks. Clicking one shows that color. */
function AchievementList({ list, shop, onPick }) {
    return (
        <div>
            <div className="section-title">Achievements</div>
            <motion.div className="achievement-list" variants={stagger(0.05, 0.1)} initial="hidden" animate="show">
                {list.map((a) => {
                    const c = a.reward && shop[a.reward.kind].find((x) => x.id === a.reward.color);
                    return (
                        <motion.button key={a.id} type="button" variants={cardIn} className={`panel achievement${a.earned ? " earned" : ""}`} data-sfx="select" disabled={!a.reward} onClick={() => a.reward && onPick(a.reward)}>
                            <span className="achievement-badge">
                                <Icon name={a.earned ? "star" : "starOutline"} size={26} />
                            </span>
                            <span className="achievement-body">
                                <b>{a.label}</b>
                                <span className="muted">{a.text}</span>
                                <span className="achievement-bar" role="progressbar" aria-valuemin={0} aria-valuemax={a.goal} aria-valuenow={a.progress}>
                                    <i style={{ width: `${Math.round((a.progress / a.goal) * 100)}%` }} />
                                </span>
                                <small className="muted">{a.earned ? "Earned" : `${a.progress} of ${a.goal}`}</small>
                            </span>
                            {c && (
                                <span className="achievement-reward" title={`Unlocks ${c.label}`}>
                                    <i style={{ background: c.swatch }} />
                                    <small>
                                        {c.label}
                                        {a.reward.kind === "accent" ? " accent" : ""}
                                    </small>
                                </span>
                            )}
                        </motion.button>
                    );
                })}
            </motion.div>
        </div>
    );
}

export default function Colors() {
    const { user, refreshMe } = useApp();
    const { data: shop, error, reload } = useLoad(() => api("GET", "/colors"), [user?.id]);
    const { data: earned } = useLoad(() => (user ? api("GET", "/achievements") : Promise.resolve(null)), [user?.id]);
    const [pick, setPick] = useState(null);
    // The color wheel hue being picked for each kind (until then, the one last worn).
    const [hues, setHues] = useState({});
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
    const wornHue = { mascot: shop.wearing.mascotHue, accent: shop.wearing.customAccent };
    const hueOf = (k) => hues[k] ?? wornHue[k];
    const isWheel = picked.id === "custom";
    const turnOf = (c, k = "mascot") => (c.id === "custom" ? hueOf(k) - 270 : c.turn);
    const isWearing = (k, id) => shop.wearing[k] === id && (id !== "custom" || hueOf(k) === wornHue[k]);
    const wornTurn = shop.wearing.mascotTurn;
    const body = () => (isWheel ? { hue: hueOf(kind) } : {});
    const TIER_TITLES = { free: "Free", custom: "Any Color", special: "Special", animated: "Animated", legendary: "Legendary", achievement: "Achievements" };

    const put = (result) => {
        applyColors(result.wearing);
        reload();
        refreshMe().catch(() => {});
        mascotReact("bought");
    };
    const wear = async () => {
        try {
            put(await api("POST", `/colors/${kind}/${picked.id}/wear`, body()));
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
            run: (pin) => api("POST", `/colors/${kind}/${picked.id}/buy`, { pin, ...body() }),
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
                        <div
                            className="color-stage-market"
                            style={kind === "accent" ? (isWheel ? { "--stage": `oklch(0.62 0.19 ${hueOf("accent")})` } : picked.swatch.startsWith("#") ? { "--stage": picked.swatch } : undefined) : undefined}
                        >
                            <Mascot key={`${kind}-${picked.id}-${isWheel ? hueOf(kind) : ""}`} size={150} mood="hop" turn={kind === "mascot" ? turnOf(picked) : wornTurn} quiet />
                        </div>
                        <div className="color-stage-info">
                            <div className="muted">{kind === "mascot" ? "Market in" : "Accent color"}</div>
                            <h2>{isWheel ? "Color Wheel" : picked.label}</h2>
                            {isWheel && (
                                <input
                                    className={`hue-slider ${kind}`}
                                    type="range"
                                    min="0"
                                    max="359"
                                    aria-label="Color"
                                    value={hueOf(kind)}
                                    onChange={(e) => setHues({ ...hues, [kind]: Number(e.target.value) })}
                                />
                            )}
                            <p className="muted">
                                {kind === "mascot"
                                    ? "Market wears this color everywhere on Fbay: in the corner, on pop-ups, and on the tab."
                                    : "Buttons, tiles, borders and the logo all change to this color. Dark mode changes too."}
                            </p>
                            <div className="row">
                                {!user ? (
                                    <a className="btn primary" href={`#/login?next=${encodeURIComponent("#/colors")}`}>
                                        {picked.unlock ? "Sign in to earn this color" : "Sign in to buy colors"}
                                    </a>
                                ) : isWearing(kind, picked.id) ? (
                                    <button className="btn" disabled>
                                        You're wearing {picked.label}
                                    </button>
                                ) : picked.owned ? (
                                    <button className="btn primary" onClick={wear}>
                                        Wear {picked.label}
                                    </button>
                                ) : picked.unlock ? (
                                    <button className="btn" disabled>
                                        <Icon name="lock" size={16} /> Not for sale
                                    </button>
                                ) : (
                                    <button className="btn primary" onClick={buy}>
                                        Buy for {pogs(picked.price)}
                                    </button>
                                )}
                            </div>
                            {picked.unlock && !picked.owned && (
                                <p className="color-unlock-note">
                                    <Icon name="star" size={16} /> Unlocked by the <b>{picked.unlock.label}</b> achievement: {picked.unlock.text}
                                </p>
                            )}
                            {user && (
                                <p className="muted color-stage-note">
                                    Colors you buy are yours to keep, and switching between them is free.
                                    {picked.price && !picked.owned && !picked.unlock ? " Digipogs go to the Fbay pool." : ""}
                                </p>
                            )}
                        </div>
                    </motion.div>
                    {[
                        ["mascot", "Market's Colors"],
                        ["accent", "Accent Colors"],
                    ].map(([k, title]) => (
                        <div key={k}>
                            <h2 className="color-kind-title">{title}</h2>
                            {shop.tiers.map((tier) => {
                                const cs = shop[k].filter((c) => c.tier === tier);
                                if (!cs.length) return null;
                                return (
                                    <div key={tier}>
                                        <div className="section-title">
                                            {TIER_TITLES[tier]} <span className="color-tier-price">{tier === "achievement" ? "Earn them" : tier === "free" ? "Free" : cs.map((c) => c.price).filter((v, i, a) => a.indexOf(v) === i).map(pogs).join(" / ")}</span>
                                        </div>
                                        <motion.div className="color-grid" variants={stagger(0.04, 0.1)} initial="hidden" animate="show">
                                            {cs.map((c) => (
                                                <ColorCard
                                                    key={c.id}
                                                    kind={k}
                                                    c={{ ...c, turn: turnOf(c), label: c.id === "custom" ? "Color Wheel" : c.label, swatch: c.id === "custom" && k === "accent" ? `oklch(0.62 0.19 ${hueOf("accent")})` : c.swatch }}
                                                    picked={kind === k && picked.id === c.id}
                                                    wearing={shop.wearing[k] === c.id}
                                                    onPick={() => setPick({ kind: k, id: c.id })}
                                                />
                                            ))}
                                        </motion.div>
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                    {earned && <AchievementList list={earned.achievements} shop={shop} onPick={(r) => (setPick({ kind: r.kind, id: r.color }), window.scrollTo({ top: 0, behavior: "smooth" }))} />}
                </div>
            </main>
        </>
    );
}
