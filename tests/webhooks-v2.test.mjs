import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
    verifyWebhookV2,
    constructWebhookEventV2,
    isWebhookEventV2,
    WebhookSignatureError,
    isWebhookSignatureError,
    WEBHOOK_SIGNATURE_ERROR_REASONS,
    WEBHOOK_V2_DEFAULT_TOLERANCE_SECONDS,
    verifySignature,
} from "../dist/webhooks.js";
import * as root from "../dist/index.js";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const spec = JSON.parse(
    readFileSync(join(fixtures, "webhook-v2-signature.json"), "utf8"),
);
const server = JSON.parse(
    readFileSync(join(fixtures, "webhook-v2-server-vectors.json"), "utf8"),
);

const T = 1764064800;
const BODY = '{"id":"evt_1","type":"ping"}';
const S1 = "whsec_test_secret_1";
const S2 = "whsec_test_secret_2";
const SIG1 =
    "2d8c9de56f2119e98f2d7a387ed72076c1ac7cc613657e59acbcd83540bc523f";
const at = (sec) => ({ now: () => sec });

/** Independent signer (the server's algorithm), for generated cases. */
const sign = (secrets, t, body) =>
    [
        `t=${t}`,
        ...secrets.map(
            (s) =>
                "v1=" +
                crypto
                    .createHmac("sha256", s)
                    .update(Buffer.concat([Buffer.from(`${t}.`), Buffer.from(body)]))
                    .digest("hex"),
        ),
    ].join(",");

/** Runs fn and returns the reason it threw, or "OK". */
function outcome(fn) {
    try {
        fn();
        return "OK";
    } catch (err) {
        assert.ok(err instanceof WebhookSignatureError, String(err));
        return err.reason;
    }
}

test("reasons match the spec's six codes", () => {
    assert.deepEqual(
        [...WEBHOOK_SIGNATURE_ERROR_REASONS].sort(),
        [...spec.errorCodes].sort(),
    );
    assert.equal(WEBHOOK_V2_DEFAULT_TOLERANCE_SECONDS, spec.defaultToleranceSec);
});

for (const v of spec.signing) {
    test(`spec signing vector verifies: ${v.name}`, () => {
        verifyWebhookV2(v.rawBody, v.header, v.secrets, at(v.timestamp));
        assert.equal(sign(v.secrets, v.timestamp, v.rawBody), v.header);
    });
}

for (const v of spec.verification) {
    test(`spec verification vector: ${v.name} -> ${v.expected}`, () => {
        const opts = { toleranceSeconds: v.toleranceSec, now: () => v.now };
        assert.equal(
            outcome(() =>
                constructWebhookEventV2(v.rawBody, v.header, v.secrets, opts),
            ),
            v.expected,
        );
    });
}

for (const v of server.vectors) {
    test(`server-signer vector: ${v.name}`, () => {
        const bytes = Buffer.from(v.rawBodyHex, "hex");
        assert.equal(bytes.toString("utf8"), v.rawBody);
        // String, Buffer and a Uint8Array view at an offset all verify.
        const padded = new Uint8Array(bytes.length + 7);
        padded.set(bytes, 3);
        for (const body of [v.rawBody, bytes, padded.subarray(3, 3 + bytes.length)]) {
            verifyWebhookV2(body, v.header, v.secrets, at(v.timestamp));
        }
        // Each secret alone verifies (rotation in either direction).
        for (const s of v.secrets) {
            verifyWebhookV2(v.rawBody, v.header, s, at(v.timestamp));
        }
    });
}

test("tampered body is SIGNATURE_MISMATCH", () => {
    const header = `t=${T},v1=${SIG1}`;
    assert.equal(
        outcome(() => verifyWebhookV2(BODY + " ", header, S1, at(T))),
        "SIGNATURE_MISMATCH",
    );
    const flipped = Buffer.from(BODY);
    flipped[5] ^= 1;
    assert.equal(
        outcome(() => verifyWebhookV2(flipped, header, S1, at(T))),
        "SIGNATURE_MISMATCH",
    );
});

test("wrong secret is SIGNATURE_MISMATCH", () => {
    assert.equal(
        outcome(() =>
            verifyWebhookV2(BODY, `t=${T},v1=${SIG1}`, ["whsec_wrong"], at(T)),
        ),
        "SIGNATURE_MISMATCH",
    );
});

