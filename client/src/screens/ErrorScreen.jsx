// A page that couldn't be shown, like the Wii Shop Channel's error screen: the error code and
// message in red between two dotted lines, with a button back to the home menu.
import { useEffect } from "react";
import { motion } from "motion/react";
import { errorCode } from "../lib/format.js";
import { play } from "../lib/sound.js";
import { go } from "../lib/router.js";
import { Mascot, mascotSay } from "../ui/mascot.jsx";

const line = {
    hidden: { opacity: 0, x: -14 },
    show: (i) => ({ opacity: 1, x: 0, transition: { delay: 0.25 + i * 0.12 } }),
};

export default function ErrorScreen({ error, onRetry }) {
    const message = error?.message || "Something went wrong.";
    const retry = !(error?.status >= 400 && error?.status < 500);
    useEffect(() => {
        play("error");
        mascotSay("sad", "Oh no, something went wrong...", 3000);
        document.title = "Error - Fbay";
    }, []);
    const lines = retry ? ["An error has occurred that can't be fixed right now.", `${message} Please try again later.`] : [message, "Check the address, or go back to the home menu."];
    return (
        <main id="view">
            <div className="wii-error" role="alert">
                <motion.div className="wii-menu-head" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }}>
                    <h1 className="wii-menu-title">
                        <img className="wii-menu-logo" src="/img/fbay-logo.svg" alt="fbay" />
                        <span>Marketplace</span>
                    </h1>
                    <span style={{ flex: 1 }} />
                    <Mascot mood="sad" size={64} />
                </motion.div>
                <div className="wii-error-body">
                    <motion.p className="error-code" variants={line} custom={0} initial="hidden" animate="show">
                        Error Code: {errorCode(error?.status, message)}
                    </motion.p>
                    {lines.map((t, i) => (
                        <motion.p key={i} variants={line} custom={i + 1} initial="hidden" animate="show">
                            {t}
                        </motion.p>
                    ))}
                    <motion.p className="wii-error-help" variants={line} custom={4} initial="hidden" animate="show">
                        If this keeps happening, tell an Fbay admin the error code above.
                    </motion.p>
                </div>
                <motion.div className="wii-error-foot" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.8, type: "spring" }}>
                    {retry && (
                        <motion.button className="wii-foot-btn" type="button" onClick={onRetry || (() => location.reload())} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                            Try Again
                        </motion.button>
                    )}
                    <motion.button className="wii-wide" data-sfx="close" onClick={() => go("#/")} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                        Fbay Home
                    </motion.button>
                </motion.div>
            </div>
        </main>
    );
}
