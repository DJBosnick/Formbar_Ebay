const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Formverr } = require("../lib/formverr");

const POOL = 77;

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: POOL, paymentHours: 24 });
    const fv = new Formverr({ market, formbar });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { db, formbar, market, fv, users };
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
    assert.equal(fv.browse({ category: "writing" }).gigs.length, 0);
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
    const { db, fv, users } = await setup();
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
    db.prepare("UPDATE formverr_orders SET pay_by = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), c.id);
    assert.equal(fv.order(users[4], c.id).canReportUnpaid, true);
    assert.equal(fv.reportUnpaid(users[4], c.id).status, "unpaid");
    assert.equal(fv.profile(5).seller.unpaid, 1);
    // They can still pay it.
    assert.equal((await fv.approve(users[5], c.id, { pin: "1234" })).status, "completed");
    const mine = fv.myOrders(users[5]);
    assert.equal(mine.buying.length, 3);
});
