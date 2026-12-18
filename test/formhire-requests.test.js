const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Formhire } = require("../lib/formhire");
const { Admin } = require("../lib/admin");
const { Moderation } = require("../lib/moderation");

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: 77, paymentHours: 24 });
    const admin = new Admin({ market, formbar, adminIds: [1] });
    const fh = new Formhire({ market, formbar, moderation: new Moderation({ market, admin }) });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { db, formbar, market, admin, fh, rq: fh.requests, users };
}
const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;
const input = { title: "Sprites for my game!", details: "4 enemies, 32x32.", category: "sprites", reward: 100, days: 3, pin: "1234" };

test("post a request, get entries, pick a winner who gets the reward", async () => {
    const { formbar, rq, users } = await setup();
    await assert.rejects(rq.create(users[4], { ...input, pin: "9999" }), /PIN/);
    await assert.rejects(rq.create(users[4], { ...input, reward: 1 }), /reward/);
    const before = pogs(formbar, 4);
    const r = await rq.create(users[4], input);
    assert.equal(r.status, "open");
    assert.equal(pogs(formbar, 4), before); // nothing paid yet
    assert.equal(rq.list({}).requests.length, 1);
    await assert.rejects(rq.enter(users[4], r.id, { text: "mine" }), /own request/);
    await rq.enter(users[5], r.id, { text: "Here are 4 slimes", link: "https://example.com/slimes.png" });
    await rq.enter(users[6], r.id, { text: "Robots!" });
    await rq.enter(users[6], r.id, { text: "Robots, version 2" }); // changing an entry, not a second one
    await assert.rejects(rq.enter(users[5], r.id, { text: "x", link: "javascript:alert(1)" }), /https/);
    let d = rq.detail(r.id, 5);
    assert.equal(d.entries.length, 2);
    assert.equal(d.entries.find((e) => e.author.id === 6).hidden, true); // others can't see each other's work
    d = rq.detail(r.id, 4);
    assert.equal(d.entries.find((e) => e.author.id === 6).text, "Robots, version 2");
    assert.throws(() => rq.close(users[4], r.id), /pick a winner/);
    await assert.rejects(rq.pick(users[5], r.id, { entryId: 1, pin: "1234" }), /Only the person/);
    const winnerBefore = pogs(formbar, 5);
    d = await rq.pick(users[4], r.id, { entryId: d.entries[0].id, pin: "1234" });
    assert.equal(d.request.status, "completed");
    assert.equal(d.request.winner.id, 5);
    assert.ok(pogs(formbar, 5) > winnerBefore);
    assert.equal(rq.detail(r.id, 3).entries.every((e) => !e.hidden), true); // all shown once it's done
    await assert.rejects(rq.pick(users[4], r.id, { entryId: d.entries[1].id, pin: "1234" }), /can't be picked/);
    assert.equal(rq.mine(users[5]).entered[0].won, true);
});

test("deadlines: no entries closes it; entries give the poster time to pick, then it's unpaid", async () => {
    const { db, rq, admin, users } = await setup();
    const a = await rq.create(users[4], input);
    const b = await rq.create(users[4], { ...input, title: "Music for my game" });
    await rq.enter(users[5], b.id, { text: "A song" });
    const past = (days) => new Date(Date.now() - days * 86400000).toISOString();
    db.prepare("UPDATE formhire_requests SET ends_at = ?").run(past(0.01));
    rq.sweep();
    assert.equal(rq.detail(a.id).request.status, "closed");
    assert.equal(rq.detail(b.id).request.status, "choosing");
    await assert.rejects(rq.enter(users[6], b.id, { text: "late" }), /isn't taking entries/);
    db.prepare("UPDATE formhire_requests SET ends_at = ? WHERE id = ?").run(past(4), b.id);
    rq.sweep();
    assert.equal(rq.detail(b.id).request.status, "unpaid");
    assert.equal(rq.unpaidCount(4), 1);
    assert.equal(rq.market.penalties.count(4), 1, "not picking a winner in time gives a 1-star rating");
    assert.equal(admin.formhireBanOf(4)?.untilPaid, true, "and banned from Formhire until they pay");
    const d = await rq.pick(users[4], b.id, { entryId: rq.detail(b.id, 4).entries[0].id, pin: "1234" });
    assert.equal(d.request.status, "completed");
    assert.equal(admin.formhireBanOf(4), null, "picking a winner and paying lifts the ban");
});
