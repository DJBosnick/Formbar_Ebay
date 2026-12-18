const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Admin } = require("../lib/admin");
const { bus } = require("../lib/events");

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: 77 });
    const admin = new Admin({ market, formbar, adminIds: [6] });
    return { db, admin, actor: { id: 6, displayName: "Admin Six" } };
}

test("a banner goes up for the time the admin picks, and every open page is told", async () => {
    const { db, admin, actor } = await setup();
    const heard = [];
    const listen = (msg) => msg.type === "banner" && heard.push(msg);
    bus.on("market", listen);
    try {
        const before = Date.now();
        const banner = admin.postBanner(actor, "  Auctions close\n early today.  ", 90);
        assert.equal(banner.message, "Auctions close early today.", "one line, trimmed");
        const ms = new Date(banner.endsAt).getTime() - before;
        assert.ok(ms >= 90 * 60_000 - 1000 && ms <= 90 * 60_000 + 1000, "ends 90 minutes from now");
        assert.deepEqual(admin.currentBanner(), banner);
        assert.equal(heard.length, 1);
        assert.equal(heard[0].banner.message, banner.message);
    } finally {
        bus.off("market", listen);
    }
    db.prepare("UPDATE banners SET ends_at = ?").run(new Date(Date.now() - 1000).toISOString());
    assert.equal(admin.currentBanner(), null, "gone when its time is up");
});

test("a new banner replaces the old one, and an admin can take it down early", async () => {
    const { db, admin, actor } = await setup();
    admin.postBanner(actor, "First", 60);
    admin.postBanner(actor, "Second", 60);
    assert.equal(admin.currentBanner().message, "Second");
    const heard = [];
    const listen = (msg) => msg.type === "banner" && heard.push(msg);
    bus.on("market", listen);
    try {
        admin.endBanner(actor);
    } finally {
        bus.off("market", listen);
    }
    assert.equal(admin.currentBanner(), null);
    assert.deepEqual(heard.map((m) => m.banner), [null], "open pages drop it");
    assert.throws(() => admin.endBanner(actor), /no banner/);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM admin_actions WHERE action IN ('banner', 'end_banner')").get().n, 3, "it shows in the admin log");
});

test("banners need text, stay short, and last from a minute to 30 days", async () => {
    const { admin, actor } = await setup();
    assert.throws(() => admin.postBanner(actor, "   ", 10), /text first/);
    assert.throws(() => admin.postBanner(actor, "x".repeat(201), 10), /200 characters/);
    for (const bad of [0, -5, 1.5, "abc", 30 * 24 * 60 + 1]) assert.throws(() => admin.postBanner(actor, "Hi", bad), /whole number/);
    assert.ok(admin.postBanner(actor, "Hi", 30 * 24 * 60));
});
