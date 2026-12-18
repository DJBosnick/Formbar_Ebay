const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Formhire } = require("../lib/formhire");
const { Admin } = require("../lib/admin");
const { Moderation } = require("../lib/moderation");

const POOL = 77;

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: POOL, paymentHours: 24 });
    const admin = new Admin({ market, formbar, adminIds: [1] });
    const fv = new Formhire({ market, formbar, moderation: new Moderation({ market, admin }) });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { db, formbar, market, admin, fv, users };
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;
const gigInput = { title: "I will draw your avatar", description: "A cute drawing.", category: "art", price: 100, deliveryDays: 2, picture: "design:pencil:yellow" };

test("sellers post services that show up in browse and search", async () => {
    const { fv, users } = await setup();
    const g = await fv.createGig(users[4], gigInput);
    assert.equal(g.price, 100);
    assert.equal(g.seller.id, 4);
    assert.equal(fv.browse({}).gigs.length, 1);
    assert.equal(fv.browse({ q: "avatar" }).gigs.length, 1);
    assert.equal(fv.browse({ q: "essay" }).gigs.length, 0);
    assert.equal(fv.browse({ category: "music" }).gigs.length, 0);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, category: "nope" }), /category/);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, price: 0 }), /price/i);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, picture: "javascript:alert(1)" }), /picture/);
    await assert.rejects(fv.updateGig(users[5], g.id, gigInput), /Only the seller/);
    fv.setGigStatus(users[4], g.id, "paused");
    assert.equal(fv.browse({}).gigs.length, 0);
    assert.throws(() => fv.detail(g.id, 5), /paused/);
    assert.equal(fv.detail(g.id, 4).mine, true);
});

