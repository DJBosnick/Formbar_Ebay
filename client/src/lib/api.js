// Calls to the Fbay server's /api, the same ones the classic pages use.

const SIGNED_IN_KEY = "fbay.signedIn";
let loginEnabled = false;

/** @param {boolean} on - Whether Formbar sign-in is set up (from /api/config). */
export function setLoginEnabled(on) {
    loginEnabled = Boolean(on);
}

/** Remember (or forget) that this browser has a Fbay sign-in that can be renewed. */
export function rememberSignedIn(on) {
    if (on) localStorage.setItem(SIGNED_IN_KEY, "1");
    else localStorage.removeItem(SIGNED_IN_KEY);
}

/**
 * Formbar sign-ins last 15 minutes. When one runs out, go back through Formbar's sign-in page,
 * at most once a minute so a sign-in that keeps failing can't loop.
 * @returns {boolean} True if the browser is on its way to Formbar.
 */
export function renewSignIn() {
    if (!loginEnabled || !localStorage.getItem(SIGNED_IN_KEY)) return false;
    const last = Number(sessionStorage.getItem("fbay.renewedAt")) || 0;
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem("fbay.renewedAt", String(Date.now()));
    const next = location.hash.startsWith("#/login") ? "#/" : location.hash || "#/";
    location.assign(`/api/auth/formbar/start?next=${encodeURIComponent(next)}`);
    return true;
}

/**
 * Call the Fbay API. Failures throw an Error with .status (0 when Fbay couldn't be reached).
 * @param {string} method
 * @param {string} path
 * @param {Object} [body]
 * @returns {Promise<any>}
 */
export async function api(method, path, body) {
    let res;
    try {
        res = await fetch(`/api${path}`, {
            method,
            headers: body ? { "Content-Type": "application/json" } : {},
            body: body ? JSON.stringify(body) : undefined,
            credentials: "same-origin",
        });
    } catch {
        throw Object.assign(new Error("Fbay couldn't be reached. Check your internet connection."), { status: 0 });
    }
    let data = {};
    try {
        data = await res.json();
    } catch {}
    if (!res.ok) {
        if (res.status === 401 && data.signedOut && renewSignIn()) return new Promise(() => {});
        throw Object.assign(new Error(data.error || `Request failed (${res.status}).`), { status: res.status });
    }
    return data;
}
