// Your cart: Buy It Now items to buy together with one PIN.
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { cover, fmt, pogs } from "../lib/format.js";
import { go } from "../lib/router.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { Art, FeedbackBadge, ListingTitle, Spinner } from "../ui/bits.jsx";
import { errorDialog } from "../ui/dialogs.jsx";
import { stagger } from "../ui/listing.jsx";
import { PageHead } from "../shell/Shell.jsx";
import ErrorScreen from "./ErrorScreen.jsx";

export default function Cart() {
    const { digipogs, config, setMe } = useApp();
    const { data: cart, error, reload } = useLoad(() => api("GET", "/cart"), []);
    if (error) return <ErrorScreen error={error} />;
    if (!cart)
        return (
            <>
                <PageHead title="Your Cart" back />
                <main id="view">
                    <Spinner />
                </main>
            </>
        );
    const ready = cart.items.filter((i) => i.available);
    const sellers = new Set(ready.map((i) => i.seller.id)).size;
    const after = digipogs - cart.total;
    return (
        <>
            <PageHead title="Your Cart" back />
            <main id="view">
                {!cart.items.length ? (
                    <motion.div className="empty" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                        <motion.img className="mascot small" src="/img/mascot" alt="" animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 2 }} />
                        <br />
                        Your cart is empty.
                        <br />
                        Add Buy It Now items to your cart and buy them all at once.
                        <br />
                        <a className="btn" style={{ marginTop: 14 }} href="#/shop?type=sale">
                            Shop Buy It Now
                        </a>
                    </motion.div>
                ) : (
                    <div className="cart-layout">
                        <motion.div className="cart-list" variants={stagger(0.07)} initial="hidden" animate="show">
                            <AnimatePresence>
                                {cart.items.map((l) => (
                                    <motion.div
                                        key={l.id}
                                        layout
                                        className={`card cart-row${l.available ? "" : " unavailable"}`}
                                        variants={{ hidden: { opacity: 0, x: 40 }, show: { opacity: 1, x: 0 } }}
                                        exit={{ opacity: 0, x: -80, height: 0, marginBottom: 0, transition: { duration: 0.3 } }}
                                    >
                                        <a href={`#/listing/${l.id}`}>
                                            <Art item={cover(l)} qty={l.quantity} />
                                        </a>
                                        <div>
                                            <a className="title" href={`#/listing/${l.id}`}>
                                                <ListingTitle l={l} />
                                            </a>
                                            <div className="muted">
                                                {l.seller.displayName} <FeedbackBadge fb={l.seller.feedback} />
                                            </div>
                                            {l.available ? l.type === "auction" ? <span className="type-chip auction">Auction Buy It Now</span> : l.discountPercent ? <span className="type-chip sale">{l.discountPercent}% off</span> : null : <div className="why">{l.unavailableReason}</div>}
                                        </div>
                                        <div className="side">
                                            <span className="price">
                                                {l.available ? (
                                                    <>
                                                        <b>{fmt(l.price)}</b> <small className="muted">Digipogs</small>
                                                    </>
                                                ) : (
                                                    <span className="muted">Unavailable</span>
                                                )}
                                            </span>
                                            <button
                                                className="btn small"
                                                data-sfx="removeCart"
                                                onClick={async () => {
                                                    try {
                                                        const updated = await api("DELETE", `/cart/${l.id}`);
                                                        setMe((m) => ({ ...m, cartCount: updated.count }));
                                                        reload();
                                                    } catch (err) {
                                                        errorDialog(err);
                                                    }
                                                }}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </motion.div>
                                ))}
                            </AnimatePresence>
                        </motion.div>
                        <motion.div className="panel cart-summary" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 }}>
                            <h3>Order summary</h3>
                            <table className="simple">
                                <tbody>
                                    <tr>
                                        <td>
                                            {ready.length} item{ready.length === 1 ? "" : "s"} from {sellers} seller{sellers === 1 ? "" : "s"}
                                        </td>
                                        <td>
                                            <b>{fmt(cart.total - cart.tax)}</b>
                                        </td>
                                    </tr>
                                    {cart.tax > 0 && (
                                        <tr>
                                            <td>Fbay sales tax ({config.taxPercent}%)</td>
                                            <td>
                                                <b>{fmt(cart.tax)}</b>
                                            </td>
                                        </tr>
                                    )}
                                    <tr>
                                        <td>Total</td>
                                        <td>
                                            <b>{fmt(cart.total)}</b>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                            <p className="muted">
                                You have {pogs(digipogs)}. After this: {after < 0 ? <b style={{ color: "var(--bad)" }}>not enough!</b> : pogs(after)}.
                            </p>
                            {ready.length ? (
                                <motion.button className="btn primary big" data-sfx="decide" onClick={() => go("#/checkout")} whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.96 }}>
                                    Proceed to checkout ({ready.length})
                                </motion.button>
                            ) : (
                                <p className="muted">Nothing in your cart can be bought right now.</p>
                            )}
                        </motion.div>
                    </div>
                )}
            </main>
        </>
    );
}