test("an order charges nothing until the buyer approves; then seller and pool are paid", async () => {
    const { formbar, fv, users } = await setup();
    const g = await fv.createGig(users[4], gigInput);
    const buyerStart = pogs(formbar, 5);
    const sellerStart = pogs(formbar, 4);
    await assert.rejects(fv.placeOrder(users[4], g.id, { requirements: "x", pin: "1234" }), /own service/);
    await assert.rejects(fv.placeOrder(users[5], g.id, { requirements: "", pin: "1234" }), /can't be empty/);
    await assert.rejects(fv.placeOrder(users[5], g.id, { requirements: "A cat", pin: "9999" }), /PIN/);
    let o = await fv.placeOrder(users[5], g.id, { requirements: "A cat please", pin: "1234" });
    assert.equal(o.status, "requested");
    assert.equal(pogs(formbar, 5), buyerStart);
    assert.throws(() => fv.respond(users[5], o.id, "accept"), /Only the seller/);
    assert.throws(() => fv.order(users[6], o.id), /isn't your order/);
    o = fv.respond(users[4], o.id, "accept");
    assert.equal(o.status, "active");
    assert.ok(o.dueAt);
    o = await fv.message(users[5], o.id, "Orange cat!");
    await assert.rejects(fv.deliver(users[5], o.id, { text: "hi" }), /Only the seller/);
    await assert.rejects(fv.deliver(users[4], o.id, { text: "Done", link: "javascript:alert(1)" }), /https/);
    o = await fv.deliver(users[4], o.id, { text: "Done!", link: "https://example.com/cat.png" });
    assert.equal(o.status, "delivered");
    o = await fv.askForChanges(users[5], o.id, "Bigger ears");
    assert.equal(o.status, "active");
    o = await fv.deliver(users[4], o.id, { text: "Bigger ears now" });
    await assert.rejects(fv.approve(users[4], o.id, { pin: "1234" }), /Only the buyer/);
    o = await fv.approve(users[5], o.id, { pin: "1234", stars: 5, review: "Great" });
    assert.equal(o.status, "completed");
    assert.equal(pogs(formbar, 5), buyerStart - 100);
    // 90 sent (100 minus Fbay's 10% sales tax), less Formbar's own 10% transfer tax.
    assert.equal(pogs(formbar, 4), sellerStart + 81);
    assert.deepEqual(o.review, { stars: 5, text: "Great" });
    assert.equal(fv.detail(g.id, null).gig.rating.average, 5);
    assert.equal(fv.detail(g.id, null).gig.orders, 1);
    await assert.rejects(fv.approve(users[5], o.id, { pin: "1234" }), /nothing to pay/);
    assert.deepEqual(o.messages.map((m) => m.kind), ["requirements", "system", "message", "delivery", "revision", "delivery", "system"]);
});

test("cancelling, declining and reporting an unpaid buyer", async () => {
    const { db, fv, admin, users } = await setup();
    const g = await fv.createGig(users[4], gigInput);
    let a = await fv.placeOrder(users[5], g.id, { requirements: "one", pin: "1234" });
    assert.equal(fv.respond(users[4], a.id, "decline").status, "declined");
    let b = await fv.placeOrder(users[5], g.id, { requirements: "two", pin: "1234" });
    assert.equal(fv.cancel(users[5], b.id).status, "cancelled");
    await assert.rejects(fv.message(users[5], b.id, "hi"), /closed/);
    let c = await fv.placeOrder(users[5], g.id, { requirements: "three", pin: "1234" });
    fv.respond(users[4], c.id, "accept");
    await fv.deliver(users[4], c.id, { text: "here" });
    assert.throws(() => fv.cancel(users[5], c.id), /hasn't been delivered/);
    assert.throws(() => fv.reportUnpaid(users[4], c.id), /still has time/);
    db.prepare("UPDATE formhire_orders SET pay_by = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), c.id);
    assert.equal(fv.order(users[4], c.id).canReportUnpaid, true);
    assert.equal(fv.reportUnpaid(users[4], c.id).status, "unpaid");
    assert.equal(fv.profile(5).seller.unpaid, 1);
    // Not paying: a 1-star rating on both sites, and banned from Formhire until they pay what they owe.
    const p = fv.profile(5);
    assert.equal(p.seller.rating.average, 1);
    assert.equal(p.reviews[0].auto, true);
    assert.equal(fv.market.feedbackSummary(5).breakdown[1], 1);
    const ban = admin.formhireBanOf(5);
    assert.equal(ban.untilPaid, true, "banned until they pay");
    assert.equal(ban.expiresAt, null, "no end date: it lasts until they pay");
    admin.liftExpiredBans();
    assert.ok(admin.formhireBanOf(5), "time passing doesn't lift it");
    db.prepare("UPDATE formhire_orders SET status = 'delivered' WHERE id = ?").run(c.id);
    fv.reportUnpaid(users[4], c.id);
    assert.equal(fv.market.penalties.count(5), 1, "one rating per order");
    db.prepare("UPDATE formhire_orders SET status = 'unpaid' WHERE id = ?").run(c.id);
    // They can still pay it, and paying lifts the ban.
    assert.equal((await fv.approve(users[5], c.id, { pin: "1234" })).status, "completed");
    assert.equal(admin.formhireBanOf(5), null, "paying what they owe lifts the ban");
    assert.match(db.prepare("SELECT text FROM notifications WHERE user_id = 5 ORDER BY id DESC").get().text, /ban is lifted/);
    const mine = fv.myOrders(users[5]);
    assert.equal(mine.buying.length, 3);
});

test("buyers can pay in pool shares when the seller takes them", async () => {
    const { formbar, fv, users } = await setup();
    const qty = (id, item) => formbar.db.prepare("SELECT quantity FROM mock_inventory WHERE user_id = ? AND item_id = ?").get(id, item)?.quantity ?? 0;
    // Only shares the seller owns can be picked, and only things that are pool shares.
    await assert.rejects(fv.createGig(users[4], { ...gigInput, shareItemId: 10, sharePrice: 5 }), /pool share/);
    await assert.rejects(fv.createGig(users[6], { ...gigInput, shareItemId: 7, sharePrice: 5 }), /pool share/);
    assert.deepEqual((await fv.myShares(users[6])).map((s) => s.id), [10]);
    const g = await fv.createGig(users[6], { ...gigInput, shareItemId: 10, sharePrice: 5 });
    assert.deepEqual(g.shares, { itemId: 10, name: "Robotics Club Share", price: 5 });
    // Someone without the shares can't order with them, but can still pay digipogs.
    await assert.rejects(fv.placeOrder(users[5], g.id, { requirements: "A cat", pin: "1234", payWith: "shares" }), /only have 0/);
    const pogsBefore = [pogs(formbar, 3), pogs(formbar, 6)];
    let o = await fv.placeOrder(users[3], g.id, { requirements: "A robot", pin: "1234", payWith: "shares" });
    assert.equal(o.payWith, "shares");
    assert.equal(o.tax, 0);
    fv.respond(users[6], o.id, "accept");
    await fv.deliver(users[6], o.id, { text: "Done!" });
    o = await fv.approve(users[3], o.id, { pin: "1234" });
    assert.equal(o.status, "completed");
    assert.equal(qty(3, 10), 15);
    assert.equal(qty(6, 10), 20);
    // No digipogs moved.
    assert.deepEqual([pogs(formbar, 3), pogs(formbar, 6)], pogsBefore);
    // Editing without touching the share keeps it; clearing it means digipogs only.
    assert.equal((await fv.updateGig(users[6], g.id, { ...gigInput, shareItemId: 10, sharePrice: 8 })).shares.price, 8);
    assert.equal((await fv.updateGig(users[6], g.id, { ...gigInput, shareItemId: "" })).shares, null);
    await assert.rejects(fv.placeOrder(users[3], g.id, { requirements: "x", pin: "1234", payWith: "shares" }), /only takes digipogs/);
});

test("services take the same pictures as Fbay listings", async () => {
    const { fv, users } = await setup();
    const g = await fv.createGig(users[4], { ...gigInput, photos: ["design:game:green", "design:star:blue"] });
    assert.equal(g.photos.length, 2);
    assert.match(g.image, /^data:|svg|design/);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, photos: ["https://evil.example/x.png"] }), /Fbay photo library/);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, photos: ["design:a:b", "design:b:c", "design:c:d", "design:d:e", "design:e:f"] }), /up to/);
    assert.equal((await fv.updateGig(users[4], g.id, { ...gigInput, photos: [] })).photos.length, 0);
});

