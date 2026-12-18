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
    return { formbar, shop, users };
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
