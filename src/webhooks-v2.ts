import crypto from "node:crypto";
import type {
    StorefrontWebhookEvent,
    StorefrontWebhookEventType,
} from "./storefront.js";

// ------------------------------------------------------------ signature

/** The request header that carries the v2 signature. */
export const WEBHOOK_V2_SIGNATURE_HEADER = "Waysdrop-Signature";

/** Default allowed clock difference between Waysdrop and you, in seconds. */
export const WEBHOOK_V2_DEFAULT_TOLERANCE_SECONDS = 300;

/**
 * Why a v2 webhook was refused, in the order the checks run. The same six
 * codes in every Waysdrop SDK (`fixtures/webhooks/v2/signature.json`).
 */
export const WEBHOOK_SIGNATURE_ERROR_REASONS = [
    "MISSING_HEADER",
    "NO_SECRETS",
    "MALFORMED_HEADER",
    "TIMESTAMP_OUT_OF_TOLERANCE",
    "SIGNATURE_MISMATCH",
    "INVALID_JSON",
] as const;

export type WebhookSignatureErrorReason =
    (typeof WEBHOOK_SIGNATURE_ERROR_REASONS)[number];

const REASON_MESSAGE: Readonly<Record<WebhookSignatureErrorReason, string>> = {
    MISSING_HEADER: "The Waysdrop-Signature header is missing or empty",
    NO_SECRETS: "No webhook signing secret is configured",
    MALFORMED_HEADER: "The Waysdrop-Signature header is malformed",
    TIMESTAMP_OUT_OF_TOLERANCE:
        "The webhook timestamp is outside the allowed tolerance",
    SIGNATURE_MISMATCH:
        "No signature in the header matches the body for any configured secret",
    INVALID_JSON: "The signed webhook body is not valid JSON",
};

/**
 * A v2 webhook was refused. Answer the request with 400 (or 401) and do not
 * act on it. The message never contains the body, the header or a secret.
 */
export class WebhookSignatureError extends Error {
    readonly reason: WebhookSignatureErrorReason;

    constructor(reason: WebhookSignatureErrorReason) {
        super(REASON_MESSAGE[reason]);
        this.name = "WebhookSignatureError";
        this.reason = reason;
    }
}

/** Narrows `err` to a `WebhookSignatureError`, optionally with this `reason`. */
export function isWebhookSignatureError<R extends WebhookSignatureErrorReason>(
    err: unknown,
    reason?: R,
): err is WebhookSignatureError & { readonly reason: R } {
    return (
        err instanceof WebhookSignatureError &&
        (reason === undefined || err.reason === reason)
    );
}

export type VerifyWebhookV2Options = {
    /** Allowed |now - t| in seconds, inclusive. Default 300. */
    toleranceSeconds?: number;
    /** The current time in unix SECONDS (not milliseconds). For tests. */
    now?: () => number;
};

export type RawWebhookBody = string | Buffer | Uint8Array;

const MAX_HEADER_LENGTH = 1024;
const NON_ASCII = /[^\x00-\x7f]/;
const MAX_V1_SIGNATURES = 8;
const TIMESTAMP = /^\d{1,12}$/;
const V1_HEX = /^[0-9a-f]{64}$/;

/** `timestampText` is the `t` digits as sent: the MAC covers that text. */
type ParsedHeader = {
    timestamp: number;
    timestampText: string;
    signatures: Buffer[];
};

/**
 * `t=<1-12 digits>,v1=<64 lowercase hex>[,v1=...]`. Unknown keys (a future
 * `v2=`) and v1 values that are not 64 lowercase hex are ignored; at most the
 * first 8 usable v1 values are kept. No whitespace is trimmed. A part without
 * a key (`=` missing or first), a repeated or bad `t`, no `t`, or no usable
 * v1 is malformed, as is any non-ASCII byte or a header over
 * MAX_HEADER_LENGTH bytes. O(header length), bounded by MAX_HEADER_LENGTH.
 */
