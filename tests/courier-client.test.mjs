import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { CourierClient, CourierError, isCourierError } from "../dist/courier.js";
import { retryWait } from "../dist/courier/http.js";
import { apiError, ok, stubServer, TEST_KEY } from "./support/stub-server.mjs";

const JOB = "0193b2f4-0000-7000-8000-00000000d001";
const STOP = "0193b2f4-0000-7000-8000-00000000c001";
const RIDER = "0193b2f4-0000-7000-8000-00000000a101";
const accept = (client, options) => client.acceptJob(JOB, { riderId: RIDER }, options);
const NOW = { "Retry-After": "0" };

async function setup(t, answer, options = {}) {
    t.mock.method(Math, "random", () => 0); // no random part, so the tests are quick
    const server = await stubServer(t, answer);
    const client = new CourierClient({
        apiKey: TEST_KEY,
        baseUrl: server.baseUrl,
        ...options,
    });
    return { client, requests: server.requests };
}

/** Answers with each of `replies` in turn. */
const inTurn = (...replies) => (_request, index) => replies[index];

async function failure(promise) {
    try {
        await promise;
    } catch (err) {
        return err;
    }
    return assert.fail("it did not fail");
}

// ------------------------------------------------------------- the client

test("the key chooses the address, and baseUrl can replace it", async () => {
    const hosts = [];
    const fetch = async (url) => {
        hosts.push(new URL(url).origin);
        return Response.json({ success: true, message: "", data: {} });
    };
    const secret = "0".repeat(64);
    for (const [kind, baseUrl] of [
        ["test"], ["live"], ["staging"], ["test", "https://other.example.com/"],
    ]) {
        await new CourierClient({ apiKey: `wsc_${kind}_${secret}`, baseUrl, fetch }).getCourierAccount();
    }
    assert.deepEqual(hosts, [
        "https://api.waysdrop.com",
        "https://api.waysdrop.com",
        "https://staging-api.waysdrop.com",
        "https://other.example.com",
    ]);
});

test("a wrong key is refused at once, and never repeated in the error", () => {
    const wrong = [
        [undefined, /missing/],
        ["", /missing/],
        ["wsp_live_secretsecret", /merchant key/],
        ["wsc_test_secretsecret\n", /not a courier key/],
        ["Bearer wsc_test_secretsecret", /not a courier key/],
    ];
    for (const [apiKey, words] of wrong) {
        assert.throws(() => new CourierClient({ apiKey }), (err) => {
            assert.match(err.message, words);
            return err instanceof TypeError && !err.message.includes("secretsecret");
        });
    }
});

test("the key is only sent over https, or to this computer", () => {
    for (const baseUrl of ["http://api.example.com", "ftp://x.example.com", "api.example.com", "https://a:b@x.example.com"]) {
        assert.throws(() => new CourierClient({ apiKey: TEST_KEY, baseUrl }), TypeError);
    }
    for (const baseUrl of ["http://localhost:3000", "http://127.0.0.1:1", "http://[::1]:1"]) {
        assert.ok(new CourierClient({ apiKey: TEST_KEY, baseUrl }));
    }
});

test("wrong settings are refused", () => {
    for (const bad of [{ timeout: 0 }, { timeout: NaN }, { timeout: 2 ** 31 }, { maxRetries: -1 }, { maxRetries: 1.5 }]) {
        assert.throws(() => new CourierClient({ apiKey: TEST_KEY, ...bad }), TypeError);
    }
});

test("it refuses to run in a web page", (t) => {
    globalThis.window = { document: {} };
    t.after(() => delete globalThis.window);
    assert.throws(() => new CourierClient({ apiKey: TEST_KEY }), /server only/);
});

