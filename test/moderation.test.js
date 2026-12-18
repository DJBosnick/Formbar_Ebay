const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Admin } = require("../lib/admin");
const { Formhire } = require("../lib/formhire");
const { Moderation, checkText } = require("../lib/moderation");

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: 77 });
    const admin = new Admin({ market, formbar, adminIds: [90] });
    const moderation = new Moderation({ market, admin });
    const fv = new Formhire({ market, formbar, moderation });
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { db, admin, moderation, fv, users };
}

test("the filter catches disguised bad words but leaves ordinary words alone", () => {
    const bad = ["what the fuck", "F U C K", "sh1t", "$hit", "fuuuuuck", "f*ck", "b.i.t.c.h", "you are so stupid", "kys", "go die", "nudes", "ѕhit"];
    for (const t of bad) assert.equal(checkText(t).ok, false, t);
    const fine = ["I will draw your avatar in 3 days", "my class assignment", "the cockpit of Scunthorpe", "assess my essay", "raccoon art", "pass the grass", "5 * 3 = 15", "4 pages, 3 drafts, 2 days", "I will help you study", "cumulative grade", "spicy cocktail"];
    for (const t of fine) assert.equal(checkText(t).ok, true, t);
    const phone = checkText("text me 555-123-4567");
    assert.equal(phone.kind, "contact");
    assert.equal(phone.inappropriate, false);
    assert.equal(checkText("bob@gmail.com").kind, "contact");
});

test("an inappropriate message isn't sent and bans the sender for 2 hours", async () => {
    const { admin, moderation, fv, users } = await setup();
    const g = await fv.createGig(users[4], { title: "Art", description: "Drawings", category: "art", price: 10, deliveryDays: 1 });
    const o = await fv.placeOrder(users[5], g.id, { requirements: "A cat", pin: "1234" });
    await assert.rejects(fv.message(users[5], o.id, "my number is 555-123-4567"), /phone number/);
    assert.equal(admin.banOf(5), null);
    await assert.rejects(fv.message(users[5], o.id, "you are a f u c k i n g idiot"), /banned from Fbay for 2 hours/);
    const ban = admin.banOf(5);
    assert.ok(ban);
    const hours = (new Date(ban.expiresAt).getTime() - Date.now()) / 3600000;
    assert.ok(hours > 1.9 && hours <= 2);
    assert.equal(fv.order(users[4], o.id).messages.filter((m) => m.kind === "message").length, 0);
    const list = moderation.adminList();
    assert.equal(list.flags.length, 2);
    assert.equal(list.flags[0].banned, true);
    // Service titles are checked too.
    await assert.rejects(fv.createGig(users[6], { title: "sh1t art", description: "x", category: "art", price: 10, deliveryDays: 1 }), /inappropriate/);
    assert.ok(admin.banOf(6));
});

test("people can report each other once, and admins close reports", async () => {
    const { moderation, users } = await setup();
    assert.throws(() => moderation.report(users[4], 4, { reason: "spam" }), /yourself/);
    assert.throws(() => moderation.report(users[4], 5, { reason: "nope" }), /reason/);
    moderation.report(users[4], 5, { reason: "messages", details: "Rude in chat", place: "Formhire order #1" });
    assert.throws(() => moderation.report(users[4], 5, { reason: "spam" }), /already reported/);
    let list = moderation.adminList();
    assert.equal(list.open, 1);
    assert.equal(list.reports[0].user.id, 5);
    assert.equal(list.reports[0].reason, "Inappropriate messages");
    moderation.resolve({ id: 90 }, list.reports[0].id);
    assert.equal(moderation.adminList().open, 0);
    moderation.report(users[4], 5, { reason: "spam" });
});
