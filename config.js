/**
 * Fbay server configuration.
 * Only the Formbar user IDs in adminFormbarIds can open the admin panel.
 * These IDs are checked on the server; hiding the admin link is not the security boundary.
 */
module.exports = {
    adminFormbarIds: [90, 91, 1],
    // Digipog pool that receives the Fbay sales tax and admin contributions.
    poolId: 77,
    // Formbar.js RC web client. Sign-in goes to its OAuth consent page (/oauth/authorize).
    // Do not change this to the production instance.
    formbarOauthUrl: "https://formbeta.yorktechapps.com",
    // Formbar OAuth scopes Fbay asks for (space separated).
    oauthScopes: "app.profile.read app.digipogs.read app.digipogs.transfer",
    // The mascot picture: a file in public/img (SVG, PNG or WebP). Every page loads it from
    // /img/mascot, so swapping the mascot only means changing this name and restarting Fbay.
    mascotImage: "fbay-mascot-new.png",
    // The hidden code box in Settings (it appears after someone catches the runner during Do the
    // Thing) knows its code from lib/secret-code.js, where only the code's hash is kept.
    // Everyone gets five wrong tries in that code box, counted in their own browser, and once
    // someone finds the code the hunt is over. Admins can start it over from the admin panel;
    // changing this number (and restarting Fbay) also starts it over.
    codeTriesReset: 2,
    // Promo codes shoppers can enter on the checkout page. Each takes `percent` off the price of
    // every item in the order. The seller and the Fbay sales tax are both worked out from the
    // discounted price. Codes are not case sensitive. Each person can use each code once (one
    // order: a whole cart checkout counts as one use). Restart Fbay after changing this list.
    // The Color Shop: what each color costs, in digipogs (paid to the pool above). Purple is
    // always free. "mascot" is a color for Market, "accent" is a color for the whole site.
    // allColors: Formbar user IDs that own every color, achievement ones included, without paying.
    // (Each color's price is in lib/colors.js.)
    colorShop: { allColors: [90] },
    promoCodes: [{ code: "CHRISTMAS10", percent: 10, label: "Christmas sale: 10% off" }],
};
