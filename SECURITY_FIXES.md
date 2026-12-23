# Security audit and fixes

Scope: every tracked source file (`server.js`, `config.js`, `lib/*.js`, `public/js/*.js`,
`client/src/**`, tests, configs) and the dependency tree.

Checks run:

| Check | Result |
| --- | --- |
| `npm audit` | 0 known vulnerabilities |
| `npm test` before changes | 141 pass, 0 fail |
| `npm test` after changes | 143 pass, 0 fail (2 regression tests added in `test/security.test.js`) |
| Linter | None is configured in this repository |
| Manual smoke test of the running server | New headers present; malformed `%` URL returns 400; anonymous oversized import returns 413 |

Line numbers refer to the files on this branch (after the fixes).

## Summary

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| 1 | High | Any admin could make themselves an owner-level admin (and add arbitrary rows) through data import | Fixed |
| 2 | High | Text filter could freeze the server for many seconds (ReDoS / CPU denial of service) | Fixed |
| 3 | Medium | Text filter crashed (HTTP 500) on a long starred word | Fixed |
| 4 | Medium | Anyone, signed in or not, could make the server parse 20 MB / 5 MB JSON bodies | Fixed |
| 5 | Medium | No clickjacking / MIME-sniffing / referrer headers | Fixed (CSP left for manual review) |
| 6 | Low | Malformed `%` escape in a stylesheet URL caused an HTTP 500 | Fixed |
| 7 | Low | Ad slot check accepted inherited object keys (`constructor`, `toString`, ...) | Fixed |
| 8 | Low | Formhire request category filter accepted inherited object keys | Fixed |
| 9 | Low | `null` item in an offer caused an HTTP 500 | Fixed |
| 10 | Medium | Formbar access/refresh tokens stored in plain text in SQLite and its backups | Not fixed: manual review |
| 11 | Low | No Content-Security-Policy | Not fixed: manual review |
| 12 | Low | OAuth "token" mode puts the access token in the callback URL | Not fixed: manual review |
| 13 | Low | Rate limits depend on the `trust proxy` setting and live in memory | Not fixed: manual review |
| 14 | Low | Ban is applied without a fresh permission check when Formbar is unreachable | Not fixed: manual review |
| 15 | Low | No cap on open event-stream connections | Not fixed: manual review |
| 16 | Low | Session ID not regenerated when a banned user starts an appeal | Not fixed: manual review |
| 17 | Low | Formhire open-order cap can be exceeded by simultaneous requests | Not fixed: manual review |
| 18 | Low | Private listing IDs and titles are visible in a few places | Not fixed: manual review |

Areas reviewed with no confirmed vulnerability: SQL (all queries are parameterized; table and
column names in `lib/persist.js` / `lib/snapshot.js` are checked against the real schema before
use), XSS in the classic client (`public/js`: every interpolation of user data into `innerHTML`
goes through `esc()` / `safeHref()` or an escaping helper) and in the React client (no
`dangerouslySetInnerHTML`), CSRF (`Sec-Fetch-Site` check plus `SameSite=Lax` HttpOnly cookie),
open redirect (`safeNext`), OAuth state handling (timing-safe compare, session regenerated on
sign-in), uploads (magic-byte checks, random names, `nosniff`), SSRF (GIF, stock photo and ad URLs
are host allow-listed), path traversal, hard-coded secrets (none in tracked files; `.env`, `data/`
and `*.db` are git-ignored), and race conditions on buy / pay / bid / offer (per-key locks).

## Fixed

### 1. Privilege escalation through data import — High

- **Files:** `lib/admin.js:447-450` (`importData`), reached from `lib/routes.js:676`
  (`POST /api/admin/import`) and `lib/snapshot.js` (`importData`).
- **Risk:** Only owners (the IDs in `config.js`) are meant to add or remove admins. The import
  route only required *any* admin, and an import file can insert rows into any data table,
  including `admins`, `payouts`, `bans` and `listings`. An admin added from the panel could
  therefore make other accounts admins, bypassing the owner-only rule, and could forge payout rows
  that the payout worker would then pay out from the escrow account.
- **Fix:** `Admin.importData` now refuses anyone who is not an owner (HTTP 403). Owners keep the
  feature exactly as before. Regression test added.

### 2. Text filter denial of service — High

- **Files:** `lib/moderation.js:131-135`, `186-187` (`checkText`), `299-301` (`screen`).
- **Risk:** The filter runs on every non-GET API request from a signed-in user. Three of its
  patterns (starred words and two e-mail patterns) took time proportional to the *square* of the
  text length: 60,000 repeated letters took about 5.7 seconds per check, and a request is checked
  up to three times. Because Node runs on one thread, one user sending a few such requests could
  freeze the site for everyone.
- **Fix:** The three patterns now only start matching at the beginning of a run of characters
  (`(?<!...)` look-behind), which makes them linear and matches exactly the same text as before.
  `screen` also turns away any request with more than 20,000 characters of text in total (the
  longest field Fbay stores is 2,000). Measured after the fix: the same 60,000-character input
  takes 18 ms. Regression test added.

### 3. Text filter crash on a long starred word — Medium

- **File:** `lib/moderation.js:133-135`.
- **Risk:** A long run such as `*a*a*a...` was turned into a pattern too large to build, which
  threw and returned HTTP 500 (the text was rejected, but by accident, with an error logged each
  time).
- **Fix:** Starred pieces longer than 40 characters are skipped; they cannot match any listed word
  because each run of stars stands for at least one letter.