test("the key is not in the client or in any error", async (t) => {
    const leaky = async (_url, init) => {
        throw Object.assign(new Error(`failed: ${JSON.stringify(init.headers)}`), { code: TEST_KEY });
    };
    const { client } = await setup(t, () => "drop", { maxRetries: 0 });
    const errors = [
        await failure(client.getCourierAccount()),
        await failure(new CourierClient({ apiKey: TEST_KEY, fetch: leaky, maxRetries: 0 }).getCourierAccount()),
    ];
    for (const thing of [client, ...errors]) {
        const text = inspect(thing, { depth: null, showHidden: true }) + JSON.stringify(thing) + thing.stack;
        assert.ok(!text.includes(TEST_KEY));
    }
});

test("an id that would reach another address is refused before anything is sent", async (t) => {
    const { client, requests } = await setup(t, () => ok({}));
    for (const id of ["", "..", "a/b", "a?b", null, undefined]) {
        assert.ok((await failure(client.getJob(id))) instanceof TypeError, String(id));
    }
    assert.equal(requests.length, 0);
});

test("a redirect is not followed: it would carry the key along", async (t) => {
    const other = await stubServer(t, () => ok({}));
    const { client } = await setup(t, () => ({
        status: 307, headers: { Location: `${other.baseUrl}/api/courier/me` }, body: "",
    }));
    const err = await failure(client.getCourierAccount());
    assert.equal(err.code, "UNEXPECTED_RESPONSE");
    assert.equal(err.statusCode, 307);
    assert.equal(other.requests.length, 0);
});

// ----------------------------------------------------------------- errors

test("an error of the API has all its parts", async (t) => {
    const reply = apiError(422, "CODE_INVALID", { attemptsLeft: 3 });
    const { client, requests } = await setup(t, () => reply);
    const err = await failure(
        client.completeStop(STOP, { riderId: RIDER, location: { lat: 1, lon: 2 }, code: "0000" }, { idempotencyKey: "k-1" }),
    );
    assert.ok(err instanceof CourierError && err instanceof Error);
    assert.equal(err.name, "CourierError");
    assert.equal(err.operation, "completeStop");
    assert.equal(err.code, "CODE_INVALID");
    assert.equal(err.statusCode, 422);
    assert.equal(err.message, "Words about CODE_INVALID.");
    assert.equal(err.nextStep, "What to do about CODE_INVALID.");
    assert.equal(err.details.attemptsLeft, 3);
    assert.equal(err.correlationId, reply.body.correlationId);
    assert.equal(err.retryAfterSeconds, null);
    assert.equal(err.idempotencyKey, "k-1");
    assert.ok(isCourierError(err) && isCourierError(err, "CODE_INVALID"));
    assert.ok(!isCourierError(err, "CODE_LOCKED") && !isCourierError(new Error("x")));
    assert.equal(requests.length, 1);
});

test("a code from a newer API is passed on, and the wait can come from the details", async (t) => {
    const { client } = await setup(t, inTurn(
        apiError(418, "SOMETHING_NEW"),
        apiError(423, "CODE_LOCKED", { retryAfterSeconds: 600 }),
    ));
    const first = await failure(client.getCourierAccount());
    assert.deepEqual([first.code, first.statusCode], ["SOMETHING_NEW", 418]);
    assert.equal(first.idempotencyKey, null);
    assert.equal((await failure(client.getCourierAccount())).retryAfterSeconds, 600);
});

test("an answer that is not from the API is one clear error, without its text", async (t) => {
    const html = "<html>SECRET PAGE</html>";
    const { client } = await setup(t, inTurn(
        { status: 502, body: html, headers: { "X-Correlation-Id": "abc-12345" } },
        { status: 200, body: html },
        { status: 200, body: "null" },
        { status: 404, body: { message: "Not found" } },
    ), { maxRetries: 0 });
    const statuses = [];
    for (let i = 0; i < 4; i++) {
        const err = await failure(client.getCourierAccount());
        assert.equal(err.code, "UNEXPECTED_RESPONSE");
        assert.ok(!inspect(err).includes("SECRET PAGE"));
        statuses.push(err.statusCode);
        if (i === 0) assert.equal(err.correlationId, "abc-12345");
    }
    assert.deepEqual(statuses, [502, 200, 200, 404]);
});

