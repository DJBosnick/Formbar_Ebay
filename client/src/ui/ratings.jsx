// Star ratings: picking stars, the 5-to-1 star bars, and lists of ratings.
import { useState } from "react";
import { motion } from "motion/react";
import { api } from "../lib/api.js";
import { ago } from "../lib/format.js";
import { play } from "../lib/sound.js";
import { Icon, StarRating } from "./bits.jsx";
import { errorDialog } from "./dialogs.jsx";
import { toast } from "./toasts.jsx";

/** Five stars to pick from. Each one spins a little under the pointer and pops when picked. */
export function StarPicker({ onPick }) {
    const [stars, setStars] = useState(0);
    const [hover, setHover] = useState(0);
    return (
        <span className="star-picker" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
                <motion.button
                    key={n}
                    type="button"
                    className={`star-pick${n <= (hover || stars) ? " on" : ""}`}
                    role="radio"
                    aria-checked={stars === n}
                    aria-label={`${n} star${n === 1 ? "" : "s"}`}
                    onMouseEnter={() => setHover(n)}
                    data-sfx="setStar"
                    onClick={() => (setStars(n), onPick(n))}
                    whileHover={{ scale: 1.25, rotate: 12 }}
                    whileTap={{ scale: 0.8 }}
                    animate={n <= stars ? { scale: [1, 1.3, 1] } : { scale: 1 }}
                >
                    <Icon name="star" size={30} />
                </motion.button>
            ))}
        </span>
    );
}

/** The average and a bar for each number of stars; the bars grow in. */
export function RatingBreakdown({ fb }) {
    if (!fb?.count)
        return (
            <div className="rating-summary">
                <div className="muted">No ratings yet.</div>
            </div>
        );
    return (
        <div className="rating-summary">
            <div className="row" style={{ alignItems: "center", gap: 8 }}>
                <StarRating value={fb.average} size={22} /> <b style={{ fontSize: 18 }}>{fb.average.toFixed(1)} out of 5</b>
            </div>
            <div className="muted" style={{ margin: "4px 0 8px" }}>
                {fb.count} rating{fb.count === 1 ? "" : "s"}
            </div>
            {[5, 4, 3, 2, 1].map((n, i) => {
                const pct = Math.round(((fb.breakdown[n] || 0) / fb.count) * 100);
                return (
                    <div className="rating-bar-row" key={n}>
                        <span>{n} star</span>
                        <span className="rating-bar">
                            <motion.span initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ delay: 0.2 + i * 0.07, type: "spring", stiffness: 120, damping: 20 }} />
                        </span>
                        <span className="muted">{pct}%</span>
                    </div>
                );
            })}
        </div>
    );
}

/** A table of ratings, newest first. */
export function FeedbackList({ list }) {
    if (!list.length) return <div className="empty">No ratings yet.</div>;
    return (
        <table className="simple">
            <tbody>
                {list.map((f, i) => (
                    <motion.tr key={f.id ?? i} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                        <td style={{ width: 96 }}>
                            <StarRating value={f.stars} size={16} />
                        </td>
                        <td>
                            {f.comment || <span className="muted">No comment</span>}
                            <div className="muted" style={{ fontSize: 13 }}>
                                {f.listingTitle}
                            </div>
                        </td>
                        <td className="muted">
                            {f.from.displayName}
                            <br />
                            {ago(f.createdAt)}
                        </td>
                    </motion.tr>
                ))}
            </tbody>
        </table>
    );
}

/** Rate the seller of something you bought, right in a list (My Fbay, Awaiting Review). */
export function QuickReview({ l, after }) {
    const [stars, setStars] = useState(0);
    const [comment, setComment] = useState("");
    const [busy, setBusy] = useState(false);
    return (
        <div className="review-form">
            <div>
                <b>Review {l.seller.displayName}</b> <span className="muted">· bought {ago(l.updatedAt)}</span>
            </div>
            <StarPicker onPick={setStars} />
            <input className="field" placeholder="Say something about the deal (optional)" maxLength={200} value={comment} onChange={(e) => setComment(e.target.value)} />
            <div>
                <button
                    className="btn primary small"
                    disabled={!stars || busy}
                    onClick={async () => {
                        setBusy(true);
                        try {
                            await api("POST", `/listings/${l.id}/feedback`, { rating: stars, comment });
                            play("vote");
                            toast("Thanks for your rating!", "", { sound: false });
                            after();
                        } catch (err) {
                            setBusy(false);
                            errorDialog(err);
                        }
                    }}
                >
                    Submit rating
                </button>
            </div>
        </div>
    );
}
