const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: 77 });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { market, users };
}

test("different spellings of one listing ID share one lock", () => {
    for (const id of ["5", "05", "5.0", "5e0", " 5 "]) assert.equal(Market.lockKey(`listing:${id}`), "listing:5");
    assert.equal(Market.lockKey("listing:abc"), "listing:abc");
    assert.equal(Market.lockKey("payouts"), "payouts");
});

test("a listing can't be bought twice by spelling its ID two ways at once", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 10, pin: "1234" });
    const results = await Promise.allSettled([market.buyNow(users[3], String(l.id), "1234"), market.buyNow(users[4], `0${l.id}`, "1234")]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, "only one buyer gets it");
});

test("a checkout quote doesn't show a private listing to someone it isn't shared with", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 10, pin: "1234", private: true, allowedIds: "3" });
    assert.throws(() => market.quote(users[4], { mode: "buy", listingId: l.id }), /not found/);
    assert.equal(market.quote(users[3], { mode: "buy", listingId: l.id }).items.length, 1);
});
