export type WaysdropErrorBody = {
    statusCode: number;
    message: string | Record<string, unknown>;
    path?: string;
    /** The id of this call, from the body or the `X-Correlation-Id` header. */
    correlationId?: string;
    details?: Record<string, unknown>;
    quota?: Record<string, unknown>;
    /** Where `/v2/*` lists the wrong fields; `/api/*` has them in `details.errors`. */
    errors?: readonly WaysdropFieldError[];
    /** Seconds from the `Retry-After` header (429, 409 IDEMPOTENCY_REQUEST_IN_PROGRESS). */
    retryAfterSeconds?: number;
};

/**
 * `details.code` values any `/api/*` call can return, with their HTTP status:
 * the request can't be read, the key is refused, a limit is reached, or
 * Waysdrop is busy. `err.nextStep` says what to do about a refused key, a
 * limit, `MAINTENANCE` and `SERVICE_BUSY`. On `client.webhooks` these codes are
 * in `err.reason` instead: see `WEBHOOK_ERROR_STATUS`.
 */
export const COMMON_ERROR_STATUS = {
    /** A field is wrong: see `err.errors`. */
    VALIDATION_FAILED: 400,
    API_KEY_MISSING: 401,
    API_KEY_WRONG_HEADER: 401,
    API_KEY_MALFORMED: 401,
    API_KEY_WRONG_TYPE: 401,
    API_KEY_INVALID: 401,
    API_KEY_WRONG_ENVIRONMENT: 401,
    API_KEY_IP_NOT_ALLOWED: 401,
    API_BILLING_UNPAID: 402,
    API_KEY_INACTIVE: 403,
    API_KEY_EXPIRED: 403,
    /** Waysdrop suspended a store of this account: contact support. The same key works again afterwards. */
    API_KEY_STORE_SUSPENDED: 403,
    API_KEY_ORIGIN_NOT_ALLOWED: 403,
    /** 401 on a route that takes no public key at all. */
    API_KEY_PUBLIC_NOT_ALLOWED: 403,
    API_KEY_ROUTE_NOT_ALLOWED: 403,
    SECRET_KEY_IN_BROWSER: 403,
    /** JSON over 5 MB. Sending it again does not help. */
    PAYLOAD_TOO_LARGE: 413,
    /** A character set or encoding we don't take. Sending it again does not help. */
    UNSUPPORTED_MEDIA_TYPE: 415,
    QUOTA_EXCEEDED: 429,
    RATE_LIMITED: 429,
    /** Maintenance, or read-only for calls that change something. Nothing was done: send it again after `err.retryAfterSeconds`. */
    MAINTENANCE: 503,
    /** The problem is on our side. Keep the key and the shopper token, and try again. */
    SERVICE_BUSY: 503,
} as const;

export type CommonErrorCode = keyof typeof COMMON_ERROR_STATUS;

/** One problem of a `VALIDATION_FAILED`. */
export type WaysdropFieldError = {
    /** The path from the top of the body, query or URL: `items.0.quantity`. */
    field: string;
    /** What the field must be, in English. */
    message: string;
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
    /** This key was used with another body. Nothing was done: use a new key for something new. */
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
    /** We don't know this `currency`. Nothing was created or charged. */
    CURRENCY_UNAVAILABLE: 422,
    PRICING_UNAVAILABLE: 422,
    PACKAGE_TOO_HEAVY_FOR_TYPE: 422,
    PACKAGE_TYPE_VEHICLE_NOT_ALLOWED: 422,
    PACKAGE_TYPES_INCOMPATIBLE: 422,
    NO_EQUIPPED_COURIERS: 422,
    POD_UNAVAILABLE: 422,
    PAYMENT_METHOD_UNAVAILABLE: 422,
    /** No payment page for this amount or country. Nothing was created or charged. */
    PAYMENT_UNAVAILABLE: 422,
    RECIPIENT_PHONE_REQUIRED: 422,
    MAPS_UPSTREAM_UNAVAILABLE: 503,
} as const;

export type MultiStopErrorCode = keyof typeof MULTI_STOP_ERROR_STATUS;

/**
 * `details.code` values the Storefront routes (`client.storefront`, API
 * 3.1.0) return, with their HTTP status. Codes shared with multi-stop
 * (idempotency, `ADDRESS_PIN_MISMATCH`, `POD_UNAVAILABLE`, ...) are in both
 * maps with the same status, except `PRICING_UNAVAILABLE`: 422 on deliveries,
 * 503 here. A code with a second status says so. The codes any call can return are in
 * `COMMON_ERROR_STATUS`. Row results of a stock push or a product sync
 * are not errors: read each row's `status`.
 */