function parseSignatureHeader(header: string): ParsedHeader {
    // The server signs ASCII only, so any byte >= 0x80 is not ours. A UTF-16
    // code unit >= 0x80 is exactly a UTF-8 byte >= 0x80, so this scan is the
    // byte check; the byte-length bound then covers the whole header.
    if (NON_ASCII.test(header)) malformed();
    if (Buffer.byteLength(header, "utf8") > MAX_HEADER_LENGTH) malformed();
    let timestampText: string | undefined;
    const signatures: Buffer[] = [];
    for (const part of header.split(",")) {
        const eq = part.indexOf("=");
        if (eq <= 0) malformed();
        const key = part.slice(0, eq);
        const value = part.slice(eq + 1);
        if (key === "t") {
            if (timestampText !== undefined || !TIMESTAMP.test(value)) {
                malformed();
            }
            timestampText = value;
        } else if (
            key === "v1" &&
            V1_HEX.test(value) &&
            signatures.length < MAX_V1_SIGNATURES
        ) {
            signatures.push(Buffer.from(value, "hex"));
        }
    }
    if (timestampText === undefined || signatures.length === 0) malformed();
    return { timestamp: Number(timestampText), timestampText, signatures };
}

function malformed(): never {
    throw new WebhookSignatureError("MALFORMED_HEADER");
}

function toBytes(rawBody: RawWebhookBody): Buffer {
    return typeof rawBody === "string"
        ? Buffer.from(rawBody, "utf8")
        : Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
}

/**
 * One secret or several (current and previous during a rotation). Empty and
 * unset entries are skipped, so an unset env var is NO_SECRETS, not a crash.
 */
export type WebhookSecretsV2 =
    | string
    | readonly (string | null | undefined)[]
    | null
    | undefined;

function usableSecrets(secret: WebhookSecretsV2): string[] {
    const list: readonly unknown[] =
        typeof secret === "string" ? [secret] : Array.isArray(secret) ? secret : [];
    return list.filter((s): s is string => typeof s === "string" && s.length > 0);
}

function resolveOptions(opts: VerifyWebhookV2Options | undefined): {
    tolerance: number;
    nowSec: number;
} {
    const tolerance =
        opts?.toleranceSeconds ?? WEBHOOK_V2_DEFAULT_TOLERANCE_SECONDS;
    if (!Number.isFinite(tolerance) || tolerance < 0) {
        throw new RangeError("toleranceSeconds must be a finite number >= 0");
    }
    const nowSec = opts?.now ? opts.now() : Math.floor(Date.now() / 1000);
    if (!Number.isFinite(nowSec)) {
        throw new RangeError("now() must return unix seconds");
    }
    return { tolerance, nowSec };
}

/**
 * Verifies the `Waysdrop-Signature` header of a v2 webhook against the RAW
 * request body (the exact bytes received, never a re-serialised object).
 * Throws `WebhookSignatureError` on any failure; returns normally only when
 * a v1 signature matches one of your secrets and the timestamp is within
 * tolerance. Pass every live secret during a rotation (current and previous).
 *
 * Every secret is compared with every v1 signature in constant time, with no
 * early exit. O(S * V + S * body length) for S secrets and V <= 8 signatures.
 */
export function verifyWebhookV2(
    rawBody: RawWebhookBody,
    header: string | null | undefined,
    secret: WebhookSecretsV2,
    opts?: VerifyWebhookV2Options,
): void {
    if (typeof header !== "string" || header.length === 0) {
        throw new WebhookSignatureError("MISSING_HEADER");
    }
    const secrets = usableSecrets(secret);
    if (secrets.length === 0) throw new WebhookSignatureError("NO_SECRETS");
    const { timestamp, timestampText, signatures } =
        parseSignatureHeader(header);
    const { tolerance, nowSec } = resolveOptions(opts);
    if (Math.abs(nowSec - timestamp) > tolerance) {
        throw new WebhookSignatureError("TIMESTAMP_OUT_OF_TOLERANCE");
    }

    const prefix = Buffer.from(`${timestampText}.`, "utf8");
    const body = toBytes(rawBody);
    let matched = false;
    for (const s of secrets) {
        const expected = crypto
            .createHmac("sha256", s)
            .update(prefix)
            .update(body)
            .digest();
        for (const sig of signatures) {
            // Both are 32 bytes: the parser only keeps 64-hex values.
            matched = crypto.timingSafeEqual(expected, sig) || matched;
        }
    }
    if (!matched) throw new WebhookSignatureError("SIGNATURE_MISMATCH");
}

/**
 * Verifies the signature (as `verifyWebhookV2`), then parses the body as a
 * v2 event. A signed body that is not JSON throws `INVALID_JSON`. The shape
 * is not checked further: the body is signed by Waysdrop, and every SDK
 * follows the same six steps of `fixtures/webhooks/v2/signature.json`.
 *
 * The event's `type` is not checked against the list: Waysdrop adds types
 * over time, so keep a `default` branch when you switch on it.
 */