test("services can have Basic, Standard and Premium tiers at different prices", async () => {
    const { formbar, fv, users } = await setup();
    const tiers = [
        { details: "One character", price: 50, deliveryDays: 2 },
        { details: "Two characters, colored", price: 90, deliveryDays: 3 },
        { details: "Full scene with background", price: 150, deliveryDays: 5 },
    ];
    const g = await fv.createGig(users[4], { ...gigInput, tiers });
    assert.deepEqual(g.tiers.map((t) => [t.key, t.name, t.price]), [["basic", "Basic", 50], ["standard", "Standard", 90], ["premium", "Premium", 150]]);
    assert.equal(g.price, 50);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, tiers: [tiers[1], tiers[0]] }), /cost more/);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, tiers: [tiers[0], { ...tiers[1], details: "" }] }), /each tier includes/);
    await assert.rejects(fv.createGig(users[4], { ...gigInput, tiers: [...tiers, tiers[2]] }), /up to 3/);
    await assert.rejects(fv.placeOrder(users[5], g.id, { requirements: "x", pin: "1234", tier: "gold" }), /tiers/);
    let o = await fv.placeOrder(users[5], g.id, { requirements: "A dragon", pin: "1234", tier: "premium" });
    assert.deepEqual([o.price, o.deliveryDays, o.tier.name], [150, 5, "Premium"]);
    fv.respond(users[4], o.id, "accept");
    await fv.deliver(users[4], o.id, { text: "Done" });
    const before = pogs(formbar, 5);
    await fv.approve(users[5], o.id, { pin: "1234" });
    assert.ok(before - pogs(formbar, 5) >= 150);
    // Tiers with pool shares need a share price each.
    await assert.rejects(fv.createGig(users[6], { ...gigInput, shareItemId: 10, tiers: [{ ...tiers[0], sharePrice: 2 }, tiers[1]] }), /Standard a price in shares/);
    const s = await fv.createGig(users[6], { ...gigInput, shareItemId: 10, tiers: [{ ...tiers[0], sharePrice: 2 }, { ...tiers[1], sharePrice: 4 }] });
    o = await fv.placeOrder(users[3], s.id, { requirements: "x", pin: "1234", tier: "standard", payWith: "shares" });
    assert.equal(o.shares.quantity, 4);
});

