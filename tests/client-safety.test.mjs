// The merchant and OAuth clients: where a key may go, and what an error may say.
import test from "node:test";
import { inspect } from "node:util";
import assert from "node:assert/strict";
import { WaysdropClient, WaysdropError } from "../dist/index.js";
import { OAuthClient, OAuthError, fetchOpenIdConfiguration } from "../dist/oauth.js";
import { ok, stubServer } from "./support/stub-server.mjs";

const KEY = "wsp_staging_" + "a".repeat(64);
const SECRET = "wdos_do_not_show";
const PAGE = "<html>PRIVATE PAGE</html>";

const merchant = (baseUrl) => new WaysdropClient({ apiKey: KEY, baseUrl });
const oauth = (issuer, options) =>
    new OAuthClient({
        clientId: "wdo_staging_" + "b".repeat(32),
        clientSecret: SECRET,
        redirectUri: "https://example.com/callback",
        issuer,
        ...options,
    });

/** Every way a key, secret or token leaves these clients. */
const CALLS = {
    "partner read": [WaysdropError, (url) => merchant(url).listFleetTypes()],
    "partner write": [WaysdropError, (url) => merchant(url).createDeliveryRequest({})],
    storefront: [WaysdropError, (url) => merchant(url).storefront.catalogue.listStores()],
    webhooks: [WaysdropError, (url) => merchant(url).webhooks.listEndpoints()],
    upload: [WaysdropError, (url) => merchant(url).uploadImages([new Uint8Array([0xff, 0xd8, 0xff])])],
    "oauth token": [OAuthError, (url) => oauth(url).exchangeCode({ code: "c" })],
    "oauth refresh": [OAuthError, (url) => oauth(url).refreshToken("r")],
    "oauth revoke": [OAuthError, (url) => oauth(url).revokeToken("r")],
    "oauth userinfo": [OAuthError, (url) => oauth(url).getUserInfo("token")],
    "oauth discovery": [OAuthError, (url) => fetchOpenIdConfiguration(url)],
};
const failure = (promise) =>
    promise.then(() => assert.fail("it did not fail"), (err) => err);

for (const [name, [ErrorType, call]] of Object.entries(CALLS)) {
    test(`${name}: a redirect is not followed`, async (t) => {
        const other = await stubServer(t, () => ok({}));
        for (const status of [301, 302, 303, 307, 308]) {
            const { baseUrl, requests } = await stubServer(t, () => ({
                status,
                headers: { Location: `${other.baseUrl}/x?token=PRIVATE` },
                body: "",
            }));
            const err = await failure(call(baseUrl));
            assert.ok(err instanceof ErrorType, String(err));
            assert.equal(err.statusCode, status);
            assert.ok(!inspect(err).includes("PRIVATE"));
            assert.equal(requests.length, 1);
        }
        assert.equal(other.requests.length, 0);
    });

    test(`${name}: an answer that is not JSON is the SDK's error, without its text`, async (t) => {
        for (const [status, body] of [[502, PAGE], [200, PAGE], [500, "null"], [503, '"PRIVATE"']]) {
            const { baseUrl } = await stubServer(t, () => ({ status, body }));
            const err = await failure(call(baseUrl));
            assert.ok(err instanceof ErrorType, String(err));
            assert.equal(err.statusCode, status);
            assert.match(err.message, new RegExp(String(status)));
            assert.ok(!inspect(err, { depth: null, showHidden: true }).includes("PRIVATE"));
        }
    });
}

test("Retry-After of a proxy's page is kept", async (t) => {
    const { baseUrl } = await stubServer(t, () => ({ status: 503, body: PAGE, headers: { "Retry-After": "7" } }));
    assert.equal((await failure(merchant(baseUrl).listFleetTypes())).retryAfterSeconds, 7);
});

test("the key and the secret are sent, but never shown with the client", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => ok([]));
    const client = merchant(baseUrl);
    const auth = oauth(baseUrl);
    await client.listFleetTypes();
    await auth.refreshToken("r");
    assert.equal(requests[0].headers["api-key"], KEY);
    assert.equal(requests[1].json.client_secret, SECRET);
    for (const thing of [client, client.storefront, client.webhooks, auth]) {
        const text = inspect(thing, { depth: null, showHidden: true }) + JSON.stringify(thing) + JSON.stringify({ ...thing });
        assert.ok(!text.includes(KEY) && !text.includes(SECRET));
    }
});

