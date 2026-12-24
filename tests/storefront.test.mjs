import test from "node:test";
import assert from "node:assert/strict";
import { WaysdropClient } from "../dist/client.js";
import {
    WaysdropError,
    isWaysdropError,
    MULTI_STOP_ERROR_STATUS,
    STOREFRONT_ERROR_STATUS,
} from "../dist/errors.js";
import {
    STOREFRONT_WEBHOOK_EVENT_TYPES,
    isStorefrontWebhookEvent,
} from "../dist/storefront.js";
import { apiError as errorReply, ok, stubServer } from "./support/stub-server.mjs";

const API_KEY = "wsp_staging_" + "a".repeat(64);
const BASE = "https://staging-api.waysdrop.com";
const STORE = "0193b2f4-0000-7000-8000-00000000b001";
const BRANCH = "0193b2f4-0000-7000-8000-00000000b002";
const ORDER = "0193b2f4-0000-7000-8000-00000000f001";
const TOKEN = "shopper-token-example";
const money = (amountMinor, currency = "NGN") => ({ amountMinor, currency });

/** A fetch that answers `status` + `payload` (legacy envelope on 2xx) and records each call. */
function stubFetch(status, payload, headers = {}) {
    const calls = [];
    const fn = async (url, init) => {
        calls.push({ url: new URL(url), init });
        const body =
            status < 300 ? { success: true, message: "OK", data: payload } : payload;
        return new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json", ...headers },
        });
    };
    return { fn, calls };
}

const client = (fetchFn, extra = {}) =>
    new WaysdropClient({ apiKey: API_KEY, fetch: fetchFn, ...extra });

/** The `/api/stores` error body: legacy shape, machine code in `details.code`. */
const apiError = (statusCode, message, details, path) => ({
    statusCode,
    correlationId: "corr-1",
    method: "POST",
    timestamp: "2026-12-21T10:00:00.000Z",
    path,
    message,
    details,
});

const page = (items) => ({ items, page: { limit: 20, nextCursor: null } });

test("catalogue reads hit the right paths and never add the display currency", async () => {
    const { fn, calls } = stubFetch(200, page([]));
    const c = client(fn, { displayCurrency: "USD" });

    await c.storefront.catalogue.listStores({ limit: 5, cursor: "abc_-1" });
    await c.storefront.catalogue.getStore(STORE);
    await c.storefront.catalogue.listBranches(STORE);
    await c.storefront.catalogue.listOffers(STORE, { currency: "GHS" });
    await c.storefront.stock.list(STORE, BRANCH, { limit: 50 });

    const got = calls.map((x) => `${x.init.method} ${x.url.pathname}${x.url.search}`);
    assert.deepEqual(got, [
        "GET /api/stores?limit=5&cursor=abc_-1",
        `GET /api/stores/${STORE}`,
        `GET /api/stores/${STORE}/branches`,
        `GET /api/stores/${STORE}/offers?currency=GHS`,
        `GET /api/stores/${STORE}/branches/${BRANCH}/stock?limit=50`,
    ]);
    for (const call of calls) {
        assert.equal(call.init.headers["api-key"], API_KEY);
        assert.equal(call.init.headers["X-Shopper-Token"], undefined);
        assert.equal(call.init.body, undefined);
    }
});

test("listProducts encodes tag (repeated), ids (comma list) and updatedSince", async () => {
    const { fn, calls } = stubFetch(200, page([]));
    await client(fn).storefront.catalogue.listProducts(STORE, {
        q: "trail shoe",
        category: "Shoes",
        tags: [
            { key: "range", value: "Active" },
            { key: "fit", value: "Wide & long" },
        ],
        ids: ["0193b2f4-0000-7000-8000-00000000e201", "0193b2f4-0000-7000-8000-00000000e202"],
        updatedSince: new Date("2026-12-01T00:00:00.000Z"),
        currency: "NGN",
        limit: 10,
    });
    const q = calls[0].url.searchParams;
    assert.equal(calls[0].url.pathname, `/api/stores/${STORE}/products`);
    assert.equal(q.get("q"), "trail shoe");
    assert.deepEqual(q.getAll("tag"), ["range=Active", "fit=Wide & long"]);
    assert.equal(
        q.get("ids"),
        "0193b2f4-0000-7000-8000-00000000e201,0193b2f4-0000-7000-8000-00000000e202",
    );
    assert.equal(q.get("updatedSince"), "2026-12-01T00:00:00.000Z");
    assert.equal(q.get("limit"), "10");
    assert.equal(q.get("currency"), "NGN");
});

