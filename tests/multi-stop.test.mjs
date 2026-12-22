import test from "node:test";
import assert from "node:assert/strict";
import { WaysdropClient } from "../dist/client.js";
import {
    WaysdropError,
    isWaysdropError,
    MULTI_STOP_ERROR_STATUS,
    RecipientPhoneRequiredError,
} from "../dist/errors.js";
import { minorUnits, parseMinorUnits } from "../dist/money.js";

const API_KEY = "wsp_staging_" + "a".repeat(64);
const BASE = "https://staging-api.waysdrop.com";
const money = (amountMinor, currency = "NGN") => ({ amountMinor, currency });

/** A fetch that answers `status` + `payload` and records each call. */
function stubFetch(status, payload, headers = {}) {
    const calls = [];
    const fn = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify(payload), {
            status,
            headers: { "Content-Type": "application/json", ...headers },
        });
    };
    return { fn, calls };
}

/** The `/api/*` error body (legacy envelope, machine code in `details.code`). */
const apiError = (statusCode, message, details) => ({
    statusCode,
    correlationId: "corr-1",
    method: "POST",
    timestamp: "2026-12-10T10:00:00.000Z",
    path: "/api/deliveries",
    url: `${BASE}/api/deliveries`,
    message,
    details,
    health: `${BASE}/health/status`,
});

const STOPS = {
    pickups: [
        {
            ref: "shop",
            address: { address: "12 Allen Avenue, Ikeja, Lagos" },
            packages: [
                { ref: "p1", packageId: "0193b2f4-0000-7000-8000-0000000000a1" },
                { ref: "p2", packageId: "0193b2f4-0000-7000-8000-0000000000a2" },
            ],
        },
    ],
    dropoffs: [
        {
            address: { address: "45 Admiralty Way, Lekki, Lagos" },
            recipient: { name: "Ada Obi", phone: "+2348000000000" },
            packageRefs: ["p1"],
        },
        {
            address: { address: "7 Awolowo Road, Ikoyi, Lagos" },
            recipient: { name: "Tunde Bello", phone: "+2348000000001" },
            packageRefs: ["p2"],
            payOnDelivery: { amount: money("1500000") },
        },
    ],
};

const QUOTE = {
    quoteId: "0193b2f4-0000-7000-8000-00000000q001",
    expiresAt: "2026-12-10T10:15:00.000Z",
    currency: "NGN",
    routeType: "INTER_CITY",
    fleetTypeId: null,
    urgency: null,
    slot: null,
    plan: {
        version: 1,
        algorithm: "insertion+2opt",
        stops: [
            {
                ref: "p0",
                position: 0,
                kind: "PICKUP",
                status: "PENDING",
                inputRef: "shop",
                address: { addressLine1: "12 Allen Avenue", lat: 6.6018, lng: 3.3515 },
                serviceS: 300,
                packageIds: ["0193b2f4-0000-7000-8000-0000000000a1"],
            },
            {
                ref: "d1",
                position: 1,
                kind: "DROPOFF",
                status: "PENDING",
                pickupRefs: ["p0"],
                address: { addressLine1: "7 Awolowo Road", lat: 6.45, lng: 3.43 },
                serviceS: 180,
                feeShare: money("312500"),
                packageIds: ["0193b2f4-0000-7000-8000-0000000000a2"],
            },
            {
                ref: "d0",
                position: 2,
                kind: "DROPOFF",
                status: "PENDING",
                pickupRefs: ["p0"],
                address: { addressLine1: "45 Admiralty Way", lat: 6.44, lng: 3.47 },
                serviceS: 180,
                feeShare: money("437500"),
                packageIds: ["0193b2f4-0000-7000-8000-0000000000a1"],
            },
        ],
        legs: [
            { seq: 0, fromRef: "p0", toRef: "d1", distanceM: 21000, durationS: 2400, source: "google" },
            { seq: 1, fromRef: "d1", toRef: "d0", distanceM: 6000, durationS: 900, source: "google" },
        ],
        totalDistanceM: 27000,
        etaS: 3780,
        degraded: false,
        optimizedSavingsM: 4200,
    },
    priceLines: [
        { code: "DISTANCE", label: "Distance", amount: money("650000") },
        { code: "EXTRA_STOPS", label: "Extra stops", amount: money("100000") },
    ],
    total: money("750000"),
    perStopShare: [
        { ref: "d0", amount: money("437500") },
        { ref: "d1", amount: money("312500") },
    ],
    courier: { matching: "ANYONE", courierProfileIds: [] },
    feePayer: { payer: "CREATOR", creatorDue: money("750000"), recipientDue: money("0") },
};

