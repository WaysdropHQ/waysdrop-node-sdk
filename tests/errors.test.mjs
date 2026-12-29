// What a `WaysdropError` says about an answer of `/api/*`.
import test from "node:test";
import assert from "node:assert/strict";
import {
    COMMON_ERROR_STATUS,
    CANCEL_DELIVERY_ERROR_STATUS,
    COLLECTION_LINK_ERROR_STATUS,
    DELIVERY_REQUEST_ERROR_STATUS,
    MULTI_STOP_ERROR_STATUS,
    PAYMENT_ERROR_STATUS,
    STOREFRONT_ERROR_STATUS,
    WEBHOOK_ERROR_STATUS,
    WaysdropClient,
    WaysdropError,
    isWaysdropError,
} from "../dist/index.js";
import { apiError, stubServer } from "./support/stub-server.mjs";

const KEY = "wsp_staging_" + "a".repeat(64);

/** The error a call ends with when the server answers `reply`. */
async function errorFor(t, reply) {
    const { baseUrl, requests } = await stubServer(t, () => reply);
    const err = await new WaysdropClient({ apiKey: KEY, baseUrl }).storefront.catalogue
        .listStores()
        .then(() => assert.fail("it did not fail"), (e) => e);
    assert.ok(err instanceof WaysdropError, String(err));
    assert.equal(requests.length, 1);
    return err;
}

test("every common code comes through with its status, next step and call id", async (t) => {
    for (const [code, status] of Object.entries(COMMON_ERROR_STATUS)) {
        const err = await errorFor(t, apiError(status, code));
        assert.ok(isWaysdropError(err, code), code);
        assert.equal(err.statusCode, status);
        assert.equal(err.nextStep, `What to do about ${code}.`);
        assert.equal(err.correlationId, "0f9a6c1e-7b8d-4c2a-9e51-3d2f1a7b6c90");
        assert.deepEqual(err.errors, []);
    }
});

test("the lists of codes agree on the codes they share", () => {
    const lists = [
        COMMON_ERROR_STATUS,
        MULTI_STOP_ERROR_STATUS,
        STOREFRONT_ERROR_STATUS,
        PAYMENT_ERROR_STATUS,
        DELIVERY_REQUEST_ERROR_STATUS,
        COLLECTION_LINK_ERROR_STATUS,
        CANCEL_DELIVERY_ERROR_STATUS,
        WEBHOOK_ERROR_STATUS,
    ];
    const statusOf = new Map();
    for (const list of lists) {
        for (const [code, status] of Object.entries(list)) {
            // The one code with two: 422 on deliveries, 503 on the Storefront.
            if (code === "PRICING_UNAVAILABLE") continue;
            assert.equal(statusOf.get(code) ?? status, status, code);
            statusOf.set(code, status);
        }
    }
});

test("VALIDATION_FAILED lists each wrong field", async (t) => {
    const errors = [
        { field: "items.0.quantity", message: "quantity must not be less than 1" },
        { field: "currency", message: "currency must be a currency code" },
    ];
    const err = await errorFor(t, apiError(400, "VALIDATION_FAILED", { errors }));
    assert.deepEqual(err.errors, errors);
    assert.deepEqual(err.details.errors, errors);
});

test("errors is a list whatever the answer holds", async (t) => {
    const good = { field: "a", message: "b" };
    for (const [errors, expected] of [
        [undefined, []],
        [null, []],
        ["text", []],
        [[null, "text", 1, {}, { field: "a" }, { field: 1, message: "b" }, good], [good]],
    ]) {
        const err = await errorFor(t, apiError(400, "VALIDATION_FAILED", { errors }));
        assert.deepEqual(err.errors, expected);
    }
});

test("the call id is read from the header when the body has none", async (t) => {
    const headers = { "X-Correlation-Id": "call-1" };
    const page = await errorFor(t, { status: 502, headers, body: "<html></html>" });
    assert.equal(page.correlationId, "call-1");
    const noId = await errorFor(t, {
        status: 500,
        headers,
        body: { statusCode: 500, message: "Error" },
    });
    assert.equal(noId.correlationId, "call-1");
    assert.equal(noId.nextStep, undefined);
    assert.deepEqual(noId.errors, []);
});

test("a reused idempotency key is a 409, and is not sent again", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => apiError(409, "IDEMPOTENCY_KEY_REUSED"));
    const client = new WaysdropClient({ apiKey: KEY, baseUrl });
    for (const call of [client.createDeliveryRequest({}, undefined, { idempotencyKey: "k" }), client.createMultiStopDelivery({}, { idempotencyKey: "k" })]) {
        const err = await call.then(() => assert.fail("it did not fail"), (e) => e);
        assert.ok(isWaysdropError(err, "IDEMPOTENCY_KEY_REUSED"));
        assert.equal(err.statusCode, 409);
    }
    assert.equal(requests.length, 2); // it is never sent again by itself
});
