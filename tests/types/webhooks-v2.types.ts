/**
 * Compile-time checks for the v2 webhook types. Each `@ts-expect-error`
 * fails the build if the line beneath it ever starts to compile.
 */
import type {
    DeliveryMethod,
    WebhookEventV2,
    WebhookSignatureErrorReason,
} from "../../src/index.js";
import {
    constructWebhookEventV2,
    isWebhookEventV2,
    isWebhookSignatureError,
    verifyWebhookV2,
} from "../../src/index.js";

declare const raw: Buffer;
declare const header: string | undefined;

// Secrets: one, several (readonly too), or an unset env var.
verifyWebhookV2(raw, header, "whsec_x");
verifyWebhookV2(raw, header, ["whsec_a", "whsec_b"] as const);
verifyWebhookV2(raw, header, process.env.WAYSDROP_WEBHOOK_SECRET);
verifyWebhookV2(raw, header, [
    process.env.WAYSDROP_WEBHOOK_SECRET,
    process.env.WAYSDROP_WEBHOOK_SECRET_PREVIOUS,
]);
// @ts-expect-error a number is not a secret
verifyWebhookV2(raw, header, 42);
// @ts-expect-error verify returns nothing to branch on: it throws
if (verifyWebhookV2(raw, header, "s")) {
}

const event: WebhookEventV2 = constructWebhookEventV2(raw, header, "s", {
    toleranceSeconds: 60,
    now: () => 1764064800,
});

switch (event.type) {
    case "inventory.updated": {
        // Storefront events are fully typed.
        const branch: string = event.data.object.branchId;
        void branch;
        break;
    }
    case "delivery.collected": {
        const kind: "delivery" = event.data.object.object;
        const id: string = event.data.object.id;
        void kind;
        void id;
        const method: DeliveryMethod | null | undefined =
            event.data.object.method;
        void method;
        break;
    }
    case "delivery.stop.arrived": {
        const kind: "delivery_stop" = event.data.object.object;
        void kind;
        break;
    }
    default:
        break;
}

if (isWebhookEventV2(event, "checkout.paid")) {
    const kind: "checkout_session" = event.data.object.object;
    void kind;
}
// @ts-expect-error not a v2 event type
isWebhookEventV2(event, "p2p.delivery.created");

try {
    verifyWebhookV2(raw, header, "s");
} catch (err) {
    if (isWebhookSignatureError(err, "TIMESTAMP_OUT_OF_TOLERANCE")) {
        const r: "TIMESTAMP_OUT_OF_TOLERANCE" = err.reason;
        void r;
    }
    if (isWebhookSignatureError(err)) {
        const r: WebhookSignatureErrorReason = err.reason;
        void r;
    }
}
