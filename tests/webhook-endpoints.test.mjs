// `client.webhooks`: what each call sends, and what an error says.
import test from "node:test";
import assert from "node:assert/strict";
import { WEBHOOK_ERROR_STATUS, WaysdropClient, isWaysdropError } from "../dist/index.js";
import { ok, stubServer } from "./support/stub-server.mjs";

const KEY = "wsp_staging_" + "a".repeat(64);
const ID = "0193b2f4-0000-7000-8000-00000000a001";
const E = "/v2/webhooks/endpoints";
const D = "/v2/webhooks/deliveries";

/** An error body as `/v2/*` sends it: the wrong fields are beside `details`. */
const problem = (status, code, details = {}, extra = {}) => ({
    status,
    body: {
        type: "about:blank",
        title: "Title",
        status,
        detail: `Words about ${code}.`,
        code,
        statusCode: status,
        message: `Words about ${code}.`,
        correlationId: "call-1",
        details: { code, ...details },
        ...extra,
    },
});

async function setup(t, reply = () => ok({ any: "answer" })) {
    const { baseUrl, requests } = await stubServer(t, reply);
    // The display currency belongs to other calls: it must not show up here.
    const client = new WaysdropClient({ apiKey: KEY, baseUrl, displayCurrency: "NGN" });
    return { webhooks: client.webhooks, requests };
}

const body = { url: "https://shop.example/hook", enabledEvents: ["*"] };
const CALLS = [
    ["listEventTypes", [], "GET", "/v2/webhooks/event-types"],
    ["createEndpoint", [body], "POST", E, body],
    ["listEndpoints", [], "GET", E],
    ["getEndpoint", [ID], "GET", `${E}/${ID}`],
    ["updateEndpoint", [ID, { status: "disabled" }], "PATCH", `${E}/${ID}`, { status: "disabled" }],
    ["deleteEndpoint", [ID], "DELETE", `${E}/${ID}`],
    ["rotateSecret", [ID], "POST", `${E}/${ID}/secret/rotate`, {}],
    ["rotateSecret", [ID, { expiresInSeconds: 0 }], "POST", `${E}/${ID}/secret/rotate`, { expiresInSeconds: 0 }],
    ["ping", [ID], "POST", `${E}/${ID}/ping`],
    ["listDeliveries", [ID], "GET", `${E}/${ID}/deliveries`],
    ["getDelivery", [ID], "GET", `${D}/${ID}`],
    ["resendDelivery", [ID], "POST", `${D}/${ID}/resend`],
];

test("each call sends its method, path and body, and gives back `data`", async (t) => {
    const { webhooks, requests } = await setup(t);
    for (const [name, args, method, path, json] of CALLS) {
        assert.deepEqual(await webhooks[name](...args), { any: "answer" }, name);
        const sent = requests.at(-1);
        assert.equal(sent.method, method, name);
        assert.equal(sent.path, path, name);
        assert.deepEqual(sent.query, [], name);
        assert.deepEqual(sent.json, json, name);
        assert.equal(sent.headers["api-key"], KEY);
        assert.equal(sent.headers["idempotency-key"], undefined);
    }
    assert.equal(requests.length, CALLS.length);
});

test("a null description is sent, a left out one is not", async (t) => {
    const { webhooks, requests } = await setup(t);
    await webhooks.updateEndpoint(ID, { description: null });
    await webhooks.updateEndpoint(ID, { description: undefined });
    assert.deepEqual(requests.map((r) => r.json), [{ description: null }, {}]);
});

test("listDeliveries sends only the filters it was given", async (t) => {
    const { webhooks, requests } = await setup(t);
    await webhooks.listDeliveries(ID, { limit: 50, cursor: "a+/=", status: "failed", eventType: "delivery.collected" });
    await webhooks.listDeliveries(ID, { status: "failed" });
    assert.deepEqual(requests.map((r) => r.query), [
        [["limit", "50"], ["cursor", "a+/="], ["status", "failed"], ["eventType", "delivery.collected"]],
        [["status", "failed"]],
    ]);
});

test("replay takes dates and texts, and `nextFrom` goes back as it came", async (t) => {
    const nextFrom = "2026-12-20T10:00:00.123Z";
    const { webhooks, requests } = await setup(t, (_, i) => ok({ queued: 500, nextFrom: i ? null : nextFrom }));
    const to = new Date("2026-12-21T00:00:00Z");
    let from = new Date("2026-12-20T00:00:00Z");
    while (from) ({ nextFrom: from } = await webhooks.replay(ID, { from, to, types: ["order.created"], scope: "undelivered" }));
    const rest = { to: "2026-12-21T00:00:00.000Z", types: ["order.created"], scope: "undelivered" };
    assert.deepEqual(requests.map((r) => [r.path, r.json]), [
        [`${E}/${ID}/replay`, { from: "2026-12-20T00:00:00.000Z", ...rest }],
        [`${E}/${ID}/replay`, { from: nextFrom, ...rest }],
    ]);
});

test("replay with a broken date rejects, and sends nothing", async (t) => {
    const { webhooks, requests } = await setup(t);
    const promise = webhooks.replay(ID, { from: new Date("no"), to: new Date() });
    await assert.rejects(promise, RangeError);
    assert.equal(requests.length, 0);
});

test("every documented code comes through with its status", async (t) => {
    const entries = Object.entries(WEBHOOK_ERROR_STATUS);
    const { webhooks } = await setup(t, (_, i) => problem(entries[i][1], entries[i][0]));
    for (const [code, status] of entries) {
        const err = await webhooks.getEndpoint(ID).catch((e) => e);
        assert.ok(isWaysdropError(err, code), code);
        assert.equal(err.statusCode, status);
        assert.equal(err.message, `Words about ${code}.`);
        assert.equal(err.correlationId, "call-1");
    }
});

test("a wrong field, a refused key and a used up quota are all readable", async (t) => {
    const errors = [{ field: "url", message: "url should not be empty" }];
    const quota = { limit: 100, remaining: 0, resetAt: "2026-12-30T00:00:00.000Z", resetIn: 60 };
    const replies = [
        problem(400, "VALIDATION_FAILED", {}, { errors }),
        problem(403, "FORBIDDEN", { reason: "API_KEY_STORE_SUSPENDED", nextStep: "Contact support." }),
        problem(429, "RATE_LIMITED", { reason: "QUOTA_EXCEEDED", quota }),
    ];
    const { webhooks } = await setup(t, (_, i) => replies[i]);
    const failure = () => webhooks.createEndpoint(body).catch((e) => e);

    assert.deepEqual((await failure()).errors, errors);
    const refused = await failure();
    assert.equal(refused.reason, "API_KEY_STORE_SUSPENDED");
    assert.equal(refused.nextStep, "Contact support.");
    assert.deepEqual(refused.errors, []);
    assert.deepEqual((await failure()).quota, quota);
});
