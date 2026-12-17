// Sign in with Formbar. Fbay never sees the password: the button goes to Formbar's own page.
import { useEffect } from "react";
import { motion } from "motion/react";
import { go } from "../lib/router.js";
import { useApp } from "../lib/store.jsx";
import { PageHead } from "../shell/Shell.jsx";

const rise = (delay) => ({ initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { delay, type: "spring", stiffness: 260, damping: 22 } });

export default function Login({ params }) {
    const { user, config } = useApp();
    const next = params.get("next") || "#/";
    const message = params.get("error");
    const enabled = Boolean(config?.formbarLoginEnabled);

    useEffect(() => {
        if (user) go(next);
    }, [user, next]);

    return (
        <>
            <PageHead title="Sign In" />
            <main id="view">
                <div className="login">
                    <div className="hero">
                        <motion.img className="logo" src="/img/fbay-logo.svg" alt="fbay" initial={{ scale: 0.6, rotate: -6, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 12 }} />
                        <motion.img className="mascot" src="/img/mascot" alt="" initial={{ y: 30, opacity: 0 }} animate={{ y: [0, -10, 0], opacity: 1 }} transition={{ y: { repeat: Infinity, duration: 2.2, ease: "easeInOut" }, opacity: { delay: 0.2 } }} />
                    </div>
                    <motion.h2 style={{ fontWeight: 500 }} {...rise(0.15)}>
                        Sign in with Formbar
                    </motion.h2>
                    <motion.p className="muted" {...rise(0.22)}>
                        Continue to Formbar's official Release Candidate sign-in page. Fbay never asks for or receives your Formbar password.
                    </motion.p>
                    {message && (
                        <motion.div className="panel login-message" role="alert" initial={{ x: 0 }} animate={{ x: [0, -10, 10, -6, 6, 0] }} transition={{ duration: 0.45, delay: 0.3 }}>
                            {message}
                        </motion.div>
                    )}
                    <div className="stack" style={{ maxWidth: 420, margin: "18px auto 0" }}>
                        <motion.button
                            className="btn primary big"
                            type="button"
                            disabled={!enabled}
                            data-sfx="select"
                            {...rise(0.3)}
                            whileHover={enabled ? { scale: 1.04, y: -2 } : undefined}
                            whileTap={enabled ? { scale: 0.96 } : undefined}
                            onClick={() => window.location.assign(`/api/auth/formbar/start?next=${encodeURIComponent(`next/${next}`)}`)}
                        >
                            Continue to Formbar
                        </motion.button>
                        {!enabled && <p className="muted login-setup-note">Formbar sign-in has not been configured by the Fbay administrator yet.</p>}
                        <motion.p className="muted login-footnote" {...rise(0.4)}>
                            Your Formbar session is exchanged securely on the Fbay server. Your access tokens are never sent to browser JavaScript.
                        </motion.p>
                    </div>
                </div>
            </main>
        </>
    );
}
