export type WaysdropErrorBody = {
    statusCode: number;
    message: string | Record<string, unknown>;
    path?: string;
    details?: Record<string, unknown>;
    quota?: Record<string, unknown>;
    /** Seconds from the `Retry-After` header (429, 409 IDEMPOTENCY_REQUEST_IN_PROGRESS). */
    retryAfterSeconds?: number;
};

/**
 * `details.code` values the multi-stop routes return (API 3.0.0), with their
 * HTTP status. The API adds codes over time: match on these, and fall back on
 * `statusCode` for any other.
 */
export const MULTI_STOP_ERROR_STATUS = {
    STOPS_INVALID_INPUT: 400,
    DELIVERY_PRICING_BLOCKED: 400,
    IDEMPOTENCY_KEY_REQUIRED: 400,
    IDEMPOTENCY_KEY_INVALID: 400,
    INSUFFICIENT_FUNDS: 402,
    API_KEY_SCOPE_REQUIRED: 403,
    QUOTE_NOT_FOUND: 404,
    QUOTE_CONSUMED: 409,
    QUOTE_STALE: 409,
    CHECKOUT_LINK_UNAVAILABLE: 409,
    IDEMPOTENCY_KEY_REUSED: 409,
    IDEMPOTENCY_REQUEST_IN_PROGRESS: 409,
    IDEMPOTENCY_RESPONSE_UNAVAILABLE: 409,
    QUOTE_EXPIRED: 410,
    TOO_MANY_STOPS: 422,
    PACKAGE_REFS_INVALID: 422,
    PACKAGE_NOT_FOUND: 422,
    ADDRESS_NOT_FOUND: 422,
    ADDRESS_OUT_OF_SERVICE_AREA: 422,
    ADDRESS_PIN_MISMATCH: 422,
    TIME_WINDOW_INFEASIBLE: 422,
    ROUTE_UNREACHABLE: 422,
    CAPACITY_EXCEEDED: 422,
    PRICING_UNAVAILABLE: 422,
    PACKAGE_TOO_HEAVY_FOR_TYPE: 422,
    PACKAGE_TYPE_VEHICLE_NOT_ALLOWED: 422,
    PACKAGE_TYPES_INCOMPATIBLE: 422,
    NO_EQUIPPED_COURIERS: 422,
    POD_UNAVAILABLE: 422,
    PAYMENT_METHOD_UNAVAILABLE: 422,
    RECIPIENT_PHONE_REQUIRED: 422,
    MAPS_UPSTREAM_UNAVAILABLE: 503,
} as const;

export type MultiStopErrorCode = keyof typeof MULTI_STOP_ERROR_STATUS;

/**
 * `details.code` values the Storefront routes (`client.storefront`, API
 * 3.1.0) return, with their HTTP status. Codes shared with multi-stop
 * (idempotency, `ADDRESS_PIN_MISMATCH`, `POD_UNAVAILABLE`, ...) are in both
 * maps with the same status. Row results of a stock push or a product sync
 * are not errors: read each row's `status`.
 */
export const STOREFRONT_ERROR_STATUS = {
    CONTACT_REQUIRED: 400,
    IDEMPOTENCY_KEY_INVALID: 400,
    IDEMPOTENCY_KEY_REQUIRED: 400,
    INVALID_CURSOR: 400,
    LOGIN_CODE_INVALID: 400,
    STOPS_INVALID_INPUT: 400,
    SHOPPER_TOKEN_INVALID: 401,
    INSUFFICIENT_FUNDS: 402,
    PASSWORD_LOGIN_REQUIRED: 403,
    PHONE_REQUIRED: 403,
    STORE_NOT_TRADING: 403,
    BRANCH_NOT_FOUND: 404,
    ORDER_NOT_FOUND: 404,
    PRICE_OFFER_NOT_FOUND: 404,
    PRODUCT_NOT_FOUND: 404,
    QUOTE_NOT_FOUND: 404,
    STORE_NOT_FOUND: 404,
    IDEMPOTENCY_KEY_REUSED: 409,
    IDEMPOTENCY_REQUEST_IN_PROGRESS: 409,
    IDEMPOTENCY_RESPONSE_UNAVAILABLE: 409,
    INSUFFICIENT_STOCK: 409,
    PRICE_OFFER_CHANGED: 409,
    PRICE_OFFER_IN_USE: 409,
    PRICE_OFFER_UNAVAILABLE: 409,
    RETURN_FEE_DUE: 409,
    RETURN_IN_APP: 409,
    RETURN_NOT_ELIGIBLE: 409,
    RETURN_TERMS_CHANGED: 409,
    TOTAL_CHANGED: 409,
    QUOTE_EXPIRED: 410,
    ADDRESS_PIN_MISMATCH: 422,
    ADDRESS_REQUIRED: 422,
    CURRENCY_UNAVAILABLE: 422,
    DELIVERY_OPTIONS_INVALID: 422,
    ITEM_REQUIRED: 422,
    PAYMENT_UNAVAILABLE: 422,
    PICKUP_BRANCH_MISMATCH: 422,
    POD_UNAVAILABLE: 422,
    /** 409 when the offer has ended or its reply time is over; 400 for a malformed amount, reason or note. */
    PRICE_OFFER_REFUSED: 422,
    RETURN_URL_NOT_ALLOWED: 422,
    LOGIN_RATE_LIMITED: 429,
    PRICE_OFFER_LIMIT: 429,
    PROMO_RATE_LIMITED: 429,
    QUOTE_RATE_LIMITED: 429,
    PAYMENT_START_FAILED: 503,
} as const;

