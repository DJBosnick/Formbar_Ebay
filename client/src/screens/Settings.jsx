// Settings: theme, music and sound effects, and your account. Panels drop in one after another.
import { useState } from "react";
import { motion } from "motion/react";
import { api, rememberSignedIn } from "../lib/api.js";
import { go } from "../lib/router.js";
import { getSettings, play, updateSettings } from "../lib/sound.js";
import { useApp } from "../lib/store.jsx";
import { Avatar } from "../ui/bits.jsx";
import { confirm } from "../ui/dialogs.jsx";
import { stagger } from "../ui/listing.jsx";
import { PageHead } from "../shell/Shell.jsx";
import { Mascot } from "../ui/mascot.jsx";

const THEMES = [
    ["light", "Light"],
    ["dark", "Dark"],
    ["system", "Match my device"],
];

const panelIn = {
    hidden: { opacity: 0, y: 24, scale: 0.97 },
    show: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", stiffness: 280, damping: 24 } },
};

function Switch({ checked, onChange, label }) {
    return (
        <label className="switch" aria-label={label}>
            <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
            <span />
        </label>
    );
}

export default function Settings() {
    const { user, setMe } = useApp();
    const [s, setS] = useState(getSettings());
    const set = (changes) => setS(updateSettings(changes));

    const signOut = async () => {
        if (!(await confirm("Sign out?", <p>You can sign back in any time.</p>))) return;
        await api("POST", "/logout");
        rememberSignedIn(false);
        setMe((m) => ({ ...m, user: null, digipogs: 0, unread: 0, toPay: 0, cartCount: 0 }));
        play("homeClose");
        go("#/login");
    };

    return (
        <>
            <PageHead title="Settings" back backLabel="Back" />
            <main id="view">
                <motion.div className="settings" variants={stagger(0.08)} initial="hidden" animate="show">
                    <motion.div className="panel" variants={panelIn}>
                        <h3>Appearance</h3>
                        <div className="setting-row">
                            <div>
                                <b>Theme</b>
                                <div className="muted">Dark mode is easier on the eyes at night.</div>
                            </div>
                            <div className="tabs">
                                {THEMES.map(([v, label]) => (
                                    <button key={v} className={`tab${s.theme === v ? " active" : ""}`} data-sfx="radio" onClick={() => set({ theme: v })}>
                                        {s.theme === v && <motion.span className="tab-pill" layoutId="theme-tab" transition={{ type: "spring", stiffness: 450, damping: 32 }} />}
                                        <span className="tab-text">{label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </motion.div>
                    <motion.a className="panel setting-link" href="#/colors" variants={panelIn}>
                        <Mascot size={44} quiet />
                        <span>
                            <b>Color Shop</b>
                            <span className="muted">Change Market's color and Fbay's accent color.</span>
                        </span>
                        <span className="setting-link-go" aria-hidden="true">›</span>
                    </motion.a>
                    <motion.div className="panel" variants={panelIn}>
                        <h3>Sound</h3>
                        <div className="setting-row">
                            <div>
                                <b>Music</b>
                                <div className="muted">Background music while you shop.</div>
                            </div>
                            <Switch label="Music" checked={s.music} onChange={(music) => set({ music })} />
                        </div>
                        <div className="setting-row">
                            <div>
                                <b>Music volume</b>
                            </div>
                            <input className="slider" type="range" min="0" max="100" step="5" value={s.musicVolume} aria-label="Music volume" onChange={(e) => set({ musicVolume: Number(e.target.value) })} />
                        </div>
                        <div className="setting-row">
                            <div>
                                <b>Sound effects</b>
                                <div className="muted">Clicks, beeps and jingles.</div>
                            </div>
                            <Switch
                                label="Sound effects"
                                checked={s.sfx}
                                onChange={(sfx) => {
                                    set({ sfx });
                                    play("click");
                                }}
                            />
                        </div>
                        <div className="setting-row">
                            <div>
                                <b>Sound effects volume</b>
                            </div>
                            <input
                                className="slider"
                                type="range"
                                min="0"
                                max="100"
                                step="5"
                                value={s.sfxVolume}
                                aria-label="Sound effects volume"
                                onChange={(e) => set({ sfxVolume: Number(e.target.value) })}
                                onPointerUp={() => play("select")}
                            />
                        </div>
                        <p className="muted" style={{ marginBottom: 0 }}>
                            The speaker button at the top mutes everything at once.
                        </p>
                    </motion.div>
                    {user && (
                        <motion.div className="panel" variants={panelIn}>
                            <h3>Account</h3>
                            <div className="setting-row">
                                <div className="row">
                                    <motion.span whileHover={{ rotate: [0, -10, 10, 0] }} transition={{ duration: 0.5 }}>
                                        <Avatar name={user.displayName} url={user.avatar} large />
                                    </motion.span>
                                    <div>
                                        <b>Profile picture</b>
                                        <div className="muted">It shows next to your name on listings and offers. The picture picker opens on the classic page for now.</div>
                                    </div>
                                </div>
                                <a className="btn" href="/#/settings">
                                    {user.avatar ? "Change" : "Choose"}
                                </a>
                            </div>
                            <div className="setting-row">
                                <div>
                                    Signed in as <b>{user.displayName}</b>
                                </div>
                                <button className="btn danger" onClick={signOut}>
                                    Sign Out
                                </button>
                            </div>
                        </motion.div>
                    )}
                    <motion.div className="panel" variants={panelIn}>
                        <h3>Classic look</h3>
                        <div className="setting-row">
                            <div>
                                <b>Go back to the classic pages</b>
                                <div className="muted">The same shop, without the new animations.</div>
                            </div>
                            <button className="btn" onClick={() => location.assign(`/${location.hash || "#/"}`)}>
                                Open Classic
                            </button>
                        </div>
                    </motion.div>
                </motion.div>
            </main>
        </>
    );
}
