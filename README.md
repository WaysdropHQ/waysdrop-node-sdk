# @waysdrop/sdk

Official Waysdrop SDK for Node.js and TypeScript.

Covers the **Partner API** (`/api/*`), outbound webhook verification, and **OAuth** (Sign in with Waysdrop). OAuth ships as a [separate import](#oauth-sign-in-with-waysdrop) and does not change the Partner API client.

Running a **courier company**? The [Courier API](#courier-api-run-a-courier-company) has its own client in `@waysdrop/sdk/courier`.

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
    correlationId: "req-7f3a9c21", // optional: 8 to 64 letters, digits, _ or -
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

#### Photos of a package

| SDK method            | HTTP                                       | Returns                |
| --------------------- | ------------------------------------------ | ---------------------- |
| `uploadImages(files)` | `POST /file/bulk-upload?use=delivery`      | `UploadImagesResponse` |

Upload the photo first, then save its address on the package:

```typescript
const { urls } = await client.uploadImages([{ path: "./shoes.jpg" }]);
const [image] = urls;
if (typeof image !== "string") throw new Error("The photo was not saved. Send it again.");

await client.createOrUpdatePackage({
    name: "Shoes",
    quantity: 1,
    weight: { value: "1.2", unit: "kg" },
    image, // within 24 hours of the upload
});
```

- **What you can send:** 1 to 7 images of up to 9 MB each, as JPG, PNG, WebP, GIF or AVIF. An image is its bytes (`Buffer` or `Uint8Array`), a `Blob`, a stream, or `{ path }`.
- **iPhone photos** are often HEIC files, which are not accepted. Turn them into a JPG or PNG first.
- **A wrong file is refused before anything is sent**, with a `TypeError` that says which one and why. The API checks again, and answers with status 400, 413 or 415.
- **`urls` has one entry per image, in your order.** One that could not be saved is `{ error: "UPLOAD_FAILED" }`: send that one again.
- **Photos are private.** An address opens for 15 to 30 minutes, so don't save it to show later.
- Each upload is one billed call, however many images it has. Seven large photos can take longer than 30 seconds to send: give the client a longer `timeout`.

---

### Deliveries

| SDK method                               | HTTP                           | Returns                  |
| ---------------------------------------- | ------------------------------ | ------------------------ |
| `createDeliveryRequest(body, currency?, { idempotencyKey? })` | `POST /api/request`            | `CreateDeliveryResponse` |
| `cancelDeliveryRequest(deliveryId)`      | `POST /api/request/:id/cancel` | `CancelDeliveryResponse` |
| `listDeliveries(params?)`                | `GET /api/deliveries`          | `ListDeliveriesResponse` |
| `getDelivery(deliveryId, currency?)`     | `GET /api/deliveries/:id`      | `DeliveryDetail`         |
| `resendCollectionLink(deliveryId)`       | `POST /api/deliveries/:id/collection-link` | `ResendCollectionLinkResponse` |

**Retry without a second delivery.** Pass an `idempotencyKey`: a text of your own that names this one delivery. Use a new one for each delivery, and the same one, with the same body, on every retry. You then get the first delivery back and pay once. The same key with another body is a 409 `IDEMPOTENCY_KEY_REUSED`: nothing is created or charged. Without a key, every call creates a delivery.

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

// 3. Book it within 15 minutes. One idempotency key per booking: send the same key and the same body on every retry.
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

- **Idempotency key:** the same key with another body is a 409 `IDEMPOTENCY_KEY_REUSED`, and nothing is booked. Use a new key for a new booking.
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
| `getPaymentByExternalReference(externalReference)` | `GET /api/payments/by-external-reference/:ref` | `PaymentLookup`           |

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
// Send the payer to checkout.checkout_url.
// checkout.credit: what your wallet gets, for example { minor: "1000000", currency: "NGN" } (NGN 10,000.00).

const payment = await client.getPaymentByExternalReference("order-123");
```

Leave `callbackUrl` out: only Waysdrop's own pages are accepted there. After paying, the payer sees Waysdrop's own "paid" page.

Two errors to expect, both 422, and nothing was charged: `PAYMENT_UNAVAILABLE` (we can't open a payment page for this amount or country) and `TOP_UP_OVER_MAXIMUM` (too much for one payment: `err.details.maximum` has the most you can ask for).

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
| `shoppers.signOut(storeId, { shopperToken })`                     | `POST .../shoppers/sign-out`                          | `{ signedOut: true }`         |
| `orders.quote(storeId, body, { shopperToken? })`                  | `POST .../quote`                                      | `StorefrontBagQuote`          |
| `orders.create(storeId, body, { shopperToken, idempotencyKey })`  | `POST .../orders`                                     | `StorefrontOrderPlaced`       |
| `orders.get(storeId, orderId, { shopperToken? })`                 | `GET .../orders/{orderId}`                            | `StorefrontOrder`             |
| `orders.list(storeId, { updatedSince?, limit?, cursor? }?)`       | `GET .../orders`                                      | `StorefrontPage<StorefrontOrderListItem>` |
| `priceOffers.bounds(storeId, item, { shopperToken })`             | `GET .../price-offers/bounds`                         | `StorefrontPriceOfferBounds`  |
| `priceOffers.make(storeId, body, { shopperToken, idempotencyKey })` | `POST .../price-offers`                             | `StorefrontPriceOffer`        |
| `priceOffers.list(storeId, { shopperToken, limit?, cursor? })`    | `GET .../price-offers`                                | `StorefrontPage<StorefrontPriceOffer>` |
| `priceOffers.get(storeId, offerId, { shopperToken })`             | `GET .../price-offers/{offerId}`                      | `StorefrontPriceOffer`        |
| `priceOffers.accept` / `counter` / `decline` / `withdraw`         | `POST .../price-offers/{offerId}/...`                 | `StorefrontPriceOffer`        |
| `returns.get(storeId, orderId, { shopperToken })`                 | `GET .../orders/{orderId}/return`                     | `StorefrontReturn`            |
| `returns.quote(storeId, orderId, body, { shopperToken })`         | `POST .../orders/{orderId}/return/quote`              | `StorefrontReturnQuote`       |
| `returns.book(storeId, orderId, body, { shopperToken, idempotencyKey })` | `POST .../orders/{orderId}/return`             | `StorefrontReturn`            |

A product's `condition` is `NEW`, `USED`, or `null` when the store has not said. In `catalogue.syncProducts`, leave it out to keep it, or send `null` to clear it.

A missing shopper token or a malformed `idempotencyKey` rejects with `TypeError` before any request.

A store that is suspended, inactive or switched off answers `403 STORE_NOT_TRADING` (`isWaysdropError(err, "STORE_NOT_TRADING")`). These calls still work: `catalogue.listStores`, `shoppers.me`, `shoppers.signOut`, `orders.get`, `orders.list`, `returns`, and reading price offers.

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

**Sign-in.** A `shopperToken` ends 30 minutes after its last use (`expiresAt`), and at the latest 2 hours after sign-in (`sessionEndsAt`). It never changes. Staging sends no code: it is always `000000`. When the shopper signs out of your site, end the token:

```typescript
try {
    await sf.shoppers.signOut(storeId, { shopperToken });
} catch (err) {
    // SHOPPER_TOKEN_INVALID: it had ended already. Anything else: it may still work, so send it again.
    if (!isWaysdropError(err, "SHOPPER_TOKEN_INVALID")) throw err;
}
```

**Orders you missed.** Webhooks tell you when an order changes. If your server was down, ask for what changed since your last good read:

```typescript
const updatedSince = new Date(lastReadAt.getTime() - 60_000); // a minute back, so nothing is missed
let cursor: string | undefined;
do {
    // Same `updatedSince` on every page.
    const { items, page } = await sf.orders.list(storeId, { updatedSince, limit: 50, cursor });
    for (const order of items) await saveOrder(order); // an order can come twice: save by `order.orderId`
    cursor = page.nextCursor ?? undefined;
} while (cursor);
```

It lists the orders of the store and its branches placed with any of your account's API keys, newest first, without anything about the shopper.

**Match the payment.** `orders.create` gives a `checkoutId` and a `paymentReference`. Save them: the shopper comes back to your `returnUrl` with `?ref=<paymentReference>`, and orders carry both.

**Sell from a branch.** A product's own ids sell from the main store. To sell from a branch, quote and order with the ids of its stock row:

```typescript
const { items: rows } = await sf.stock.list(storeId, branchId);
const row = rows.find((r) => r.sku === "BX-M-BLK" && r.stockState !== "SOLD_OUT");
if (row) {
    const item = row.branchVariantId
        ? { variantId: row.branchVariantId, quantity: 1 }
        : { productId: row.branchProductId, quantity: 1 };
    const fromBranch = await sf.orders.quote(storeId, { items: [item] });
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

An endpoint sends one of two formats. **v2** endpoints (`format: "v2"`, all new ones) carry a `Waysdrop-Signature` header and are verified with `verifyWebhookV2` / `constructWebhookEventV2`. **Legacy** endpoints carry `x-waysdrop-signature` and are verified with `verifySignature` (below).

### Set up webhooks

A webhook is a message Waysdrop sends to your server when something happens, such as a delivery being collected. An **endpoint** is the address of yours it goes to. Set them up here or in the dashboard. Secret key only; none of these calls is billed.

| SDK method                                           | HTTP                                                | Returns                  |
| ---------------------------------------------------- | --------------------------------------------------- | ------------------------ |
| `webhooks.listEventTypes()`                          | `GET /v2/webhooks/event-types`                      | `WebhookEventCatalogue`  |
| `webhooks.createEndpoint(body)`                      | `POST /v2/webhooks/endpoints`                       | `WebhookEndpointCreated` |
| `webhooks.listEndpoints()`                           | `GET /v2/webhooks/endpoints`                        | `WebhookEndpointList`    |
| `webhooks.getEndpoint(endpointId)`                   | `GET /v2/webhooks/endpoints/{id}`                   | `WebhookEndpoint`        |
| `webhooks.updateEndpoint(endpointId, body)`          | `PATCH /v2/webhooks/endpoints/{id}`                 | `WebhookEndpointUpdated` |
| `webhooks.deleteEndpoint(endpointId)`                | `DELETE /v2/webhooks/endpoints/{id}`                | `WebhookEndpointDeleted` |
| `webhooks.rotateSecret(endpointId, { expiresInSeconds? }?)` | `POST /v2/webhooks/endpoints/{id}/secret/rotate` | `WebhookSecretRotated` |
| `webhooks.ping(endpointId)`                          | `POST /v2/webhooks/endpoints/{id}/ping`             | `WebhookPingSent`        |
| `webhooks.listDeliveries(endpointId, params?)`       | `GET /v2/webhooks/endpoints/{id}/deliveries`        | `WebhookDeliveryPage`    |
| `webhooks.replay(endpointId, { from, to, types?, scope? })` | `POST /v2/webhooks/endpoints/{id}/replay`    | `WebhookReplayQueued`    |
| `webhooks.getDelivery(deliveryId)`                   | `GET /v2/webhooks/deliveries/{id}`                  | `WebhookDeliveryDetail`  |
| `webhooks.resendDelivery(deliveryId)`                | `POST /v2/webhooks/deliveries/{id}/resend`          | `WebhookDelivery`        |

```typescript
// 1. Add your address. Save the secret now: it is never shown again.
const { endpoint, secret } = await client.webhooks.createEndpoint({
    url: "https://shop.example/webhooks/waysdrop",
    enabledEvents: ["delivery.collected", "delivery.delivered"], // or ["*"] for everything
    description: "Order updates",
});
await saveSecret(secret); // your own function

// 2. Send a test event, and see how it went.
const { deliveryId } = await client.webhooks.ping(endpoint.id);
const delivery = await client.webhooks.getDelivery(deliveryId);
console.log(delivery.status, delivery.responseStatus, delivery.errorCode); // "pending" for the first moments
```

`createEndpoint` is not safe to repeat: every call makes an endpoint. When an answer got lost, look in `listEndpoints` first. An account can have 16.

**Your server was down?** Send the events of that time again, up to 28 days back and 7 days per call:

```typescript
const to = new Date();
let from: Date | string | null = new Date(to.getTime() - 24 * 60 * 60 * 1000);
while (from) {
    const { nextFrom } = await client.webhooks.replay(endpoint.id, { from, to, scope: "undelivered" });
    from = nextFrom; // not null: there is more
}
```

`scope: "undelivered"` sends only what your address never accepted. Your server can still get an event twice: skip an `event.id` you already handled.

**An endpoint can switch itself off:** when your address answers 410, or accepts nothing for 3 days. `disabledReason` says why. Switch it on with `updateEndpoint(id, { status: "enabled" })`, then replay what you missed.

**Errors.** `WEBHOOK_ERROR_STATUS` lists them. When the key is refused, `err.code` is a general `UNAUTHENTICATED` or `FORBIDDEN`, and `err.reason` has the exact one, such as `API_KEY_EXPIRED`:

```typescript
import { isWaysdropError } from "@waysdrop/sdk";

try {
    await client.webhooks.createEndpoint({ url: "http://shop.example/hook", enabledEvents: ["*"] });
} catch (err) {
    if (isWaysdropError(err, "WEBHOOK_URL_INVALID")) console.error(err.reason); // "NOT_HTTPS"
    else throw err;
}
```

### Webhooks v2

| Function                                                           | Description                                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `verifyWebhookV2(rawBody, header, secret \| secrets[], opts?)`     | Throws `WebhookSignatureError` unless a signature matches and `t` is fresh  |
| `constructWebhookEventV2(rawBody, header, secret \| secrets[], opts?)` | The same check, then returns the parsed `WebhookEventV2`               |
| `isWebhookEventV2(event, type)`                                    | Narrow a verified event by `type`                                           |
| `isWebhookSignatureError(err, reason?)`                            | Narrow a caught error, optionally to one reason                             |

Header: `Waysdrop-Signature: t=<unix seconds>,v1=<hex>[,v1=<hex>]`, where each `v1` is lowercase hex `HMAC-SHA256(key = your endpoint secret "whsec_…", message = t + "." + rawBody)`. The timestamp is inside the MAC, so a captured request cannot be replayed once it is older than the tolerance (default 300 s either way, set with `opts.toleranceSeconds`; `opts.now` returns unix **seconds**, for tests).

**Secret rotation.** After a rotate (`client.webhooks.rotateSecret`), Waysdrop signs with the new and the previous secret (one `v1` each) until the previous one expires. Configure both during the window: `verifyWebhookV2(body, header, [process.env.WH_SECRET, process.env.WH_SECRET_PREVIOUS])`. Empty or unset entries are skipped.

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

On `order.*` and `payment.*`, the amounts (`total` of an order, `amount` of a payment) are in US dollars. What the shopper paid is in `charge`, in their currency; on a refund it is what they got back. It can be null on an old order. An `order.*` object also has `checkoutId` and `paymentReference`. `client.storefront.orders.get` gives you the whole order, typed.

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

Supported events include `p2p.delivery.created`, `p2p.delivery.cancelled`, `delivery.*` lifecycle events, `payment.received`, `refund.processed`, and `order.*` — see [Waysdrop webhook docs](https://www.waysdrop.com/doc/get-started/webhooks).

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
        for (const { field, message } of err.errors) console.error(field, message);
        console.error(err.statusCode, err.code, err.message, err.nextStep, err.correlationId);
    }
}
```

`err.code` is `details.code` (`MULTI_STOP_ERROR_STATUS` lists the codes of creating a delivery with their status), `err.field` and `err.reason` are `details.field` and `details.reason`, and `err.retryAfterSeconds` comes from `Retry-After`. New codes can appear: fall back on `err.statusCode`.

`COMMON_ERROR_STATUS` has the codes any `/api/*` call can return, `STOREFRONT_ERROR_STATUS` those of the Storefront API, `PAYMENT_ERROR_STATUS` those of `createPaymentCheckout`, `DELIVERY_REQUEST_ERROR_STATUS` those only `createDeliveryRequest` returns, `CANCEL_DELIVERY_ERROR_STATUS` and `COLLECTION_LINK_ERROR_STATUS` those of cancelling and of the collection link, and `WEBHOOK_ERROR_STATUS` those of `client.webhooks`. `PRICING_UNAVAILABLE` is 422 on a delivery or a return quote (sending it again does not help) and 503 on the Storefront (try again in a moment).

| Status | `err.code` | What to do |
| ------ | ---------- | ---------- |
| 400 | `VALIDATION_FAILED` | Fix the fields in `err.errors` (`{ field, message }`). It is empty when no single field is wrong, such as a body that is not JSON: read `err.message`. |
| 401, 403 | `API_KEY_...`, `SECRET_KEY_IN_BROWSER` | The key is missing, wrong, expired, switched off or not allowed here. `err.nextStep` says what to do. |
| 402 | `API_BILLING_UNPAID` | Top up your merchant wallet. |
| 403 | `API_KEY_STORE_SUSPENDED` | Waysdrop suspended a store of your account. Contact support. The same key works again when the suspension ends. |
| 409 | `IDEMPOTENCY_KEY_REUSED` | This key was used with another body. Nothing was done. To retry, send the first body again; for something new, use a new key. |
| 422 | `PAYMENT_UNAVAILABLE` | We can't open a payment page for this amount or country. Nothing was created or charged. |
| 413, 415 | `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE` | Change the request. Sending it again does not help. |
| 429 | `RATE_LIMITED`, `QUOTA_EXCEEDED`, and the Storefront's limits | Wait `err.retryAfterSeconds`. Only a `PRICE_OFFER_LIMIT` with `err.details.limit` `TOO_MANY_LIVE` has none: an open offer must be answered or withdrawn first. |
| 503 | `MAINTENANCE` | Nothing was done. Send it again after `err.retryAfterSeconds`, with the same `idempotencyKey`. |
| 503 | `SERVICE_BUSY` | The problem is on our side. Keep the key and the shopper token, and try again after `err.retryAfterSeconds`, with the same `idempotencyKey`. |

`err.nextStep` is always there on a refused key, a 429, `MAINTENANCE` and `SERVICE_BUSY`. It is for you and your team: don't show it to shoppers. Log `err.correlationId`, and send it to Waysdrop support when you need help.

An answer that is not JSON (a proxy's error page) or a redirect is a `WaysdropError` too, with its `statusCode` and no `code`. Redirects are never followed, so your key only goes to the address you set.

---

## Types

All response types are exported from `@waysdrop/sdk`: `AccountSummary`, `PricingResponse`, `DeliveryDetail`, `WebhookEvent`, etc. Request body shapes live in `ApiCreateDeliveryRequest`, `ApiCalculateRouteCost`, and related types.

---

## Courier API (run a courier company)

For companies whose riders deliver on Waysdrop: get job requests, accept them, choose the rider, finish each stop. It has its own import, its own client and its own key. Nothing here uses the Partner API client.

```typescript
import { CourierClient } from "@waysdrop/sdk/courier";

const courier = new CourierClient({ apiKey: process.env.WAYSDROP_COURIER_KEY });

const { company, livemode } = await courier.getCourierAccount();
```

The company's owner makes the key on the courier website, under **API**. **The key decides everything:** `wsc_test_…` works with practice jobs, `wsc_live_…` with real ones. Going live means changing the key, nothing else. Keep it on your server: the client refuses to run in a web page.

| Option       | Default                    | Meaning                                                                      |
| ------------ | -------------------------- | ---------------------------------------------------------------------------- |
| `apiKey`     | required                   | Your courier key                                                             |
| `timeout`    | `30_000`                   | How long one try may take, in milliseconds                                   |
| `maxRetries` | `2`                        | How often a call is sent again, when that is [safe](#retries-and-idempotency) |
| `baseUrl`    | `https://api.waysdrop.com` | Another address, for example your own test server                            |
| `fetch`      | Node's                     | Your own, for example for a proxy                                            |

### One rule for every method

A method has the name of the API's operation, and takes: **the ids in the path, then the body or the filters, then options.** So when a guide or an error says "use `getPickupCode`", that is the method. It returns the answer's `data`. Your editor shows what each method and field means.

| Work             | Methods                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Your key         | `getCourierAccount`                                                                                                          |
| Jobs             | `listJobRequests`, `acceptJob`, `declineJob`, `assignJob`, `listJobs`, `getJob`                                              |
| Stops            | `startStop`, `arriveAtStop`, `getPickupCode`, `uploadProof`, `completeStop`, `failStop`                                      |
| Riders           | `listRiders`, `inviteRider`, `getRider`, `updateRider`, `removeRider`, `sendRiderLocations`                                  |
| Vehicles         | `listVehicleTypes`, `uploadVehiclePhoto`, `addVehicle`, `listVehicles`, `getVehicle`, `updateVehicle`, `removeVehicle`       |
| Practice         | `createPracticeJob`, `playPracticeEvent`, `listPracticeEvents`                                                               |

Options, on every call: `timeout`, `signal` (an `AbortSignal`) and `correlationId` (your own id for the call). Writes also take `idempotencyKey`.

### Run a practice job

With a test key you can do the whole flow alone. Nobody is rung and no money moves.

```typescript
const { jobId } = await courier.createPracticeJob({ scenario: "simple" });

// The request, with the riders who can take it.
const request = await courier.getJob(jobId);
if (request.object !== "job_request") throw new Error("Already accepted");
const { riderId } = request.offers[0]!;

await courier.acceptJob(jobId, { riderId });

// Now it is a job, with addresses, and `nextStopId` to work on.
const job = await courier.getJob(jobId);
if (job.object === "job" && job.nextStopId && job.practice) {
    await courier.arriveAtStop(job.nextStopId, { riderId, location: job.practice.standHere });
}
```

[`examples/courier/practice-job.mjs`](examples/courier/practice-job.mjs) goes on to the end: the pickup code, every drop-off, and the events your system would get.

### Lists

A list can be read in two ways:

```typescript
// Every item. The next page is fetched when you get there.
for await (const job of courier.listJobs({ state: "PAST" })) {
    console.log(job.id, job.status);
}

// One page.
const { items, page } = await courier.listJobs({ limit: 50 });
const next = page.nextCursor; // null on the last page
```

### Photos

`file` can be bytes (`Buffer`), a `Blob`, a stream, or `{ path }`. JPG, PNG, WebP or AVIF, up to 9 MB.

```typescript
const proof = await courier.uploadProof({ riderId, stopId, kind: "PHOTO", file: { path: "handover.jpg" } });
await courier.completeStop(stopId, { riderId, location, code, proofIds: [proof.id] });
```

A plain text is refused on purpose: a path that comes from someone else could read any file on your server.

### Retries and idempotency

Every write is sent with an `Idempotency-Key`, so Waysdrop never does it twice. The client makes one for each call and uses the same one when it tries again.

| What happened                             | Sent again?                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| No connection, or no answer in time       | Yes                                                                                  |
| `429`, or `SERVICE_BUSY`                  | Yes                                                                                  |
| `INTERNAL_ERROR`, or a `500`, `502`, `503` or `504` from a proxy | Yes                                                         |
| `IDEMPOTENCY_REQUEST_IN_PROGRESS`: the first try is still being handled | Yes                                                  |
| Anything else                             | No. That includes `CODE_UNAVAILABLE`: the receiver has a new code, so ask for it      |

The wait is `Retry-After` (or half a second), doubled each time, at most a minute, plus a random part of a second. If `Retry-After` is over a minute, you get the error at once.

To be able to repeat an action after your program restarts, make the key yourself and save it first:

```typescript
const idempotencyKey = crypto.randomUUID(); // save it with the action, then:
await courier.acceptJob(jobId, { riderId }, { idempotencyKey });
```

A failed write has the key it used in `err.idempotencyKey`. When a call still fails after its retries, send the same call with that key later.

`sendRiderLocations` has no key: sending a position twice does no harm. Send `capturedAt`, so a late one is not taken for a new one.

### When a call fails

Every failure is a `CourierError`. Switch on `code`, never on `message`:

```typescript
import { isCourierError } from "@waysdrop/sdk/courier";

try {
    await courier.completeStop(stopId, { riderId, location, code });
} catch (err) {
    if (isCourierError(err, "CODE_INVALID")) {
        askAgain(err.details.attemptsLeft);
    } else if (isCourierError(err)) {
        console.error(err.code, err.nextStep, err.correlationId);
    } else {
        throw err;
    }
}
```

| Field               | Meaning                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `code`              | The stable name. `COURIER_ERROR_STATUS` lists them all, with what each means                   |
| `message`           | What went wrong, for people                                                                    |
| `nextStep`          | What to do now                                                                                 |
| `statusCode`        | The HTTP status. `null` when there was no answer                                               |
| `details`           | More for your code, such as `errors` (each wrong field), `attemptsLeft` or `reason`            |
| `correlationId`     | The id of this call. Log it, and send it to support                                            |
| `retryAfterSeconds` | How long to wait, when Waysdrop said so                                                        |
| `idempotencyKey`    | The key of this write, to send the same action again                                           |
| `operation`         | The method you called                                                                          |

Three codes come from the SDK itself: `CONNECTION_FAILED`, `REQUEST_TIMED_OUT` and `UNEXPECTED_RESPONSE` (something else answered, such as a proxy). A mistake in the call, such as an empty id, is a `TypeError`, and nothing is sent. An error never contains your key.

**New values can appear.** A newer API can send a state, code or event this version does not know. You get it as it is, so always have a `default`.

### Webhooks

```typescript
import { constructCourierEvent, isWebhookSignatureError } from "@waysdrop/sdk/courier";
import express from "express";

const app = express();

app.post("/webhooks/waysdrop", express.raw({ type: "application/json" }), async (req, res) => {
    let event;
    try {
        event = constructCourierEvent(req.body, req.headers["waysdrop-signature"], [
            process.env.WAYSDROP_WEBHOOK_SECRET,
            process.env.WAYSDROP_WEBHOOK_SECRET_PREVIOUS, // only while you replace the secret
        ]);
    } catch (err) {
        if (isWebhookSignatureError(err)) return res.sendStatus(400);
        throw err;
    }
    await saveOnce(event.id, event); // your own queue or database; the same event can come twice
    res.sendStatus(200); // within 10 seconds, then do the work
});
```

`event` is one of ten types (`COURIER_EVENT_TYPES`), `ping` included. Switch on `event.type`, and `event.data.object` has that event's fields. Events carry ids and states, never customer details: read the job with `getJob` and work with that. Always pass the raw bytes, not parsed JSON. A message more than 5 minutes old is refused.

The test button on the courier website sends `ping`. It is not about a job, and from a live address its `livemode` is `true`: answer 2xx and do nothing else. A type this version does not know still comes through, so keep a `default`:

```typescript
switch (event.type) {
    case "job.requested":
        await offerToRiders(event.data.object.id);
        break;
    default: // `ping`, or a type from a newer API: nothing to do
}
```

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

See `examples/oauth/` and [OAuth docs](https://www.waysdrop.com/doc/get-started/oauth) (for partners: sign in with your Waysdrop account and ask for access).

---

## License

MIT
