/** What every Waysdrop API says about an `Idempotency-Key` and `Retry-After`. */

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{1,255}$/;

export const BAD_IDEMPOTENCY_KEY =
    "idempotencyKey must be 1-255 characters of letters, digits and _ . : -";

export const isIdempotencyKey = (key: unknown): key is string =>
    typeof key === "string" && IDEMPOTENCY_KEY.test(key);

/** Seconds of a delta-seconds `Retry-After`, else undefined (HTTP dates are ignored). */
export function retryAfterSeconds(header: string | null): number | undefined {
    if (!header || !/^\d{1,6}$/.test(header.trim())) return undefined;
    return Number(header.trim());
}