export const STOREFRONT_ERROR_STATUS = {
    CONTACT_REQUIRED: 400,
    IDEMPOTENCY_KEY_INVALID: 400,
    IDEMPOTENCY_KEY_REQUIRED: 400,
    INVALID_CURSOR: 400,
    /** Choose another date or slot. 409 on an order whose slot ends before the store opens. */
    INVALID_DELIVERY_SLOT: 400,
    /** The variant or the add-ons are not right for the product. */
    INVALID_OPTIONS: 400,
    LOGIN_CODE_INVALID: 400,
    /** Take the code (`details.promoCode`) out. 409 when it stopped working while the order was placed. */
    PROMO_INVALID: 400,
    STOPS_INVALID_INPUT: 400,
    SHOPPER_TOKEN_INVALID: 401,
    INSUFFICIENT_FUNDS: 402,
    /** The next five: Waysdrop refuses this account a sign-in on your site. Don't send another code. */
    ACCOUNT_BANNED: 403,
    /** `details.restorableUntil` when the account can still be brought back. */
    ACCOUNT_CLOSED: 403,
    ACCOUNT_UNAVAILABLE: 403,
    IDENTITY_BLOCKED: 403,
    PASSWORD_LOGIN_REQUIRED: 403,
    PHONE_REQUIRED: 403,
    STORE_NOT_TRADING: 403,
    BRANCH_NOT_FOUND: 404,
    ORDER_NOT_FOUND: 404,
    PRICE_OFFER_NOT_FOUND: 404,
    PRODUCT_NOT_FOUND: 404,
    QUOTE_NOT_FOUND: 404,
    STORE_NOT_FOUND: 404,
    /** A flash deal in the bag has ended, is over the shopper's limit, or has sold out: quote again. */
    FLASH_ENDED: 409,
    FLASH_LIMIT_REACHED: 409,
    FLASH_SOLD_OUT: 409,
    IDEMPOTENCY_KEY_REUSED: 409,
    IDEMPOTENCY_REQUEST_IN_PROGRESS: 409,
    IDEMPOTENCY_RESPONSE_UNAVAILABLE: 409,
    /** `details.stores` names the short lines and what is left. */
    INSUFFICIENT_STOCK: 409,
    /** The shopper owns or works for this store. */
    OWN_STORE_PURCHASE: 409,
    PRICE_OFFER_CHANGED: 409,
    PRICE_OFFER_IN_USE: 409,
    PRICE_OFFER_UNAVAILABLE: 409,
    /** An item or variant is not on sale, or has no price, now: quote again without it. */
    PRODUCT_UNAVAILABLE: 409,
    /** Two of the codes can't be used together. */
    PROMO_CONFLICT: 409,
    RETURN_FEE_DUE: 409,
    RETURN_IN_APP: 409,
    RETURN_NOT_ELIGIBLE: 409,
    RETURN_TERMS_CHANGED: 409,
    /** The seller takes no orders now: quote again. */
    STORE_UNAVAILABLE: 409,
    TOTAL_CHANGED: 409,
    /** A failed order retried after more than 2 hours: quote again and use a new `idempotencyKey`. */
    CHECKOUT_SESSION_EXPIRED: 410,
    QUOTE_EXPIRED: 410,
    /** We could not find the address in an area we serve: check it, or use another one. */
    ADDRESS_NOT_FOUND: 422,
    /** We don't serve the country of the address, or the shopper's own when there is none. Trying again doesn't help. */
    ADDRESS_OUT_OF_SERVICE_AREA: 422,
    ADDRESS_PIN_MISMATCH: 422,
    ADDRESS_REQUIRED: 422,
    /** The items are sold by more than 10 branches: split them into separate orders. */
    CHECKOUT_STORE_LIMIT: 422,
    CURRENCY_UNAVAILABLE: 422,
    DELIVERY_OPTIONS_INVALID: 422,
    /** We can't deliver this bag to this address. */
    DELIVERY_UNAVAILABLE: 422,
    ITEM_REQUIRED: 422,
    /** Return quote: an item is too heavy to be sent back with us. */
    PACKAGE_TOO_HEAVY_FOR_TYPE: 422,
    PAYMENT_UNAVAILABLE: 422,
    /** Sign-in: we don't text numbers of this country. Let the shopper sign in with an email. */
    PHONE_COUNTRY_UNAVAILABLE: 422,
    PICKUP_BRANCH_MISMATCH: 422,
    /** This store's orders can't be collected: use DELIVERY. */
    PICKUP_UNAVAILABLE: 422,
    /** 409 when it was switched off since the quote. */
    POD_UNAVAILABLE: 422,
    /** 409 when the offer has ended or its reply time is over; 400 for a malformed amount, reason or note. */
    PRICE_OFFER_REFUSED: 422,
    RETURN_URL_NOT_ALLOWED: 422,
    /** Return quote: no road joins the shopper and the store. */
    ROUTE_UNREACHABLE: 422,
    /** The address is farther than the store delivers. */
    STORE_OUT_OF_RANGE: 422,
    LOGIN_RATE_LIMITED: 429,
    /** `details.limit` says which limit. Always has a wait, except `TOO_MANY_LIVE`: an open offer must be answered or withdrawn first. */
    PRICE_OFFER_LIMIT: 429,
    PROMO_RATE_LIMITED: 429,
    QUOTE_RATE_LIMITED: 429,
    /** The address could not be looked up: try again. */
    MAPS_UPSTREAM_UNAVAILABLE: 503,
    PAYMENT_START_FAILED: 503,
    /** No price or exchange rate right now: try again in a moment. 422 on deliveries and return quotes: the route can't be priced. */
    PRICING_UNAVAILABLE: 503,
} as const;