test("old and future timestamps are refused; the boundary is inclusive", () => {
    const header = `t=${T},v1=${SIG1}`;
    assert.equal(outcome(() => verifyWebhookV2(BODY, header, S1, at(T + 300))), "OK");
    assert.equal(outcome(() => verifyWebhookV2(BODY, header, S1, at(T - 300))), "OK");
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, header, S1, at(T + 301))),
        "TIMESTAMP_OUT_OF_TOLERANCE",
    );
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, header, S1, at(T - 301))),
        "TIMESTAMP_OUT_OF_TOLERANCE",
    );
    assert.equal(
        outcome(() =>
            verifyWebhookV2(BODY, header, S1, { toleranceSeconds: 10, now: () => T + 11 }),
        ),
        "TIMESTAMP_OUT_OF_TOLERANCE",
    );
    // Default clock: a header from 2025 is long expired.
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, header, S1)),
        "TIMESTAMP_OUT_OF_TOLERANCE",
    );
    // A current header with the default clock verifies.
    const nowSec = Math.floor(Date.now() / 1000);
    verifyWebhookV2(BODY, sign([S1], nowSec, BODY), S1);
});

test("the MAC covers t as sent: leading zeros are not the same t", () => {
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, `t=0${T},v1=${SIG1}`, S1, at(T))),
        "SIGNATURE_MISMATCH",
    );
    verifyWebhookV2(BODY, sign([S1], `0${T}`, BODY), S1, at(T));
});

test("rotation: header with two v1, either secret alone, or both secrets", () => {
    const header = sign([S1, S2], T, BODY);
    for (const secrets of [[S1], [S2], [S1, S2], [S2, S1], ["whsec_x", S2]]) {
        verifyWebhookV2(BODY, header, secrets, at(T));
    }
    // Header from before the rotation, receiver already holds both secrets.
    verifyWebhookV2(BODY, sign([S1], T, BODY), [S2, S1], at(T));
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, header, ["whsec_x", "whsec_y"], at(T))),
        "SIGNATURE_MISMATCH",
    );
});

test("malformed headers are MALFORMED_HEADER", () => {
    const cases = [
        "garbage",
        "t=",
        `v1=${SIG1}`,
        `t=${T}`,
        `t=${T},`,
        `,t=${T},v1=${SIG1}`,
        `t=${T},=x,v1=${SIG1}`,
        `t=${T},v1`,
        `t=-1,v1=${SIG1}`,
        `t=1.5,v1=${SIG1}`,
        `t=0x10,v1=${SIG1}`,
        `t=1234567890123,v1=${SIG1}`,
        `t=${T},t=${T},v1=${SIG1}`,
        `t= ${T},v1=${SIG1}`,
        `t=${T}, v1=${SIG1}`,
        `t=${T},v1=${SIG1.slice(1)}`,
        `t=${T},v1=${SIG1}0`,
        `t=${T},v1=${SIG1.toUpperCase()}`,
        `t=${T},v1=${"z".repeat(64)}`,
        `t=${T},v1=${SIG1},` + "x".repeat(1024),
        `t=${T},v1=${SIG1},x=\u00e9`, // non-ASCII byte
        `t=${T},v1=${SIG1},x=` + "\u00e9".repeat(300), // under 1024 characters, over 1024 bytes
    ];
    for (const h of cases) {
        assert.equal(outcome(() => verifyWebhookV2(BODY, h, S1, at(T))), "MALFORMED_HEADER", h);
    }
});

test("parsing: unknown schemes and bad v1 are skipped; at most 8 v1 are compared", () => {
    verifyWebhookV2(BODY, `v2=ab,t=${T},x=y,v1=${"0".repeat(64)},v1=${SIG1}`, S1, at(T));
    const decoys = Array.from({ length: 8 }, () => `v1=${"0".repeat(64)}`);
    assert.equal(
        outcome(() =>
            verifyWebhookV2(BODY, [`t=${T}`, ...decoys, `v1=${SIG1}`].join(","), S1, at(T)),
        ),
        "SIGNATURE_MISMATCH",
    );
    verifyWebhookV2(BODY, [`t=${T}`, ...decoys.slice(1), `v1=${SIG1}`].join(","), S1, at(T));
});

test("check order: header, then secrets, then format, then time, then MAC", () => {
    assert.equal(outcome(() => verifyWebhookV2(BODY, undefined, [], at(T))), "MISSING_HEADER");
    assert.equal(outcome(() => verifyWebhookV2(BODY, null, S1, at(T))), "MISSING_HEADER");
    assert.equal(outcome(() => verifyWebhookV2(BODY, "", S1, at(T))), "MISSING_HEADER");
    assert.equal(outcome(() => verifyWebhookV2(BODY, "garbage", [], at(T))), "NO_SECRETS");
    for (const none of [undefined, null, "", [""], []]) {
        assert.equal(
            outcome(() => verifyWebhookV2(BODY, `t=${T},v1=${SIG1}`, none, at(T))),
            "NO_SECRETS",
        );
    }
    assert.equal(
        outcome(() => verifyWebhookV2(BODY, `t=1,v1=${"0".repeat(64)}`, S1, at(T))),
        "TIMESTAMP_OUT_OF_TOLERANCE",
    );
});