test("values a newer API sends are given as they are", async (t) => {
    const job = { object: "job", id: JOB, status: "TELEPORTED", actions: ["BEAM_UP"], extra: { new: true } };
    const { client } = await setup(t, () => ok(job));
    assert.deepEqual(await client.getJob(JOB), job);
});

// ---------------------------------------------------- retries, idempotency

test("a write is sent again with the same key and body", async (t) => {
    const { client, requests } = await setup(t, inTurn(
        "drop",
        apiError(503, "SERVICE_BUSY", {}, NOW),
        ok({ status: "ASSIGNED" }),
    ));
    assert.deepEqual(await accept(client), { status: "ASSIGNED" });
    assert.equal(requests.length, 3);
    const keys = new Set(requests.map((r) => r.headers["idempotency-key"]));
    assert.equal(keys.size, 1);
    assert.match([...keys][0], /^[0-9a-f-]{36}$/);
    assert.equal(new Set(requests.map((r) => r.raw.toString())).size, 1);
});

test("each action gets its own key, and the caller's key is used when given", async (t) => {
    const { client, requests } = await setup(t, () => ok({}));
    await accept(client);
    await accept(client);
    await accept(client, { idempotencyKey: "accept:42" });
    const [a, b, c] = requests.map((r) => r.headers["idempotency-key"]);
    assert.notEqual(a, b);
    assert.equal(c, "accept:42");
    for (const idempotencyKey of ["", "has space", "x".repeat(256), "line\nbreak"]) {
        assert.ok((await failure(accept(client, { idempotencyKey }))) instanceof TypeError);
    }
    assert.equal(requests.length, 3);
});

test("a failed server, a proxy and our own first try are waited for: same key, same body", async (t) => {
    const page = (status) => ({ status, body: "<html></html>", headers: NOW });
    const again = [
        apiError(500, "INTERNAL_ERROR", {}, NOW),
        apiError(409, "IDEMPOTENCY_REQUEST_IN_PROGRESS", {}, NOW),
        page(500), page(502), page(503), page(504),
    ];
    const { client, requests } = await setup(t, inTurn(...again.flatMap((e) => [e, ok({ status: "ASSIGNED" })])));
    for (let i = 0; i < again.length; i++) {
        assert.deepEqual(await accept(client), { status: "ASSIGNED" });
        const [first, second] = requests.slice(i * 2);
        assert.ok(first.headers["idempotency-key"]);
        assert.equal(second.headers["idempotency-key"], first.headers["idempotency-key"]);
        assert.ok(second.raw.equals(first.raw));
    }
    assert.equal(requests.length, again.length * 2);
});

test("no other error is sent again: 4xx, another 500, and a code that is used up", async (t) => {
    const never = [
        [400, "VALIDATION_FAILED"], [401, "API_KEY_INVALID"], [403, "API_KEY_SCOPE_REQUIRED"],
        [404, "OFFER_NOT_FOUND"], [409, "ALREADY_ASSIGNED"], [409, "CODE_UNAVAILABLE"],
        [422, "TOO_FAR_FROM_STOP"], [423, "CODE_LOCKED"], [500, "SOMETHING_NEW"], [503, "CODE_UNAVAILABLE"],
    ];
    const { client, requests } = await setup(t, (_r, i) => apiError(...never[i], { retryAfterSeconds: 0 }, NOW));
    for (const [, code] of never) assert.equal((await failure(accept(client))).code, code);
    assert.equal(requests.length, never.length);
});

