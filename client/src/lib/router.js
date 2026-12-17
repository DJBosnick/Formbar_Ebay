// Hash routes, the same addresses as the classic pages (#/shop, #/listing/12, ...).
import { useSyncExternalStore } from "react";

const subscribe = (fn) => {
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
};

/**
 * The current route, split up.
 * @returns {{hash: string, parts: string[], params: URLSearchParams, page: string}}
 */
export function useRoute() {
    const hash = useSyncExternalStore(subscribe, () => location.hash || "#/");
    const [path, query = ""] = hash.slice(1).split("?");
    const parts = path.split("/").filter(Boolean);
    return { hash, parts, params: new URLSearchParams(query), page: parts[0] || "" };
}

/** @param {string} hash - e.g. "#/shop?type=sale" */
export function go(hash) {
    if (location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = hash;
}

/** Back to the previous page, or to `fallback` when there isn't one. */
export function goBack(fallback = "#/") {
    if (history.length > 1) history.back();
    else go(fallback);
}
