// Browse and search: filter tabs, search, and the list of listings sliding in.
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api.js";
import { CATEGORY_LABELS } from "../lib/format.js";
import { go } from "../lib/router.js";
import { useApp, useLoad } from "../lib/store.jsx";
import { Icon, Spinner } from "../ui/bits.jsx";
import { ListingRow, stagger } from "../ui/listing.jsx";
import { AdBanner, PageHead } from "../shell/Shell.jsx";

const TYPES = { "": "All", sale: "Buy It Now", auction: "Auctions", trade: "Trades" };
const SORTS = { popular: "Most popular", newest: "Newest", ending: "Ending soonest", price_low: "Price: low to high", price_high: "Price: high to low" };

export default function Shop({ params }) {
    const { config, liveTick } = useApp();
    const type = params.get("type") || "";
    const search = params.get("search") || "";
    const category = params.get("category") || "";
    const tag = config.tags?.[params.get("tag")] ? params.get("tag") : "";
    const sort = params.get("sort") || (type === "auction" ? "ending" : "popular");
    const page = Number(params.get("page") || 1);
    const titles = { "": "Popular Listings", sale: "Buy It Now", auction: "Auctions", trade: "Trades" };
    const title = search ? `Search: ${search}` : tag ? `Tagged: ${config.tags[tag].label}` : titles[type] || "Shop";
    const q = new URLSearchParams({ type, search, category, tag, sort, page, pageSize: 10 });
    const { data } = useLoad(() => api("GET", `/listings?${q}`), [q.toString(), liveTick]);
    const [text, setText] = useState(search);

    const change = (changes) => {
        const next = new URLSearchParams({ type, search, category, tag, sort, page: 1, ...changes });
        for (const [k, v] of [...next]) if (!v) next.delete(k);
        go(`#/shop?${next}`);
    };

    return (
        <>
            <PageHead title={title} />
            <AdBanner page="shop" />
            <main id="view">
                <div className="filters">
                    <div className="tabs">
                        {Object.entries(TYPES).map(([k, v]) => (
                            <button key={k} className={`tab${k === type ? " active" : ""}`} onClick={() => change({ type: k, sort: k === "auction" ? "ending" : sort === "ending" ? "popular" : sort })}>
                                {k === type && <motion.span className="tab-pill" layoutId="shop-tab" transition={{ type: "spring", stiffness: 450, damping: 32 }} />}
                                <span className="tab-text">{v}</span>
                            </button>
                        ))}
                    </div>
                    <form
                        className="search-box"
                        role="search"
                        onSubmit={(e) => {
                            e.preventDefault();
                            change({ search: text.trim() });
                        }}
                    >
                        <input className="field search" type="search" placeholder="Search Fbay..." value={text} onChange={(e) => setText(e.target.value)} aria-label="Search Fbay" />
                        <motion.button className="btn search-btn" type="submit" data-sfx="select" whileTap={{ scale: 0.94 }}>
                            <Icon name="search" size={22} />
                            <span>Search</span>
                        </motion.button>
                    </form>
                    <select className="field" value={category} onChange={(e) => change({ category: e.target.value })}>
                        <option value="">All categories</option>
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                    <select className="field" value={tag} onChange={(e) => change({ tag: e.target.value })}>
                        <option value="">All tags</option>
                        {Object.entries(config.tags || {}).map(([k, t]) => (
                            <option key={k} value={k}>
                                {t.label}
                            </option>
                        ))}
                    </select>
                    <select className="field" value={sort} onChange={(e) => change({ sort: e.target.value })}>
                        {Object.entries(SORTS).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="list-shell">
                    {!data ? (
                        <Spinner />
                    ) : (
                        <motion.div className="listing-list" key={q.toString()} variants={stagger(0.06)} initial="hidden" animate="show">
                            <AnimatePresence>
                                {data.listings.map((l) => (
                                    <ListingRow key={l.id} l={l} />
                                ))}
                            </AnimatePresence>
                            {!data.listings.length && (
                                <motion.div className="empty" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
                                    <motion.img className="mascot small" src="/img/mascot" alt="" animate={{ rotate: [0, -6, 6, 0] }} transition={{ repeat: Infinity, duration: 2.6 }} />
                                    <br />
                                    {search ? `No listings match “${search}”.` : "Nothing here yet."}
                                    <br />
                                    {search ? (
                                        <button className="btn" style={{ marginTop: 14 }} onClick={() => (setText(""), change({ search: "" }))}>
                                            Clear search
                                        </button>
                                    ) : (
                                        <a className="btn" style={{ marginTop: 14 }} href="#/sell">
                                            Sell something
                                        </a>
                                    )}
                                </motion.div>
                            )}
                        </motion.div>
                    )}
                </div>
                {data?.pages > 1 && (
                    <nav className="pager" aria-label="Pages">
                        <button className="btn" data-sfx="pageShort" disabled={data.page <= 1} onClick={() => change({ page: data.page - 1 })}>
                            <span aria-hidden="true">‹</span> Previous
                        </button>
                        <span className="pager-info">
                            Page {data.page} of {data.pages}
                        </span>
                        <button className="btn" data-sfx="pageShort" disabled={data.page >= data.pages} onClick={() => change({ page: data.page + 1 })}>
                            Next <span aria-hidden="true">›</span>
                        </button>
                    </nav>
                )}
            </main>
        </>
    );
}
