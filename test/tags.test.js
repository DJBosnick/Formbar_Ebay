const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market, MAX_SELLER_TAGS } = require("../lib/market");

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

test("sellers pick tags from the fixed list, up to the limit, and never admin-only ones", async () => {
    const { market, users } = await setup();
    await assert.rejects(market.createListing(users[2], sale({ tags: ["made_up"] })), /from the list/);
    await assert.rejects(market.createListing(users[2], sale({ tags: ["staff_pick"] })), /Only admins/);
    await assert.rejects(market.createListing(users[2], sale({ tags: ["rare", "limited", "bundle", "gift"].slice(0, MAX_SELLER_TAGS + 1) })), /up to/);
    const l = await market.createListing(users[2], sale({ tags: ["bundle", "rare", "rare"] }));
    assert.deepEqual(l.tags, ["rare", "bundle"], "no repeats, in list order");

    assert.throws(() => market.setTags(users[3], l.id, ["gift"]), /Only the seller/);
    assert.deepEqual(market.setTags(users[2], l.id, ["gift"]).tags, ["gift"]);
    assert.deepEqual(market.setTags(users[2], l.id, []).tags, []);
});

test("admins can put any tag on any listing, and sellers can't take admin tags off", async () => {
    const { market, users } = await setup();
    const l = await market.createListing(users[2], sale({ tags: ["rare"] }));
    const tagged = market.setTags(users[6], l.id, ["rare", "limited", "bundle", "gift", "staff_pick"], { admin: true });
    assert.deepEqual(tagged.tags, ["rare", "limited", "bundle", "gift", "staff_pick"], "no limit for admins");
    assert.deepEqual(market.setTags(users[2], l.id, ["like_new"]).tags, ["like_new", "staff_pick"], "the admin's tag stays");
    assert.throws(() => market.setTags(users[2], l.id, ["staff_pick"]), /Only admins/);
});

test("browse can filter by tag", async () => {
    const { market, users } = await setup();
    const rare = await market.createListing(users[2], sale({ tags: ["rare"] }));
    await market.createListing(users[3], sale({ itemId: 5, tags: ["gift"] }));
    const found = market.browse({ tag: "rare" });
    assert.equal(found.total, 1);
    assert.equal(found.listings[0].id, rare.id);
    assert.equal(market.browse({ tag: "nope" }).total, 2, "an unknown tag is ignored");
});
