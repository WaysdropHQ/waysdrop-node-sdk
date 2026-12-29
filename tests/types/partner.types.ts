/**
 * Compile-time checks of webhook setup, photo upload and the fields added
 * after 2.5.0. Each `@ts-expect-error` fails the build if the line beneath it
 * ever starts to compile.
 */
import type {
    ApiCalculateRouteCost,
    CreateWebhookEndpoint,
    ImageFile,
    PaymentCheckoutResponse,
    PaymentLookup,
    StorefrontProduct,
    StorefrontSyncProduct,
    UpdateWebhookEndpoint,
    WebhookErrorCode,
} from "../../src/index.js";
import { WaysdropClient, isWaysdropError } from "../../src/index.js";

export const all: CreateWebhookEndpoint = { url: "https://shop.example/h", enabledEvents: ["*"] };
export const later: CreateWebhookEndpoint = { url: "https://shop.example/h", enabledEvents: ["delivery.new_one"] };
// @ts-expect-error an endpoint needs its events
export const noEvents: CreateWebhookEndpoint = { url: "https://shop.example/h" };
export const cleared: UpdateWebhookEndpoint = { description: null };
// @ts-expect-error only the description can be null
export const nullEvents: UpdateWebhookEndpoint = { enabledEvents: null };
// @ts-expect-error not a status
export const badStatus: UpdateWebhookEndpoint = { status: "paused" };

export async function catchUp(client: WaysdropClient, endpointId: string, down: Date): Promise<number> {
    const to = new Date();
    let from: Date | string | null = down;
    let sent = 0;
    while (from) {
        const { queued, nextFrom } = await client.webhooks.replay(endpointId, { from, to, scope: "undelivered" });
        sent += queued;
        from = nextFrom;
    }
    return sent;
}

export async function firstPhoto(client: WaysdropClient, file: ImageFile): Promise<string | null> {
    const { urls } = await client.uploadImages([file]);
    const [image] = urls;
    return typeof image === "string" ? image : null;
}
// @ts-expect-error a name is not a file: use { path }
export const name: ImageFile = "photo.jpg";

export const code: WebhookErrorCode = "WEBHOOK_URL_INVALID";
export const suspended = (err: unknown) => isWaysdropError(err, "API_KEY_STORE_SUSPENDED");

/** `credit` is text in the smallest unit, and can be missing. */
export const credited = (c: PaymentCheckoutResponse): bigint | null =>
    c.credit ? BigInt(c.credit.minor) : null;
// Written for 2.5.0: an answer without the new fields, and an untyped payment.
export const old: PaymentCheckoutResponse = {
    processor: "PAYSTACK",
    reference: "r",
    charge_currency: "NGN",
    charge_amount: 100,
};
export const untyped = (p: PaymentLookup): Record<string, unknown> => p;
export const status = (p: PaymentLookup): unknown => p.anything;

export const isUsed = (p: StorefrontProduct): boolean => p.condition === "USED";
export const keep: StorefrontSyncProduct = { sku: "A" };
export const clear: StorefrontSyncProduct = { sku: "A", condition: null };
// @ts-expect-error not a condition
export const broken: StorefrontSyncProduct = { sku: "A", condition: "BROKEN" };

export const pricing: ApiCalculateRouteCost = {
    origin: { lat: 6.5, lon: 3.3, pinSource: "GPS", gpsAccuracyM: 12, landmark: null },
    destination: { address: "1 Example Road, Ikeja" },
    totalWeight: 5,
    totalValue: 10,
    items: [{ packageType: "Electronics", weight: 2.5, quantity: 2 }],
    courierIds: ["c"],
};