### 4. Large request bodies parsed before the permission check — Medium

- **File:** `server.js:141-147` (was line 119).
- **Risk:** The 20 MB limit for `/api/admin/import` and the 5 MB limit for `/api/ads/picture` were
  applied by URL alone, before the session was loaded. Anyone on the network could repeatedly send
  20 MB of JSON and have the server read and parse all of it before being refused.
- **Fix:** The body parser now runs after the session middleware. The 20 MB limit applies only to
  owners, the 5 MB limit only to signed-in users; everyone else gets the normal 64 KB limit.

### 5. Missing browser security headers — Medium

- **File:** `server.js:110-115`.
- **Risk:** Pages could be shown inside another site's frame (clickjacking of buy / pay buttons),
  and responses other than uploads carried no `nosniff`.
- **Fix:** Every response now sends `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN` and `Referrer-Policy: strict-origin-when-cross-origin`.
  See item 11 for Content-Security-Policy.

### 6. Malformed URL caused a 500 — Low

- **File:** `server.js:183-189` (was line 171).
- **Risk:** For a visitor wearing a non-default accent colour, a stylesheet URL with a broken `%`
  escape made `decodeURIComponent` throw, returning HTTP 500 and logging an error.
- **Fix:** The decode is wrapped in `try/catch` and falls through to the static handler (400).

### 7. Ad slot check accepted inherited keys — Low

- **File:** `lib/ads.js:131`, `296`.
- **Risk:** `AD_SLOTS[slot]` is truthy for names like `constructor`, so a user could pay for an ad
  in a slot that does not exist (it would never be shown), and such names passed the filter when
  serving ads.
- **Fix:** Both checks use `Object.hasOwn(AD_SLOTS, slot)`.

### 8. Formhire category filter accepted inherited keys — Low

- **File:** `lib/formhire-requests.js:222`.
- **Risk:** Harmless today (the value is only used as a bound SQL parameter), but the same pattern
  as item 7.
- **Fix:** Uses `Object.hasOwn`.

### 9. `null` offer item caused a 500 — Low

- **File:** `lib/market.js:1754-1755` (`makeOffer`).
- **Risk:** `items: [null]` in an offer threw a `TypeError` and returned HTTP 500 instead of a
  validation message.
- **Fix:** Optional chaining, so the normal "Item must be a whole number" error is returned.

## Not fixed: flagged for manual review

These need a design decision or a deployment change, so they were left alone rather than risk
breaking sign-in, payments or existing data.

### 10. Formbar tokens stored in plain text — Medium

- **File:** `lib/persist.js:164-174` (`auth_tokens` table); backups made in `server.js:61-70`.
- **Risk:** Anyone who can read the SQLite file or one of its backups gets working Formbar
  access/refresh tokens for every signed-in user. The data-export feature already leaves this
  table out.
- **Why not fixed:** Encrypting them needs a new secret key in the deployment (and a plan for
  existing rows and key loss). Recommended: encrypt the `data` column with a key from the
  environment, keep the database and backup directory readable only by the service account, and
  consider leaving `auth_tokens` out of backups.

### 11. No Content-Security-Policy — Low

- **File:** `server.js`.
- **Why not fixed:** The pages use inline styles, `data:` images and several outside image hosts
  (stock photos, GIFs, Formbar avatars). A policy strict enough to matter needs testing against
  every page in a real browser; a wrong one would break the site. No XSS was found, so this is
  defence in depth.

### 12. OAuth "token" mode passes the token in the URL — Low

- **File:** `lib/routes.js` (sign-in callback), `lib/formbar.js`.
- **Risk:** The access token can end up in proxy logs and browser history. This follows how
  Formbar's API works; the "code" mode does not have the problem. The new `Referrer-Policy`
  header keeps the URL from being sent to other sites.

### 13. Rate limits depend on proxy settings and are in memory — Low

- **File:** `server.js:116-120`, limiters in `lib/routes.js`.
- **Risk:** With the default `FBAY_TRUST_PROXY=1` but no proxy in front, a client can fake
  `X-Forwarded-For` and get around the sign-in and secret-code limits. Limits also reset on
  restart. The code already documents this; make sure the setting matches the deployment.

### 14. Ban without a fresh permission check when Formbar is down — Low

- **File:** `lib/admin.js` (`ban`, `banFromFormhire`).
- **Risk:** If Formbar cannot be reached, the "teachers can't be banned" check uses the last known
  permission level. Only admins can reach this.

### 15. No cap on event-stream connections — Low

- **File:** `lib/routes.js:1119` (`GET /api/stream`).
- **Risk:** A client can hold many connections open. Best handled with a per-address connection
  limit at the reverse proxy.

### 16. Session not regenerated for appeals — Low

- **File:** `lib/routes.js:388`.
- **Risk:** A banned user's limited "appeal" identity is stored on the existing anonymous session
  instead of a fresh one. Session fixation would need the attacker to plant a cookie first, and
  would only give access to that user's appeal form.

### 17. Formhire open-order cap is not atomic — Low

- **File:** `lib/formhire.js:742-743` (`placeOrder`).
- **Risk:** The count of open orders is read before a network call to Formbar, so simultaneous
  requests can go a little over the limit of 10. No money moves at that point.

### 18. Private listing details visible in a few places — Low

- **File:** `lib/market.js` (events sent on the stream, review lists on profiles).
- **Risk:** The numeric ID of a private listing is included in live update events, and its title
  appears next to a review on the seller's profile. The listing itself stays hidden. Whether this
  matters is a product decision.
