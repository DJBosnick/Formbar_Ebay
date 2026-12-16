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

const sale = (over = {}) => ({ type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234", ...over });

test("a private listing needs at least one valid user ID, and drops repeats and the seller", async () => {
    const { market, users } = await setup();
    await assert.rejects(market.createListing(users[2], sale({ private: true, allowedIds: "" })), /at least one/);
    await assert.rejects(market.createListing(users[2], sale({ private: true, allowedIds: "2" })), /at least one/, "only the seller");
    await assert.rejects(market.createListing(users[2], sale({ private: true, allowedIds: "3, bob" })), /not a user ID/);
    const l = await market.createListing(users[2], sale({ private: true, allowedIds: "3, 3 2,4" }));
    assert.equal(l.private, true);
    assert.deepEqual(l.allowedViewers.map((v) => v.id), [3, 4]);
    assert.equal(l.allowedViewers[0].displayName, "Ben Carter");
    const pub = await market.createListing(users[2], sale({ itemId: 6, allowedIds: "3" }));
    assert.equal(pub.private, false, "the IDs are ignored unless it's marked private");
});

test("only the seller and chosen users can find, open or buy a private listing", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], sale({ private: true, allowedIds: [3] }));
    await market.createListing(users[2], sale({ itemId: 6 }));

    assert.equal(market.browse({}, 3).total, 2, "an allowed user sees it");
    assert.equal(market.browse({}, 2).total, 2, "the seller sees it");
    assert.equal(market.browse({}, 4).total, 1, "someone else doesn't");
    assert.equal(market.browse({}).total, 1, "signed-out shoppers don't");
    assert.equal(market.browse({ sellerId: 2 }, 5).total, 1, "not on the seller's profile either");
    assert.equal(market.profile(2).activeListings, 1);

    assert.equal(market.detail(l.id, 3).private, true);
    assert.equal(market.detail(l.id, 3).allowedViewers, null, "only the seller sees the list");
    assert.throws(() => market.detail(l.id, 4), /not found/);
    assert.throws(() => market.detail(l.id, undefined), /not found/);
    assert.equal(market.detail(l.id, 6, { admin: true }).id, l.id, "admins can open it");

    assert.throws(() => market.addToCart(users[4], l.id), /not found/);
    assert.throws(() => market.setWatch(users[4], l.id, true), /not found/);
    await assert.rejects(market.buyNow(users[4], l.id, "1234"), /not found/);
    await assert.rejects(market.makeOffer(users[4], l.id, { pogs: 50, pin: "1234" }), /not found/);

    const bought = await market.buyNow(users[3], l.id, "1234");
    assert.equal(bought.status, "sold");
});

test("private auctions only take bids from chosen users, and can't be promoted", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], { type: "auction", itemId: 4, quantity: 1, startPrice: 10, minIncrement: 1, durationMinutes: 60, pin: "1234", private: true, allowedIds: "3" });
    await assert.rejects(market.placeBid(users[4], l.id, 20, "1234"), /not found/);
    await market.placeBid(users[3], l.id, 20, "1234");
    await assert.rejects(market.promote(users[2], l.id, 10, "1234"), /can't be promoted/);
});