const STOP = (sequence, kind, status, extra = {}) => ({
    object: "delivery_stop",
    id: `0193b2f4-0000-7000-8000-00000000500${sequence}`,
    deliveryId: "0193b2f4-0000-7000-8000-00000000d001",
    trackingId: "P2P-7Q2K9X",
    sequence,
    kind,
    status,
    address: {
        id: `0193b2f4-0000-7000-8000-00000000a00${sequence}`,
        label: null,
        addressLine1: "Somewhere",
        addressLine2: null,
        floor: null,
        state: "Lagos",
        region: "Lagos",
        country: "Nigeria",
        countryCode: "NG",
        zipCode: null,
        lat: 6.5,
        lon: 3.4,
        contactName: null,
        contactPhone: null,
        contactEmail: null,
        note: null,
    },
    arrivedAt: null,
    completedAt: null,
    failedReason: null,
    ...extra,
});

const V2_DELIVERY = {
    id: "0193b2f4-0000-7000-8000-00000000d001",
    trackingId: "P2P-7Q2K9X",
    status: "DELIVERED",
    type: "P2P",
    engine: "V2",
    stops: [
        STOP(0, "PICKUP", "COMPLETED"),
        STOP(2, "DROPOFF", "COMPLETED"),
        STOP(1, "DROPOFF", "FAILED", { failedReason: "RECIPIENT_UNREACHABLE" }),
        STOP(3, "RETURN", "COMPLETED"),
    ],
    planVersion: 1,
    outcome: "SOME",
    proofs: [],
    deliverySteps: [],
};

const ok = (data, message = "OK") => ({ success: true, message, data });

// ---------------------------------------------------------------- quote

