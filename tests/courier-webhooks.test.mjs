import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { CONTRACT_DIR } from "../contract/generate.mjs";
import {
    constructCourierEvent,
    COURIER_EVENT_TYPES,
    isWebhookSignatureError,
} from "../dist/courier.js";

const fixture = (name) =>
    readFileSync(`${CONTRACT_DIR}/fixtures/webhooks/v2/${name}.json`, "utf8");
const T = 1764064800;
const at = (now) => ({ now: () => now });
const sign = (secret, body, t = T) =>
    createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex");
const reason = (fn) => {
    try {
        fn();
        return "OK";
    } catch (err) {
        assert.ok(isWebhookSignatureError(err), String(err));
        return err.reason;
    }
};

test("the example in the contract", () => {
    const body = '{"id":"evt_1","type":"ping"}';
    const header = `t=${T},v1=2d8c9de56f2119e98f2d7a387ed72076c1ac7cc613657e59acbcd83540bc523f`;
    assert.deepEqual(
        constructCourierEvent(Buffer.from(body), header, "whsec_test_secret_1", at(T)),
        { id: "evt_1", type: "ping" },
    );
});

test("every case of the contract's signature file", () => {
    const { verification } = JSON.parse(fixture("signature"));
    assert.ok(verification.length > 20);
    for (const c of verification) {
        const got = reason(() =>
            constructCourierEvent(c.rawBody, c.header, c.secrets, {
                ...at(c.now),
                toleranceSeconds: c.toleranceSec,
            }),
        );
        assert.equal(got, c.expected, c.name);
    }
});

for (const type of COURIER_EVENT_TYPES) {
    test(`${type}: the event as sent, and refused when one byte changed`, () => {
        const body = Buffer.from(fixture(type));
        const header = `t=${T},v1=${sign("whsec_a", body)}`;
        const event = constructCourierEvent(body, header, "whsec_a", at(T));
        assert.equal(event.type, type);
        assert.deepEqual(event, JSON.parse(body));
        const changed = Buffer.from(body);
        changed[body.length >> 1] ^= 1;
        assert.equal(reason(() => constructCourierEvent(changed, header, "whsec_a", at(T))), "SIGNATURE_MISMATCH");
    });
}

test("while a secret changes, the old and the new one both work", () => {
    const body = "{}";
    const both = `t=${T},v1=${sign("whsec_new", body)},v1=${sign("whsec_old", body)}`;
    const check = (header, secrets) => reason(() => constructCourierEvent(body, header, secrets, at(T)));
    assert.equal(check(both, "whsec_new"), "OK");
    assert.equal(check(both, "whsec_old"), "OK");
    assert.equal(check(`t=${T},v1=${sign("whsec_old", body)}`, ["whsec_new", "whsec_old"]), "OK");
    assert.equal(check(both, ["whsec_new", undefined]), "OK");
    assert.equal(check(both, "whsec_other"), "SIGNATURE_MISMATCH");
    assert.equal(check(both, [undefined, ""]), "NO_SECRETS");
});

test("300 seconds old is accepted, 301 is not, and the time can't be changed", () => {
    const header = `t=${T},v1=${sign("s", "{}")}`;
    const check = (h, now) => reason(() => constructCourierEvent("{}", h, "s", at(now)));
    assert.equal(check(header, T + 300), "OK");
    assert.equal(check(header, T - 300), "OK");
    assert.equal(check(header, T + 301), "TIMESTAMP_OUT_OF_TOLERANCE");
    assert.equal(check(header.replace(T, T + 1000), T + 1000), "SIGNATURE_MISMATCH");
});

test("the header as Node gives it: one, none, or repeated", () => {
    const header = `t=${T},v1=${sign("s", "{}")}`;
    const check = (h) => reason(() => constructCourierEvent("{}", h, "s", at(T)));
    assert.equal(check([header]), "OK");
    assert.equal(check(undefined), "MISSING_HEADER");
    assert.equal(check([]), "MISSING_HEADER");
    assert.equal(check([header, header]), "MALFORMED_HEADER");
});

test("parsed JSON instead of the raw body says how to fix it", () => {
    assert.throws(() => constructCourierEvent({ id: "evt_1" }, "t=1,v1=a", "s"), /express\.raw/);
});

test("the website's test button: the contract's ping is one of the types", () => {
    const body = fixture("ping");
    const event = constructCourierEvent(body, `t=${T},v1=${sign("whsec_a", body)}`, "whsec_a", at(T));
    assert.ok(COURIER_EVENT_TYPES.includes("ping"));
    assert.equal(event.type, "ping");
    assert.equal(event.livemode, true);
    assert.equal(event.data.object.object, "ping");
    assert.ok(event.data.object.id && event.data.object.message);
});

test("a type this version does not know still comes through", () => {
    const body = '{"id":"evt_1","type":"job.something_new","data":{"object":{"x":1}}}';
    const event = constructCourierEvent(body, `t=${T},v1=${sign("whsec_a", body)}`, "whsec_a", at(T));
    assert.deepEqual(event, JSON.parse(body));
    assert.ok(!COURIER_EVENT_TYPES.includes(event.type));
});
