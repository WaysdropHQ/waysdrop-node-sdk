/**
 * Compile-time checks: the Storefront types accept what the server accepts
 * and refuse, at compile time, what it refuses. Each `@ts-expect-error`
 * fails the build if the line beneath it ever starts to compile.
 */
import type {
    StorefrontDelivery,
    StorefrontBagItem,
    StorefrontContact,
    StorefrontDeclinePriceOfferRequest,
    StorefrontMakePriceOfferRequest,
    StorefrontStockRow,
    StorefrontWebhookEvent,
    StorefrontCreateOrderRequest,
    StorefrontBranchStock,
    StorefrontOrderPlaced,
    CommonErrorCode,
    CreateDeliveryResponse,
    MoneyWire,
    StorefrontBagLine,
    StorefrontPriceOfferMissReason,
    WaysdropFieldError,
} from "../../src/index.js";
import {
    WaysdropClient,
    isWaysdropError,
    isStorefrontWebhookEvent,
} from "../../src/index.js";

// Stock rows name exactly one item.
export const bySku: StorefrontStockRow = { sku: "A", available: 3, expected: 2 };
export const byVariant: StorefrontStockRow = { variantId: "v", available: 0 };
// @ts-expect-error two identifiers on one row (ONE_IDENTIFIER)
export const twoIds: StorefrontStockRow = { sku: "A", variantId: "v", available: 1 };
// @ts-expect-error no identifier
export const noId: StorefrontStockRow = { available: 1 };

// Bag items: a variant, or a product without variants.
export const variantItem: StorefrontBagItem = { variantId: "v", quantity: 1 };
export const productItem: StorefrontBagItem = { productId: "p", quantity: 2 };
// @ts-expect-error neither (ITEM_REQUIRED)
export const noItem: StorefrontBagItem = { quantity: 1 };

// Price offers: the item, and a note only with a reason.
export const agreedItem: StorefrontBagItem = { variantId: "v", quantity: 2, priceOfferId: "o" };
export const offerOf: StorefrontMakePriceOfferRequest = { productId: "p", quantity: 1, unitPriceMinor: "900000" };
export const noReason: StorefrontDeclinePriceOfferRequest = {};
// @ts-expect-error a note without a reason
export const loneNote: StorefrontDeclinePriceOfferRequest = { note: "too much" };
// @ts-expect-error no price
export const noPrice: StorefrontMakePriceOfferRequest = { productId: "p", quantity: 1 };

// Delivery: pickup takes a branch only; SCHEDULED needs date and slot.
export const pickup: StorefrontDelivery = { method: "PICKUP", branchId: "b" };
export const standard: StorefrontDelivery = { method: "DELIVERY", speed: "STANDARD" };
export const scheduled: StorefrontDelivery = {
    method: "DELIVERY",
    speed: "SCHEDULED",
    date: "2026-12-22",
    slot: "10:00 - 12:00",
};
// @ts-expect-error SCHEDULED without a slot
export const noSlot: StorefrontDelivery = { method: "DELIVERY", speed: "SCHEDULED", date: "2026-12-22" };
// @ts-expect-error a speed on a pickup (DELIVERY_OPTIONS_INVALID)
export const pickupSpeed: StorefrontDelivery = { method: "PICKUP", speed: "STANDARD" };
// @ts-expect-error a date without SCHEDULED
export const stdDate: StorefrontDelivery = { method: "DELIVERY", speed: "STANDARD", date: "2026-12-22", slot: "x" };

// Sign-in: exactly one of phone and email (CONTACT_REQUIRED).
export const phone: StorefrontContact = { phone: "+2348000000000" };
export const email: StorefrontContact = { email: "shopper@example.com" };
// @ts-expect-error both
export const both: StorefrontContact = { phone: "+2348000000000", email: "shopper@example.com" };

// An order needs the quoted total and currency.
// @ts-expect-error expectedTotalMinor missing
export const noTotal: StorefrontCreateOrderRequest = {
    items: [variantItem],
    delivery: pickup,
    currency: "NGN",
    returnUrl: "https://shop.example/thanks",
    cancelUrl: "https://shop.example/bag",
};