test("bad options are a RangeError, not a pass", () => {
    const h = `t=${T},v1=${SIG1}`;
    for (const opts of [
        { toleranceSeconds: -1, now: () => T },
        { toleranceSeconds: Number.NaN, now: () => T },
        { toleranceSeconds: Number.POSITIVE_INFINITY, now: () => T },
        { now: () => Number.NaN },
    ]) {
        assert.throws(() => verifyWebhookV2(BODY, h, S1, opts), RangeError);
    }
});

test("errors never carry the secret, the header or the body", () => {
    const secret = "whsec_do_not_leak_me";
    const header = `t=${T},v1=${SIG1}`;
    try {
        verifyWebhookV2("secret body text", header, secret, at(T));
        assert.fail("should throw");
    } catch (err) {
        const text = `${err.message} ${err.stack} ${JSON.stringify(err)}`;
        for (const s of [secret, SIG1, "secret body text"]) assert.ok(!text.includes(s));
        assert.equal(err.name, "WebhookSignatureError");
        assert.ok(isWebhookSignatureError(err));
        assert.ok(isWebhookSignatureError(err, "SIGNATURE_MISMATCH"));
        assert.ok(!isWebhookSignatureError(err, "NO_SECRETS"));
    }
});

test("constructWebhookEventV2 returns the parsed, typed event", () => {
    const ping = spec.signing.find((v) => v.name === "ping-fixture-body");
    const event = constructWebhookEventV2(
        Buffer.from(ping.rawBody),
        ping.header,
        ping.secrets,
        at(ping.timestamp),
    );
    assert.equal(event.type, "ping");
    assert.ok(isWebhookEventV2(event, "ping"));
    assert.ok(!isWebhookEventV2(event, "delivery.created"));
    assert.equal(event.data.object.object, "ping");
    assert.equal(event.sequence, 24);
});

test("constructWebhookEventV2: signed but not JSON is INVALID_JSON", () => {
    for (const body of ["not json", "", "{", '{"id":"e"} x', "\uFEFF{}"]) {
        assert.equal(
            outcome(() => constructWebhookEventV2(body, sign([S1], T, body), S1, at(T))),
            "INVALID_JSON",
            body,
        );
    }
});

test("constructWebhookEventV2 verifies before parsing", () => {
    assert.equal(
        outcome(() =>
            constructWebhookEventV2("not json", `t=${T},v1=${SIG1}`, S1, at(T)),
        ),
        "SIGNATURE_MISMATCH",
    );
});

test("property: random bodies, secrets and times round-trip; any change fails", () => {
    // Seeded so a failure is reproducible. 300 cases.
    let seed = 0x5eed;
    const rnd = (n) => {
        seed = (seed * 1103515245 + 12345) >>> 0;
        return seed % n;
    };
    const bytes = (n) => Buffer.from(Array.from({ length: n }, () => rnd(256)));
    for (let i = 0; i < 300; i++) {
        const body = bytes(rnd(512));
        const secrets = Array.from({ length: 1 + rnd(3) }, () =>
            "whsec_" + bytes(32).toString("base64url"),
        );
        const t = rnd(2 ** 31);
        const header = sign(secrets, t, body);
        const skew = rnd(601) - 300;
        verifyWebhookV2(body, header, secrets[rnd(secrets.length)], at(t + skew));

        if (body.length > 0) {
            const tampered = Buffer.from(body);
            tampered[rnd(body.length)] ^= 1 << rnd(8);
            assert.equal(
                outcome(() => verifyWebhookV2(tampered, header, secrets, at(t))),
                "SIGNATURE_MISMATCH",
            );
        }
        assert.equal(
            outcome(() => verifyWebhookV2(Buffer.concat([body, Buffer.from([rnd(256)])]), header, secrets, at(t))),
            "SIGNATURE_MISMATCH",
        );
        assert.equal(
            outcome(() => verifyWebhookV2(body, header, secrets[0] + "x", at(t))),
            "SIGNATURE_MISMATCH",
        );
        assert.equal(
            outcome(() => verifyWebhookV2(body, header.replace(`t=${t}`, `t=${t + 1}`), secrets, at(t))),
            "SIGNATURE_MISMATCH",
        );
    }
});

test("the legacy verifySignature is unchanged and both live on the root export", () => {
    const key = "wsp_staging_" + "a".repeat(64);
    const sig = crypto.createHmac("sha256", key).update(BODY).digest("hex");
    assert.equal(verifySignature(BODY, sig, key), true);
    assert.equal(verifySignature(BODY, `t=${T},v1=${sig}`, key), false);
    assert.equal(root.verifyWebhookV2, verifyWebhookV2);
    assert.equal(root.WebhookSignatureError, WebhookSignatureError);
});

test("delivery method: known, null and unknown values all come through", () => {
    for (const method of ["store", null, "drone"]) {
        const body = JSON.stringify({
            id: "evt_m",
            type: "delivery.collected",
            data: { object: { object: "delivery", id: "d1", method } },
        });
        const event = constructWebhookEventV2(body, sign([S1], T, body), S1, at(T));
        assert.equal(event.data.object.method, method);
    }
});