test("getProduct escapes the id or slug", async () => {
    const { fn, calls } = stubFetch(200, {});
    await client(fn).storefront.catalogue.getProduct(STORE, "trail shoe/2", { currency: "NGN" });
    assert.equal(
        calls[0].url.pathname,
        `/api/stores/${STORE}/products/trail%20shoe%2F2`,
    );
    assert.equal(calls[0].url.search, "?currency=NGN");
});

test("stock.set sends PUT { items } with the Idempotency-Key and returns the row results", async () => {
    const result = {
        updated: 1,
        unchanged: 0,
        conflicts: 1,
        failed: 0,
        items: [
            { index: 0, status: "UPDATED", available: 7, error: null },
            {
                index: 1,
                status: "CONFLICT",
                available: 2,
                error: { code: "STOCK_CHANGED", message: "The count changed." },
            },
        ],
    };
    const { fn, calls } = stubFetch(200, result);
    const items = [
        { sku: "BX-M-BLK", available: 7, expected: 5 },
        { variantId: "0193b2f4-0000-7000-8000-00000000e301", available: 4, expected: 3 },
    ];
    const out = await client(fn).storefront.stock.set(STORE, BRANCH, items, {
        idempotencyKey: "stock-2026-12-21T10:00",
    });
    assert.deepEqual(out, result);
    assert.equal(calls[0].init.method, "PUT");
    assert.equal(calls[0].url.pathname, `/api/stores/${STORE}/branches/${BRANCH}/stock`);
    assert.equal(calls[0].url.search, "");
    assert.equal(calls[0].init.headers["Idempotency-Key"], "stock-2026-12-21T10:00");
    assert.deepEqual(JSON.parse(calls[0].init.body), { items });
});

test("syncProducts posts the body with the Idempotency-Key", async () => {
    const { fn, calls } = stubFetch(200, { created: 0, updated: 0, unchanged: 0, failed: 0, items: [] });
    const body = { products: [{ sku: "BX-M-BLK", name: "Trail shoe", price: money("2500000") }] };
    await client(fn).storefront.catalogue.syncProducts(STORE, body, { idempotencyKey: "sync-1" });
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].url.pathname, `/api/stores/${STORE}/products/sync`);
    assert.equal(calls[0].init.headers["Idempotency-Key"], "sync-1");
    assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test("a missing or malformed Idempotency-Key rejects before any request", async () => {
    const { fn, calls } = stubFetch(200, {});
    const sf = client(fn).storefront;
    const bad = [undefined, "", "has space", "x".repeat(256), "é"];
    for (const idempotencyKey of bad) {
        await assert.rejects(
            sf.stock.set(STORE, BRANCH, [{ sku: "A", available: 1 }], { idempotencyKey }),
            TypeError,
        );
        await assert.rejects(
            sf.orders.create(STORE, {}, { shopperToken: TOKEN, idempotencyKey }),
            TypeError,
        );
        await assert.rejects(
            sf.returns.book(STORE, ORDER, {}, { shopperToken: TOKEN, idempotencyKey }),
            TypeError,
        );
    }
    await assert.rejects(sf.catalogue.syncProducts(STORE, { products: [] }), TypeError);
    assert.equal(calls.length, 0);
});

