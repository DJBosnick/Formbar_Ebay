const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { MockFormbar, POOL_PIN } = require("./fake-formbar");
const { Market } = require("../lib/market");
const { Admin, grossUp, getAdminSummary, listActivity } = require("../lib/admin");

const POOL = 77;

async function setup() {
    const db = openDatabase(":memory:");
    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar, taxPercent: 10, taxPoolId: POOL });
    // User 6 is a configured admin; user 5 is a teacher on Formbar (not an admin).
    const admin = new Admin({ market, formbar, adminIds: [6] });
    formbar.permissions[5] = 4;
    const users = {};
    for (const u of formbar.listDemoUsers()) {
        market.rememberUser(u.id, u.displayName);
        const me = await formbar.me(`demo-${u.id}`);
        admin.rememberPermissions(u.id, me.permissions);
        users[u.id] = { id: u.id, displayName: u.displayName, auth: `demo-${u.id}` };
    }
    return { market, formbar, admin, users };
}

async function flush(market) {
    await new Promise((r) => setImmediate(r));
    await market.processPayouts();
}

const pogs = (formbar, id) => formbar.db.prepare("SELECT digipogs FROM mock_users WHERE id = ?").get(id).digipogs;
const poolPogs = (formbar) => formbar.db.prepare("SELECT digipogs FROM mock_pools WHERE id = ?").get(POOL).digipogs;
const qty = (formbar, userId, itemId) => formbar.db.prepare("SELECT quantity FROM mock_inventory WHERE user_id = ? AND item_id = ?").get(userId, itemId)?.quantity ?? 0;

test("admins: configured IDs only, teachers are not admins", async () => {
    const { admin } = await setup();
    assert.equal(admin.isAdmin(6), true, "configured ID");
    assert.equal(admin.isAdmin(5), false, "teacher");
    assert.equal(admin.isAdmin(2), false, "student");
    assert.equal(admin.isProtected(5), true, "teachers still cannot be banned");
});

test("add digipogs to the tax pool", async () => {
    const { formbar, admin, users } = await setup();
    const result = await admin.addToPool(users[6], { amount: 100, pin: "1234" });
    assert.equal(result.poolReceives, 90);
    assert.equal(poolPogs(formbar), 90);
    assert.equal(pogs(formbar, 6), 1100);
    await assert.rejects(admin.addToPool(users[6], { amount: 999999, pin: "1234" }), /only have/);
    assert.equal(admin.overview().actions[0].action, "pool_deposit");
    assert.equal(listActivity(admin.db).rows[0].action, "admin.pool_contribution", "also in the searchable log");
});

test("remove an active listing returns the item and offered items", async () => {
    const { market, formbar, admin, users } = await setup();
    const listing = await market.createListing(users[6], { type: "trade", itemId: 8, quantity: 1, tradeWants: "cat", pin: "1234" });
    await market.makeOffer(users[2], listing.id, { items: [{ itemId: 4, quantity: 1 }], pin: "1234" });
    await admin.removeListing(users[6], listing.id, "Not allowed");
    await flush(market);
    assert.equal(market.detail(listing.id).status, "removed");
    assert.equal(market.detail(listing.id).removedReason, "Not allowed");
    assert.equal(qty(formbar, 6, 8), 1, "seller has the item back");
    assert.equal(qty(formbar, 2, 4), 1, "offerer has their item back");
    await assert.rejects(admin.removeListing(users[6], listing.id), /Only active/);
});

test("refund a sale from the admin's account: buyer gets the full price", async () => {
    const { market, formbar, admin, users } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 450, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    const before = pogs(formbar, 4);
    const result = await admin.refundListing(users[6], listing.id, { pin: "1234" });
    assert.equal(result.status, "refunded");
    assert.equal(result.refundedAmount, 450);
    assert.equal(result.sent, grossUp(450));
    assert.equal(pogs(formbar, 4), before + 450, "buyer gets exactly what they paid");
    await assert.rejects(admin.refundListing(users[6], listing.id, { pin: "1234" }), /Only sales/);
});

