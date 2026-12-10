/**
 * Compile-time checks: the multi-stop types accept what the server accepts
 * and refuse, at compile time, what it refuses. Each `@ts-expect-error`
 * fails the build if the line beneath it ever starts to compile.
 */
import type {
    CourierChoice,
    DeliveryDetail,
    DeliveryStopsRequest,
    CreateMultiStopDelivery,
    MultiStopDeliveryResult,
} from "../../src/index.js";
import { RecipientPhoneRequiredError, isWaysdropError } from "../../src/index.js";

const pickups: DeliveryStopsRequest["pickups"] = [
    { ref: "shop", address: { address: "Ikeja" }, packages: [{ ref: "p1", packageId: "id" }] },
];
const dropoffs: DeliveryStopsRequest["dropoffs"] = [
    { address: { address: "Lekki" }, packageRefs: ["p1"], recipient: { phone: "+2348000000000" } },
];

// Accepted shapes.
export const fromQuote: CreateMultiStopDelivery = { quoteId: "q", payment: { method: "WALLET" } };
export const fromStops: CreateMultiStopDelivery = {
    pickups,
    dropoffs,
    urgency: "SCHEDULED",
    slot: { date: "2026-12-11", window: "09:00 - 12:00" },
    payment: { method: "CHECKOUT" },
    callbackUrl: "https://shop.example/done",
};
export const standard: DeliveryStopsRequest = { pickups, dropoffs, urgency: "PRIORITY" };

// @ts-expect-error a quote froze its stops: no pickups beside a quoteId
export const quoteAndStops: CreateMultiStopDelivery = { quoteId: "q", pickups, dropoffs, payment: { method: "WALLET" } };

// @ts-expect-error a quote froze its options: no feePayer beside a quoteId
export const quoteAndPayer: CreateMultiStopDelivery = { quoteId: "q", feePayer: "SPLIT", payment: { method: "WALLET" } };

// @ts-expect-error neither a quote nor stops
export const nothing: CreateMultiStopDelivery = { payment: { method: "WALLET" } };

// @ts-expect-error callbackUrl is CHECKOUT only
export const walletCallback: CreateMultiStopDelivery = { quoteId: "q", payment: { method: "WALLET" }, callbackUrl: "https://x" };

// @ts-expect-error walletCurrency is WALLET only
export const checkoutCurrency: CreateMultiStopDelivery = { quoteId: "q", payment: { method: "CHECKOUT", walletCurrency: "NGN" } };

// @ts-expect-error SCHEDULED needs a slot
export const noSlot: DeliveryStopsRequest = { pickups, dropoffs, urgency: "SCHEDULED" };

// @ts-expect-error a slot is only for SCHEDULED
export const slotNotScheduled: DeliveryStopsRequest = { pickups, dropoffs, urgency: "STANDARD", slot: { date: "2026-12-11", window: "09:00 - 12:00" } };

// @ts-expect-error SPECIFIC needs its courier
export const specificWithoutId: CourierChoice = { mode: "SPECIFIC" };

// @ts-expect-error COMPANY needs its company
export const companyWithoutId: CourierChoice = { mode: "COMPANY" };

// Reads narrow on engine; results narrow on payment.
export function stopsOf(d: DeliveryDetail): number {
    if (d.engine === "V2") return d.stops.length;
    // @ts-expect-error a legacy delivery has no stops
    return d.stops.length;
}

export function dueOf(r: MultiStopDeliveryResult): string | undefined {
    if (r.payment === null) return undefined;
    return r.payment.status === "PENDING" ? (r.payment.checkoutUrl ?? undefined) : r.payment.reference;
}

export function phoneField(err: unknown): string | null {
    if (err instanceof RecipientPhoneRequiredError) return err.field;
    if (isWaysdropError(err, "STOPS_INVALID_INPUT")) return err.field ?? null;
    return null;
}