export type StorefrontErrorCode = keyof typeof STOREFRONT_ERROR_STATUS;

/** Package codes of `createOrUpdatePackage` (API 3.0.0). */
export type PackageErrorCode =
    | "PACKAGE_SIZE_REMOVED"
    | "PACKAGE_WEIGHT_INVALID"
    | "PACKAGE_TOO_HEAVY";

/**
 * Codes only `createDeliveryRequest` returns, with their HTTP status. The
 * others it can return are in `MULTI_STOP_ERROR_STATUS`.
 */
export const DELIVERY_REQUEST_ERROR_STATUS = {
    PAYMENT_METHOD_NOT_SUPPORTED: 422,
    DELIVERY_TYPE_NOT_SUPPORTED: 422,
} as const;

export type DeliveryRequestErrorCode =
    keyof typeof DELIVERY_REQUEST_ERROR_STATUS;

/** Codes of `createPaymentCheckout`, with their HTTP status. */
export const PAYMENT_ERROR_STATUS = {
    /** No payment page for this amount or country. Nothing was charged. */
    PAYMENT_UNAVAILABLE: 422,
    /** Too much for one payment: `details.maximum.charge` is the most the payer can pay now. */
    TOP_UP_OVER_MAXIMUM: 422,
} as const;

export type PaymentErrorCode = keyof typeof PAYMENT_ERROR_STATUS;

/** Codes of `resendCollectionLink`, with their HTTP status. */
export const COLLECTION_LINK_ERROR_STATUS = {
    /** Not one of your deliveries. */
    DELIVERY_NOT_FOUND: 404,
    /** No courier has taken it yet: the link is sent by itself once one does. */
    COLLECTION_NOT_READY: 409,
    /**
     * Nothing to send. `err.reason` is `FINISHED` (the pickup is done or
     * closed), `NO_LINK_USED` (no code, or confirmed in the app) or
     * `NO_CONTACT` (no phone number or email at the pickup).
     */
    COLLECTION_LINK_NOT_NEEDED: 409,
    /** 1 a minute and 5 a day per pickup: wait `err.retryAfterSeconds`. */
    COLLECTION_LINK_LIMIT: 429,
} as const;

export type CollectionLinkErrorCode = keyof typeof COLLECTION_LINK_ERROR_STATUS;

/** Codes of `cancelDeliveryRequest`, with their HTTP status. */
export const CANCEL_DELIVERY_ERROR_STATUS = {
    /** The courier has collected it, or it has ended. */
    DELIVERY_NOT_CANCELLABLE: 409,
} as const;

export type CancelDeliveryErrorCode = keyof typeof CANCEL_DELIVERY_ERROR_STATUS;

/**
 * `err.code` values of `client.webhooks`, with their HTTP status. The general
 * ones come first. For a refused key or a limit `err.reason` says exactly
 * what is wrong, with a code of `COMMON_ERROR_STATUS` such as
 * `API_KEY_EXPIRED`.
 */
