# @waysdrop/sdk

Official Waysdrop SDK for Node.js and TypeScript.

Covers the **Partner API** (`/api/*`), outbound webhook verification, and **OAuth** (Sign in with Waysdrop). OAuth ships as a [separate import](#oauth-sign-in-with-waysdrop) and does not change the Partner API client.

## Install

```bash
npm install @waysdrop/sdk
```

Requires **Node.js 18+** (uses native `fetch`).

## Authentication

Every request sends your API key in the `api-key` header. Keys are created in the [API dashboard](https://api-dashboard.waysdrop.com).

| Key type         | Prefix                                        | Default base URL                                                                |
| ---------------- | --------------------------------------------- | ------------------------------------------------------------------------------- |
| Secret (server)  | `wsp_live_` / `wsp_staging_` + 64 hex         | staging → `https://staging-api.waysdrop.com`, live → `https://api.waysdrop.com` |
| Public (browser) | `wsp_pub_live_` / `wsp_pub_staging_` + 64 hex | same                                                                            |

```typescript
import { inferKeyType } from "@waysdrop/sdk";

inferKeyType(process.env.WAYSDROP_API_KEY!); // "secret" | "public"
```

### Public API keys (v1.2+)

Public keys work in the browser on quote/geo and payment routes. Configure **allowed origins** in the dashboard.

| Route                                                   | Use                               |
| ------------------------------------------------------- | --------------------------------- |
| `GET /api/countries`, `states`, `cities`, `fleet-types` | Location data                     |
| `POST /api/route`, `POST /api/pricing`                  | Quote                             |
| `GET /api/exchange-rate`, `GET /api/convert`            | FX                                |
| `POST /api/payments/checkout`                           | Collect payment (hosted checkout) |
| `GET /api/payments/by-external-reference/:ref`          | Payment lookup                    |

Deliveries, wallet, packages, and account still require the **secret** key on your backend.

## Client

```typescript
import { WaysdropClient } from "@waysdrop/sdk";

const client = new WaysdropClient({
    apiKey: process.env.WAYSDROP_API_KEY!,
    displayCurrency: "NGN", // optional default for pricing / wallet / deliveries
    correlationId: "req-123", // optional X-Correlation-Id header
    baseUrl: "https://staging-api.waysdrop.com", // optional override
    timeout: 30_000, // ms, default 30s
});
```

Successful API responses are unwrapped from `{ success, data }` automatically. Errors throw `WaysdropError` with `statusCode`, `message`, `details`, and `quota`.

---

## API reference

### Account

| SDK method     | HTTP               | Returns          |
| -------------- | ------------------ | ---------------- |
| `getAccount()` | `GET /api/account` | `AccountSummary` |

```typescript
const account = await client.getAccount();
// { userId, countryCode, displayCurrency, merchantWalletCurrencyCode, storeProfile }
```

---

### Locations

| SDK method               | HTTP                 | Parameters          | Returns             |
| ------------------------ | -------------------- | ------------------- | ------------------- |
| `listCountries(params?)` | `GET /api/countries` | `search?`, `limit?` | `CountryLocation[]` |
| `listStates(params?)`    | `GET /api/states`    | `search?`, `limit?` | `StateLocation[]`   |
| `listCities(params?)`    | `GET /api/cities`    | `search?`, `limit?` | `CityLocation[]`    |

```typescript
const countries = await client.listCountries({ search: "nigeria", limit: 10 });
const states = await client.listStates({ search: "lagos" });
const cities = await client.listCities({ search: "ikeja", limit: 20 });
```

---

### Routing & pricing

| SDK method                    | HTTP                   | Returns             |
| ----------------------------- | ---------------------- | ------------------- |
| `getRoute(body)`              | `POST /api/route`      | `RouteDataResponse` |
| `listFleetTypes()`            | `GET /api/fleet-types` | `FleetType[]`       |
| `getPricing(body, currency?)` | `POST /api/pricing`    | `PricingResponse`   |

```typescript
const route = await client.getRoute({
    origin: { address: "Ikeja, Lagos" },
    destination: { address: "Lekki, Lagos" },
});

const fleets = await client.listFleetTypes();

const pricing = await client.getPricing(
    {
        origin: { address: "Ikeja, Lagos" },
        destination: { address: "Lekki, Lagos" },
        packagesId: ["package-uuid"],
        courierSelection: "ANYONE",
        urgencyType: "STANDARD",
    },
    "NGN",
);
// pricing.costs.totalDisplay, pricing.distance, pricing.deliveryFee, …
```

---

### Packages

| SDK method                               | HTTP                      | Returns             |
| ---------------------------------------- | ------------------------- | ------------------- |
| `createOrUpdatePackage(body, currency?)` | `POST /api/package`       | `DeliveryPackage`   |
| `deletePackage(packageId)`               | `DELETE /api/package/:id` | `void`              |
| `listPackages(currency?)`                | `GET /api/packages`       | `DeliveryPackage[]` |

```typescript
const pkg = await client.createOrUpdatePackage(
    {
        name: "Documents",
        quantity: 1,
        weight: { value: "1.5", unit: "kg" },
        value: 5000,
    },
    "NGN",
);

// `weight` is one unit's weight: kg, g, lb, t or l (1 l counts as 0.98 kg),
// required on create. Package `size` was removed in API 3.0.0: sending it is
// a 400 with `err.code === "PACKAGE_SIZE_REMOVED"`.
console.log(pkg.weightDetail?.display); // { value: "1.5", unit: "kg" }

await client.deletePackage(pkg.id);

const packages = await client.listPackages("NGN");
```

---

### Deliveries

| SDK method                               | HTTP                           | Returns                  |
| ---------------------------------------- | ------------------------------ | ------------------------ |
| `createDeliveryRequest(body, currency?, { idempotencyKey? })` | `POST /api/request`            | `CreateDeliveryResponse` |
| `cancelDeliveryRequest(deliveryId)`      | `POST /api/request/:id/cancel` | `CancelDeliveryResponse` |
| `listDeliveries(params?)`                | `GET /api/deliveries`          | `ListDeliveriesResponse` |
| `getDelivery(deliveryId, currency?)`     | `GET /api/deliveries/:id`      | `DeliveryDetail`         |
| `resendCollectionLink(deliveryId)`       | `POST /api/deliveries/:id/collection-link` | `ResendCollectionLinkResponse` |

```typescript
const created = await client.createDeliveryRequest(
    {
        origin: { address: "Ikeja, Lagos" },
        destination: { address: "Lekki, Lagos" },
        packagesId: [pkg.id],
        type: "PICKUP",
        courierSelection: "ANYONE",
        destinationContactName: "Jane Doe",
        destinationContactPhone: "+2348012345678",
        destinationContactEmail: "jane@example.com",
        paymentMethodType: "WALLET",
    },
    "NGN",
    { idempotencyKey: order.waysdropKey }, // optional: one per delivery, the same on every retry
);
// created.trackingId via created.delivery, checkout fields if CHECKOUT

const cancelled = await client.cancelDeliveryRequest(created.delivery!.id);

const list = await client.listDeliveries({
    status: "IN_TRANSIT",
    page: 1,
    limit: 20,
});
const detail = await client.getDelivery(list.data[0].id, "NGN");
```

---

### Multi-stop deliveries

Up to 10 pickups and 20 drop-offs (21 stops) as **one delivery for one courier**. Quote first (free), then book the quote, or book the stops directly. Secret key only.

| SDK method                                     | HTTP                           | Returns                   |
| ---------------------------------------------- | ------------------------------ | ------------------------- |
| `quoteMultiStopDelivery(body)`                 | `POST /api/deliveries/quote`   | `MultiStopQuote`          |
| `createMultiStopDelivery(body, { idempotencyKey, currency? })` | `POST /api/deliveries` | `MultiStopDeliveryResult` |

```typescript
import { randomUUID } from "node:crypto";
import { minorUnits, parseMinorUnits, RecipientPhoneRequiredError } from "@waysdrop/sdk";

// 1. Packages carry their weight: { value, unit } with kg, g, lb, t or l.
const shoes = await client.createOrUpdatePackage({ name: "Shoes", quantity: 1, weight: { value: "1.2", unit: "kg" } });
const rice = await client.createOrUpdatePackage({ name: "Rice", quantity: 2, weight: { value: "25", unit: "kg" } });

// 2. Quote: refs name your pickups and packages; each package is collected once and delivered once.
const quote = await client.quoteMultiStopDelivery({
    pickups: [
        {
            ref: "shop",
            address: { address: "12 Allen Avenue, Ikeja, Lagos" },
            packages: [
                { ref: "shoes", packageId: shoes.id },
                { ref: "rice", packageId: rice.id },
            ],
        },
    ],
    dropoffs: [
        {
            address: { address: "45 Admiralty Way, Lekki, Lagos" },
            recipient: { name: "Ada Obi", phone: "+2348000000000" },
            packageRefs: ["shoes"],
        },
        {
            address: { address: "7 Awolowo Road, Ikoyi, Lagos" },
            recipient: { name: "Tunde Bello", phone: "+2348000000001" },
            packageRefs: ["rice"],
            // Collect NGN 15,000.00 for the goods before handing over.
            payOnDelivery: { amount: minorUnits(1_500_000n, "NGN") },
        },
    ],
});
console.log(quote.total); // { amountMinor: "750000", currency: "NGN" }: integer minor units
console.log(parseMinorUnits(quote.total)); // 750000n

// 3. Book it within 15 minutes. One idempotency key per booking; reuse it on every retry.
const idempotencyKey = randomUUID();
try {
    const booked = await client.createMultiStopDelivery(
        { quoteId: quote.quoteId, payment: { method: "WALLET" }, externalReference: "order-48291" },
        { idempotencyKey },
    );
    if (booked.payment?.status === "PENDING") {
        // CHECKOUT: send your customer to booked.payment.checkoutUrl
    }
    const delivery = await client.getDelivery(booked.delivery.id);
    if (delivery.engine === "V2") {
        for (const stop of delivery.stops) console.log(stop.kind, stop.status);
    }
} catch (err) {
    if (err instanceof RecipientPhoneRequiredError) {
        // A drop-off needs its delivery code but has no phone: err.field, err.dropoffIndex
    }
    throw err;
}
```

- **Either/or:** send `quoteId` (the price you were quoted) **or** `pickups` and `dropoffs` (priced now). The types refuse both at once, a stop option beside a `quoteId`, `callbackUrl` with `WALLET`, and a `SCHEDULED` time without a `slot`.
- **Delivery codes:** each drop-off completes with its recipient's code, so each needs `recipient.phone` (or `address.contactPhone`). `requireDeliveryProofCode: false` turns codes off, except when any drop-off has `payOnDelivery`. Otherwise the create is a 422 `RecipientPhoneRequiredError`. The quote checks only pay-on-delivery drops, because the code setting comes with the create.
- **One courier:** drop-offs with a different `fleetTypeId`, timing or `courier` are 400 `STOPS_INVALID_INPUT` (`err.reason`: `VEHICLES_DIFFER`, `TIMING` or `COURIERS_DIFFER`). Book them as separate deliveries.
- **Money** is `MoneyWire` (`amountMinor` is an integer string). Use `parseMinorUnits` and `minorUnits`; never parse it as a float.
- **Reads:** `getDelivery` narrows on `engine`. A `V2` delivery has `stops` (visiting order), `planVersion` and `outcome` (`ALL`, `SOME` or `NONE` of the drop-offs completed, once delivered). `listDeliveries` items have `engine` and `stopCount`.

---

### Wallet & payments

| SDK method                                         | HTTP                                           | Returns                   |
| -------------------------------------------------- | ---------------------------------------------- | ------------------------- |
| `getWallet(currency?)`                             | `GET /api/wallet`                              | `MerchantWallet`          |
| `createPaymentCheckout(body, currency?)`           | `POST /api/payments/checkout`                  | `PaymentCheckoutResponse` |
| `getPaymentByExternalReference(externalReference)` | `GET /api/payments/by-external-reference/:ref` | payment / deposit summary |

Pass `externalReference` (max 128 chars) on checkout and delivery create for idempotent reconciliation.

```typescript
const wallet = await client.getWallet("NGN");

const checkout = await client.createPaymentCheckout(
    {
        amount: 10000,
        customerEmail: "customer@example.com",
        externalReference: "order-123",
    },
    "NGN",
);
// checkout.authorization_url or checkout.checkout_url

const payment = await client.getPaymentByExternalReference("order-123");
```

---

### Storefront (sell your own store on your own site)

`client.storefront` is the Storefront API (`/api/stores`, API 3.1.0): your account's own stores only, secret key only, from your server. Lists are pages of `{ items, page: { limit, nextCursor } }`; pass `nextCursor` back as `cursor`. Money is `{ amountMinor, currency }` (use `parseMinorUnits`). These routes never take the client's `displayCurrency`: pass `currency` where a call has it.

| SDK method                                                        | HTTP                                                  | Returns                       |
| ----------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------- |
| `catalogue.listStores(page?)`                                     | `GET /api/stores`                                     | `StorefrontPage<StorefrontStore>` |
| `catalogue.getStore(storeId)`                                     | `GET /api/stores/{storeId}`                           | `StorefrontStore`             |
| `catalogue.listBranches(storeId, page?)`                          | `GET .../branches`                                    | `StorefrontPage<StorefrontBranch>` |
| `catalogue.listProducts(storeId, params?)`                        | `GET .../products`                                    | `StorefrontPage<StorefrontProduct>` |
| `catalogue.getProduct(storeId, idOrSlug, { currency? })`          | `GET .../products/{idOrSlug}`                         | `StorefrontProduct`           |
| `catalogue.listOffers(storeId, params?)`                          | `GET .../offers`                                      | `StorefrontPage<StorefrontOffer>` |
| `catalogue.syncProducts(storeId, body, { idempotencyKey })`       | `POST .../products/sync`                              | `StorefrontProductSyncResult` |
| `stock.list(storeId, branchId, page?)`                            | `GET .../branches/{branchId}/stock`                   | `StorefrontPage<StorefrontBranchStock>` |
| `stock.set(storeId, branchId, rows, { idempotencyKey })`          | `PUT .../branches/{branchId}/stock`                   | `StorefrontStockPushResult`   |
| `shoppers.sendCode(storeId, body)`                                | `POST .../shoppers/login-code`                        | `StorefrontLoginCodeSent`     |
| `shoppers.verify(storeId, body)`                                  | `POST .../shoppers/verify`                            | `StorefrontShopperSession`    |
| `shoppers.me(storeId, { shopperToken, limit?, cursor? })`         | `GET .../shoppers/me`                                 | `StorefrontShopper`           |
| `orders.quote(storeId, body, { shopperToken? })`                  | `POST .../quote`                                      | `StorefrontBagQuote`          |
| `orders.create(storeId, body, { shopperToken, idempotencyKey })`  | `POST .../orders`                                     | `StorefrontOrderPlaced`       |
| `orders.get(storeId, orderId, { shopperToken? })`                 | `GET .../orders/{orderId}`                            | `StorefrontOrder`             |
| `priceOffers.bounds(storeId, item, { shopperToken })`             | `GET .../price-offers/bounds`                         | `StorefrontPriceOfferBounds`  |
| `priceOffers.make(storeId, body, { shopperToken, idempotencyKey })` | `POST .../price-offers`                             | `StorefrontPriceOffer`        |
| `priceOffers.list(storeId, { shopperToken, limit?, cursor? })`    | `GET .../price-offers`                                | `StorefrontPage<StorefrontPriceOffer>` |
| `priceOffers.get(storeId, offerId, { shopperToken })`             | `GET .../price-offers/{offerId}`                      | `StorefrontPriceOffer`        |
| `priceOffers.accept` / `counter` / `decline` / `withdraw`         | `POST .../price-offers/{offerId}/...`                 | `StorefrontPriceOffer`        |
| `returns.get(storeId, orderId, { shopperToken })`                 | `GET .../orders/{orderId}/return`                     | `StorefrontReturn`            |
| `returns.quote(storeId, orderId, body, { shopperToken })`         | `POST .../orders/{orderId}/return/quote`              | `StorefrontReturnQuote`       |
| `returns.book(storeId, orderId, body, { shopperToken, idempotencyKey })` | `POST .../orders/{orderId}/return`             | `StorefrontReturn`            |

A missing shopper token or a malformed `idempotencyKey` rejects with `TypeError` before any request.

A store that is suspended, inactive or switched off answers `403 STORE_NOT_TRADING` on every call except `catalogue.listStores` (`isWaysdropError(err, "STORE_NOT_TRADING")`).

```typescript
import { randomUUID } from "node:crypto";
import { isWaysdropError } from "@waysdrop/sdk";

const sf = client.storefront;
const storeId = "0193b2f4-0000-7000-8000-00000000b001";

// Stock: send `expected` (the count you read) so a sale on Waysdrop since then is never undone.
const pushed = await sf.stock.set(storeId, storeId, [{ sku: "BX-M-BLK", available: 7, expected: 5 }], {
    idempotencyKey: randomUUID(),
});
for (const row of pushed.items) {
    if (row.status === "CONFLICT") console.log(`row ${row.index}: now ${row.available}, read again`);
}

// Sign the shopper in, quote, order.
const sent = await sf.shoppers.sendCode(storeId, { phone: "+2348000000000", shopperIp: req.ip });
const { shopperToken } = await sf.shoppers.verify(storeId, { phone: "+2348000000000", loginId: sent.loginId, code });

const items = [{ variantId: "0193b2f4-0000-7000-8000-00000000e301", quantity: 1 }];
const delivery = { method: "DELIVERY", address: { address: "1 Example Road, Ikeja" }, speed: "STANDARD" } as const;
const quote = await sf.orders.quote(storeId, { items, delivery }, { shopperToken });

const checkoutKey = randomUUID(); // one per checkout, reused on every retry
try {
    const placed = await sf.orders.create(
        storeId,
        { items, delivery, expectedTotalMinor: quote.expectedTotalMinor, currency: quote.currency,
          returnUrl: "https://shop.example/thanks", cancelUrl: "https://shop.example/bag" },
        { shopperToken, idempotencyKey: checkoutKey },
    );
    // send the shopper to placed.paymentUrl; on return, read the order: the return is not proof of payment
} catch (err) {
    if (isWaysdropError(err, "TOTAL_CHANGED")) {
        // quote again and show the new total
    }
}
```

Storefront webhooks (v2): `product.updated`, `product.deleted`, `inventory.updated`, `offer.updated`, `store.updated`, `price_offer.updated`. Narrow a verified, parsed event with `isStorefrontWebhookEvent(event, "inventory.updated")`; on `store.updated`, read every list in `data.object.reload` again.

### FX

| SDK method                          | HTTP                     | Returns                   |
| ----------------------------------- | ------------------------ | ------------------------- |
| `getExchangeRate(from, to)`         | `GET /api/exchange-rate` | `ExchangeRateResponse`    |
| `convertCurrency(amount, from, to)` | `GET /api/convert`       | `ConvertCurrencyResponse` |

```typescript
const rate = await client.getExchangeRate("USD", "NGN");
const converted = await client.convertCurrency(100, "USD", "NGN");
```

---

## Webhooks

Import from `@waysdrop/sdk/webhooks` (or the main package). **Always verify the raw request body** — re-serializing JSON breaks HMAC validation.

An endpoint sends one of two formats. **v2** endpoints (`format: "v2"`, managed under `/v2/webhooks/*`) carry a `Waysdrop-Signature` header and are verified with `verifyWebhookV2` / `constructWebhookEventV2`. **Legacy** endpoints carry `x-waysdrop-signature` and are verified with `verifySignature` (below).

### Webhooks v2

| Function                                                           | Description                                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `verifyWebhookV2(rawBody, header, secret \| secrets[], opts?)`     | Throws `WebhookSignatureError` unless a signature matches and `t` is fresh  |
| `constructWebhookEventV2(rawBody, header, secret \| secrets[], opts?)` | The same check, then returns the parsed `WebhookEventV2`               |
| `isWebhookEventV2(event, type)`                                    | Narrow a verified event by `type`                                           |
| `isWebhookSignatureError(err, reason?)`                            | Narrow a caught error, optionally to one reason                             |

Header: `Waysdrop-Signature: t=<unix seconds>,v1=<hex>[,v1=<hex>]`, where each `v1` is lowercase hex `HMAC-SHA256(key = your endpoint secret "whsec_…", message = t + "." + rawBody)`. The timestamp is inside the MAC, so a captured request cannot be replayed once it is older than the tolerance (default 300 s either way, set with `opts.toleranceSeconds`; `opts.now` returns unix **seconds**, for tests).

**Secret rotation.** After a rotate, Waysdrop signs with the new and the previous secret (one `v1` each) until the previous one expires. Configure both during the window: `verifyWebhookV2(body, header, [process.env.WH_SECRET, process.env.WH_SECRET_PREVIOUS])`. Empty or unset entries are skipped.

`WebhookSignatureError.reason`, in the order the checks run: `MISSING_HEADER`, `NO_SECRETS`, `MALFORMED_HEADER`, `TIMESTAMP_OUT_OF_TOLERANCE`, `SIGNATURE_MISMATCH`, `INVALID_JSON` (only from `constructWebhookEventV2`). Messages never include the body, the header or a secret. Every secret is compared with every signature in constant time.

```typescript
import {
    constructWebhookEventV2,
    isWebhookSignatureError,
} from "@waysdrop/sdk/webhooks";
import express from "express";

app.post(
    "/webhooks/waysdrop",
    express.raw({ type: "application/json" }),
    (req, res) => {
        let event;
        try {
            event = constructWebhookEventV2(
                req.body, // the raw Buffer
                req.header("Waysdrop-Signature"),
                [process.env.WAYSDROP_WEBHOOK_SECRET, process.env.WAYSDROP_WEBHOOK_SECRET_PREVIOUS],
            );
        } catch (err) {
            if (isWebhookSignatureError(err)) {
                return res.status(400).send(err.reason);
            }
            throw err;
        }
        // Delivery is at least once: skip an `event.id` you already handled.
        switch (event.type) {
            case "delivery.collected":
                // event.data.object.object === "delivery"
                break;
            case "inventory.updated":
                // fully typed: event.data.object.branchId, .available, ...
                break;
            default:
                // new types are added over time
                break;
        }
        res.status(200).json({ received: true });
    },
);
```

Storefront events carry fully typed objects; every other type types `data.object.object` and `id` and leaves the remaining fields as `unknown` (see `schemas/webhooks/v2/<type>.v1.json`). Money is `{ amountMinor: string, currency }`: parse it with `parseMinorUnits`.

### Legacy webhooks

| Function                                            | Description                                    |
| --------------------------------------------------- | ---------------------------------------------- |
| `verifySignature(rawBody, signatureHeader, apiKey)` | Constant-time HMAC-SHA256 check                |
| `parseWebhook(rawBody)`                             | Parse `{ event, data }` envelope               |
| `parseWebhookEvent(rawBody)`                        | Typed discriminated union (see `WebhookEvent`) |
| `isWebhookEvent(webhook, eventName)`                | Narrow webhook type by event name              |

Signature header: `x-waysdrop-signature` (hex digest of `HMAC-SHA256(rawBody, apiKey)`).

```typescript
import { verifySignature, parseWebhook } from "@waysdrop/sdk/webhooks";
import express from "express";

app.post(
    "/webhooks/waysdrop",
    express.raw({ type: "application/json" }),
    (req, res) => {
        const sig = req.header("x-waysdrop-signature");
        if (!verifySignature(req.body, sig, process.env.WAYSDROP_API_KEY!)) {
            return res.status(401).send("Invalid signature");
        }
        const { event, data } = parseWebhook(req.body);
        switch (event) {
            case "p2p.delivery.created":
            case "delivery.delivered":
            case "payment.received":
                // handle
                break;
        }
        res.status(200).json({ received: true });
    },
);
```

Supported events include `p2p.delivery.created`, `p2p.delivery.cancelled`, `delivery.*` lifecycle events, `payment.received`, `refund.processed`, and `order.*` — see [Waysdrop webhook docs](https://docs.waysdrop.com/get-started/webhooks).

---

## Error handling

```typescript
import { WaysdropError, isWaysdropError, RecipientPhoneRequiredError } from "@waysdrop/sdk";

try {
    await client.createMultiStopDelivery(body, { idempotencyKey });
} catch (err) {
    if (err instanceof RecipientPhoneRequiredError) {
        console.error(`Add a phone to drop-off ${err.dropoffIndex}`, err.field);
    } else if (isWaysdropError(err, "INSUFFICIENT_FUNDS")) {
        // Top up the merchant wallet; nothing was charged.
    } else if (isWaysdropError(err, "IDEMPOTENCY_REQUEST_IN_PROGRESS")) {
        // Retry the same call, with the same key, after err.retryAfterSeconds.
    } else if (err instanceof WaysdropError) {
        console.error(err.statusCode, err.code, err.field, err.reason, err.message);
    }
}
```

`err.code` is `details.code` (`MULTI_STOP_ERROR_STATUS` lists the multi-stop codes with their status), `err.field` and `err.reason` are `details.field` and `details.reason`, and `err.retryAfterSeconds` comes from `Retry-After`. New codes can appear: fall back on `err.statusCode`.

---

## Types

All response types are exported from `@waysdrop/sdk`: `AccountSummary`, `PricingResponse`, `DeliveryDetail`, `WebhookEvent`, etc. Request body shapes live in `ApiCreateDeliveryRequest`, `ApiCalculateRouteCost`, and related types.

---

## OAuth (Sign in with Waysdrop)

OAuth is **separate from the Partner API** — import from `@waysdrop/sdk/oauth`. Client IDs look like `wdo_live_<32 hex>` or `wdo_staging_<32 hex>`. Confidential apps also use a client secret (`wdos_…`).

| Method                                         | Description                                                      |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `getDiscovery()`                               | OpenID configuration (`/oauth/.well-known/openid-configuration`) |
| `buildAuthorizeUrl({ scope?, state?, pkce? })` | Authorization URL for browser redirect                           |
| `exchangeCode({ code, codeVerifier? })`        | Authorization code → tokens                                      |
| `refreshToken(refreshToken)`                   | Refresh access token                                             |
| `revokeToken(token)`                           | Revoke access or refresh token                                   |
| `getUserInfo(accessToken)`                     | User profile (`sub`, `email`, profiles, …)                       |

PKCE helpers: `generatePkcePair()`, `generateCodeVerifier()`, `generateCodeChallenge()`.

```typescript
import { OAuthClient, generatePkcePair } from "@waysdrop/sdk/oauth";

const oauth = new OAuthClient({
    clientId: process.env.WAYSDROP_OAUTH_CLIENT_ID!,
    clientSecret: process.env.WAYSDROP_OAUTH_CLIENT_SECRET, // confidential apps only
    redirectUri: "https://example.com/oauth/callback",
});

const pkce = generatePkcePair();
const authorizeUrl = oauth.buildAuthorizeUrl({
    scope: "openid profile email",
    pkce,
    state: "csrf-token",
});
// Redirect browser → on callback ?code=…&state=…
const tokens = await oauth.exchangeCode({
    code,
    codeVerifier: pkce.codeVerifier,
});
const user = await oauth.getUserInfo(tokens.access_token);
```

OAuth token/userinfo responses are **raw JSON** (not the Partner API `{ success, data }` envelope). Errors throw `OAuthError`.

See `examples/oauth/` and [OAuth docs](https://docs.waysdrop.com/get-started/oauth). Protocol spec: [waysdrop-api-spec `openapi/oauth-protocol.yaml`](https://github.com/WaysdropHQ/waysdrop-api-spec).

---

## License

MIT
