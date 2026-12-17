// Small building blocks: icons, item pictures, avatars, stars, countdowns, the digipog counter.
import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { fmt, hash, timeLeft } from "../lib/format.js";

const ICONS = {
    check: <path d="M4.5 12.5l5 5 10-11" />,
    pog: (
        <>
            <circle cx="12" cy="12" r="8.5" />
            <circle cx="12" cy="12" r="4" />
        </>
    ),
    cart: (
        <>
            <path d="M2.5 4h2.6l2.3 10.5h10.3l2.1-7.5H6.4" />
            <circle cx="9.5" cy="19" r="1.6" />
            <circle cx="16.5" cy="19" r="1.6" />
        </>
    ),
    gavel: (
        <>
            <path d="M13.5 3.5l6.5 6.5-2.8 2.8-6.5-6.5z" />
            <path d="M9.6 7.4l6.5 6.5" />
            <path d="M12.2 10.6L4 18.8" />
            <path d="M3 21.2h8.5" />
        </>
    ),
    swap: (
        <>
            <path d="M4 8h14" />
            <path d="M14 4l4 4-4 4" />
            <path d="M20 16H6" />
            <path d="M10 12l-4 4 4 4" />
        </>
    ),
    search: (
        <>
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M20.5 20.5l-5.3-5.3" />
        </>
    ),
    warning: (
        <>
            <path d="M12 3.5l9.5 17H2.5z" />
            <path d="M12 10v5" />
            <path d="M12 17.6v.4" />
        </>
    ),
    speaker: (
        <>
            <path d="M4 9.2h4l5-4.2v14l-5-4.2H4z" />
            <path d="M16.2 9.2a4 4 0 010 5.6" />
            <path d="M18.8 6.6a7.6 7.6 0 010 10.8" />
        </>
    ),
    mute: (
        <>
            <path d="M4 9.2h4l5-4.2v14l-5-4.2H4z" />
            <path d="M16 9.5l5 5M21 9.5l-5 5" />
        </>
    ),
    star: <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z" />,
    starOutline: <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z" />,
    back: (
        <>
            <path d="M21 6H8.5L3 12l5.5 6H21z" />
            <path d="M11 9.5l5 5M16 9.5l-5 5" />
        </>
    ),
    close: <path d="M6 6l12 12M18 6L6 18" />,
    lock: (
        <>
            <rect x="5" y="10.5" width="14" height="10" rx="2" />
            <path d="M8 10.5V7.5a4 4 0 018 0v3" />
        </>
    ),
    shield: (
        <>
            <path d="M12 3l8 3v6c0 4.6-3.4 8.2-8 9-4.6-.8-8-4.4-8-9V6z" />
            <path d="M8.5 12l2.5 2.5 4.5-5" />
        </>
    ),
    box: (
        <>
            <path d="M3 7.5l9-4 9 4v9l-9 4-9-4z" />
            <path d="M3 7.5l9 4 9-4" />
            <path d="M12 11.5v9" />
        </>
    ),
    user: (
        <>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.2 3.6-6.5 8-6.5s8 2.3 8 6.5" />
        </>
    ),
    tag: (
        <>
            <path d="M3 12.2V3h9.2l8.8 8.8-9.2 9.2z" />
            <circle cx="7.6" cy="7.6" r="1.5" />
        </>
    ),
    bell: <path d="M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5-6.7V3.5a2 2 0 0 0-4 0v.8A7 7 0 0 0 5 11v5l-2 2v1h18v-1z" />,
    gear: (
        <>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </>
    ),
};

/**
 * Simple line icon.
 * @param {{name: keyof ICONS, size?: number, filled?: boolean}} props
 */
export function Icon({ name, size = 24, filled }) {
    const fill = filled || name === "star" || name === "bell";
    return (
        <svg className="svg-icon" width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={name === "bell" ? "none" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICONS[name]}
        </svg>
    );
}

/**
 * Box-art picture for an item: its image, or a coloured tile with its initials.
 * @param {{item: Object, big?: boolean, qty?: number}} props
 */
export function Art({ item, big, qty }) {
    const name = item?.name || "Item";
    const image = item?.image || item?.image_url || "";
    const hue = hash(name) % 360;
    const bg = `linear-gradient(135deg, hsl(${hue} 80% 62%), hsl(${(hue + 40) % 360} 75% 42%))`;
    const words = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
    const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toUpperCase();
    const safeImage = /^(https?:\/\/|\/|data:image\/)/i.test(image) ? image : "";
    return (
        <div className={`art${big ? " big" : ""}`} style={{ "--art-bg": bg }}>
            {safeImage ? <img src={safeImage} alt="" loading="lazy" /> : <span className="glyph">{initials}</span>}
            {qty > 1 && <span className="qty">x{fmt(qty)}</span>}
        </div>
    );
}