test("it stops after maxRetries, and the error has the key to go on with", async (t) => {
    const { client, requests } = await setup(t, () => apiError(429, "RATE_LIMITED", { limit: "calls" }, NOW));
    const err = await failure(accept(client));
    assert.equal(err.code, "RATE_LIMITED");
    assert.equal(err.details.limit, "calls");
    assert.equal(requests.length, 3);
    assert.equal(err.idempotencyKey, requests[0].headers["idempotency-key"]);

    const once = await setup(t, () => apiError(429, "RATE_LIMITED", {}, NOW), { maxRetries: 0 });
    await failure(accept(once.client));
    assert.equal(once.requests.length, 1);
});

test("the wait: Retry-After, doubled each time, a random part, at most a minute", () => {
    const wait = (over, retries = 0, random = 0) =>
        retryWait({ code: "RATE_LIMITED", statusCode: 429, retryAfterSeconds: null, ...over }, retries, random);
    assert.equal(wait({}), 0.5);
    assert.equal(wait({}, 1), 1);
    assert.equal(wait({ retryAfterSeconds: 10 }, 0, 0.25), 10.25);
    assert.equal(wait({ retryAfterSeconds: 10 }, 1), 20);
    assert.equal(wait({ retryAfterSeconds: 40 }, 1), 60);
    assert.equal(wait({ retryAfterSeconds: 61 }), null);
    for (const statusCode of [500, 502, 503, 504]) {
        assert.equal(wait({ code: "UNEXPECTED_RESPONSE", statusCode }), 0.5);
    }
    for (const statusCode of [200, 307, 404]) {
        assert.equal(wait({ code: "UNEXPECTED_RESPONSE", statusCode }), null);
    }
    assert.equal(wait({ code: "INTERNAL_ERROR", statusCode: 500 }, 1), 1);
    assert.equal(wait({ code: "IDEMPOTENCY_REQUEST_IN_PROGRESS", statusCode: 409, retryAfterSeconds: 2 }), 2);
    assert.equal(wait({ code: "CONNECTION_FAILED", statusCode: null }), 0.5);
});

test("Retry-After is waited out", async (t) => {
    const { client } = await setup(t, inTurn(apiError(429, "RATE_LIMITED", {}, { "Retry-After": "1" }), ok({})));
    const start = performance.now();
    await client.getCourierAccount();
    assert.ok(performance.now() - start >= 990);
});

test("no answer in time, and no connection, are errors with a next step", async (t) => {
    const { client, requests } = await setup(t, inTurn("hang", "drop"), { maxRetries: 0 });
    const late = await failure(accept(client, { timeout: 50 }));
    assert.equal(late.code, "REQUEST_TIMED_OUT");
    assert.equal(late.statusCode, null);
    assert.match(late.nextStep, /same `idempotencyKey`/);
    assert.equal(late.idempotencyKey, requests[0].headers["idempotency-key"]);
    const lost = await failure(client.getCourierAccount());
    assert.equal(lost.code, "CONNECTION_FAILED");
    assert.doesNotMatch(lost.nextStep, /idempotencyKey/);
});

test("a signal stops the call and the wait between tries", async (t) => {
    const { client, requests } = await setup(t, inTurn("hang", apiError(429, "RATE_LIMITED", {}, { "Retry-After": "30" })));
    const why = new Error("the user left");
    for (let i = 1; i <= 2; i++) {
        const controller = new AbortController();
        setTimeout(() => controller.abort(why), 60);
        assert.equal(await failure(client.getJob(JOB, { signal: controller.signal })), why);
        assert.equal(requests.length, i);
    }
    assert.equal(await failure(client.getJob(JOB, { signal: AbortSignal.abort(why) })), why);
    assert.equal(requests.length, 2);
});

test("correlationId goes along", async (t) => {
    const { client, requests } = await setup(t, () => ok({}));
    await client.getCourierAccount({ correlationId: "my-call-0001" });
    assert.equal(requests[0].headers["x-correlation-id"], "my-call-0001");
    assert.ok((await failure(client.getCourierAccount({ correlationId: "a\nb" }))) instanceof TypeError);
});