export function constructWebhookEventV2(
    rawBody: RawWebhookBody,
    header: string | null | undefined,
    secret: WebhookSecretsV2,
    opts?: VerifyWebhookV2Options,
): WebhookEventV2 {
    verifyWebhookV2(rawBody, header, secret, opts);
    const text =
        typeof rawBody === "string" ? rawBody : toBytes(rawBody).toString("utf8");
    try {
        return JSON.parse(text) as WebhookEventV2;
    } catch {
        throw new WebhookSignatureError("INVALID_JSON");
    }
}

// ---------------------------------------------------------------- types

/**
 * Every v2 event type (apiVersion 2026-11-25) and the kind of its
 * `data.object`. Source: `schemas/webhooks/v2/catalogue.json`.
 */
export const WEBHOOK_V2_EVENT_OBJECT = {
    "delivery.created": "delivery",
    "delivery.assigned": "delivery",
    "delivery.collected": "delivery",
    "delivery.in_transit": "delivery",
    "delivery.delivered": "delivery",
    "delivery.partially_delivered": "delivery",
    "delivery.cancelled": "delivery",
    "delivery.failed": "delivery",
    "delivery.stop.arrived": "delivery_stop",
    "delivery.stop.completed": "delivery_stop",
    "delivery.stop.failed": "delivery_stop",
    "delivery.plan.changed": "delivery_plan",
    "order.created": "order",
    "order.accepted": "order",
    "order.declined": "order",
    "order.ready": "order",
    "order.cancelled": "order",
    "order.completed": "order",
    "checkout.paid": "checkout_session",
    "checkout.cancelled": "checkout_session",
    "payment.succeeded": "payment",
    "payment.failed": "payment",
    "payment.refunded": "payment",
    ping: "ping",
    "product.updated": "product",
    "product.deleted": "product",
    "inventory.updated": "inventory",
    "offer.updated": "offer",
    "store.updated": "store",
    "price_offer.updated": "price_offer",
} as const;

export type WebhookEventTypeV2 = keyof typeof WEBHOOK_V2_EVENT_OBJECT;
export type WebhookObjectKindV2 =
    (typeof WEBHOOK_V2_EVENT_OBJECT)[WebhookEventTypeV2];

/**
 * Who brings a delivery: `data.object.method` of a `delivery.*` event. With
 * `store`, the store brings the order itself: `courier` is null and
 * `delivery.assigned` is not sent. null is a store order not accepted yet, one
 * the shopper collects, or one from before this field. The list can grow.
 */
export type DeliveryMethod =
    | "courier"
    | "warehouse"
    | "store"
    | (string & {});

/**
 * `data.object` of a non-storefront event: its kind and id are typed; read
 * the rest against `schemas/webhooks/v2/<type>.v1.json`. Money fields are
 * `{ amountMinor: string, currency }`: parse with `parseMinorUnits`.
 */
export type WebhookObjectV2<K extends WebhookObjectKindV2> = {
    readonly object: K;
    readonly id: string;
    readonly [field: string]: unknown;
} & (K extends "delivery"
    ? { readonly method?: DeliveryMethod | null }
    : unknown);

type GenericEventType = Exclude<WebhookEventTypeV2, StorefrontWebhookEventType>;

type GenericWebhookEventV2 = {
    [T in GenericEventType]: {
        id: string;
        type: T;
        apiVersion: string;
        createdAt: string;
        livemode: boolean;
        account: { id: string };
        sequence: number;
        data: {
            object: WebhookObjectV2<(typeof WEBHOOK_V2_EVENT_OBJECT)[T]>;
            /** Only the changed fields, when known. */
            previous?: Record<string, unknown>;
        };
    };
}[GenericEventType];

/**
 * A verified v2 event, discriminated on `type`. Storefront events carry
 * fully typed objects (`StorefrontWebhookEvent`). Dedupe on `id`; drop an
 * event whose `sequence` is lower than one already applied for the same
 * `data.object.object` + `data.object.id`.
 */
export type WebhookEventV2 = GenericWebhookEventV2 | StorefrontWebhookEvent;

/** Narrows a verified v2 event to one type. O(1). */
export function isWebhookEventV2<T extends WebhookEventTypeV2>(
    event: WebhookEventV2,
    type: T,
): event is Extract<WebhookEventV2, { type: T }> {
    return event.type === type;
}