test("shopper sign-in: send code, verify, then me with the token header", async () => {
    const { fn, calls } = stubFetch(200, {});
    const sf = client(fn).storefront;
    await sf.shoppers.sendCode(STORE, { phone: "+2348000000000", shopperIp: "203.0.113.7" });
    await sf.shoppers.verify(STORE, { phone: "+2348000000000", loginId: "login-1", code: "123456" });
    await sf.shoppers.me(STORE, { shopperToken: TOKEN, limit: 5 });

    assert.deepEqual(
        calls.map((x) => `${x.init.method} ${x.url.pathname}${x.url.search}`),
        [
            `POST /api/stores/${STORE}/shoppers/login-code`,
            `POST /api/stores/${STORE}/shoppers/verify`,
            `GET /api/stores/${STORE}/shoppers/me?limit=5`,
        ],
    );
    assert.equal(calls[0].init.headers["X-Shopper-Token"], undefined);
    assert.equal(calls[2].init.headers["X-Shopper-Token"], TOKEN);
    // The token is a header, never part of the URL.
    assert.ok(!calls[2].url.href.includes(TOKEN));
});

test("routes that need a shopper reject without a token, before any request", async () => {
    const { fn, calls } = stubFetch(200, {});
    const sf = client(fn).storefront;
    await assert.rejects(sf.shoppers.me(STORE, {}), TypeError);
    await assert.rejects(sf.shoppers.me(STORE, { shopperToken: "" }), TypeError);
    await assert.rejects(
        sf.orders.create(STORE, {}, { idempotencyKey: "k1" }),
        TypeError,
    );
    await assert.rejects(sf.returns.get(STORE, ORDER, {}), TypeError);
    await assert.rejects(sf.returns.quote(STORE, ORDER, {}, {}), TypeError);
    assert.equal(calls.length, 0);
});

test("quote and order reads take the token only when given", async () => {
    const { fn, calls } = stubFetch(200, {});
    const sf = client(fn).storefront;
    const bag = { items: [{ variantId: "v1", quantity: 2 }], delivery: { method: "PICKUP" } };
    await sf.orders.quote(STORE, bag);
    await sf.orders.quote(STORE, bag, { shopperToken: TOKEN });
    await sf.orders.get(STORE, ORDER);
    await sf.orders.get(STORE, ORDER, { shopperToken: TOKEN });

    assert.deepEqual(
        calls.map((x) => x.init.headers["X-Shopper-Token"]),
        [undefined, TOKEN, undefined, TOKEN],
    );
    assert.equal(calls[0].url.pathname, `/api/stores/${STORE}/quote`);
    assert.equal(calls[2].url.pathname, `/api/stores/${STORE}/orders/${ORDER}`);
    assert.deepEqual(JSON.parse(calls[0].init.body), bag);
});

test("orders.create sends both headers and the body as given", async () => {
    const placed = {
        orders: [],
        total: money("2650000"),
        dueNow: money("2650000"),
        dueOnDelivery: money("0"),
        paymentUrl: "https://pay.example/checkout/abc",
        cancelUrlUsed: true,
        payBefore: "2026-12-21T10:30:00.000Z",
    };
    const { fn, calls } = stubFetch(201, placed);
    const body = {
        items: [{ variantId: "v1", quantity: 1 }],
        delivery: { method: "DELIVERY", address: { address: "1 Example Road" }, speed: "STANDARD" },
        expectedTotalMinor: "2650000",
        currency: "NGN",
        returnUrl: "https://shop.example/thanks",
        cancelUrl: "https://shop.example/bag",
    };
    const out = await client(fn).storefront.orders.create(STORE, body, {
        shopperToken: TOKEN,
        idempotencyKey: "checkout-7f3a",
    });
    assert.deepEqual(out, placed);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].url.pathname, `/api/stores/${STORE}/orders`);
    assert.equal(calls[0].init.headers["X-Shopper-Token"], TOKEN);
    assert.equal(calls[0].init.headers["Idempotency-Key"], "checkout-7f3a");
    assert.deepEqual(JSON.parse(calls[0].init.body), body);
});

