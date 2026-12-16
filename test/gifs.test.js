const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../lib/db");
const { Gifs, checkGifLink, isGifUrl } = require("../lib/gifs");
const { checkStockIds, stockPhotosFor } = require("../lib/stock");
const { MockFormbar } = require("./fake-formbar");
const { Market } = require("../lib/market");

const TENOR = "https://media.tenor.com/AbCdEf12345AAAAC/happy-cat.gif";

test("only GIF links on Tenor's or GIPHY's GIF servers are accepted", () => {
    assert.deepEqual(checkGifLink(TENOR), { url: TENOR, site: "Tenor" });
    assert.equal(checkGifLink(" media.tenor.com/x/y.gif ").url, "https://media.tenor.com/x/y.gif", "https:// is added");
    assert.equal(checkGifLink("http://media.tenor.com/x/y.gif").url, "https://media.tenor.com/x/y.gif", "upgraded to https");
    assert.equal(checkGifLink("https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.gif").site, "GIPHY");
    assert.equal(checkGifLink("https://giphy.com/gifs/cat-happy-xT9IgG50Fb7Mi0prBC").url, "https://i.giphy.com/xT9IgG50Fb7Mi0prBC.gif", "a GIPHY page link becomes its GIF");
    assert.throws(() => checkGifLink("https://tenor.com/view/happy-cat-gif-123456"), /Copy Image Address/);
    for (const bad of [
        "",
        "not a link",
        "https://evil.com/cat.gif",
        "https://media.tenor.com.evil.com/x.gif",
        "https://media.tenor.com/x/y.png",
        "https://user:pw@media.tenor.com/x/y.gif",
        "https://media.tenor.com:8443/x/y.gif",
        "javascript:alert(1)//.gif",
        "data:image/gif;base64,R0lGOD",
        `https://media.tenor.com/${"a".repeat(600)}.gif`,
    ]) {
        assert.throws(() => checkGifLink(bad), undefined, bad);
    }
    assert.equal(isGifUrl("https://evil.com/x.gif"), false);
});

test("a saved GIF can go on a listing like a photo, and shows as a GIF", async () => {
    const db = openDatabase(":memory:");
    const gifs = new Gifs({ db });
    const a = gifs.add(TENOR);
    assert.match(a.id, /^gif:[a-f0-9]{24}$/);
    assert.equal(a.gif, true);
    assert.equal(gifs.add(TENOR).id, a.id, "the same link gives the same ID");
    assert.deepEqual(checkStockIds(db, [a.id]), [a.id]);
    const [shown] = stockPhotosFor(db, [a.id]);
    assert.equal(shown.gif, true);
    assert.equal(shown.url, TENOR);
    assert.equal(shown.source.name, "Tenor");
    assert.throws(() => checkStockIds(db, ["gif:000000000000000000000000"]), /Add Picture/, "made-up IDs are refused");
    db.prepare("UPDATE stock_photos SET full_url = 'https://evil.com/x.gif' WHERE id = ?").run(a.id);
    assert.throws(() => checkStockIds(db, [a.id]), /Add Picture/, "a row pointing anywhere else is refused");

    const formbar = new MockFormbar(db);
    await formbar.init();
    const market = new Market({ db, formbar });
    market.rememberUser(2, "Ava");
    const b = gifs.add("https://media.giphy.com/media/abc123/giphy.gif");
    const listing = await market.createListing({ id: 2, displayName: "Ava", auth: "demo-2" }, { type: "sale", itemId: 4, quantity: 1, price: 10, pin: "1234", photos: [b.id] });
    assert.equal(listing.photos[0].gif, true);
    assert.equal(market.setAvatar(2, b.id), "https://media.giphy.com/media/abc123/giphy.gif", "a GIF can be a profile picture");
    assert.equal(market.userAvatar(2), "https://media.giphy.com/media/abc123/giphy.gif");
    assert.throws(() => market.setAvatar(2, "gif:000000000000000000000000"), /photo library/, "made-up GIF IDs are refused");
    db.prepare("UPDATE stock_photos SET full_url = 'https://evil.com/x.gif', thumb_url = 'https://evil.com/x.gif' WHERE id = ?").run(b.id);
    assert.throws(() => market.setAvatar(2, b.id), /photo library/, "a GIF row pointing anywhere else is refused");
});
