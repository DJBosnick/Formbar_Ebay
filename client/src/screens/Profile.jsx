// Someone's page: their picture and ratings, what they have for sale, and what people said.
import { motion } from "motion/react";
import { api } from "../lib/api.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { Avatar, FeedbackBadge, Spinner } from "../ui/bits.jsx";
import { ListingRow, stagger } from "../ui/listing.jsx";
import { FeedbackList, RatingBreakdown } from "../ui/ratings.jsx";
import { PageHead } from "../shell/Shell.jsx";
import { MascotEmpty } from "../ui/mascot.jsx";
import ErrorScreen from "./ErrorScreen.jsx";

export default function Profile({ id }) {
    const { liveTick } = useApp();
    const { data, error } = useLoad(() => Promise.all([api("GET", `/users/${id}`), api("GET", `/listings?sellerId=${id}&pageSize=50&sort=newest`)]), [id, liveTick]);
    if (error) return <ErrorScreen error={error} />;
    if (!data)
        return (
            <>
                <PageHead title="Profile" back />
                <main id="view">
                    <Spinner />
                </main>
            </>
        );
    const [p, { listings }] = data;
    return (
        <>
            <PageHead title={p.displayName} back />
            <main id="view">
                <motion.div className="panel" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
                    <div className="row">
                        <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 14 }}>
                            <Avatar name={p.displayName} url={p.avatar} />
                        </motion.span>
                        <div>
                            <h2 style={{ margin: 0 }}>
                                {p.displayName} <FeedbackBadge fb={p.summary} />
                            </h2>
                            <div className="muted">
                                {p.itemsSold} sold · {p.activeListings} for sale
                            </div>
                        </div>
                    </div>
                    <RatingBreakdown fb={p.summary} />
                </motion.div>
                <div className="section-title">For sale</div>
                {listings.length ? (
                    <motion.div className="listing-list" variants={stagger(0.05, 0.15)} initial="hidden" animate="show">
                        {listings.map((l) => (
                            <ListingRow key={l.id} l={l} />
                        ))}
                    </motion.div>
                ) : (
                    <MascotEmpty>Nothing for sale right now.</MascotEmpty>
                )}
                <div className="section-title">Ratings</div>
                <FeedbackList list={p.feedback} />
            </main>
        </>
    );
}
