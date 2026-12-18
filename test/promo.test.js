const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");

const afterFormbarTax = (n) => (Math.floor(n * 0.9) > 1 ? Math.floor(n * 0.9) : 1);
const TAX_POOL = 77;
const PROMOS = [{ code: "CHRISTMAS10", percent: 10, label: "Christmas sale: 10% off" }];

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: TAX_POOL, promoCodes: PROMOS });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { market, formbar, users, db };
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;

test("promo codes: known codes in any case, unknown codes are refused, empty means none", async () => {
    const { market } = await setup();
    assert.equal(market.promo("christmas10").percent, 10);
    assert.equal(market.promo(" CHRISTMAS10 ").code, "CHRISTMAS10");
    assert.equal(market.promo(""), null);
    assert.equal(market.promo(undefined), null);
    assert.throws(() => market.promo("FREESTUFF"), /isn't a valid promo code/);
});

test("buy it now with CHRISTMAS10: buyer pays 10% less, tax and seller share come from the discounted price", async () => {
    const { market, formbar, users, db } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 450, pin: "1234" });
    const quote = market.quote(users[4], { mode: "buy", listingId: listing.id, promoCode: "christmas10" });
    assert.deepEqual([quote.subtotal, quote.discount, quote.total, quote.tax], [450, 45, 405, 40]);
    assert.equal(quote.sellers[0].gets, 365);

    await market.buyNow(users[4], listing.id, "1234", "CHRISTMAS10");
    assert.equal(pogs(formbar, 4), 2400 - 405);
    assert.equal(pogs(formbar, 2), 1500 + afterFormbarTax(365));
    assert.equal(market.detail(listing.id).finalPrice, 405);
    assert.deepEqual({ ...db.prepare("SELECT code, discount FROM promo_uses").get() }, { code: "CHRISTMAS10", discount: 45 });
});

test("a bad promo code stops the purchase before anything moves", async () => {
    const { market, formbar, users } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 450, pin: "1234" });
    await assert.rejects(market.buyNow(users[4], listing.id, "1234", "NOPE"), /isn't a valid promo code/);
    assert.equal(pogs(formbar, 4), 2400);
    assert.equal(market.detail(listing.id).status, "active");
});

test("cart checkout with a promo discounts every item and pays each seller their share", async () => {
    const { market, formbar, users } = await setup();
    const a = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 200, pin: "1234" });
    const b = await market.createListing(users[3], { type: "sale", itemId: 2, quantity: 1, price: 100, pin: "1234" });
    market.addToCart(users[4], a.id);
    market.addToCart(users[4], b.id);
    const quote = market.quote(users[4], { mode: "cart", promoCode: "CHRISTMAS10" });
    assert.deepEqual([quote.subtotal, quote.discount, quote.total], [300, 30, 270]);
    assert.equal(quote.sellers.length, 2);

    const result = await market.checkout(users[4], { listingIds: [a.id, b.id], expectedTotal: 300, pin: "1234", promoCode: "CHRISTMAS10" });
    assert.equal(result.paid, 270);
    assert.equal(result.discount, 30);
    assert.equal(pogs(formbar, 4), 2400 - 270);
    assert.equal(pogs(formbar, 2), 1500 + afterFormbarTax(180 - 18));
    assert.equal(pogs(formbar, 3), 900 + afterFormbarTax(90 - 9));
});

test("each person can use a promo code once, and a whole cart counts as one use", async () => {
    const { market, users } = await setup();
    const a = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 200, pin: "1234" });
    const b = await market.createListing(users[3], { type: "sale", itemId: 2, quantity: 1, price: 100, pin: "1234" });
    const c = await market.createListing(users[2], { type: "sale", itemId: 6, quantity: 1, price: 100, pin: "1234" });
    market.addToCart(users[4], a.id);
    market.addToCart(users[4], b.id);
    const result = await market.checkout(users[4], { listingIds: [a.id, b.id], expectedTotal: 300, pin: "1234", promoCode: "CHRISTMAS10" });
    assert.equal(result.discount, 30, "both cart items got the discount");

    assert.throws(() => market.quote(users[4], { mode: "buy", listingId: c.id, promoCode: "christmas10" }), /already used CHRISTMAS10/);
    await assert.rejects(market.buyNow(users[4], c.id, "1234", "CHRISTMAS10"), /already used CHRISTMAS10/);
    assert.equal(market.detail(c.id).status, "active", "nothing was bought");

    await market.buyNow(users[5], c.id, "1234", "CHRISTMAS10");
    assert.equal(market.detail(c.id).finalPrice, 90, "someone else can still use it");
});

test("two purchases sent at once can't both use a person's one promo use", async () => {
    const { market, users } = await setup();
    const a = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    const b = await market.createListing(users[3], { type: "sale", itemId: 2, quantity: 1, price: 100, pin: "1234" });
    const results = await Promise.allSettled([market.buyNow(users[4], a.id, "1234", "CHRISTMAS10"), market.buyNow(users[4], b.id, "1234", "CHRISTMAS10")]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.match(results.find((r) => r.status === "rejected").reason.message, /already used/);
});

test("checkout quote without a promo matches the plain price", async () => {
    const { market, users } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 450, pin: "1234" });
    const quote = market.quote(users[4], { mode: "buy", listingId: listing.id });
    assert.deepEqual([quote.subtotal, quote.discount, quote.total, quote.tax, quote.promo], [450, 0, 450, 45, null]);
    assert.throws(() => market.quote(users[2], { mode: "buy", listingId: listing.id }), /your own listing/);
});

test("paying for an accepted trade offer: the quote lists the items being traded", async () => {
    const { market, users } = await setup();
    const t = await market.createListing(users[3], { type: "trade", itemId: 5, quantity: 3, tradeWants: "Cards", pin: "1234" });
    await market.makeOffer(users[4], t.id, { pogs: 150, items: [{ itemId: 8, quantity: 1 }], pin: "1234" });
    const offerId = market.db.prepare("SELECT id FROM offers WHERE listing_id = ?").get(t.id).id;
    await market.respondToOffer(users[3], offerId, "accept");
    const quote = market.quote(users[4], { mode: "pay", listingId: t.id });
    assert.equal(quote.total, 150);
    assert.deepEqual(quote.trading.map((i) => [i.itemId, i.quantity, i.name]), [[8, 1, "Holo Trading Card"]]);
});
