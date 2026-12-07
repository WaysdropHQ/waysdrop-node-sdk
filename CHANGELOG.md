# Changelog

## Unreleased

- Pickup confirmation (#200): the courier holds the code and the pickup contact confirms it. The `delivery.awaiting.collection` webhook's `proofCode` is `string | null` (`null` for a courier pickup) and has a new `collectionConfirmation` field (`CollectionConfirmation`).
- New `resendCollectionLink(deliveryId)` (`POST /api/deliveries/:id/collection-link`).
- Docs on `requireCollectionProofCode` / `requireDeliveryProofCode` and on `DeliveryProof.code`. Names and defaults are unchanged.

## 1.1.0

- OAuth submodule at `@waysdrop/sdk/oauth` (Sign in with Waysdrop)
- `OAuthClient`, PKCE helpers, discovery, token exchange, userinfo, revoke
- Shared PKCE test vector with `waysdrop-api-spec`

## 1.0.1

- Comprehensive README with full API reference and examples

## 1.0.0

- Initial release: Partner API client (18 endpoints) + webhook verify/parse
- Full request/response typings for all Partner API methods and webhook envelopes