test("refund a sale from the tax pool with the pool's PIN", async () => {
    const { market, formbar, admin, users } = await setup();
    await admin.addToPool(users[6], { amount: 1000, pin: "1234" });
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    const poolBefore = poolPogs(formbar);
    await assert.rejects(admin.refundListing(users[6], listing.id, { pin: "1234", source: "pool" }), /PIN/);
    const result = await admin.refundListing(users[6], listing.id, { pin: POOL_PIN, source: "pool", amount: 50 });
    assert.equal(result.refundedAmount, 50);
    assert.equal(poolPogs(formbar), poolBefore - grossUp(50));
});

test("grossUp covers Formbar's 10% tax exactly", () => {
    for (let n = 2; n < 2000; n++) {
        const send = grossUp(n);
        assert.ok(Math.floor(send * 0.9) >= n);
        assert.ok(Math.floor((send - 1) * 0.9) < n);
    }
});

test("ban: listings removed, offers withdrawn, bids dropped; admins can't be banned", async () => {
    const { market, formbar, admin, users } = await setup();
    const own = await market.createListing(users[3], { type: "sale", itemId: 5, quantity: 2, price: 50, pin: "1234" });
    const trade = await market.createListing(users[6], { type: "trade", itemId: 8, quantity: 1, tradeWants: "anything", pin: "1234" });
    await market.makeOffer(users[3], trade.id, { items: [{ itemId: 7, quantity: 1 }], pin: "1234" });
    const auction = await market.createListing(users[2], { type: "auction", itemId: 4, quantity: 1, startPrice: 10, durationMinutes: 5, pin: "1234" });
    await market.placeBid(users[4], auction.id, 20, "1234");
    await market.placeBid(users[3], auction.id, 30, "1234");

    const result = await admin.ban(users[6], 3, "Scamming");
    await flush(market);
    assert.deepEqual(result, { removedListings: 1, withdrawnOffers: 1, expiresAt: null });
    assert.equal(market.detail(own.id).status, "removed");
    assert.equal(qty(formbar, 3, 5), 6, "their listed items came back");
    assert.equal(qty(formbar, 3, 7), 2, "their offered items came back");
    const a = market.detail(auction.id);
    assert.equal(a.currentBid, 20, "back to their own bid");
    assert.equal(a.highBidder.id, 4);
    assert.equal(a.bidCount, 1);
    assert.equal(admin.banOf(3).reason, "Scamming");

    await assert.rejects(admin.ban(users[6], 5), /can't be banned/);
    await assert.rejects(admin.ban(users[6], 6), /yourself/);
    admin.unban(users[6], 3);
    assert.equal(admin.banOf(3), null);
});

test("admins can ban for a while, and the ban lifts by itself", async () => {
    const { admin, users } = await setup();
    const r = await admin.ban(users[6], 3, "Spamming", 72);
    const hours = (new Date(r.expiresAt).getTime() - Date.now()) / 3600000;
    assert.ok(hours > 71.9 && hours <= 72, `ends in 3 days (${hours}h)`);
    assert.equal(admin.banOf(3).expiresAt, r.expiresAt);
    await assert.rejects(admin.ban(users[6], 4, "", 0.5), /Ban length/);
    await assert.rejects(admin.ban(users[6], 4, "", 9000), /Ban length/);

    // A temporary ban can be changed; a permanent one can't be banned again.
    const shorter = await admin.ban(users[6], 3, "Spamming", 1);
    assert.ok(new Date(shorter.expiresAt) < new Date(r.expiresAt));
    await admin.ban(users[6], 3, "Spamming");
    assert.equal(admin.banOf(3).expiresAt, null, "permanent when no length is given");
    await assert.rejects(admin.ban(users[6], 3, "Again", 24), /already banned/);

    await admin.ban(users[6], 4, "", 24);
    admin.db.prepare("UPDATE bans SET expires_at = ? WHERE user_id = 4").run(new Date(Date.now() - 1000).toISOString());
    assert.equal(admin.banOf(4), null);
});

test("auction winner who doesn't pay in time is banned, gets a week to pay, then loses the item", async () => {
    const { market, formbar, admin, users } = await setup();
    const listing = await market.createListing(users[3], { type: "auction", itemId: 5, quantity: 2, startPrice: 10, durationMinutes: 5, pin: "1234" });
    const other = await market.createListing(users[6], { type: "sale", itemId: 8, quantity: 1, price: 30, pin: "1234" });
    await market.placeBid(users[2], listing.id, 10, "1234");
    const past = () => new Date(Date.now() - 1000).toISOString();
    market.db.prepare("UPDATE listings SET ends_at = ? WHERE id = ?").run(past(), listing.id);
    await market.closeExpiredAuctions();
    assert.equal(market.detail(listing.id).status, "awaiting_payment");

    assert.equal(await admin.banUnpaidWinners(), 0, "nothing happens while they still have time");
    assert.equal(admin.banOf(2), null);

    market.db.prepare("UPDATE listings SET pay_by = ? WHERE id = ?").run(past(), listing.id);
    assert.equal(await admin.banUnpaidWinners(), 1);
    await flush(market);
    // Banned, but the item is held for them for a week.
    assert.equal(market.detail(listing.id).status, "awaiting_payment");
    const owed = admin.shillOwed(2);
    assert.equal(owed.length, 1);
    const days = (new Date(owed[0].payBy).getTime() - Date.now()) / 86400000;
    assert.ok(days > 6.99 && days <= 7, `a week to pay (${days} days)`);
    assert.equal(market.detail(other.id).status, "active", "other people's listings are untouched");

    const ban = admin.banOf(2);
    assert.match(ban.reason, /shill bidding/i);
    assert.equal(ban.expiresAt, null);
    assert.equal(ban.untilPaid, true);
    assert.equal(admin.users({}).banned[0].ban.by.displayName, "Fbay");
    assert.equal(market.feedbackSummary(2).breakdown[1], 1, "shill bidding gives a 1-star rating");
    assert.match(market.profile(2).feedback[0].comment, /Shill bidding/);
    assert.equal(await admin.banUnpaidWinners(), 0, "only banned once");

    // The week runs out: the sale is called off and only an appeal or an admin lifts the ban.
    market.db.prepare("UPDATE listings SET pay_by = ? WHERE id = ?").run(past(), listing.id);
    assert.equal(await admin.banUnpaidWinners(), 0);
    await flush(market);
    assert.equal(market.detail(listing.id).status, "unpaid");
    assert.equal(qty(formbar, 3, 5), 6, "the seller got the item back");
    assert.equal(admin.banOf(2).untilPaid, false);
    assert.deepEqual(admin.shillOwed(2), []);
    assert.equal(admin.liftPaidBan(2), false);
    assert.equal(market.feedbackSummary(2).breakdown[1], 1, "still one rating");
    admin.liftExpiredBans();
    assert.ok(admin.banOf(2), "time passing doesn't lift it");

    // An admin can lift it (accepting an appeal does the same, see appeals.test.js).
    admin.unban(users[6], 2);
    assert.equal(admin.banOf(2), null);

    // A ban with an end date still lifts by itself.
    market.db.prepare("INSERT INTO bans (user_id, reason, banned_by, created_at, expires_at) VALUES (2, 'x', 0, ?, ?)").run(past(), past());
    assert.equal(admin.banOf(2), null);
    assert.equal(admin.users({}).banned.length, 0);
});

test("a banned shill bidder who pays for what they won within the week is unbanned", async () => {
    const { market, formbar, admin, users } = await setup();
    const listing = await market.createListing(users[3], { type: "auction", itemId: 5, quantity: 1, startPrice: 10, durationMinutes: 5, pin: "1234" });
    await market.placeBid(users[2], listing.id, 10, "1234");
    const past = () => new Date(Date.now() - 1000).toISOString();
    market.db.prepare("UPDATE listings SET ends_at = ? WHERE id = ?").run(past(), listing.id);
    await market.closeExpiredAuctions();
    market.db.prepare("UPDATE listings SET pay_by = ? WHERE id = ?").run(past(), listing.id);
    assert.equal(await admin.banUnpaidWinners(), 1);
    await flush(market);
    assert.equal(admin.liftPaidBan(2), false, "still owes");
    await market.pay(users[2], listing.id, "1234");
    await flush(market);
    assert.equal(market.detail(listing.id).status, "sold");
    assert.equal(admin.liftPaidBan(2), true);
    assert.equal(admin.banOf(2), null);
    assert.equal(market.feedbackSummary(2).breakdown[1], 1, "the 1-star rating stays");
    void formbar;
});

test("unpaid auction by a teacher: the sale is canceled but they aren't banned", async () => {
    const { market, admin, users } = await setup();
    const listing = await market.createListing(users[3], { type: "auction", itemId: 5, quantity: 1, startPrice: 10, durationMinutes: 5, pin: "1234" });
    await market.placeBid(users[5], listing.id, 10, "1234");
    market.db.prepare("UPDATE listings SET ends_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), listing.id);
    await market.closeExpiredAuctions();
    market.db.prepare("UPDATE listings SET pay_by = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), listing.id);
    assert.equal(await admin.banUnpaidWinners(), 0);
    assert.equal(market.detail(listing.id).status, "unpaid");
    assert.equal(admin.banOf(5), null);
});

test("ban checks Formbar for teachers who have never signed in to Fbay", async () => {
    const { admin, formbar, users } = await setup();
    formbar.permissions[4] = 4;
    await assert.rejects(admin.ban(users[6], 4), /can't be banned/);
    await assert.rejects(admin.ban(users[6], 999), /no Formbar user/);
});

test("dashboard totals subtract refunds", async () => {
    const { market, admin, users } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 450, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    await admin.refundListing(users[6], listing.id, { pin: "1234", amount: 50 });
    let summary = getAdminSummary(market.db, 7);
    assert.equal(summary.period.volume, 400);
    assert.equal(summary.topSpenders[0].spent, 400);

    const other = await market.createListing(users[3], { type: "sale", itemId: 5, quantity: 1, price: 100, pin: "1234" });
    await market.buyNow(users[4], other.id, "1234");
    await admin.refundListing(users[6], other.id, { pin: "1234" });
    summary = getAdminSummary(market.db, 7);
    assert.equal(summary.period.sales, 1, "a fully refunded sale is not counted");
    assert.equal(summary.period.volume, 400);
});

test("a buyer asks for a refund; the admins see it and refunding approves it", async () => {
    const { market, admin, users, formbar } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 300, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    assert.throws(() => admin.requestRefund(users[3], listing.id, "Mine now?"), /Only the buyer/);
    assert.throws(() => admin.requestRefund(users[4], listing.id, "   "), /why you want/);
    assert.throws(() => admin.requestRefund(users[4], listing.id, "x".repeat(501)), /500 characters/);

    const req = admin.requestRefund(users[4], listing.id, "  Never showed up in my inventory.  ");
    assert.equal(req.status, "pending");
    assert.equal(req.reason, "Never showed up in my inventory.");
    assert.throws(() => admin.requestRefund(users[4], listing.id, "Again"), /already asked/);
    assert.ok(market.db.prepare("SELECT 1 FROM notifications WHERE user_id = 6 AND type = 'refund_request'").get(), "the admin is told");

    const waiting = admin.refundRequests();
    assert.equal(waiting.pending, 1);
    assert.equal(waiting.requests[0].listing.id, listing.id);
    assert.equal(waiting.requests[0].listing.canRefund, true);

    const before = pogs(formbar, 4);
    await admin.refundListing(users[6], listing.id, { pin: "1234" });
    assert.equal(pogs(formbar, 4), before + 300);
    assert.equal(admin.refundRequestFor(listing.id).status, "approved");
    assert.equal(admin.refundRequests().pending, 0);
    assert.equal(admin.refundRequests({ status: "all" }).requests[0].resolvedBy.id, 6);
});

test("an admin can decline a refund request, and the buyer can't ask again", async () => {
    const { market, admin, users } = await setup();
    const listing = await market.createListing(users[2], { type: "sale", itemId: 4, quantity: 1, price: 100, pin: "1234" });
    await market.buyNow(users[4], listing.id, "1234");
    const req = admin.requestRefund(users[4], listing.id, "Changed my mind");
    const declined = admin.declineRefund(users[6], req.id, "Sales are final");
    assert.equal(declined.status, "declined");
    assert.equal(declined.response, "Sales are final");
    assert.match(market.db.prepare("SELECT text FROM notifications WHERE user_id = 4 AND type = 'refund_declined'").get().text, /Sales are final/);
    assert.throws(() => admin.declineRefund(users[6], req.id), /already handled/);
    assert.throws(() => admin.requestRefund(users[4], listing.id, "Please?"), /already said no/);
    assert.equal(market.detail(listing.id).status, "sold", "the sale is untouched");
    assert.equal(admin.db.prepare("SELECT COUNT(*) AS n FROM admin_actions WHERE action = 'decline_refund'").get().n, 1);
});

test("nobody can ask for a refund on a listing they did not buy", async () => {
    const { market, admin, users } = await setup();
    const trade = await market.createListing(users[2], { type: "trade", itemId: 4, quantity: 1, tradeWants: "cat", pin: "1234" });
    assert.throws(() => admin.requestRefund(users[4], trade.id, "Please"), /Only the buyer/);
});

test("owners add and remove admins by Formbar ID", async () => {
    const { admin, users, market } = await setup();
    assert.equal(admin.isOwner(6), true);
    assert.equal(admin.isAdmin(3), false);
    const r = admin.grantAdmin(users[6], 3);
    assert.equal(r.id, 3);
    assert.equal(admin.isAdmin(3), true, "added admin can use the panel");
    assert.equal(admin.isOwner(3), false);
    assert.equal(admin.isProtected(3), true, "added admins can't be banned");
    assert.throws(() => admin.grantAdmin(users[6], 3), /already an admin/);
    assert.throws(() => admin.grantAdmin(users[3], 2), /Only Fbay's owners/, "added admins can't add more");
    assert.throws(() => admin.removeAdmin(users[3], 3), /Only Fbay's owners/);
    assert.throws(() => admin.removeAdmin(users[6], 6), /owner/);
    assert.throws(() => admin.grantAdmin(users[6], "abc"), /whole number/);
    // Someone who has never used Fbay can be added too.
    admin.grantAdmin(users[6], 4242);
    assert.equal(admin.isAdmin(4242), true);
    const list = admin.users({}).admins;
    assert.deepEqual(list.map((a) => [a.id, a.owner]), [[6, true], [3, false], [4242, false]]);
    assert.equal(list[1].grantedBy.id, 6);
    assert.ok(market.db.prepare("SELECT 1 FROM notifications WHERE user_id = 3 AND type = 'admin_granted'").get(), "they're told");
    admin.removeAdmin(users[6], 3);
    assert.equal(admin.isAdmin(3), false);
    assert.throws(() => admin.removeAdmin(users[6], 3), /isn't an admin/);
    assert.deepEqual(listActivity(admin.db).rows.slice(0, 3).map((r) => r.action), ["admin.admin_removed", "admin.admin_granted", "admin.admin_granted"]);
});
