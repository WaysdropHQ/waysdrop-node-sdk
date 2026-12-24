import type {
    CourierErrorCode,
    FieldError,
    StopFailRefusal,
} from "./contract.js";
import type { Open } from "./options.js";

/**
 * What can go wrong before there is an answer of the API: these three codes
 * are made by the SDK, everything else comes from Waysdrop.
 */
const CLIENT_ERRORS = {
    CONNECTION_FAILED: "Check your network, then make the call again.",
    REQUEST_TIMED_OUT: "Make the call again, or give it a longer `timeout`.",
    UNEXPECTED_RESPONSE:
        "Check `baseUrl` and any proxy in between. If they are right, try again later.",
} as const;

/** Codes of the SDK itself: no answer, no answer in time, or an answer that is not from the courier API. */
export type CourierClientErrorCode = keyof typeof CLIENT_ERRORS;

/** What an error can add. Which ones depends on `code`: see the comment on each code. */
export type CourierErrorDetails = {
    /** `VALIDATION_FAILED`: one entry for each bad field. */
    errors?: FieldError[];
    /** `STOPS_INVALID_INPUT`: the bad field. */
    field?: string;
    /** A finer reason, for example a `RiderIneligibleReason` with `RIDER_NOT_ELIGIBLE`. */
    reason?: string | null;
    /** `STOP_TRANSITION_CONFLICT`: why a drop-off can't be failed yet. */
    refusal?: Open<StopFailRefusal>;
    /** `STOP_TRANSITION_CONFLICT`: when the stop can be failed. */
    canFailAt?: string | null;
    /** `STOP_TRANSITION_CONFLICT`: when the last wait ends. */
    graceEndsAt?: string | null;
    /** `CODE_INVALID`: tries left. Null when no code was sent. */
    attemptsLeft?: number | null;
    /** `CODE_LOCKED`, `RATE_LIMITED` and `SERVICE_BUSY`: how long to wait. */
    retryAfterSeconds?: number;
    /** `TOO_FAR_FROM_STOP`: how far the rider is, in metres. */
    distanceM?: number | null;
    /** `JOB_RIDER_CHANGED`: who has the job now. It can be missing: read the job. */
    riderId?: string | null;
    /** `API_KEY_SCOPE_REQUIRED`: the permission the key lacks. */
    scope?: string;
    /** `API_KEY_SCOPE_REQUIRED`: the permissions the key has. */
    keyScopes?: string[];
    /** `RATE_LIMITED`: which limit. */
    limit?: string;
    /** `RATE_LIMITED`: the most it allows. */
    max?: number;
    [more: string]: unknown;
};

export type CourierErrorInit = {
    operation: string;
    code: string;
    message: string;
    nextStep: string;
    statusCode?: number | null;
    details?: CourierErrorDetails;
    correlationId?: string | null;
    retryAfterSeconds?: number | null;
    idempotencyKey?: string | null;
};

/**
 * A call that did not work. Switch on `code`, never on `message`; for a code
 * you don't know, go by `statusCode`.
 *
 * It never contains your API key. A mistake in the call itself, such as an
 * empty id, is a `TypeError` instead, before anything is sent.
 */
export class CourierError extends Error {
    /** The stable name of the problem. New ones can appear. */
    readonly code: Open<CourierErrorCode | CourierClientErrorCode>;
    /** What to do now, in a sentence for you and your team. */
    readonly nextStep: string;
    /** The HTTP status. Null when there was no answer. */
    readonly statusCode: number | null;
    /** More about it, for your code. */
    readonly details: CourierErrorDetails;
    /** The id of this call. Log it, and send it to Waysdrop support. Null when there was no answer. */
    readonly correlationId: string | null;
    /** Wait this long before you try again. Null when Waysdrop didn't say. */
    readonly retryAfterSeconds: number | null;
    /** The key this write was sent with, also when the client made it. Send it again to repeat the same action safely. Null for a call that has none. */
    readonly idempotencyKey: string | null;
    /** The method you called, such as `acceptJob`. */
    readonly operation: string;

    constructor(init: CourierErrorInit) {
        super(init.message);
        this.name = "CourierError";
        this.operation = init.operation;
        this.code = init.code;
        this.statusCode = init.statusCode ?? null;
        this.nextStep = init.nextStep;
        this.details = init.details ?? {};
        this.correlationId = init.correlationId ?? null;
        this.retryAfterSeconds = init.retryAfterSeconds ?? null;
        this.idempotencyKey = init.idempotencyKey ?? null;
    }
}

/** An error with one of the SDK's own codes. */
export function clientError(
    code: CourierClientErrorCode,
    message: string,
    context: Pick<CourierErrorInit, "operation"> & Partial<CourierErrorInit>,
): CourierError {
    const unsure =
        context.idempotencyKey &&
        " The action may have happened: use the same `idempotencyKey` (it is on this error) and nothing happens twice.";
    return new CourierError({
        ...context,
        code,
        message,
        nextStep: CLIENT_ERRORS[code] + (unsure || ""),
    });
}

/**
 * True for a `CourierError`, and with `code` only for that one:
 * `if (isCourierError(err, "CODE_INVALID")) ...`
 */
export function isCourierError<
    Code extends CourierErrorCode | CourierClientErrorCode,
>(err: unknown, code?: Code): err is CourierError & { readonly code: Code } {
    return (
        err instanceof CourierError && (code === undefined || err.code === code)
    );
}
