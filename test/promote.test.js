const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market, PROMOTE_POGS_PER_DAY, PROMOTE_MAX_DAYS } = require("../lib/market");

const POOL = 77;

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: POOL });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { market, formbar, users };
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;
const poolPogs = (formbar) => formbar.db.prepare("SELECT digipogs FROM mock_pools WHERE id = ?").get(POOL).digipogs;

test("a seller pays the pool to promote a listing, and it shows first with a promoted flag", async () => {
    const { market, formbar, users } = await setup();
    const older = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    const newer = await market.createListing(users[3], { type: "sale", itemId: 5, quantity: 1, price: 100, pin: "1234" });
    market.db.prepare("UPDATE listings SET created_at = ? WHERE id = ?").run("2020-01-01T00:00:00.000Z", older.id);
    assert.equal(market.browse({ sort: "newest" }).listings[0].id, newer.id);

    await assert.rejects(market.promote(users[3], older.id, 1, "1234"), /Only the seller/);
    await assert.rejects(market.promote(users[2], older.id, 0, "1234"), /Days/);
    await assert.rejects(market.promote(users[2], older.id, PROMOTE_MAX_DAYS + 1, "1234"), /Days/);
    await assert.rejects(market.promote(users[2], older.id, 1, "9999"), /PIN/);
    assert.equal(market.detail(older.id).promoted, false);

    const start = pogs(formbar, 2);
    const poolStart = poolPogs(formbar);
    const promoted = await market.promote(users[2], older.id, 2, "1234");
    assert.equal(promoted.promoted, true);
    assert.ok(Date.parse(promoted.promotedUntil) > Date.now() + 47 * 3600 * 1000);
    assert.equal(pogs(formbar, 2), start - 2 * PROMOTE_POGS_PER_DAY, "seller pays per day");
    assert.equal(poolPogs(formbar), poolStart + Math.floor(2 * PROMOTE_POGS_PER_DAY * 0.9), "to the pool, less Formbar's 10%");

    for (const sort of ["newest", "price_high", "popular", "ending"]) {
        const first = market.browse({ sort }).listings[0];
        assert.equal(first.id, older.id, `promoted first when sorting by ${sort}`);
        assert.equal(first.promoted, true);
    }
    assert.equal(market.browse({ search: "zzz-nothing" }).total, 0, "filters still apply");
    assert.equal(market.browse({ sellerId: 3 }).listings[0].id, newer.id);

    // Adding days extends it, but never past the max.
    const extended = await market.promote(users[2], older.id, PROMOTE_MAX_DAYS - 2, "1234");
    assert.ok(Date.parse(extended.promotedUntil) > Date.parse(promoted.promotedUntil));
    await assert.rejects(market.promote(users[2], older.id, 1, "1234"), /most time allowed/);
});

test("promotion runs out, and ended listings can't be promoted or show as promoted", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.promote(users[2], l.id, 1, "1234");
    market.db.prepare("UPDATE listings SET promoted_until = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), l.id);
    assert.equal(market.detail(l.id).promoted, false, "expired");
    await market.promote(users[2], l.id, 1, "1234");
    await market.buyNow(users[4], l.id, "1234");
    assert.equal(market.detail(l.id).promoted, false, "sold listings aren't promoted");
    await assert.rejects(market.promote(users[2], l.id, 1, "1234"), /ended|active/i);
});

test("each promotion is recorded for the seller's Ads tab", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    assert.deepEqual(market.myPromotions(2), []);
    await market.promote(users[2], l.id, 1, "1234");
    await market.promote(users[2], l.id, 2, "1234");
    const [p] = market.myPromotions(2);
    assert.equal(p.listing.id, l.id);
    assert.equal(p.status, "running");
    assert.equal(p.days, 3);
    assert.equal(p.times, 2);
    assert.equal(p.spent, 3 * PROMOTE_POGS_PER_DAY);
    assert.deepEqual(market.myPromotions(3), [], "only your own");
    await market.buyNow(users[4], l.id, "1234");
    assert.equal(market.myPromotions(2)[0].status, "ended_early");
});
