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
const oauth = (issuer) =>
    new OAuthClient({
        clientId: "wdo_staging_" + "b".repeat(32),
        clientSecret: SECRET,
        redirectUri: "https://example.com/callback",
        issuer,
    });

/** Every way a key, secret or token leaves these clients. */
const CALLS = {
    "partner read": [WaysdropError, (url) => merchant(url).listFleetTypes()],
    "partner write": [WaysdropError, (url) => merchant(url).createDeliveryRequest({})],
    storefront: [WaysdropError, (url) => merchant(url).storefront.catalogue.listStores()],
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
    for (const thing of [client, client.storefront, auth]) {
        const text = inspect(thing, { depth: null, showHidden: true }) + JSON.stringify(thing) + JSON.stringify({ ...thing });
        assert.ok(!text.includes(KEY) && !text.includes(SECRET));
    }
});
