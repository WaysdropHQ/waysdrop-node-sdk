/** What every Waysdrop API says about an `Idempotency-Key` and `Retry-After`. */

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{1,255}$/;

export const BAD_IDEMPOTENCY_KEY =
    "idempotencyKey must be 1-255 characters of letters, digits and _ . : -";

export const isIdempotencyKey = (key: unknown): key is string =>
    typeof key === "string" && IDEMPOTENCY_KEY.test(key);

/**
 * Whether a token or secret is plain visible ASCII, as all that Waysdrop
 * issues are. Check before sending: `fetch` puts a header it can't send, such
 * as one with a line break, in the text of its error.
 */
export const isPlainSecret = (value: unknown): value is string =>
    typeof value === "string" && /^[\x21-\x7e]+$/.test(value);

/** The error for one that is not. It never repeats the value. */
export const badSecret = (name: string): TypeError =>
    new TypeError(
        `${name} is empty, or has a space, line break or other character that can't be in it. Copy it again.`,
    );

/**
 * Refuses a path with a missing id in it. Ids are encoded, but an empty one,
 * `.` and `..` stay as they are: the call would reach another route, with
 * your key.
 */
export function checkPath(path: string): void {
    const [, ...parts] = path.split("?", 1)[0]!.split("/");
    if (parts.some((part) => /^\.{0,2}$/.test(part))) {
        throw new TypeError("An id in this call is empty, or is not an id.");
    }
}

/** One part of a path, encoded: an id can't add a `/` or a `?`. */
export const seg = (value: string): string => encodeURIComponent(value);

type QueryValue = string | number | undefined;

/** `?a=1&b=2`; arrays repeat the key. Empty string when nothing is set. */
export function query(
    entries: ReadonlyArray<readonly [string, QueryValue | readonly string[]]>,
): string {
    const params = new URLSearchParams();
    for (const [key, value] of entries) {
        if (value === undefined) continue;
        if (typeof value === "string" || typeof value === "number") {
            params.append(key, String(value));
        } else {
            for (const v of value) params.append(key, v);
        }
    }
    const s = params.toString();
    return s ? `?${s}` : "";
}

/** ISO 8601 text. Throws `RangeError` on an invalid `Date`. */
export function isoTime(time: Date | string): string;
export function isoTime(time: Date | string | undefined): string | undefined;
export function isoTime(time: Date | string | undefined): string | undefined {
    return time instanceof Date ? time.toISOString() : time;
}

/** Seconds of a delta-seconds `Retry-After`, else undefined (HTTP dates are ignored). */
export function retryAfterSeconds(header: string | null): number | undefined {
    if (!header || !/^\d{1,6}$/.test(header.trim())) return undefined;
    return Number(header.trim());
}

/** The parsed answer, or in plain words why there is none. */
export type Answer = { json: unknown } | { fault: string };

/**
 * Reads an answer's text. A redirect, or a text that is not JSON (a proxy's
 * HTML page), is a `fault`. The fault never repeats the text or the address:
 * we don't know who wrote them. An empty text is `{}`.
 */
export function readAnswer(
    { ok, status }: Pick<Response, "ok" | "status">,
    text: string,
): Answer {
    if (status >= 300 && status < 400) {
        return {
            fault: `The answer is a redirect (status ${status}). It is not followed, because your credentials would go along.`,
        };
    }
    const fault = `The answer (status ${status}) is not from the Waysdrop API.`;
    let json: unknown;
    try {
        json = text ? JSON.parse(text) : {};
    } catch {
        return { fault };
    }
    // An error is always an object; `null` or a plain text is somebody else's.
    const readable = ok || (typeof json === "object" && json !== null);
    return readable ? { json } : { fault };
}
