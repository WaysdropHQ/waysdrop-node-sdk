# The contract this SDK is built from

`courier/` is a copy of the Courier API contract of `waysdrop-api-spec`: the OpenAPI file, the webhook schemas and the webhook examples. `courier/SOURCE.json` says which commit. `lib/` has that repo's own YAML reader and JSON Schema checker, so nothing needs to be installed.

Nothing in this folder is in the published package.

- `src/courier/contract.ts` is made from it. Never edit that file by hand.
- `tests/courier-contract.test.mjs` checks every method against it, and fails when `contract.ts` is out of date.

When the contract changes:

```bash
npm run contract -- ../waysdrop-api-spec   # copy it from a checkout, then write contract.ts
npm run contract                           # only write contract.ts
```

Then run the tests. A new operation does not compile until `CourierClient` has it.
