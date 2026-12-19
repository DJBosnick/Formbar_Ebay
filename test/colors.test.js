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
    const shop = new ColorShop({ market, formbar });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { formbar, shop, users, market };
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;

test("purple is free and on by default; the shop is in tiers", async () => {
    const { shop } = await setup();
    const cat = shop.catalog(4);
    assert.deepEqual(cat.tiers, ["free", "custom", "special", "animated", "legendary", "achievement"]);
    assert.equal(cat.wearing.mascot, "purple");
    assert.equal(cat.wearing.accent, "purple");
    assert.equal(cat.wearing.mascotTurn, 0);
    const purple = cat.mascot.find((c) => c.id === "purple");
    assert.equal(purple.price, 0);
    assert.equal(purple.owned, true);
    assert.equal(cat.mascot.find((c) => c.id === "custom").price, 10);
    assert.ok(cat.mascot.filter((c) => c.tier === "animated").every((c) => c.price > 30), "animated colors cost more");
    assert.throws(() => shop.wear(4, "accent", "custom", "fbay", 100), /Buy this color first/);
    assert.throws(() => shop.wear(4, "accent", "plaid"), /isn't in the shop/);
    assert.throws(() => shop.wear(4, "hat", "custom"), /Pick/);
});

test("the color wheel costs 10 once, then any hue can be picked, as often as you like", async () => {
    const { formbar, shop, users } = await setup();
    await assert.rejects(shop.buy(users[4], "mascot", "custom", "12", "fbay", 120), /PIN/);
    await assert.rejects(shop.buy(users[4], "mascot", "custom", "9999", "fbay", 120), /PIN/);
    await assert.rejects(shop.buy(users[4], "mascot", "custom", "1234", "fbay", "blue"), /Pick a color on the wheel/);
    const start = pogs(formbar, 4);
    const after = await shop.buy(users[4], "mascot", "custom", "1234", "fbay", 120);
    assert.equal(pogs(formbar, 4), start - 10);
    assert.equal(after.wearing.mascot, "custom");
    assert.equal(after.wearing.mascotHue, 120);
    assert.equal(after.wearing.mascotTurn, 120 - 270);
    // Picking another hue is free.
    assert.equal(shop.wear(4, "mascot", "custom", "fbay", 400).wearing.mascotHue, 40);
    await shop.buy(users[4], "mascot", "custom", "1234", "fbay", 200);
    assert.equal(pogs(formbar, 4), start - 10);
    assert.equal(shop.wearing(4).mascotHue, 200);
    // Switching away and back keeps the last hue.
    shop.wear(4, "mascot", "purple");
    assert.equal(shop.wear(4, "mascot", "custom").wearing.mascotHue, 200);
    // The accent wheel is its own purchase, and turns the stylesheets to its OKLCH hue.
    assert.equal(shop.owns(4, "accent", "custom"), false);
    await shop.buy(users[4], "accent", "custom", "1234", "fbay", 30);
    assert.equal(shop.wearing(4).accentHue, 30);
    // Someone else doesn't get it.
    assert.equal(shop.catalog(5).mascot.find((c) => c.id === "custom").owned, false);
});

test("color wheel hues can be saved and removed, once you own the wheel", async () => {
    const { shop, users } = await setup();
    assert.throws(() => shop.saveHue(4, "mascot", 100), /Buy the Color Wheel first/);
    await shop.buy(users[4], "mascot", "custom", "1234", "fbay", 100);
    shop.saveHue(4, "mascot", 100);
    shop.saveHue(4, "mascot", 100);
    const cat = shop.saveHue(4, "mascot", 300);
    assert.deepEqual(cat.saved.mascot, [100, 300]);
    assert.deepEqual(cat.saved.accent, []);
    assert.deepEqual(shop.forgetHue(4, "mascot", 100).saved.mascot, [300]);
    for (let h = 0; h < 11; h++) shop.saveHue(4, "mascot", h);
    assert.throws(() => shop.saveHue(4, "mascot", 200), /up to 12/);
    assert.deepEqual(shop.catalog(5).saved.mascot, []);
});

test("achievements that unlock a color point back to it, and those colors can't be bought", async () => {
    const { shop } = await setup();
    const { ACHIEVEMENTS } = require("../lib/achievements");
    const cat = shop.catalog(4);
    for (const [id, a] of Object.entries(ACHIEVEMENTS)) {
        if (!a.reward) continue;
        const c = cat[a.reward.kind].find((x) => x.id === a.reward.color);
        assert.ok(c, `${id} unlocks a missing color`);
        assert.equal(c.tier, "achievement");
        assert.equal(c.unlock.id, id);
    }
    assert.ok(Object.keys(ACHIEVEMENTS).length >= 13);
    assert.ok(Object.values(ACHIEVEMENTS).every((a) => a.reward), "every achievement unlocks a color");
});

test("Diamond is a legendary color for 2000 digipogs", async () => {
    const { shop } = await setup();
    const d = shop.catalog(4).mascot.find((c) => c.id === "diamond");
    assert.equal(d.tier, "legendary");
    assert.equal(d.price, 2000);
    assert.equal(d.owned, false);
});

test("the profile showcase lists owned colors and what's on, per site", async () => {
    const { shop, users } = await setup();
    let s = shop.showcase(4);
    assert.equal(s.owned, 0);
    assert.equal(s.wearing.label, "Purple");
    assert.equal(shop.showcase(4, "formhire").wearing.label, "Formhire Green");
    await shop.buy(users[4], "mascot", "custom", "1234", "fbay", 100);
    s = shop.showcase(4);
    assert.equal(s.wearing.label, "Color Wheel");
    assert.deepEqual(s.mascot.map((c) => c.id), ["custom"]);
    assert.equal(s.mascot[0].turn, 100 - 270);
    assert.ok(s.total > 20);
});

test("the extra special colors cost 30 or 40", async () => {
    const { shop } = await setup();
    const specials = shop.catalog(4).mascot.filter((c) => c.tier === "special");
    assert.ok(specials.length >= 8);
    assert.ok(specials.every((c) => c.price === 30 || c.price === 40));
});

test("anyone who bought one of the old plain colors owns the wheel, and keeps wearing that hue", async () => {
    const { shop, market } = await setup();
    market.db.prepare("INSERT INTO color_owned (user_id, kind, color, price, bought_at) VALUES (4, 'mascot', 'green', 20, 'x')").run();
    market.db.prepare("INSERT INTO color_wearing (user_id, mascot, accent, updated_at) VALUES (4, 'green', 'purple', 'x')").run();
    assert.equal(shop.owns(4, "mascot", "custom"), true);
    assert.equal(shop.owns(4, "accent", "custom"), false);
    const w = shop.wearing(4);
    assert.equal(w.mascot, "custom");
    assert.equal(w.mascotHue, 120);
});

test("animated colors cost more and keep moving", async () => {
    const { formbar, shop, users } = await setup();
    const rainbow = shop.catalog(4).mascot.find((c) => c.id === "rainbow");
    assert.equal(rainbow.tier, "animated");
    const start = pogs(formbar, 4);
    const after = await shop.buy(users[4], "mascot", "galaxy", "1234");
    assert.equal(pogs(formbar, 4), start - 100);
    assert.equal(after.wearing.mascotTurn, "galaxy");
    await shop.buy(users[4], "accent", "ocean", "1234");
    assert.equal(shop.wearing(4).accentHue, "ocean");
    assert.match(recolorCss("a{color:#9b4dea}", "ocean"), /@keyframes fbay-sweep/);
});

test("Fbay and Formhire are two shops: each has its own colors on, but a color is only bought once", async () => {
    const { formbar, shop, users } = await setup();
    // At Formhire the free colors are its own green.
    const fh = shop.catalog(4, "formhire");
    assert.equal(fh.site, "formhire");
    assert.equal(fh.mascot.find((c) => c.id === "purple").label, "Formhire Green");
    assert.equal(accentHue("purple", "formhire"), 145);
    assert.equal(accentHue("purple"), PURPLE_HUE);
    assert.equal(shop.wearing(4, "formhire").accentHue, 145);
    // Bought at Fbay: worn at Fbay only, and owned at Formhire too.
    const start = pogs(formbar, 4);
    await shop.buy(users[4], "accent", "custom", "1234", "fbay", 262);
    assert.equal(shop.wearing(4).accent, "custom");
    assert.equal(shop.wearing(4, "formhire").accent, "purple");
    assert.equal(shop.catalog(4, "formhire").accent.find((c) => c.id === "custom").owned, true);
    // Wearing it at Formhire costs nothing more, each site has its own hue, and Fbay keeps its own.
    await shop.buy(users[4], "accent", "custom", "1234", "formhire", 50);
    assert.equal(pogs(formbar, 4), start - 10);
    assert.equal(shop.wearing(4, "formhire").accentHue, 50);
    assert.equal(shop.wearing(4).accentHue, 262);
    shop.wear(4, "accent", "purple");
    assert.equal(shop.wearing(4).accent, "purple");
    assert.equal(shop.wearing(4, "formhire").accent, "custom");
    // Bought at Formhire: put on there only.
    await shop.buy(users[4], "mascot", "lava", "1234", "formhire");
    assert.equal(shop.wearing(4, "formhire").mascot, "lava");
    assert.equal(shop.wearing(4).mascot, "purple");
    assert.equal(shop.wear(4, "mascot", "lava").wearing.mascot, "lava");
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
    const shop = new ColorShop({ market, formbar, prices: { allColors: [4] } });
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
    await assert.rejects(shop.buy(users[4], "mascot", "ocean", "1234"), /Formbar is down/);
    assert.equal(shop.owns(4, "mascot", "ocean"), false);
});

test("you can't buy a color you can't afford", async () => {
    const { formbar, shop, users } = await setup();
    formbar.db.prepare("UPDATE mock_users SET digipogs = 20 WHERE id = 4").run();
    await assert.rejects(shop.buy(users[4], "accent", "rainbow", "1234"), /costs 100 digipogs, but you only have 20/);
    assert.equal(shop.wearing(4).accent, "purple");
});
test("accent colors turn only Fbay's purples, keeping their lightness", () => {
    const css = "a{color:#9b4dea;background:rgba(155, 77, 234, 0.4);border-color:#3d3650}.link{color:rgb(0, 0, 255)}.ok{color:#43b02a}";
    assert.equal(recolorCss(css, PURPLE_HUE), css, "purple changes nothing");
    const green = recolorCss(css, 145);
    assert.doesNotMatch(green, /#9b4dea|155, 77, 234|#3d3650/);
    assert.match(green, /rgb\(0, 0, 255\)/, "the runner's blue words stay blue");
    assert.match(green, /#43b02a/, "other colors stay");
    assert.match(green, /, 0\.4\)/, "see-through colors stay see-through");
});

test("the rainbow accent keeps cycling every purple", async () => {
    const { shop } = await setup();
    assert.equal(shop.catalog(4).accent.find((c) => c.id === "rainbow").price, 100);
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
        { ...list.find((a) => a.id === "well_rated"), progress: 0, goal: 15, earned: false }
    );
    const notes = market.db.prepare("SELECT text FROM notifications WHERE user_id = 4 AND type = 'achievement'").all();
    assert.equal(notes.length, 1, "told once");
});