export const WEBHOOK_ERROR_STATUS = {
    /** An id is not a UUID, or the body can't be read. */
    BAD_REQUEST: 400,
    INVALID_CURSOR: 400,
    /** A field is wrong: see `err.errors`. */
    VALIDATION_FAILED: 400,
    /** The key is missing, wrong or a public one: see `err.reason`. */
    UNAUTHENTICATED: 401,
    /** Unpaid API usage: top up your merchant wallet. */
    HTTP_402: 402,
    /** The key can't be used now: see `err.reason`. */
    FORBIDDEN: 403,
    RATE_LIMITED: 429,
    INTERNAL_ERROR: 500,
    SERVICE_UNAVAILABLE: 503,
    WEBHOOK_DELIVERY_NOT_FOUND: 404,
    WEBHOOK_ENDPOINT_NOT_FOUND: 404,
    /** It is being sent right now: look at it again in a moment. */
    WEBHOOK_DELIVERY_IN_FLIGHT: 409,
    /** Switch the endpoint on first: `updateEndpoint(id, { status: "enabled" })`. */
    WEBHOOK_ENDPOINT_DISABLED: 409,
    /** You have `details.max` endpoints: delete one first. */
    WEBHOOK_ENDPOINT_LIMIT: 409,
    /** Only an endpoint that is `legacy` already can be sent `format: "legacy"`. */
    WEBHOOK_FORMAT_LEGACY_ONLY: 409,
    /** A `legacy` endpoint is always sent every event. Move it to `v2` to choose. */
    WEBHOOK_LEGACY_EVENTS_FIXED: 409,
    /** `details.types` names the ones we don't know. */
    WEBHOOK_EVENT_TYPE_UNKNOWN: 422,
    /** `from` must be before `to`, at most 7 days before it and 28 days ago. */
    WEBHOOK_REPLAY_RANGE_INVALID: 422,
    /** We can't send to this address: `err.reason` says why, such as `NOT_HTTPS`. */
    WEBHOOK_URL_INVALID: 422,
    /** 5 pings a minute per endpoint. */
    WEBHOOK_PING_RATE_LIMITED: 429,
} as const;

export type WebhookErrorCode = keyof typeof WEBHOOK_ERROR_STATUS;

/**
 * 415 of `uploadImages`: a photo in the iPhone's HEIC format. Turn it into a
 * JPG or PNG. The library finds nearly all of them before sending. Other
 * refused files have only a status (400, 413 or 415), and no code.
 */
export type UploadErrorCode = "UPLOAD_HEIC_UNSUPPORTED";

/** A documented code, or any code the API adds later. */
export type WaysdropErrorCode =
    | CommonErrorCode
    | MultiStopErrorCode
    | StorefrontErrorCode
    | PackageErrorCode
    | DeliveryRequestErrorCode
    | PaymentErrorCode
    | CollectionLinkErrorCode
    | CancelDeliveryErrorCode
    | WebhookErrorCode
    | UploadErrorCode
    | (string & {});

/** `details.reason` of `RECIPIENT_PHONE_REQUIRED`. */
export const DROP_CODE_UNREACHABLE = "DROP_CODE_UNREACHABLE";

export type ApiKeyType = "secret" | "public";

const SECRET_KEY_REGEX = /^wsp_(live|staging)_[a-f0-9]{64}$/;
const PUBLIC_KEY_REGEX = /^wsp_pub_(live|staging)_[a-f0-9]{64}$/;

const stringOf = (v: unknown): string | undefined =>
    typeof v === "string" ? v : undefined;

const recordOf = (v: unknown): Record<string, unknown> | undefined =>
    typeof v === "object" && v !== null && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : undefined;

/** The wrong fields, without anything that is not a field and a message. O(n). */
function fieldErrorsOf(value: unknown): WaysdropFieldError[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry: unknown) => {
        if (typeof entry !== "object" || entry === null) return [];
        const { field, message } = entry as Record<string, unknown>;
        return typeof field === "string" && typeof message === "string"
            ? [{ field, message }]
            : [];
    });
}

export class WaysdropError extends Error {
    readonly statusCode: number;
    readonly details?: Record<string, unknown>;
    /** On `QUOTA_EXCEEDED`: `limit`, `remaining`, `resetAt` and `resetIn` (seconds). */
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
    /**
     * What is wrong with a `VALIDATION_FAILED` request, one
     * entry per problem. Empty on any other error, and when no single field
     * is to blame (a body that is not JSON): `message` says what is.
     */
    readonly errors: readonly WaysdropFieldError[];
    /** `details.nextStep`: what to do now, for you and your team, not for a shopper. */
    readonly nextStep?: string;
    /** The id of this call. Log it, and send it to Waysdrop support. */
    readonly correlationId?: string;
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
        this.quota = body.quota ?? recordOf(body.details?.quota);
        this.path = body.path;
        this.code = stringOf(body.details?.code);
        this.field = stringOf(body.details?.field);
        this.reason = stringOf(body.details?.reason);
        this.errors = fieldErrorsOf(body.details?.errors ?? body.errors);
        this.nextStep = stringOf(body.details?.nextStep);
        this.correlationId = stringOf(body.correlationId);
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
