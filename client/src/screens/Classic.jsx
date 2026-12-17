// A page that hasn't moved to React yet: it opens the classic version of the same address.
import { motion } from "motion/react";
import { Icon } from "../ui/bits.jsx";
import { PageHead } from "../shell/Shell.jsx";

export default function Classic({ title, hash }) {
    return (
        <>
            <PageHead title={title} />
            <main id="view">
                <motion.div className="panel classic-note" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
                    <span className="ico">
                        <Icon name="shield" size={48} />
                    </span>
                    <h2 style={{ fontWeight: 500 }}>{title} is on the classic pages for now</h2>
                    <p className="muted">It works the same there. It moves over in a later update.</p>
                    <motion.a className="btn primary big" href={`/${hash}`} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                        Open {title}
                    </motion.a>
                </motion.div>
            </main>
        </>
    );
}