export type StorefrontErrorCode = keyof typeof STOREFRONT_ERROR_STATUS;

/** Package codes of `createOrUpdatePackage` (API 3.0.0). */
export type PackageErrorCode =
    | "PACKAGE_SIZE_REMOVED"
    | "PACKAGE_WEIGHT_INVALID"
    | "PACKAGE_TOO_HEAVY";

/** A documented code, or any code the API adds later. */
export type WaysdropErrorCode =
    | MultiStopErrorCode
    | StorefrontErrorCode
    | PackageErrorCode
    | (string & {});

/** `details.reason` of `RECIPIENT_PHONE_REQUIRED`. */
export const DROP_CODE_UNREACHABLE = "DROP_CODE_UNREACHABLE";

export type ApiKeyType = "secret" | "public";

const SECRET_KEY_REGEX = /^wsp_(live|staging)_[a-f0-9]{64}$/;
const PUBLIC_KEY_REGEX = /^wsp_pub_(live|staging)_[a-f0-9]{64}$/;

const stringOf = (v: unknown): string | undefined =>
    typeof v === "string" ? v : undefined;

export class WaysdropError extends Error {
    readonly statusCode: number;
    readonly details?: Record<string, unknown>;
    readonly quota?: Record<string, unknown>;
    readonly path?: string;
    /**
     * The machine-readable error code from `details.code` when the API sent
     * one (e.g. `PACKAGE_SIZE_REMOVED`, `RECIPIENT_PHONE_REQUIRED`).
     */
    readonly code?: WaysdropErrorCode;
    /** `details.field`: the request field at fault (e.g. `dropoffs[2].recipient.phone`). */
    readonly field?: string;
    /** `details.reason`: a finer machine reason (e.g. `DROP_CODE_UNREACHABLE`, `COURIERS_DIFFER`). */
    readonly reason?: string;
    /** From `Retry-After`, when the API sent it. */
    readonly retryAfterSeconds?: number;

    constructor(body: WaysdropErrorBody) {
        const message =
            typeof body.message === "string"
                ? body.message
                : JSON.stringify(body.message);
        super(message);
        this.name = "WaysdropError";
        this.statusCode = body.statusCode;
        this.details = body.details;
        this.quota = body.quota;
        this.path = body.path;
        this.code = stringOf(body.details?.code);
        this.field = stringOf(body.details?.field);
        this.reason = stringOf(body.details?.reason);
        this.retryAfterSeconds = body.retryAfterSeconds;
    }
}

const DROPOFF_INDEX = /^dropoffs\[(\d+)\]/;

/**
 * 422 `RECIPIENT_PHONE_REQUIRED`: a drop-off that is completed only with its
 * delivery code has no phone to send the code to. Add `recipient.phone` to
 * that drop-off, or create with `requireDeliveryProofCode: false` when no
 * drop-off has `payOnDelivery`. Nothing was charged.
 */
export class RecipientPhoneRequiredError extends WaysdropError {
    declare readonly code: "RECIPIENT_PHONE_REQUIRED";
    /** `dropoffs[i].recipient.phone` (the first such drop in your request order). */
    declare readonly field: string;
    /** Index into your `dropoffs`, or null when the field names none. */
    readonly dropoffIndex: number | null;

    constructor(body: WaysdropErrorBody) {
        super(body);
        this.name = "RecipientPhoneRequiredError";
        const field = this.field ?? "dropoffs.recipient.phone";
        Object.defineProperty(this, "field", { value: field, enumerable: true });
        const m = DROPOFF_INDEX.exec(field);
        this.dropoffIndex = m ? Number(m[1]) : null;
    }
}

/**
 * The error for an API error body: a `RecipientPhoneRequiredError` for that
 * code, else a `WaysdropError`. O(1).
 */
export function toWaysdropError(body: WaysdropErrorBody): WaysdropError {
    return body.details?.code === "RECIPIENT_PHONE_REQUIRED"
        ? new RecipientPhoneRequiredError(body)
        : new WaysdropError(body);
}

/** Narrows `err` to a `WaysdropError`, optionally with this `code`. */
export function isWaysdropError<C extends WaysdropErrorCode>(
    err: unknown,
    code?: C,
): err is WaysdropError & { readonly code: C } {
    return (
        err instanceof WaysdropError && (code === undefined || err.code === code)
    );
}

export function inferKeyType(apiKey: string): ApiKeyType {
    if (PUBLIC_KEY_REGEX.test(apiKey)) return "public";
    if (SECRET_KEY_REGEX.test(apiKey)) return "secret";
    throw new Error(
        "Invalid API key format. Expected secret (wsp_live_/wsp_staging_) or public (wsp_pub_live_/wsp_pub_staging_) with 64 hex chars.",
    );
}

export function inferBaseUrl(apiKey: string): string {
    if (apiKey.includes("_staging_")) {
        return "https://staging-api.waysdrop.com";
    }
    if (apiKey.includes("_live_")) {
        return "https://api.waysdrop.com";
    }
    return "https://staging-api.waysdrop.com";
}

export function validateApiKey(apiKey: string): void {
    if (!SECRET_KEY_REGEX.test(apiKey) && !PUBLIC_KEY_REGEX.test(apiKey)) {
        throw new Error(
            "Invalid API key format. Expected wsp_live_/wsp_staging_ or wsp_pub_live_/wsp_pub_staging_ with 64 hex chars.",
        );
    }
}