test("returns: status, quote and book paths", async () => {
    const { fn, calls } = stubFetch(200, {});
    const sf = client(fn).storefront;
    await sf.returns.get(STORE, ORDER, { shopperToken: TOKEN });
    await sf.returns.quote(
        STORE,
        ORDER,
        { items: [{ orderItemId: "i1", quantity: 1 }], reason: "DAMAGED" },
        { shopperToken: TOKEN },
    );
    await sf.returns.book(
        STORE,
        ORDER,
        { quoteId: "q1", reason: "DAMAGED" },
        { shopperToken: TOKEN, idempotencyKey: "return-q1" },
    );
    assert.deepEqual(
        calls.map((x) => `${x.init.method} ${x.url.pathname}`),
        [
            `GET /api/stores/${STORE}/orders/${ORDER}/return`,
            `POST /api/stores/${STORE}/orders/${ORDER}/return/quote`,
            `POST /api/stores/${STORE}/orders/${ORDER}/return`,
        ],
    );
    assert.equal(calls[2].init.headers["Idempotency-Key"], "return-q1");
    for (const call of calls) assert.equal(call.init.headers["X-Shopper-Token"], TOKEN);
});

test("price offers: paths, headers and bodies", async () => {
    const { fn, calls } = stubFetch(200, {});
    const po = client(fn).storefront.priceOffers;
    const OFFER = "0193b2f4-0000-7000-8000-00000000f401";
    const shopper = { shopperToken: TOKEN };
    const write = { ...shopper, idempotencyKey: "offer-1" };
    await po.bounds(STORE, { variantId: "v1", quantity: 2 }, shopper);
    await po.list(STORE, { ...shopper, limit: 5 });
    await po.get(STORE, OFFER, shopper);
    await po.make(STORE, { variantId: "v1", quantity: 2, unitPriceMinor: "900000" }, write);
    await po.accept(STORE, OFFER, write);
    await po.counter(STORE, OFFER, "950000", write);
    await po.decline(STORE, OFFER, {}, write);
    await po.withdraw(STORE, OFFER, write);
    const at = `/api/stores/${STORE}/price-offers`;
    assert.deepEqual(
        calls.map((x) => `${x.init.method} ${x.url.pathname}${x.url.search}`),
        [
            `GET ${at}/bounds?variantId=v1&quantity=2`,
            `GET ${at}?limit=5`,
            `GET ${at}/${OFFER}`,
            `POST ${at}`,
            `POST ${at}/${OFFER}/accept`,
            `POST ${at}/${OFFER}/counter`,
            `POST ${at}/${OFFER}/decline`,
            `POST ${at}/${OFFER}/withdraw`,
        ],
    );
    for (const call of calls) assert.equal(call.init.headers["X-Shopper-Token"], TOKEN);
    assert.deepEqual(
        calls.map((x) => x.init.headers["Idempotency-Key"]),
        [undefined, undefined, undefined, ...Array(5).fill("offer-1")],
    );
    assert.deepEqual(
        calls.slice(3).map((x) => (x.init.body === undefined ? null : JSON.parse(x.init.body))),
        [
            { variantId: "v1", quantity: 2, unitPriceMinor: "900000" },
            null,
            { unitPriceMinor: "950000" },
            {},
            null,
        ],
    );
});

test("price offers reject without a token or a key, before any request", async () => {
    const { fn, calls } = stubFetch(200, {});
    const po = client(fn).storefront.priceOffers;
    await assert.rejects(po.list(STORE, {}), TypeError);
    await assert.rejects(po.get(STORE, "o", {}), TypeError);
    await assert.rejects(po.accept(STORE, "o", { shopperToken: TOKEN }), TypeError);
    await assert.rejects(po.make(STORE, {}, { idempotencyKey: "k" }), TypeError);
    assert.equal(calls.length, 0);
});