// ------------------------------------------------------------------ lists

const pages = {
    "": { items: [1, 2], page: { limit: 2, nextCursor: "c2" } },
    c2: { items: [], page: { limit: 2, nextCursor: "c3" } },
    c3: { items: [3], page: { limit: 2, nextCursor: null } },
};
const byCursor = ({ query }) => ok(pages[new Map(query).get("cursor") ?? ""]);

test("a list gives every item, page after page, with the same filters", async (t) => {
    const { client, requests } = await setup(t, byCursor);
    const all = [];
    for await (const job of client.listJobs({ state: "PAST", limit: 2 })) all.push(job);
    assert.deepEqual(all, [1, 2, 3]);
    assert.deepEqual(requests.map((r) => r.query), [
        [["state", "PAST"], ["limit", "2"]],
        [["state", "PAST"], ["limit", "2"], ["cursor", "c2"]],
        [["state", "PAST"], ["limit", "2"], ["cursor", "c3"]],
    ]);
});

test("a list gives one page when awaited, asks only when used, and stops early", async (t) => {
    const { client, requests } = await setup(t, byCursor);
    const list = client.listRiders({ limit: undefined });
    assert.equal(requests.length, 0);
    assert.deepEqual(await list, pages[""]);
    assert.deepEqual(await client.listVehicles({ cursor: "c3" }), pages.c3);
    for await (const _ of client.listJobRequests()) break;
    assert.equal(requests.length, 3);
    assert.deepEqual(requests[0].query, []);
});

test("a list that fails rejects, on any page", async (t) => {
    const { client } = await setup(t, (request, i) =>
        i === 1 ? apiError(400, "INVALID_CURSOR") : byCursor(request));
    const seen = [];
    const err = await failure((async () => {
        for await (const x of client.listJobs()) seen.push(x);
    })());
    assert.ok(isCourierError(err, "INVALID_CURSOR"));
    assert.deepEqual(seen, [1, 2]);
});

// ------------------------------------------------------------------ files

test("a file can be bytes, a Blob, a stream or a path, and is sent again whole", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "courier-sdk-"));
    t.after(() => rm(dir, { recursive: true }));
    const path = join(dir, "private-name.jpg");
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2]);
    await writeFile(path, bytes);

    const { client, requests } = await setup(t, (_r, i) =>
        i % 2 ? ok({ imageUrl: "https://x" }, 201) : apiError(503, "SERVICE_BUSY", {}, NOW));
    const files = [bytes, new Uint8Array(bytes), new Blob([bytes]), createReadStream(path), new Blob([bytes]).stream(), { path }];
    for (const file of files) await client.uploadVehiclePhoto({ file });
    assert.equal(requests.length, files.length * 2);
    for (const { form, raw } of requests) {
        const file = form.get("file");
        assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes);
        assert.equal(file.name, "image");
        assert.ok(!raw.includes("private-name"));
    }
});

test("a file over 9 MB, a missing file and a wrong value are refused before sending", async (t) => {
    const { client, requests } = await setup(t, () => ok({}));
    let given = 0;
    async function* endless() {
        for (;;) {
            given++;
            yield new Uint8Array(1024 * 1024);
        }
    }
    const big = await failure(client.uploadVehiclePhoto({ file: endless() }));
    assert.ok(isCourierError(big, "UPLOAD_TOO_LARGE"));
    assert.equal(big.statusCode, null);
    assert.equal(given, 10);
    assert.equal((await failure(client.uploadVehiclePhoto({ file: { path: "/no/such/file.jpg" } }))).code, "ENOENT");
    // A bare string is refused: it could be a path that came from a user.
    for (const file of ["photo.jpg", undefined, {}, 42]) {
        assert.ok((await failure(client.uploadVehiclePhoto({ file }))) instanceof TypeError);
    }
    assert.equal(requests.length, 0);
});