export async function calls(client: WaysdropClient): Promise<void> {
    const sf = client.storefront;
    // @ts-expect-error the shopper token is required on orders.create
    await sf.orders.create("s", {} as StorefrontCreateOrderRequest, { idempotencyKey: "k" });
    // @ts-expect-error the idempotency key is required on stock.set
    await sf.stock.set("s", "b", [bySku], {});
    await sf.orders.get("s", "o"); // the token is optional on order reads
    const quote = await sf.orders.quote("s", { items: [variantItem] });
    const total: string = quote.expectedTotalMinor;
    void total;

    const orders = await sf.orders.list("s", { updatedSince: new Date(), limit: 50, cursor: "c" });
    const changed: string | undefined = orders.items[0]?.updatedAt;
    const next: string | null = orders.page.nextCursor;
    void changed;
    void next;
    // @ts-expect-error the list takes no shopper token
    await sf.orders.list("s", { shopperToken: "t" });
    // @ts-expect-error the shopper token is required on sign-out
    await sf.shoppers.signOut("s", {});
    const { signedOut }: { signedOut: true } = await sf.shoppers.signOut("s", { shopperToken: "t" });
    void signedOut;
    const session = await sf.shoppers.me("s", { shopperToken: "t" });
    const ends: string[] = [session.expiresAt, session.sessionEndsAt];
    void ends;

    try {
        await sf.shoppers.me("s", { shopperToken: "t" });
    } catch (err) {
        if (isWaysdropError(err, "SHOPPER_TOKEN_INVALID")) {
            const code: "SHOPPER_TOKEN_INVALID" = err.code;
            void code;
        }
    }
}

// Webhook payloads narrow by type.
export function onEvent(raw: unknown): void {
    if (isStorefrontWebhookEvent(raw, "inventory.updated")) {
        const branch: string = raw.data.object.branchId;
        const n: number | null = raw.data.object.available;
        void branch;
        void n;
    }
    if (isStorefrontWebhookEvent(raw, "product.deleted")) {
        const s: "DELETED" = raw.data.object.status;
        void s;
    }
}

export function exhaustive(e: StorefrontWebhookEvent): string {
    switch (e.type) {
        case "product.updated":
        case "product.deleted":
            return e.data.object.status;
        case "inventory.updated":
            return e.data.object.stockState;
        case "offer.updated":
            return String(e.data.object.live);
        case "store.updated":
            return e.data.object.reload.join(",");
        case "price_offer.updated":
            return e.data.object.turn ?? e.data.object.status;
        default: {
            const never: never = e;
            return never;
        }
    }
}

// Selling from a branch: its variant id, or its product id when there is none.
export const fromBranch = (row: StorefrontBranchStock): StorefrontBagItem =>
    row.branchVariantId !== null
        ? { variantId: row.branchVariantId, quantity: 1 }
        : { productId: row.branchProductId, quantity: 1 };

export const paymentOf = (placed: StorefrontOrderPlaced): [string, string | null] => [
    placed.checkoutId,
    placed.paymentReference,
];

export function onError(err: unknown): readonly WaysdropFieldError[] {
    if (isWaysdropError(err, "SERVICE_BUSY")) {
        const code: CommonErrorCode = err.code;
        const wait: number | undefined = err.retryAfterSeconds;
        void code;
        void wait;
    }
    return isWaysdropError(err, "VALIDATION_FAILED") ? err.errors : [];
}

// What a create answers about your part of the payment.
export function paidNow(created: CreateDeliveryResponse): MoneyWire | null {
    if (created.engine === undefined) return null;
    const channel: "MERCHANT" | undefined = created.payment?.walletChannel;
    void channel;
    return created.payment?.debits?.[0]?.amount ?? created.quote?.total ?? null;
}

export const why = (line: StorefrontBagLine): StorefrontPriceOfferMissReason | null | undefined =>
    line.issue?.reason;