test("one account: Fbay and Formhire share the rating and the profile", async () => {
    const { fv, market, users } = await setup();
    const g = await fv.createGig(users[4], gigInput);
    let o = await fv.placeOrder(users[5], g.id, { requirements: "me", pin: "1234" });
    fv.respond(users[4], o.id, "accept");
    await fv.deliver(users[4], o.id, { text: "done" });
    await fv.approve(users[5], o.id, { pin: "1234", stars: 4, review: "Nice" });
    // The Formhire review counts in the rating everywhere, and shows on the Fbay profile.
    assert.deepEqual(market.feedbackSummary(4).breakdown, { 5: 0, 4: 1, 3: 0, 2: 0, 1: 0 });
    const fbay = market.profile(4);
    assert.equal(fbay.feedback[0].site, "formhire");
    assert.equal(fbay.feedback[0].comment, "Nice");
    assert.equal(fbay.jobsDone, 1);
    assert.equal(fbay.services, 1);
    // The Formhire profile is the same profile.
    const formhire = fv.profile(4);
    assert.deepEqual(formhire.profile.summary, fbay.summary);
    assert.deepEqual(formhire.seller.rating, fbay.summary);
    assert.equal(formhire.gigs.length, 1);
});

test("Formhire bans work like Fbay bans", async () => {
    const { fv, admin, users } = await setup();
    const g = await fv.createGig(users[4], gigInput);
    const waiting = await fv.placeOrder(users[5], g.id, { requirements: "one", pin: "1234" });
    const delivered = await fv.placeOrder(users[5], g.id, { requirements: "two", pin: "1234" });
    fv.respond(users[4], delivered.id, "accept");
    await fv.deliver(users[4], delivered.id, { text: "here" });
    const r = await fv.requests.create(users[4], { title: "Sprites", details: "32x32", category: "sprites", reward: 50, days: 3, pin: "1234" });
    await assert.rejects(admin.banFromFormhire(users[2], 2, "x"), /yourself/);
    const { expiresAt } = await admin.banFromFormhire(users[2], 4, "Scamming", 24);
    assert.ok(expiresAt);
    assert.equal(admin.formhireBanOf(4).reason, "Scamming");
    assert.equal(admin.formhireBanOf(4).by.id, 2);
    assert.equal(admin.banOf(4), null, "they can still use Fbay");
    // Like an Fbay ban: what they had going is undone.
    assert.equal(fv.gigRow(g.id).status, "paused");
    assert.equal(fv.order(users[5], waiting.id).status, "cancelled");
    assert.equal(fv.order(users[5], delivered.id).status, "delivered", "delivered work can still be paid for");
    assert.equal(fv.requests.detail(r.id).request.status, "closed");
    const list = admin.users({}).banned;
    assert.equal(list.find((u) => u.id === 4).formhireBan.reason, "Scamming");
    admin.unbanFromFormhire(users[2], 4);
    assert.equal(admin.formhireBanOf(4), null);
    assert.throws(() => admin.unbanFromFormhire(users[2], 4), /isn't banned/);
    // An Fbay ban keeps them off Formhire too, so it undoes the same things.
    const g2 = await fv.createGig(users[6], gigInput);
    await admin.ban(users[2], 6, "Rude");
    assert.equal(fv.gigRow(g2.id).status, "paused");
});
