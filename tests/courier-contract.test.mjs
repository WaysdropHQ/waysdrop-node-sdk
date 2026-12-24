/**
 * Every method of `CourierClient` against `contract/courier/openapi/courier-api.yaml`:
 * each is really called, and what arrives is compared with the contract.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
    answerOf,
    bodyOf,
    CONTRACT_FILE,
    deref,
    errorCodesOf,
    eventsOf,
    generate,
    operationsOf,
    OUTPUT_FILE,
    readContract,
} from "../contract/generate.mjs";
import {
    CourierClient,
    COURIER_ERROR_STATUS,
    COURIER_EVENT_TYPES,
} from "../dist/courier.js";
import { stubServer, TEST_KEY } from "./support/stub-server.mjs";

const require = createRequire(import.meta.url);
const { parse } = require("../contract/lib/yaml.cjs");
const { Validator } = require("../contract/lib/jsonschema.cjs");

const contract = readContract();
const operations = operationsOf(contract);
const validator = new Validator((file) => {
    const text = readFileSync(file, "utf8");
    return file.endsWith(".yaml") ? parse(text) : JSON.parse(text);
});
const problems = (value, schema) =>
    validator.validate(value, CONTRACT_FILE, schema.$ref.replace("#", ""));

const IMAGE = Buffer.from("not a real image");
/** What `fetch` adds by itself. */
const FETCH_HEADERS = new Set([
    "host", "connection", "accept-language", "sec-fetch-mode", "user-agent",
    "accept-encoding", "content-length", "transfer-encoding",
]);

test("src/courier/contract.ts is what the contract gives", () => {
    assert.equal(
        readFileSync(OUTPUT_FILE, "utf8"),
        generate(contract),
        "run `npm run contract`",
    );
});

test("the client has exactly the operations of the contract", () => {
    const methods = Object.getOwnPropertyNames(CourierClient.prototype)
        .filter((name) => name !== "constructor");
    assert.equal(operations.length, 29);
    assert.deepEqual(methods.sort(), operations.map((o) => o.name).sort());
});

test("the error codes and event types are those of the contract", () => {
    const { enum: codes } = contract.components.schemas.CourierErrorCode;
    assert.deepEqual(Object.keys(COURIER_ERROR_STATUS), codes);
    for (const { code, status } of errorCodesOf(contract)) {
        assert.equal(COURIER_ERROR_STATUS[code], status);
    }
    assert.equal(COURIER_EVENT_TYPES.length, 10);
    assert.deepEqual([...COURIER_EVENT_TYPES], eventsOf(contract).map((e) => e.type));
});

for (const { name, method, path, operation } of operations) {
    test(`${name}: ${method} ${path}`, async (t) => {
        const answer = answerOf(operation);
        const { requests, baseUrl } = await stubServer(t, () => ({
            status: answer.status,
            body: answer.example,
        }));
        const client = new CourierClient({ apiKey: TEST_KEY, baseUrl });

        const parameters = (operation.parameters ?? []).map((p) => deref(contract, p));
        const inside = (where) => parameters.filter((p) => p.in === where);
        const ids = inside("path").map((p) => p.schema.example);
        const query = Object.fromEntries(
            inside("query").map((p) => [p.name, p.schema.example]),
        );
        const body = bodyOf(operation);
        const isForm = body?.type === "multipart/form-data";
        const sent = body && (isForm ? { ...body.example, file: IMAGE } : body.example);

        const result = await client[name](
            ...ids,
            ...(body ? [sent] : []),
            ...(inside("query").length ? [query] : []),
        );

        // The answer: its `data`, whole and unchanged.
        assert.deepEqual(result, answer.example.data);
        assert.deepEqual(problems(result, answer.schema), []);

        // The request.
        assert.equal(requests.length, 1);
        const [got] = requests;
        assert.equal(got.method, method);
        const expected = inside("path").reduce(
            (at, p) => at.replace(`{${p.name}}`, p.schema.example),
            path,
        );
        assert.equal(got.path, expected);
        assert.deepEqual(
            got.query.sort(),
            Object.entries(query).map(([k, v]) => [k, String(v)]).sort(),
        );

        // The headers: the key, and an Idempotency-Key exactly where the contract has one.
        const { "api-key": key, "idempotency-key": idempotencyKey, ...others } = got.headers;
        assert.equal(key, TEST_KEY);
        const keyed = inside("header").find((p) => p.name === "Idempotency-Key");
        if (keyed) assert.match(idempotencyKey, new RegExp(keyed.schema.pattern));
        else assert.equal(idempotencyKey, undefined);
        assert.equal(others.accept, "application/json");
        const extra = Object.keys(others).filter((h) => !FETCH_HEADERS.has(h));
        assert.deepEqual(extra.sort(), body ? ["accept", "content-type"] : ["accept"]);

        // The body.
        if (!body) return assert.equal(got.raw.length, 0);
        assert.equal(others["content-type"].split(";")[0], body.type);
        if (!isForm) {
            assert.deepEqual(got.json, body.example);
            return assert.deepEqual(problems(got.json, body.schema), []);
        }
        const { file, ...fields } = Object.fromEntries(got.form);
        assert.deepEqual(Buffer.from(await file.arrayBuffer()), IMAGE);
        assert.deepEqual({ ...fields, file: body.example.file }, body.example);
        assert.deepEqual(problems({ ...fields, file: "" }, body.schema), []);
    });
}
