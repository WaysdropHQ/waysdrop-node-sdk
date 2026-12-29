# Changelog

## Unreleased

Nothing you wrote for 2.6.0 has to change.

- **Who brings a delivery.** `delivery.*` webhooks have a new field, `method`: `courier`, `warehouse`, `store`, or null (a store order not accepted yet, one the shopper collects, or one from before the field). With `store`, the store brings the order itself: `courier` is null and `delivery.assigned` is not sent. New values can be added, so keep a default branch. Type: `DeliveryMethod`, on `event.data.object.method`.

## 2.6.0 (API 3.1.0) - 2026-12-29

Nothing you wrote for 2.5.0 has to change.

- **Set up webhooks from code.** `client.webhooks`: `listEventTypes`, `createEndpoint`, `listEndpoints`, `getEndpoint`, `updateEndpoint`, `deleteEndpoint`, `rotateSecret`, `ping`, `listDeliveries`, `getDelivery`, `resendDelivery` and `replay`. Choose which address of yours gets which events, see what was sent, and send it again up to 28 days back. Secret key only; none of it is billed.
- **Upload package photos.** `client.uploadImages(files)` takes 1 to 7 images (bytes, a `Blob`, a stream or `{ path }`) and gives back an address for each, to use as a package's `image`. A file over 9 MB, a HEIC photo, or a file that is not an image rejects with `TypeError` before anything is sent.
- **An idempotency key used again with another body is refused.** The API now answers 409 `IDEMPOTENCY_KEY_REUSED` on `createDeliveryRequest` too, as on `createMultiStopDelivery`, and nothing is created or charged. Before, it gave the first delivery back. To retry, send the same body with the same key. For a new delivery, use a new key.
- **New error codes.** `API_KEY_STORE_SUSPENDED` in `COMMON_ERROR_STATUS`; `PAYMENT_UNAVAILABLE` and `CURRENCY_UNAVAILABLE` in `MULTI_STOP_ERROR_STATUS` (`createDeliveryRequest` returns them too). New lists: `PAYMENT_ERROR_STATUS` (`TOP_UP_OVER_MAXIMUM`, `PAYMENT_UNAVAILABLE`), `DELIVERY_REQUEST_ERROR_STATUS`, `CANCEL_DELIVERY_ERROR_STATUS`, `COLLECTION_LINK_ERROR_STATUS` and `WEBHOOK_ERROR_STATUS`.
- `err.errors` and `err.quota` are also filled where the API sends them in the other of its two places, as on `client.webhooks`.
- **New or used.** `condition` on Storefront products and on `catalogue.syncProducts`: `NEW`, `USED` or `null`.
- `credit` on `createPaymentCheckout`: what your wallet gets when the payment is made.
- `getPaymentByExternalReference` returns a typed `PaymentLookup`.
- Fields the API already took: `pinSource`, `gpsAccuracyM`, `gpsFixAt`, `landmark` and `deliveryInstructions` on an origin or destination; `courierIds`; `packageType` and `items` on `getPricing`; `isStale` and `fromSnapshot` on display amounts.
- Docs: leave `callbackUrl` out. Only Waysdrop's own pages are accepted there.

## 2.5.0 (API 3.1.0) - 2026-12-24

2.3.0 and 2.4.0 were not published on their own; their changes are in 2.5.0.

- **Courier API** as `CourierClient` in `@waysdrop/sdk/courier`, for courier companies with their own `wsc_` key. All 29 operations, each with the operation's own name; practice jobs with a test key.
    - Every write gets an `Idempotency-Key`, the same one on each retry. Lost connections, timeouts, `429`, `SERVICE_BUSY`, `INTERNAL_ERROR`, a proxy's `500`, `502`, `503` or `504`, and `IDEMPOTENCY_REQUEST_IN_PROGRESS` are sent again, after `Retry-After`.
    - `CourierError` with `code`, `nextStep`, `statusCode`, `details`, `correlationId`, `retryAfterSeconds` and `idempotencyKey`, and `isCourierError(err, code?)`.
    - Lists give one page when awaited, or every item with `for await`.
    - `uploadProof` and `uploadVehiclePhoto` take bytes, a `Blob`, a stream or `{ path }`.
    - `constructCourierEvent` checks a webhook and gives one of ten typed events, `ping` included.
    - The types are made from the API contract (`npm run contract`), with its words as comments.
