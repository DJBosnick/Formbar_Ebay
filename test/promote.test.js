const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market, PROMOTE_POGS_PER_IMPRESSION, PROMOTE_MAX_IMPRESSIONS } = require("../lib/market");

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

test("a seller buys impressions (paid to the pool) and the listing shows first, with a promoted flag, to everyone else", async () => {
    const { market, formbar, users } = await setup();
    const older = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    const newer = await market.createListing(users[3], { type: "sale", itemId: 5, quantity: 1, price: 100, pin: "1234" });
    market.db.prepare("UPDATE listings SET created_at = ? WHERE id = ?").run("2020-01-01T00:00:00.000Z", older.id);
    assert.equal(market.browse({ sort: "newest" }).listings[0].id, newer.id);

    await assert.rejects(market.promote(users[3], older.id, 10, "1234"), /Only the seller/);
    await assert.rejects(market.promote(users[2], older.id, 0, "1234"), /Impressions/);
    await assert.rejects(market.promote(users[2], older.id, PROMOTE_MAX_IMPRESSIONS + 1, "1234"), /Impressions/);
    await assert.rejects(market.promote(users[2], older.id, 10, "9999"), /PIN/);
    assert.equal(market.detail(older.id, 4).promoted, false);

    const start = pogs(formbar, 2);
    const poolStart = poolPogs(formbar);
    const mine = await market.promote(users[2], older.id, 50, "1234");
    assert.equal(mine.promoted, false, "the seller never sees their own listing as promoted");
    assert.deepEqual(mine.promotion, { running: true, impressions: 50, impressionsLeft: 50 });
    assert.equal(pogs(formbar, 2), start - 50 * PROMOTE_POGS_PER_IMPRESSION, "2 digipogs an impression");
    assert.equal(poolPogs(formbar), poolStart + Math.floor(50 * PROMOTE_POGS_PER_IMPRESSION * 0.9), "to the pool, less Formbar's 10%");

    for (const sort of ["newest", "price_high", "popular", "ending"]) {
        const first = market.browse({ sort }, 4).listings[0];
        assert.equal(first.id, older.id, `promoted first when sorting by ${sort}`);
        assert.equal(first.promoted, true);
        assert.equal(first.promotion, null, "others don't see the numbers");
    }
    assert.equal(market.browse({ sort: "newest" }, 2).listings[0].id, newer.id, "not moved up for its own seller");
    assert.equal(market.browse({ search: "zzz-nothing" }).total, 0, "filters still apply");
    assert.equal(market.browse({ sellerId: 3 }).listings[0].id, newer.id);
});

test("each viewer showing counts one impression, not repeats or the seller, and it ends when they run out", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.promote(users[2], l.id, 2, "1234");
    const left = () => market.getRow(l.id).promo_impressions_left;
    market.browse({}, 2, { viewer: "ip|2" });
    assert.equal(left(), 2, "the seller looking doesn't count");
    market.browse({}, 4, { viewer: "ip|4" });
    market.browse({}, 4, { viewer: "ip|4" });
    assert.equal(left(), 1, "a repeat within a few minutes doesn't count");
    market.browse({}, undefined, { viewer: "ip2|" });
    assert.equal(left(), 0);
    assert.equal(market.detail(l.id, 4).promoted, false, "used up");
    assert.match(market.notifications(users[2]).notifications[0].text, /used all its impressions/);
    market.browse({}, 5, { viewer: "ip|5" });
    assert.equal(left(), 0, "never below zero");
});

test("ended listings can't be promoted or show as promoted", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.promote(users[2], l.id, 10, "1234");
    await market.buyNow(users[4], l.id, "1234");
    assert.equal(market.detail(l.id, 4).promoted, false, "sold listings aren't promoted");
    await assert.rejects(market.promote(users[2], l.id, 10, "1234"), /ended|active/i);
});

test("each promotion is recorded for the seller's Ads tab", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    assert.deepEqual(market.myPromotions(2), []);
    await market.promote(users[2], l.id, 10, "1234");
    await market.promote(users[2], l.id, 20, "1234");
    market.browse({}, 4, { viewer: "ip|4" });
    const [p] = market.myPromotions(2);
    assert.equal(p.listing.id, l.id);
    assert.equal(p.status, "running");
    assert.equal(p.impressions, 30);
    assert.equal(p.impressionsLeft, 29);
    assert.equal(p.times, 2);
    assert.equal(p.spent, 30 * PROMOTE_POGS_PER_IMPRESSION);
    assert.deepEqual(market.myPromotions(3), [], "only your own");
    await market.buyNow(users[4], l.id, "1234");
    assert.equal(market.myPromotions(2)[0].status, "ended_early");
});
