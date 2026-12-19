const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { ColorShop, accentHue } = require("../lib/colors");
const { recolorCss, PURPLE_HUE } = require("../lib/accent");

const POOL = 77;

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: POOL });
    const shop = new ColorShop({ market, formbar, prices: { mascot: 50, accent: 100 } });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { formbar, shop, users, market };
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;

test("purple is free and on by default; other colors are for sale", async () => {
    const { shop } = await setup();
    const cat = shop.catalog(4);
    assert.deepEqual(cat.wearing, { mascot: "purple", accent: "purple", mascotTurn: 0 });
    const purple = cat.mascot.find((c) => c.id === "purple");
    assert.equal(purple.price, 0);
    assert.equal(purple.owned, true);
    const blue = cat.accent.find((c) => c.id === "blue");
    assert.equal(blue.price, 100);
    assert.equal(blue.owned, false);
    assert.throws(() => shop.wear(4, "accent", "blue"), /Buy this color first/);
    assert.throws(() => shop.wear(4, "accent", "plaid"), /isn't in the shop/);
    assert.throws(() => shop.wear(4, "hat", "blue"), /Pick/);
});

test("buying a color pays the pool with the buyer's PIN, then puts it on; it's kept for good", async () => {
    const { formbar, shop, users } = await setup();
    await assert.rejects(shop.buy(users[4], "mascot", "green", "12"), /PIN/);
    await assert.rejects(shop.buy(users[4], "mascot", "green", "9999"), /PIN/);
    const start = pogs(formbar, 4);
    const after = await shop.buy(users[4], "mascot", "green", "1234");
    assert.equal(pogs(formbar, 4), start - 50);
    assert.equal(after.wearing.mascot, "green");
    assert.equal(after.wearing.mascotTurn, -150);
    assert.equal(after.mascot.find((c) => c.id === "green").owned, true);
    // Buying it again costs nothing; switching back and forth is free.
    await shop.buy(users[4], "mascot", "green", "1234");
    assert.equal(pogs(formbar, 4), start - 50);
    assert.equal(shop.wear(4, "mascot", "purple").wearing.mascot, "purple");
    assert.equal(shop.wear(4, "mascot", "green").wearing.mascot, "green");
    // Someone else doesn't get it.
    assert.equal(shop.catalog(5).mascot.find((c) => c.id === "green").owned, false);
});

test("Rainbow Market costs twice as much and keeps cycling", async () => {
    const { formbar, shop, users } = await setup();
    const rainbow = shop.catalog(4).mascot.find((c) => c.id === "rainbow");
    assert.equal(rainbow.price, 100);
    const start = pogs(formbar, 4);
    const after = await shop.buy(users[4], "mascot", "rainbow", "1234");
    assert.equal(pogs(formbar, 4), start - 100);
    assert.equal(after.wearing.mascotTurn, "rainbow");
});

test("Fbay and Formhire are two shops: each has its own colors on, but a color is only bought once", async () => {
    const { formbar, shop, users } = await setup();
    // At Formhire the free colors are its own green.
    const fh = shop.catalog(4, "formhire");
    assert.equal(fh.site, "formhire");
    assert.equal(fh.mascot.find((c) => c.id === "purple").label, "Formhire Green");
    assert.equal(accentHue("purple", "formhire"), 145);
    assert.equal(accentHue("purple"), PURPLE_HUE);
    // Bought at Fbay: worn at Fbay only, and owned at Formhire too.
    const start = pogs(formbar, 4);
    await shop.buy(users[4], "accent", "blue", "1234");
    assert.equal(shop.wearing(4).accent, "blue");
    assert.equal(shop.wearing(4, "formhire").accent, "purple");
    assert.equal(shop.catalog(4, "formhire").accent.find((c) => c.id === "blue").owned, true);
    // Wearing it at Formhire costs nothing more, and Fbay keeps its own.
    await shop.buy(users[4], "accent", "blue", "1234", "formhire");
    assert.equal(pogs(formbar, 4), start - 100);
    assert.equal(shop.wearing(4, "formhire").accent, "blue");
    assert.equal(accentHue(shop.wearing(4, "formhire").accent, "formhire"), accentHue("blue"));
    shop.wear(4, "accent", "purple");
    assert.equal(shop.wearing(4).accent, "purple");
    assert.equal(shop.wearing(4, "formhire").accent, "blue");
    // Bought at Formhire: put on there only.
    await shop.buy(users[4], "mascot", "red", "1234", "formhire");
    assert.equal(shop.wearing(4, "formhire").mascot, "red");
    assert.equal(shop.wearing(4).mascot, "purple");
    assert.equal(shop.wear(4, "mascot", "red").wearing.mascot, "red");
});
test("Shadow (black) and Ghost (white) cost 30 digipogs each", async () => {
    const { formbar, shop, users } = await setup();
    const cat = shop.catalog(4);
    assert.equal(cat.mascot.find((c) => c.id === "black").price, 30);
    assert.equal(cat.mascot.find((c) => c.id === "white").price, 30);
    const start = pogs(formbar, 4);
    const after = await shop.buy(users[4], "mascot", "white", "1234");
    assert.equal(pogs(formbar, 4), start - 30);
    assert.equal(after.wearing.mascotTurn, "white");
});
test("people on the allColors list own every color, achievement ones too", async () => {
    const { formbar, market } = await setup();
    const shop = new ColorShop({ market, formbar, prices: { mascot: 50, accent: 100, allColors: [4] } });
    const cat = shop.catalog(4);
    assert.ok([...cat.mascot, ...cat.accent].every((c) => c.owned));
    shop.wear(4, "mascot", "holo");
    assert.equal(shop.wearing(4).mascotTurn, "holo");
    assert.equal(shop.catalog(5).mascot.find((c) => c.id === "holo").owned, false);
});

test("a color is only kept when its payment goes through", async () => {
    const { formbar, shop, users } = await setup();
    formbar.transfer = async () => {
        throw new Error("Formbar is down");
    };
    await assert.rejects(shop.buy(users[4], "mascot", "teal", "1234"), /Formbar is down/);
    assert.equal(shop.owns(4, "mascot", "teal"), false);
});
test("you can't buy a color you can't afford", async () => {
    const { formbar, shop, users } = await setup();
    formbar.db.prepare("UPDATE mock_users SET digipogs = 20 WHERE id = 4").run();
    await assert.rejects(shop.buy(users[4], "accent", "teal", "1234"), /costs 100 digipogs, but you only have 20/);
    assert.equal(shop.wearing(4).accent, "purple");
});

test("accent colors turn only Fbay's purples, keeping their lightness", () => {
    const css = "a{color:#9b4dea;background:rgba(155, 77, 234, 0.4);border-color:#3d3650}.link{color:rgb(0, 0, 255)}.ok{color:#43b02a}";
    assert.equal(recolorCss(css, PURPLE_HUE), css, "purple changes nothing");
    const green = recolorCss(css, accentHue("green"));
    assert.doesNotMatch(green, /#9b4dea|155, 77, 234|#3d3650/);
    assert.match(green, /rgb\(0, 0, 255\)/, "the runner's blue words stay blue");
    assert.match(green, /#43b02a/, "other colors stay");
    assert.match(green, /, 0\.4\)/, "see-through colors stay see-through");
});

test("the rainbow accent costs twice as much and keeps cycling every purple", async () => {
    const { shop } = await setup();
    assert.equal(shop.catalog(4).accent.find((c) => c.id === "rainbow").price, 200);
    const css = recolorCss("a{color:#9b4dea;background:rgba(155, 77, 234, 0.4)}.ok{color:#43b02a}", accentHue("rainbow"));
    assert.match(css, /oklch\(from #9b4dea l c calc\(h \+ var\(--fbay-rainbow, 0\)\)\)/);
    assert.match(css, /oklch\(from rgb\(155 77 234 \/ 0\.4\)/);
    assert.match(css, /#43b02a/);
    assert.match(css, /@keyframes fbay-rainbow/);
    assert.match(css, /prefers-reduced-motion/);
    const svg = recolorCss('<svg><path fill="#7a2ee0"/><path fill="#ff3d9a"/></svg>', "rainbow", "svg");
    assert.match(svg, /style="fill: oklch\(from #7a2ee0/);
    assert.match(svg, /fill="#ff3d9a"/);
    assert.match(svg, /<style>[\s\S]*@keyframes/);
});

test("achievements unlock their colors for free, and those colors can't be bought", async () => {
    const { shop, users, market } = await setup();
    let magenta = shop.catalog(4).mascot.find((c) => c.id === "gold24k");
    assert.equal(magenta.owned, false);
    assert.equal(magenta.unlock.label, "First Purchase");
    await assert.rejects(shop.buy(users[4], "mascot", "gold24k", "1234"), /can't be bought/);
    assert.throws(() => shop.wear(4, "mascot", "gold24k"), /First Purchase achievement/);

    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    magenta = shop.catalog(4).mascot.find((c) => c.id === "gold24k");
    assert.equal(magenta.owned, true, "bought something, so it's unlocked");
    shop.wear(4, "mascot", "gold24k");
    assert.equal(shop.wearing(4).mascotTurn, "gold");
    assert.equal(shop.catalog(2).accent.find((c) => c.id === "aurora").owned, true, "the seller made a first sale");

    const list = shop.achievements.list(4);
    assert.equal(list.find((a) => a.id === "first_buy").earned, true);
    assert.deepEqual(
        list.find((a) => a.id === "well_rated"),
        { ...list.find((a) => a.id === "well_rated"), progress: 0, goal: 5, earned: false }
    );
    const notes = market.db.prepare("SELECT text FROM notifications WHERE user_id = 4 AND type = 'achievement'").all();
    assert.equal(notes.length, 1, "told once");
});