const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Admin } = require("../lib/admin");
const { Appeals } = require("../lib/appeals");

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: 77 });
    const admin = new Admin({ market, formbar, adminIds: [90] });
    const appeals = new Appeals({ market, admin });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    const adminActor = { id: 90, displayName: "Admin" };
    return { db, admin, appeals, users, adminActor };
}

test("a banned person can appeal once, and an accepted appeal lifts the ban", async () => {
    const { admin, appeals, users, adminActor, db } = await setup();
    assert.throws(() => appeals.create(users[3], "fbay", "please unban me, it was a mistake"), /aren't banned/);
    await admin.ban(adminActor, 3, "Spamming", 24);
    assert.equal(appeals.mine(3, "fbay").canAppeal, true);
    assert.throws(() => appeals.create(users[3], "fbay", "pls"), /bit more/);
    assert.throws(() => appeals.create(users[3], "fbay", "this ban is sh1t, unban me"), /inappropriate/);
    appeals.create(users[3], "fbay", "I only posted twice, it was a mistake.");
    assert.throws(() => appeals.create(users[3], "fbay", "Another appeal for the same ban"), /once/);
    const mine = appeals.mine(3, "fbay");
    assert.equal(mine.canAppeal, false);
    assert.equal(mine.appeal.status, "open");
    // Each site's panel only sees its own appeals.
    assert.equal(appeals.adminList("formhire").appeals.length, 0);
    const list = appeals.adminList("fbay");
    assert.equal(list.open, 1);
    assert.equal(list.appeals[0].stillBanned, true);
    appeals.decide(adminActor, list.appeals[0].id, true, "Sorry about that!");
    assert.equal(admin.banOf(3), null);
    assert.equal(appeals.adminList("fbay").open, 0);
    assert.throws(() => appeals.decide(adminActor, list.appeals[0].id, false), /already answered/);
    const note = db.prepare("SELECT text FROM notifications WHERE user_id = 3 AND type = 'appeal'").get();
    assert.match(note.text, /accepted.*Sorry about that/);
});

test("a declined appeal keeps the ban, and Formhire bans are appealed separately", async () => {
    const { admin, appeals, users, adminActor } = await setup();
    await admin.banFromFormhire(adminActor, 4, "Didn't deliver", 168);
    appeals.create(users[4], "formhire", "I delivered it on time, check the order.");
    const [a] = appeals.adminList("formhire").appeals;
    appeals.decide(adminActor, a.id, false, "The order was 3 days late.");
    assert.ok(admin.formhireBanOf(4));
    const mine = appeals.mine(4, "formhire");
    assert.equal(mine.appeal.status, "declined");
    assert.equal(mine.appeal.note, "The order was 3 days late.");
    assert.equal(mine.canAppeal, false);
    // A new ban can be appealed again.
    admin.unbanFromFormhire(adminActor, 4);
    await new Promise((r) => setTimeout(r, 5));
    await admin.banFromFormhire(adminActor, 4, "Again", 24);
    assert.equal(appeals.mine(4, "formhire").canAppeal, true);
});
