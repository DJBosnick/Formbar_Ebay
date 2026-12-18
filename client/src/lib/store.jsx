// Who is signed in, their digipogs and badge counts, the server's settings, and live updates.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, rememberSignedIn } from "./api.js";
import { applyColors } from "../../../public/js/colors.js";

const AppContext = createContext(null);

/** @returns {ReturnType<typeof useAppState>} */
export const useApp = () => useContext(AppContext);

function useAppState() {
    const [config, setConfig] = useState(null);
    const [me, setMe] = useState({ user: null, digipogs: 0, unread: 0, toPay: 0, cartCount: 0 });
    // Goes up whenever the server says a listing changed, so open pages can reload quietly.
    const [liveTick, setLiveTick] = useState(0);
    const listeners = useRef(new Set());

    const refreshMe = useCallback(async () => {
        const data = await api("GET", "/me");
        if (data.user) rememberSignedIn(true);
        applyColors(data.colors || { mascot: "purple", accent: "purple", mascotTurn: 0 });
        setMe({ user: data.user, digipogs: data.digipogs || 0, unread: data.unread || 0, toPay: data.toPay || 0, cartCount: data.cartCount || 0 });
        return data;
    }, []);

    /** Listen to the server's live events (notifications, announcements, ...). */
    const onLive = useCallback((fn) => {
        listeners.current.add(fn);
        return () => listeners.current.delete(fn);
    }, []);

    useEffect(() => {
        if (!config) return;
        const stream = new EventSource("/api/stream");
        stream.onmessage = (e) => {
            const msg = JSON.parse(e.data);
            if (msg.type === "notification") setMe((m) => ({ ...m, unread: m.unread + 1 }));
            else if (msg.type === "balance") refreshMe().catch(() => {});
            else if (msg.type === "listing") setLiveTick((t) => t + 1);
            listeners.current.forEach((fn) => fn(msg));
        };
        return () => stream.close();
    }, [config, me.user?.id, refreshMe]);

    return useMemo(
        () => ({ config, setConfig, ...me, setMe, refreshMe, liveTick, onLive }),
        [config, me, refreshMe, liveTick, onLive]
    );
}

export function AppProvider({ children }) {
    const value = useAppState();
    return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/**
 * Load data for a screen. Keeps showing the last data while it reloads (live updates), so the
 * page never flashes back to a spinner.
 * @template T
 * @param {() => Promise<T>} fn
 * @param {any[]} deps
 * @returns {{data: T|undefined, error: Error|null, loading: boolean, reload: () => void}}
 */
export function useLoad(fn, deps) {
    const [state, setState] = useState({ data: undefined, error: null, loading: true });
    const [n, setN] = useState(0);
    useEffect(() => {
        let alive = true;
        setState((s) => ({ ...s, loading: true }));
        fn().then(
            (data) => alive && setState({ data, error: null, loading: false }),
            (error) => alive && setState({ data: undefined, error, loading: false })
        );
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, n]);
    return { ...state, reload: useCallback(() => setN((x) => x + 1), []) };
}