/** The limit is the client's; the test's own limit fails it if a call has none. */
for (const [name, call] of Object.entries({
    getDiscovery: (url) => oauth(url, { timeout: 50 }).getDiscovery(),
    fetchOpenIdConfiguration: (url) => fetchOpenIdConfiguration(url, fetch, 50),
    exchangeCode: (url) => oauth(url, { timeout: 50 }).exchangeCode({ code: "c" }),
    refreshToken: (url) => oauth(url, { timeout: 50 }).refreshToken("r"),
    revokeToken: (url) => oauth(url, { timeout: 50 }).revokeToken("r"),
    getUserInfo: (url) => oauth(url, { timeout: 50 }).getUserInfo("token"),
})) {
    test(`oauth ${name}: a silent server does not hold it up`, { timeout: 5_000 }, async (t) => {
        const { baseUrl, requests } = await stubServer(t, () => "hang");
        assert.equal((await failure(call(baseUrl))).name, "AbortError");
        assert.equal(requests.length, 1);
    });
}

const BAD = ["PRIVATE key", "PRIVATE\n", "PRIV\r\nATE", "PRIVATE\u0000", "PRIVATE\u00e9", "PRIVATE\u2028"];
const refused = (err) => {
    assert.ok(err instanceof TypeError, String(err));
    assert.ok(!/PRIV|ATE|wsp_staging_a/.test(inspect(err, { depth: null, showHidden: true })), err.message);
};

test("a token that can't be in a header is refused before sending, and not repeated", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => ok({}));
    const { shoppers, orders } = merchant(baseUrl).storefront;
    for (const bad of BAD) {
        refused(await failure(oauth(baseUrl).getUserInfo(bad)));
        refused(await failure(shoppers.me("store", { shopperToken: bad })));
        refused(await failure(orders.quote("store", {}, { shopperToken: bad })));
    }
    refused(await failure(oauth(baseUrl).getUserInfo("")));
    assert.equal(requests.length, 0);
});

test("so are a client secret and an API key, when the client is made", () => {
    const thrown = (fn) => {
        try {
            fn();
        } catch (err) {
            return err;
        }
        return assert.fail("it was taken");
    };
    for (const bad of BAD) {
        refused(thrown(() => oauth("https://example.com", { clientSecret: bad })));
    }
    for (const bad of [`${KEY}\n`, ` ${KEY}`, `${KEY} `, `${KEY.slice(0, -1)}\u00e9`]) {
        const err = thrown(() => new WaysdropClient({ apiKey: bad }));
        assert.match(err.message, /Invalid API key format/);
        assert.ok(!inspect(err).includes("aaaa"));
    }
});

test("everything Waysdrop issues is taken", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => ok({}));
    const hex = "0123456789abcdef".repeat(4);
    // A JWT, and a shopper token: base64url parts with dots.
    const token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiItXyJ9.AZaz09-_";
    for (const kind of ["live", "staging", "pub_live", "pub_staging"]) {
        await new WaysdropClient({ apiKey: `wsp_${kind}_${hex}`, baseUrl }).listFleetTypes();
    }
    await merchant(baseUrl).storefront.shoppers.me("store", { shopperToken: token });
    await oauth(baseUrl, { clientSecret: `wdos_${hex}` }).getUserInfo(token);
    // A public app has no secret.
    for (const clientSecret of [undefined, ""]) {
        await oauth(baseUrl, { clientSecret }).refreshToken(`wdor_${hex}`);
    }
    assert.equal(requests.length, 8);
    assert.equal(requests[4].headers["x-shopper-token"], token);
    assert.equal(requests[5].headers.authorization, `Bearer ${token}`);
    assert.ok(!("client_secret" in requests[7].json));
});

test("an id can't take the key to another route, and the promise rejects", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => ok({}));
    const client = merchant(baseUrl);
    const calls = [
        (id) => client.cancelDeliveryRequest(id),
        (id) => client.deletePackage(id),
        (id) => client.getDelivery(id),
        (id) => client.resendCollectionLink(id),
        (id) => client.storefront.catalogue.listBranches(id),
        (id) => client.webhooks.getEndpoint(id),
        (id) => client.webhooks.updateEndpoint(id, {}),
        (id) => client.webhooks.deleteEndpoint(id),
        (id) => client.webhooks.rotateSecret(id),
        (id) => client.webhooks.ping(id),
        (id) => client.webhooks.listDeliveries(id),
        (id) => client.webhooks.replay(id, { from: "a", to: "b" }),
        (id) => client.webhooks.getDelivery(id),
        (id) => client.webhooks.resendDelivery(id),
    ];
    for (const call of calls) {
        for (const id of ["", ".", ".."]) {
            assert.ok((await failure(call(id))) instanceof TypeError, `id "${id}"`);
        }
    }
    assert.equal(requests.length, 0);

    await client.deletePackage("../request/x?y=1");
    assert.equal(requests[0].path, "/api/package/..%2Frequest%2Fx%3Fy%3D1");
});
