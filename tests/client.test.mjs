import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
    verifySignature,
    parseWebhook,
    WaysdropClient,
} from "../dist/client.js";
import { WaysdropError, inferBaseUrl, validateApiKey } from "../dist/errors.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(__dirname, "fixtures");
const signatureFixture = JSON.parse(
    readFileSync(join(fixturesDir, "signature.json"), "utf8"),
);

test("validates API key format", () => {
    assert.throws(() => validateApiKey("bad-key"), /Invalid API key/);
    assert.doesNotThrow(() => validateApiKey(signatureFixture.apiKey));
});

test("infers base URL from key prefix", () => {
    assert.equal(
        inferBaseUrl(signatureFixture.apiKey),
        "https://staging-api.waysdrop.com",
    );
    assert.equal(
        inferBaseUrl("wsp_live_" + "a".repeat(64)),
        "https://api.waysdrop.com",
    );
});

test("verifies webhook signature", () => {
    assert.equal(
        verifySignature(
            signatureFixture.rawBody,
            signatureFixture.signature,
            signatureFixture.apiKey,
        ),
        true,
    );
    assert.equal(
        verifySignature(
            signatureFixture.rawBody,
            "deadbeef",
            signatureFixture.apiKey,
        ),
        false,
    );
});

test("parses webhook payload", () => {
    const parsed = parseWebhook(signatureFixture.rawBody);
    assert.equal(parsed.event, "p2p.delivery.created");
    assert.equal(parsed.data.trackingId, "P2P-TEST-001");
});

test("WaysdropError includes quota", () => {
    const err = new WaysdropError({
        statusCode: 429,
        message: "API quota exceeded",
        quota: { limit: 1000 },
    });
    assert.equal(err.statusCode, 429);
    assert.deepEqual(err.quota, { limit: 1000 });
});

const API_KEY = "wsp_staging_" + "a".repeat(64);

function stubFetch(status, payload) {
    const calls = [];
    const fn = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify(payload), {
            status,
            headers: { "Content-Type": "application/json" },
        });
    };
    return { fn, calls };
}

test("createOrUpdatePackage sends weight { value, unit } and reads weightDetail", async () => {
    const pkg = {
        id: "pkg-1",
        name: "Rice",
        quantity: 1,
        weight: "22.67962",
        weightDetail: { kg: "22.67962", display: { value: "50", unit: "lb" } },
        value: "0",
    };
    const { fn, calls } = stubFetch(201, { success: true, data: pkg });
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const out = await client.createOrUpdatePackage({
        name: "Rice",
        quantity: 1,
        weight: { value: "50", unit: "lb" },
    });
    const body = JSON.parse(calls[0].init.body);
    assert.deepEqual(body.weight, { value: "50", unit: "lb" });
    assert.equal("size" in body, false);
    assert.equal(out.weightDetail.display.unit, "lb");
    assert.equal("size" in out, false);
});

test("a removed size surfaces as WaysdropError.code PACKAGE_SIZE_REMOVED", async () => {
    const { fn } = stubFetch(400, {
        statusCode: 400,
        message: "Package size is no longer accepted. Send weight {value, unit} instead",
        details: { code: "PACKAGE_SIZE_REMOVED", field: "size" },
    });
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(
        client.createOrUpdatePackage({
            name: "Rice",
            quantity: 1,
            weight: { value: "2", unit: "kg" },
        }),
        (err) =>
            err instanceof WaysdropError &&
            err.statusCode === 400 &&
            err.code === "PACKAGE_SIZE_REMOVED",
    );
});

test("resendCollectionLink posts to the delivery's link route", async () => {
    const { fn, calls } = stubFetch(200, {
        success: true,
        data: { sentTo: ["SMS"], expiresAt: "2026-12-08T09:30:00.000Z" },
    });
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const sent = await client.resendCollectionLink("a/b");
    assert.deepEqual(sent.sentTo, ["SMS"]);
    assert.equal(calls[0].init.method, "POST");
    assert.match(
        String(calls[0].url),
        /\/api\/deliveries\/a%2Fb\/collection-link$/,
    );
});

test("too many resends surface as WaysdropError.code COLLECTION_LINK_LIMIT", async () => {
    const { fn } = stubFetch(429, {
        statusCode: 429,
        message: "Wait a moment",
        details: { code: "COLLECTION_LINK_LIMIT", retryAfterSec: 42 },
    });
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(
        client.resendCollectionLink("a"),
        (err) =>
            err instanceof WaysdropError && err.code === "COLLECTION_LINK_LIMIT",
    );
});