- **Safer existing clients** (`WaysdropClient`, its `storefront`, and `OAuthClient`):
    - Redirects are not followed: the key, secret or token would go along. A redirect is an error with its status.
    - `console.log`, `util.inspect` and `JSON.stringify` of a client no longer show the API key or the client secret.
    - An answer that is not JSON is a `WaysdropError` (`OAuthError` for OAuth) with the status, not a `SyntaxError`. It never repeats the answer's text.
    - `fetchOpenIdConfiguration` throws an `OAuthError`, with the same message as before.
    - `getDiscovery` and `fetchOpenIdConfiguration` have a time limit, as the other calls: the client's `timeout`, or a third argument (30 seconds).
    - A `clientSecret`, access token or `shopperToken` with a space, line break or other character that can't be in a header is a `TypeError` before anything is sent. It never repeats the value.
    - An id that is empty, `.` or `..` is a `TypeError`, and `cancelDeliveryRequest` and `deletePackage` encode theirs: a wrong id could reach another route with your key.
    - The key and secret are now private fields (`#`), so a client wrapped in a JavaScript `Proxy` may fail. Wrap your own functions instead.
- **Price offers in the Storefront API.** `storefront.priceOffers`: `bounds`, `make`, `list`, `get`, `accept`, `counter`, `decline`, `withdraw`. A signed-in shopper offers your store a lower price on a product whose `takesPriceOffers` is true. Every call takes the `shopperToken`; those that change something also take an `idempotencyKey` and need a phone sign-in. Your store answers in Waysdrop.
- **Buy at the agreed price.** `priceOfferId` on the items of `orders.quote` and `orders.create`, when the offer's `canOrder` is true. It is sold at the agreed price or refused (`PRICE_OFFER_UNAVAILABLE`), never at the full price instead. Quote lines and order items have `priceSource` (`LIST`, `OFFER`, `PRICE_OFFER`) and `priceOfferId`.
- **Webhook `price_offer.updated`**, typed, with the object `price_offer`.
- New error codes: `PRICE_OFFER_NOT_FOUND`, `PRICE_OFFER_CHANGED`, `PRICE_OFFER_REFUSED`, `PRICE_OFFER_LIMIT`, `PRICE_OFFER_UNAVAILABLE`, `PRICE_OFFER_IN_USE`.
- **Your orders, without a shopper.** `storefront.orders.list(storeId, { updatedSince?, limit?, cursor? })`: the orders of a store and its branches placed with any of your API keys, newest first. Use `updatedSince` to catch up after your server was down.
- **Sign a shopper out.** `storefront.shoppers.signOut(storeId, { shopperToken })` ends the token at once.
- **How long a sign-in lasts.** A shopper token ends 30 minutes after its last use, at the latest 2 hours after sign-in: `expiresAt` and `sessionEndsAt` on `shoppers.verify` and `shoppers.me`.
- **Sell from a branch.** Stock rows have `branchProductId` and `branchVariantId`: quote and order with them.
- **Match payments.** `checkoutId` and `paymentReference` on placed orders, order lists and orders.
- **Clearer errors.** `WaysdropError` has `errors` (each wrong field of a `VALIDATION_FAILED`), `nextStep` and `correlationId`. `COMMON_ERROR_STATUS` and `CommonErrorCode` list the codes any `/api/*` call can return: a missing, wrong or expired key, limits, `PAYLOAD_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `MAINTENANCE` and `SERVICE_BUSY`. `STOREFRONT_ERROR_STATUS` has every code a quote, an order, a sign-in or a price offer can answer, each with what to do; `PRICING_UNAVAILABLE` is 503 there, and 422 on deliveries and return quotes. `DeliveryRequestErrorCode` has the two codes only `createDeliveryRequest` returns.
- **`createDeliveryRequest` answers are typed further:** `engine`, `payment` (`DeliveryRequestPayment`) and `quote.total`. `payment.method` is how the delivery was paid; a retry leaves it out when you owed nothing.
- **Deprecated:** `fx.source` of a wallet debit on `createMultiStopDelivery`. It is still sent; don't use it.
- Also new on Storefront answers: `closedUntil` on stores and branches, `closedUntil` and `closedUntilLabel` on a quote's `opening`, `lon` on a branch's `location`, `kind` on a quote's offers and progress, and the refund states `DECLINED` and `NEEDS_SUPPORT`.
- Docs: `STORE_NOT_TRADING` does not stop reads of orders, returns, price offers and `shoppers.me`.

## 2.4.0 (API 3.1.0) - 2026-12-23

- **Safe retries on `createDeliveryRequest`.** A third, optional argument `{ idempotencyKey }` (`CreateDeliveryRequestOptions`) sends `Idempotency-Key` on `POST /api/request`. Use one per delivery and send the same key on every retry: a repeat returns the first delivery and charges nothing again. Never reuse a key for another delivery. The key is `^[A-Za-z0-9_.:-]{1,255}$`, checked before any request, as on the other calls. Calls without a key are unchanged, and every one of them creates a delivery. A malformed key rejects with `TypeError`.

## 2.3.0 (API 3.1.0) - 2026-12-21

- **Webhooks v2 verification.** `verifyWebhookV2(rawBody, header, secret | secrets[], { toleranceSeconds?, now? })` checks the `Waysdrop-Signature` header (`t=<unix s>,v1=<hex>[,v1=…]`, HMAC-SHA256 over `t + "." + rawBody`) in constant time, accepts any `v1` against any of your secrets (rotation), and refuses a timestamp more than 300 s (default) from now. `constructWebhookEventV2` does the same and returns the parsed `WebhookEventV2`, a union on `type` over the 29 v2 event types (`WEBHOOK_V2_EVENT_OBJECT`), narrowed with `isWebhookEventV2`.
- `WebhookSignatureError` with `reason`: `MISSING_HEADER`, `NO_SECRETS`, `MALFORMED_HEADER`, `TIMESTAMP_OUT_OF_TOLERANCE`, `SIGNATURE_MISMATCH` or `INVALID_JSON` (the spec's six codes), and `isWebhookSignatureError(err, reason?)`.
- `verifyWebhookV2` refuses a header with any non-ASCII byte, or longer than 1024 bytes, as `MALFORMED_HEADER` before parsing it.
- Tested against the spec vectors (`fixtures/webhooks/v2/signature.json`) and vectors made with the server's own signer. The legacy `verifySignature` (`x-waysdrop-signature`) is unchanged.

## 2.2.0 (API 3.1.0)

- **Storefront API** as `client.storefront`, grouped as `catalogue` (stores, branches, products, offers, product sync), `stock` (read, and set with `expected`), `shoppers` (sign-in code, verify, `me`), `orders` (quote, create, get) and `returns` (get, quote, book). Types for every request, response and row result (`StorefrontStockRow` and `StorefrontBagItem` name exactly one item; `StorefrontDelivery` refuses a speed on a pickup and needs a date and slot for `SCHEDULED`).
- The shopper token is passed per call (`{ shopperToken }`, sent as `X-Shopper-Token`); routes that need it reject with `TypeError` without one, before any request. `stock.set`, `catalogue.syncProducts`, `orders.create` and `returns.book` need an `idempotencyKey`, checked the same way.
- `STOREFRONT_ERROR_STATUS` and `StorefrontErrorCode` (part of `WaysdropErrorCode`, so `isWaysdropError(err, "TOTAL_CHANGED")` narrows). A store that is suspended, inactive or switched off is `403 STORE_NOT_TRADING` on every call except `catalogue.listStores`.
- Storefront webhook v2 types: `STOREFRONT_WEBHOOK_EVENT_TYPES`, `StorefrontWebhookEvent` and `isStorefrontWebhookEvent`.
- Docs: `expected` on a stock row is compared with the listed `available` (min(product, variant) for a variant capped by its product), read under the lock, and a `CONFLICT` row carries that current figure. The offers list holds only live offers your store pays for (audiences `EVERYONE` and `PAST_BUYERS`), so a page can be short.

## 2.1.0 (API 3.0.0)

- Pickup confirmation (#200): the courier holds the code and the pickup contact confirms it. The `delivery.awaiting.collection` webhook's `proofCode` is `string | null` (`null` for a courier pickup) and has a new `collectionConfirmation` field (`CollectionConfirmation`).
- New `resendCollectionLink(deliveryId)` (`POST /api/deliveries/:id/collection-link`).
- Docs on `requireCollectionProofCode` / `requireDeliveryProofCode` and on `DeliveryProof.code`. Names and defaults are unchanged.
- **Multi-stop deliveries:** `quoteMultiStopDelivery(body)` (`POST /api/deliveries/quote`) and `createMultiStopDelivery(body, { idempotencyKey, currency? })` (`POST /api/deliveries`, `Idempotency-Key` required and checked before any request). Strict request types: a quote **or** stops, `WALLET` with `walletCurrency` or `CHECKOUT` with `callbackUrl`, `SCHEDULED` only with a `slot`, and a `CourierChoice` union that requires each mode's id.
- **Typed errors:** `RecipientPhoneRequiredError` (422 `RECIPIENT_PHONE_REQUIRED`, with `field`, `reason` and `dropoffIndex`), `MULTI_STOP_ERROR_STATUS`, `isWaysdropError(err, code)`, and `WaysdropError.field`, `.reason` and `.retryAfterSeconds` (from `Retry-After`).
- **Money:** `MoneyWire` / `MoneyInput` in integer minor units (strings), with `parseMinorUnits` (to `bigint`) and `minorUnits` (from `bigint`).
- **Reads:** `DeliveryDetail` is a union on `engine`: `V2` adds `stops` (`DeliveryStop`, the same object as `delivery.stop.*` webhooks), `planVersion` and `outcome`. `ListDeliveriesResponse.data` is now `DeliveryListItem[]` (the summary the API returns, with `engine` and `stopCount`); it was typed as `DeliveryDetail[]`.
- **Type fixes to match the server:** `DeliveryType` is `P2P | ORDER | ERRAND` (`STORE` and `PERSONAL` never existed); `RouteType` is the server's enum (`INTRA_CITY` never existed; `INTER_REGION`, `INTER_CONTINENT` added); `DeliveryStatus` gains `REASSIGNING`, `PACKAGE_ASSIGNED`, `ORDER_*` and `AWAITING_CONFIRMATION`. The legacy `delivery.delivered` webhook data has `outcome`.

## 2.0.0 (API 3.0.0)

- **Breaking:** package `size` is removed (the API answers a body carrying it with `400 PACKAGE_SIZE_REMOVED`). `PackageSize` and `DeliveryPackage.size` are gone.
- **Breaking:** `createOrUpdatePackage` takes `weight: { value, unit }` (`kg`, `g`, `lb`, `t` or `l`; 1 l counts as 0.98 kg), required on create. The old `weight?: number` was never accepted by the API.
- `DeliveryPackage.weightDetail`: the weight as entered (`{ kg, display: { value, unit } }`).
- `WaysdropError.code`: the API's machine-readable code from `details.code`.

## 1.1.0

- OAuth submodule at `@waysdrop/sdk/oauth` (Sign in with Waysdrop)
- `OAuthClient`, PKCE helpers, discovery, token exchange, userinfo, revoke
- Shared PKCE test vector with `waysdrop-api-spec`

## 1.0.1

- Comprehensive README with full API reference and examples

## 1.0.0

- Initial release: Partner API client (18 endpoints) + webhook verify/parse
- Full request/response typings for all Partner API methods and webhook envelopes