test("errors: details.code, extras and Retry-After come through", async () => {
    const path = `/api/stores/${STORE}/orders`;
    const { fn } = stubFetch(
        409,
        apiError(409, "The total changed.", { code: "TOTAL_CHANGED", total: money("2700000") }, path),
    );
    await assert.rejects(
        client(fn).storefront.orders.create(
            STORE,
            {},
            { shopperToken: TOKEN, idempotencyKey: "k" },
        ),
        (err) => {
            assert.ok(err instanceof WaysdropError);
            assert.ok(isWaysdropError(err, "TOTAL_CHANGED"));
            assert.equal(err.statusCode, 409);
            assert.deepEqual(err.details.total, money("2700000"));
            assert.equal(err.path, path);
            return true;
        },
    );

    const limited = stubFetch(
        429,
        apiError(429, "Too many codes.", { code: "LOGIN_RATE_LIMITED" }, path),
        { "Retry-After": "60" },
    );
    await assert.rejects(
        client(limited.fn).storefront.shoppers.sendCode(STORE, { email: "shopper@example.com" }),
        (err) => err.code === "LOGIN_RATE_LIMITED" && err.retryAfterSeconds === 60,
    );
});

test("STOREFRONT_ERROR_STATUS agrees with MULTI_STOP_ERROR_STATUS on shared codes", () => {
    for (const [code, status] of Object.entries(STOREFRONT_ERROR_STATUS)) {
        assert.ok(Number.isInteger(status) && status >= 400 && status < 600, code);
        if (code in MULTI_STOP_ERROR_STATUS && code !== "PRICING_UNAVAILABLE") {
            assert.equal(MULTI_STOP_ERROR_STATUS[code], status, code);
        }
    }
    // A route we can't price is final; a storefront price that is missing right now is not.
    assert.equal(MULTI_STOP_ERROR_STATUS.PRICING_UNAVAILABLE, 422);
    assert.equal(STOREFRONT_ERROR_STATUS.PRICING_UNAVAILABLE, 503);
    assert.equal(STOREFRONT_ERROR_STATUS.ADDRESS_OUT_OF_SERVICE_AREA, 422);
    assert.equal(STOREFRONT_ERROR_STATUS.ACCOUNT_CLOSED, 403);
    assert.equal(STOREFRONT_ERROR_STATUS.SHOPPER_TOKEN_INVALID, 401);
    assert.equal(STOREFRONT_ERROR_STATUS.STORE_NOT_TRADING, 403);
    assert.equal(STOREFRONT_ERROR_STATUS.PAYMENT_START_FAILED, 503);
    // Checkout confirm and buy-now session create answer 409, not 422.
    assert.equal(STOREFRONT_ERROR_STATUS.INSUFFICIENT_STOCK, 409);
});

test("isStorefrontWebhookEvent narrows by type", () => {
    assert.deepEqual(STOREFRONT_WEBHOOK_EVENT_TYPES, [
        "product.updated",
        "product.deleted",
        "inventory.updated",
        "offer.updated",
        "store.updated",
        "price_offer.updated",
    ]);
    const evt = {
        id: "evt_1",
        type: "store.updated",
        apiVersion: "2026-11-25",
        createdAt: "2026-12-21T10:00:00.000Z",
        livemode: false,
        account: { id: "acc" },
        sequence: 3,
        data: { object: { object: "store", id: STORE, name: null, reload: ["inventory"], updatedAt: "2026-12-21T10:00:00.000Z" } },
    };
    assert.equal(isStorefrontWebhookEvent(evt), true);
    assert.equal(isStorefrontWebhookEvent(evt, "store.updated"), true);
    assert.equal(isStorefrontWebhookEvent(evt, "offer.updated"), false);
    assert.equal(isStorefrontWebhookEvent({ ...evt, type: "order.created" }), false);
    assert.equal(isStorefrontWebhookEvent(null), false);
    assert.equal(isStorefrontWebhookEvent("store.updated"), false);
});

const storefrontAt = (baseUrl) =>
    new WaysdropClient({ apiKey: API_KEY, baseUrl, displayCurrency: "USD" }).storefront;