const AVATAR_URL = /^(data:image\/svg\+xml,|https:\/\/(api\.openverse\.org|images\.unsplash\.com|plus\.unsplash\.com|media[0-4]?\.giphy\.com|i\.giphy\.com|media1?\.tenor\.com|c\.tenor\.com)\/)/;

/**
 * Round profile picture, or coloured initials.
 * @param {{name: string, url?: string|null, small?: boolean, large?: boolean}} props
 */
export function Avatar({ name, url, small, large }) {
    const size = small ? " sm" : large ? " lg" : "";
    if (url && AVATAR_URL.test(url)) {
        return (
            <span className={`avatar${size}`}>
                <img src={url} alt={name} />
            </span>
        );
    }
    const initials = String(name || "?")
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    return (
        <span className={`avatar${size}`} style={{ background: `hsl(${hash(name) % 360} 70% 55%)` }}>
            {initials}
        </span>
    );
}

/** Five stars filled up to `value`. */
export function StarRating({ value, size = 16 }) {
    const pct = Math.max(0, Math.min(100, (Number(value) / 5) * 100));
    const five = [0, 1, 2, 3, 4].map((i) => <Icon key={i} name="star" size={size} />);
    return (
        <span className="star-rating" role="img" aria-label={`${Number(value).toFixed(1)} out of 5 stars`}>
            <span className="star-empty">{five}</span>
            <span className="star-full" style={{ width: `${pct}%` }}>
                {five}
            </span>
        </span>
    );
}

/** "★★★★☆ 4.2 (12)" next to a seller. */
export function FeedbackBadge({ fb }) {
    if (!fb) return null;
    const unpaid = fb.unpaid ? <span style={{ color: "var(--bad)", fontSize: ".85em" }}> {fb.unpaid} unpaid</span> : null;
    if (!fb.count) {
        return (
            <>
                <span className="rating-badge muted">
                    <StarRating value={0} size={13} /> No ratings yet
                </span>
                {unpaid}
            </>
        );
    }
    return (
        <>
            <span className="rating-badge" title={`${fb.average} out of 5 stars from ${fb.count} ratings`}>
                <StarRating value={fb.average} size={13} /> <b>{fb.average.toFixed(1)}</b> <span className="muted">({fb.count})</span>
            </span>
            {unpaid}
        </>
    );
}

/** Ticks every second; turns red and pulses in the last minute. */
export function Countdown({ ends }) {
    const [, tick] = useState(0);
    useEffect(() => {
        const t = setInterval(() => tick((n) => n + 1), 1000);
        return () => clearInterval(t);
    }, []);
    const soon = new Date(ends).getTime() - Date.now() < 60_000;
    return <span className={`countdown${soon ? " soon pulse" : ""}`}>{timeLeft(ends)}</span>;
}

/** A number that rolls to its new value, like the Wii Points counter. */
export function RollingNumber({ value }) {
    const mv = useMotionValue(value);
    const text = useTransform(mv, (v) => fmt(Math.round(v)));
    const first = useRef(true);
    useEffect(() => {
        if (first.current) {
            first.current = false;
            mv.set(value);
            return;
        }
        const controls = animate(mv, value, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1] });
        return () => controls.stop();
    }, [value, mv]);
    return <motion.span>{text}</motion.span>;
}

/** Your digipogs, as in the Wii Shop's "3000 Wii Points". */
export function Points({ value }) {
    return (
        <div className="points" title="Your Formbar digipogs">
            <motion.div className="amount" key="amount" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
                <RollingNumber value={value} />
            </motion.div>
            <div className="label">Digipogs</div>
        </div>
    );
}

/** The Wii's ring of eight dots. */
export function Spinner() {
    return (
        <div className="wii-spinner" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
                <i key={i} style={{ transform: `rotate(${i * 45}deg)`, animationDelay: `${(i - 8) * 0.12}s` }} />
            ))}
        </div>
    );
}

/** A listing's title with the real item's name in gray, unless the title already says it. */
export function ListingTitle({ l }) {
    const name = String(l.item?.name || "").trim();
    if (!name || String(l.title).toLowerCase().includes(name.toLowerCase())) return <>{l.title}</>;
    return (
        <>
            {l.title} <span className="item-name">({name})</span>
        </>
    );
}