test("quoteMultiStopDelivery posts the stops as sent, with no currency or idempotency key", async () => {
    const { fn, calls } = stubFetch(200, ok(QUOTE, "Delivery quoted successfully"));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn, displayCurrency: "USD" });
    const quote = await client.quoteMultiStopDelivery(STOPS);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${BASE}/api/deliveries/quote`);
    assert.equal(calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(calls[0].init.body), STOPS);
    assert.equal("Idempotency-Key" in calls[0].init.headers, false);
    assert.equal(calls[0].init.headers["api-key"], API_KEY);

    assert.equal(quote.quoteId, QUOTE.quoteId);
    assert.equal(quote.plan.stops[1].kind, "DROPOFF");
    assert.equal(quote.plan.stops[0].inputRef, "shop");
    // Money stays integer minor units; the shares add up to the total exactly.
    const shares = quote.perStopShare.reduce((sum, s) => sum + parseMinorUnits(s.amount), 0n);
    assert.equal(shares, parseMinorUnits(quote.total));
    assert.equal(parseMinorUnits(quote.total), 750000n);
});

// ---------------------------------------------------------------- create

const CREATED_WALLET = {
    engine: "V2",
    delivery: { ...V2_DELIVERY, status: "ASSIGNING", outcome: null },
    payment: {
        status: "PAID",
        reference: "PAYMENT-abc",
        debits: [
            {
                amount: money("750000"),
                covers: money("750000"),
                fx: { rateUsdToLocal: "1500", source: "OPEN_EXCHANGE", capturedAt: "2026-12-10T10:00:00.000Z" },
            },
        ],
        payer: "CREATOR",
        due: money("750000"),
        walletChannel: "MERCHANT",
    },
    recipient: null,
};

test("createMultiStopDelivery from a quote sends Idempotency-Key, the body as sent, and the display currency", async () => {
    const { fn, calls } = stubFetch(201, ok(CREATED_WALLET));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const body = {
        quoteId: QUOTE.quoteId,
        payment: { method: "WALLET", walletCurrency: "NGN" },
        externalReference: "order-48291",
        requireDeliveryProofCode: true,
    };
    const out = await client.createMultiStopDelivery(body, {
        idempotencyKey: "order-48291:attempt",
        currency: "NGN",
    });

    assert.equal(calls[0].url, `${BASE}/api/deliveries?currency=NGN`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers["Idempotency-Key"], "order-48291:attempt");
    assert.equal(calls[0].init.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(calls[0].init.body), body);

    assert.equal(out.engine, "V2");
    assert.ok(out.payment !== null);
    assert.equal(out.payment.status, "PAID");
    assert.equal(out.payment.walletChannel, "MERCHANT");
    assert.equal(parseMinorUnits(out.payment.debits[0].amount), 750000n);
    assert.equal(out.delivery.stops.length, 4);
});

test("createMultiStopDelivery with stops and CHECKOUT returns the hosted link and the recipient part", async () => {
    const created = {
        engine: "V2",
        delivery: V2_DELIVERY,
        payment: {
            status: "PENDING",
            checkoutUrl: "https://checkout.example/pay/abc",
            reference: "PAYMENT-def",
            hostedCheckout: { reference: "PAYMENT-def", processor: "PAYSTACK", charge_amount: 3750, charge_currency: "NGN" },
            payer: "SPLIT",
            due: money("375000"),
        },
        recipient: { status: "PENDING", amount: money("375000"), checkoutUrl: null },
    };
    const { fn, calls } = stubFetch(201, ok(created));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const body = {
        pickups: STOPS.pickups,
        dropoffs: [STOPS.dropoffs[0]],
        feePayer: "SPLIT",
        urgency: "SCHEDULED",
        slot: { date: "2026-12-11", window: "09:00 - 12:00" },
        timeZone: "Africa/Lagos",
        courier: { mode: "SPECIFIC", courierProfileId: "0193b2f4-0000-7000-8000-0000000000c1" },
        payment: { method: "CHECKOUT" },
        callbackUrl: "https://shop.example/checkout/complete",
    };
    const out = await client.createMultiStopDelivery(body, { idempotencyKey: "8f1c2d3e-0000-4000-8000-000000000001" });

    assert.equal(calls[0].url, `${BASE}/api/deliveries`);
    assert.deepEqual(JSON.parse(calls[0].init.body), body);
    assert.equal(out.payment.status, "PENDING");
    assert.equal(out.payment.checkoutUrl, "https://checkout.example/pay/abc");
    assert.equal(out.recipient.checkoutUrl, null);
    assert.equal(parseMinorUnits(out.recipient.amount) + parseMinorUnits(out.payment.due), 750000n);
});

test("a repeated externalReference answers with the existing delivery and null payment", async () => {
    const { fn } = stubFetch(201, ok({ engine: "V2", delivery: V2_DELIVERY, payment: null, recipient: null }));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const out = await client.createMultiStopDelivery(
        { quoteId: QUOTE.quoteId, payment: { method: "WALLET" }, externalReference: "order-48291" },
        { idempotencyKey: "k-2" },
    );
    assert.equal(out.payment, null);
    assert.equal(out.recipient, null);
});

for (const bad of ["", "has space", "x".repeat(256), "emoji-✓", undefined]) {
    test(`createMultiStopDelivery refuses idempotency key ${JSON.stringify(bad)} before any request`, async () => {
        const { fn, calls } = stubFetch(201, ok({}));
        const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
        await assert.rejects(
            client.createMultiStopDelivery(
                { quoteId: QUOTE.quoteId, payment: { method: "WALLET" } },
                { idempotencyKey: bad },
            ),
            TypeError,
        );
        assert.equal(calls.length, 0);
    });
}

// ---------------------------------------------------------------- POST /api/request

const REQUEST = { origin: "Ikeja, Lagos", destination: "Lekki, Lagos", packagesId: ["pkg-1"] };
const CREATED = { id: "p2p-1", status: "PENDING", deliveryId: "d-1" };

test("createDeliveryRequest sends its optional Idempotency-Key, body and currency", async () => {
    const { fn, calls } = stubFetch(201, ok(CREATED));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const out = await client.createDeliveryRequest(REQUEST, "NGN", { idempotencyKey: "order-48291" });
    assert.equal(calls[0].url, `${BASE}/api/request?currency=NGN`);
    assert.equal(calls[0].init.headers["Idempotency-Key"], "order-48291");
    assert.deepEqual(JSON.parse(calls[0].init.body), { ...REQUEST, currency: "NGN" });
    assert.equal(out.deliveryId, "d-1");
});

test("createDeliveryRequest without a key sends no Idempotency-Key", async () => {
    const { fn, calls } = stubFetch(201, ok(CREATED));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await client.createDeliveryRequest(REQUEST);
    await client.createDeliveryRequest(REQUEST, undefined, { idempotencyKey: undefined });
    assert.equal(calls.length, 2);
    for (const { url, init } of calls) {
        assert.equal(url, `${BASE}/api/request`);
        assert.equal("Idempotency-Key" in init.headers, false);
        assert.deepEqual(JSON.parse(init.body), REQUEST);
    }
});

for (const bad of ["", "has space", "x".repeat(256), "emoji-✓", null]) {
    test(`createDeliveryRequest refuses idempotency key ${JSON.stringify(bad)} before any request`, async () => {
        const { fn, calls } = stubFetch(201, ok(CREATED));
        const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
        await assert.rejects(client.createDeliveryRequest(REQUEST, undefined, { idempotencyKey: bad }), TypeError);
        assert.equal(calls.length, 0);
    });
}

// ---------------------------------------------------------------- errors

test("422 RECIPIENT_PHONE_REQUIRED is a RecipientPhoneRequiredError naming the drop-off", async () => {
    const { fn } = stubFetch(
        422,
        apiError(422, "Add the recipient's phone number. They need it to get the delivery code.", {
            code: "RECIPIENT_PHONE_REQUIRED",
            field: "dropoffs[2].recipient.phone",
            reason: "DROP_CODE_UNREACHABLE",
        }),
    );
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(
        client.createMultiStopDelivery({ quoteId: QUOTE.quoteId, payment: { method: "WALLET" } }, { idempotencyKey: "k-3" }),
        (err) => {
            assert.ok(err instanceof RecipientPhoneRequiredError);
            assert.ok(err instanceof WaysdropError);
            assert.equal(err.name, "RecipientPhoneRequiredError");
            assert.equal(err.statusCode, 422);
            assert.equal(err.code, "RECIPIENT_PHONE_REQUIRED");
            assert.equal(err.field, "dropoffs[2].recipient.phone");
            assert.equal(err.reason, "DROP_CODE_UNREACHABLE");
            assert.equal(err.dropoffIndex, 2);
            assert.ok(isWaysdropError(err, "RECIPIENT_PHONE_REQUIRED"));
            return true;
        },
    );
});

test("RECIPIENT_PHONE_REQUIRED from the quote route without a field index", async () => {
    const { fn } = stubFetch(422, apiError(422, "Add the phone", { code: "RECIPIENT_PHONE_REQUIRED" }));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(client.quoteMultiStopDelivery(STOPS), (err) => {
        assert.ok(err instanceof RecipientPhoneRequiredError);
        assert.equal(err.field, "dropoffs.recipient.phone");
        assert.equal(err.dropoffIndex, null);
        return true;
    });
});

test("STOPS_INVALID_INPUT exposes field and reason (one courier per delivery)", async () => {
    const { fn } = stubFetch(
        400,
        apiError(400, "One delivery has one vehicle, one pickup time and one courier choice.", {
            code: "STOPS_INVALID_INPUT",
            field: "dropoffs",
            reason: "COURIERS_DIFFER",
        }),
    );
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(client.quoteMultiStopDelivery(STOPS), (err) => {
        assert.ok(err instanceof WaysdropError);
        assert.equal(err instanceof RecipientPhoneRequiredError, false);
        assert.equal(err.code, "STOPS_INVALID_INPUT");
        assert.equal(err.field, "dropoffs");
        assert.equal(err.reason, "COURIERS_DIFFER");
        assert.equal(isWaysdropError(err, "QUOTE_EXPIRED"), false);
        return true;
    });
});

test("409 IDEMPOTENCY_REQUEST_IN_PROGRESS carries Retry-After", async () => {
    const { fn } = stubFetch(
        409,
        apiError(409, "This request is still being processed. Try again in a moment.", {
            code: "IDEMPOTENCY_REQUEST_IN_PROGRESS",
        }),
        { "Retry-After": "2" },
    );
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(
        client.createMultiStopDelivery({ quoteId: QUOTE.quoteId, payment: { method: "WALLET" } }, { idempotencyKey: "k-4" }),
        (err) => err instanceof WaysdropError && err.code === "IDEMPOTENCY_REQUEST_IN_PROGRESS" && err.retryAfterSeconds === 2,
    );
});

for (const [code, status] of Object.entries(MULTI_STOP_ERROR_STATUS)) {
    test(`${status} ${code} surfaces as WaysdropError.code`, async () => {
        const details = code === "API_KEY_SCOPE_REQUIRED" ? { code, scope: "wallet:spend" } : { code };
        const { fn } = stubFetch(status, apiError(status, "refused", details));
        const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
        await assert.rejects(
            client.createMultiStopDelivery({ quoteId: QUOTE.quoteId, payment: { method: "WALLET" } }, { idempotencyKey: "k-5" }),
            (err) =>
                err instanceof WaysdropError &&
                err.statusCode === status &&
                err.code === code &&
                isWaysdropError(err, code),
        );
    });
}

test("an unknown future code still surfaces, with its status", async () => {
    const { fn } = stubFetch(422, apiError(422, "new rule", { code: "SOMETHING_NEW" }));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    await assert.rejects(client.quoteMultiStopDelivery(STOPS), (err) => err.code === "SOMETHING_NEW" && err.statusCode === 422);
});

// ---------------------------------------------------------------- reads

test("getDelivery returns a V2 delivery's stops in visiting order, planVersion and outcome", async () => {
    const { fn, calls } = stubFetch(200, ok(V2_DELIVERY));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const d = await client.getDelivery(V2_DELIVERY.id);
    assert.equal(calls[0].url, `${BASE}/api/deliveries/${V2_DELIVERY.id}`);
    assert.equal(d.engine, "V2");
    assert.deepEqual(d.stops.map((s) => s.sequence), [0, 2, 1, 3]);
    assert.equal(d.stops[2].failedReason, "RECIPIENT_UNREACHABLE");
    assert.equal(d.stops[0].address.lon, 3.4);
    assert.equal(d.outcome, "SOME");
    assert.equal(d.planVersion, 1);
});

test("getDelivery of a legacy delivery has no stops", async () => {
    const { fn } = stubFetch(200, ok({ id: "d-legacy", trackingId: "P2P-OLD", status: "DELIVERED", engine: "LEGACY" }));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const d = await client.getDelivery("d-legacy");
    assert.equal(d.engine, "LEGACY");
    assert.equal("stops" in d, false);
});

test("listDeliveries items carry engine and stopCount", async () => {
    const page = {
        data: [
            { id: "d1", trackingId: "P2P-1", status: "IN_TRANSIT", type: "P2P", createdAt: "2026-12-10T10:00:00.000Z", deliveryFee: "5.00", deliveryFeeDisplay: { usd: 5 }, p2pDelivery: null, engine: "V2", stopCount: 4 },
            { id: "d2", trackingId: "P2P-2", status: "DELIVERED", type: "P2P", createdAt: "2026-12-09T10:00:00.000Z", deliveryFee: "3.00", deliveryFeeDisplay: { usd: 3 }, p2pDelivery: null, engine: "LEGACY", stopCount: 2 },
        ],
        meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
    };
    const { fn, calls } = stubFetch(200, ok(page));
    const client = new WaysdropClient({ apiKey: API_KEY, fetch: fn });
    const out = await client.listDeliveries({ status: "IN_TRANSIT", limit: 20 });
    assert.equal(calls[0].url, `${BASE}/api/deliveries?status=IN_TRANSIT&limit=20`);
    assert.deepEqual(out.data.map((d) => [d.engine, d.stopCount]), [["V2", 4], ["LEGACY", 2]]);
});

// ---------------------------------------------------------------- money

test("minorUnits builds pay-on-delivery money without floats", () => {
    assert.deepEqual(minorUnits(1_500_000n, "NGN"), { amountMinor: "1500000", currency: "NGN" });
    assert.deepEqual(minorUnits(0, "GHS"), { amountMinor: "0", currency: "GHS" });
    assert.deepEqual(minorUnits(999_999_999_999_999_999n, "NGN").amountMinor, "999999999999999999");
    assert.throws(() => minorUnits(-1, "NGN"), RangeError);
    assert.throws(() => minorUnits(1.5, "NGN"), RangeError);
    assert.throws(() => minorUnits(Number.MAX_SAFE_INTEGER + 1, "NGN"), RangeError);
    assert.throws(() => minorUnits(10n ** 18n, "NGN"), RangeError);
    assert.throws(() => minorUnits(1n, "ngn"), TypeError);
});

test("parseMinorUnits reads wire money exactly and refuses non-integers", () => {
    assert.equal(parseMinorUnits(money("9007199254740993")), 9007199254740993n);
    assert.equal(parseMinorUnits(money("-250")), -250n);
    assert.throws(() => parseMinorUnits(money("1.5")), RangeError);
    assert.throws(() => parseMinorUnits(money("01")), RangeError);
});