test("orders.list asks for a page of the store's orders, without a shopper", async (t) => {
    const order = {
        id: ORDER,
        number: "WD-1001",
        checkoutId: "0193b2f4-0000-7000-8000-00000000c001",
        paymentReference: "ref_1",
        updatedAt: "2026-12-24T10:00:00.000Z",
    };
    const { baseUrl, requests } = await stubServer(t, () =>
        ok({ items: [order], page: { limit: 50, nextCursor: "next_-1" } }),
    );
    const { orders } = storefrontAt(baseUrl);
    const updatedSince = new Date("2026-12-24T09:59:00+01:00");

    const first = await orders.list(STORE, { updatedSince, limit: 50 });
    await orders.list(STORE, {
        updatedSince: "2026-12-24T09:59:00+01:00",
        limit: 50,
        cursor: first.page.nextCursor,
    });
    await orders.list(STORE);

    assert.deepEqual(first.items, [order]);
    for (const request of requests) {
        assert.equal(`${request.method} ${request.path}`, `GET /api/stores/${STORE}/orders`);
        assert.equal(request.headers["api-key"], API_KEY);
        assert.equal(request.headers["x-shopper-token"], undefined);
    }
    assert.deepEqual(
        requests.map((r) => Object.fromEntries(r.query)),
        [
            { updatedSince: "2026-12-24T08:59:00.000Z", limit: "50" },
            { updatedSince: "2026-12-24T09:59:00+01:00", limit: "50", cursor: "next_-1" },
            {},
        ],
    );
});

test("orders.list: a wrong time, cursor or store", async (t) => {
    const replies = [
        errorReply(400, "VALIDATION_FAILED", {
            errors: [{ field: "updatedSince", message: "must be a time with a zone" }],
        }),
        errorReply(400, "INVALID_CURSOR"),
        errorReply(404, "STORE_NOT_FOUND"),
    ];
    const { baseUrl, requests } = await stubServer(t, (_, i) => replies[i]);
    const { orders } = storefrontAt(baseUrl);

    await assert.rejects(orders.list(STORE, { updatedSince: new Date("no") }), RangeError);
    assert.equal(requests.length, 0);

    await assert.rejects(orders.list(STORE, { updatedSince: "yesterday" }), (err) => {
        assert.ok(isWaysdropError(err, "VALIDATION_FAILED"));
        assert.deepEqual(err.errors, [
            { field: "updatedSince", message: "must be a time with a zone" },
        ]);
        return true;
    });
    for (const code of ["INVALID_CURSOR", "STORE_NOT_FOUND"]) {
        await assert.rejects(orders.list(STORE, { cursor: "x" }), (err) => {
            assert.ok(isWaysdropError(err, code));
            assert.equal(err.statusCode, STOREFRONT_ERROR_STATUS[code]);
            return true;
        });
    }
});

test("shoppers.signOut sends the token and no body", async (t) => {
    const { baseUrl, requests } = await stubServer(t, () => ok({ signedOut: true }));
    const { shoppers } = storefrontAt(baseUrl);

    await assert.rejects(shoppers.signOut(STORE, {}), TypeError);
    await assert.rejects(shoppers.signOut(STORE), TypeError);
    assert.equal(requests.length, 0);

    assert.deepEqual(await shoppers.signOut(STORE, { shopperToken: TOKEN }), { signedOut: true });
    const [request] = requests;
    assert.equal(`${request.method} ${request.path}`, `POST /api/stores/${STORE}/shoppers/sign-out`);
    assert.equal(request.headers["x-shopper-token"], TOKEN);
    assert.equal(request.raw.length, 0);
});

test("shoppers.signOut tells an ended token from one that may still work", async (t) => {
    const replies = [
        errorReply(401, "SHOPPER_TOKEN_INVALID"),
        errorReply(503, "SERVICE_BUSY", {}, { "Retry-After": "5" }),
    ];
    const { baseUrl, requests } = await stubServer(t, (_, i) => replies[i]);
    const { shoppers } = storefrontAt(baseUrl);
    const signOut = () => shoppers.signOut(STORE, { shopperToken: TOKEN });

    await assert.rejects(signOut(), (err) => isWaysdropError(err, "SHOPPER_TOKEN_INVALID"));
    await assert.rejects(signOut(), (err) => {
        assert.ok(isWaysdropError(err, "SERVICE_BUSY"));
        assert.equal(err.statusCode, 503);
        assert.equal(err.retryAfterSeconds, 5);
        return true;
    });
    assert.equal(requests.length, 2, "never sent again by itself");
});
