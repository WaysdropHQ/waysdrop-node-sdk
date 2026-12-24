import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
    BAD_IDEMPOTENCY_KEY,
    isIdempotencyKey,
    retryAfterSeconds,
} from "../request-rules.js";
import type { CourierErrorCode } from "./contract.js";
import type { CourierClientErrorCode, CourierErrorDetails } from "./errors.js";
import { clientError, CourierError } from "./errors.js";
import type { CourierClientOptions, WriteOptions } from "./options.js";

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 2;
/** The largest delay a Node timer takes; a longer one would fire at once. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

const BASE_URL = "https://api.waysdrop.com";
const STAGING_BASE_URL = "https://staging-api.waysdrop.com";

/** One call, before it is sent. */
export type Call = {
    /** The method's name, for errors. */
    operation: string;
    method: "GET" | "POST" | "PATCH" | "DELETE";
    /** After `/api/courier`. Made with `route`. */
    path: string;
    query?: Record<string, string | number | undefined>;
    json?: unknown;
    form?: FormData;
    /** False only for a write the API takes no `Idempotency-Key` for. */
    keyed?: boolean;
};

const ID = /^[A-Za-z0-9_-]+$/;

/**
 * A path with ids in it. An empty id would reach another route (`/jobs/` is
 * the list), and `..` would climb out of this one, so both are refused here.
 */
export function route(parts: TemplateStringsArray, ...ids: string[]): string {
    return parts.reduce((path, part, i) => {
        const id: unknown = ids[i - 1];
        if (typeof id !== "string" || !ID.test(id)) {
            throw new TypeError(
                "The id is missing or is not an id from the courier API. Is it a rider who has not accepted the invitation yet? Then `id` is null.",
            );
        }
        return path + id + part;
    });
}

// -------------------------------------------------------------- the options

/** The key's own words, never the key: it must not reach a log. */
function checkKey(key: unknown): string {
    if (typeof key !== "string" || key === "") {
        throw new TypeError(
            "apiKey is missing. Make a test key on the courier website, under API, and pass it in: new CourierClient({ apiKey: process.env.WAYSDROP_COURIER_KEY })",
        );
    }
    if (key.startsWith("wsp_")) {
        throw new TypeError(
            "This is a merchant key (wsp_). The courier API needs a courier key, which starts with wsc_. Make one on the courier website, under API.",
        );
    }
    // Only its shape: Waysdrop says exactly what is wrong with the rest. A
    // line break or space here would make `fetch` fail with the key in its text.
    if (!/^wsc_[A-Za-z0-9_]+$/.test(key)) {
        throw new TypeError(
            "This is not a courier key. It starts with wsc_test_ or wsc_live_ and has no spaces or line breaks. Copy it again.",
        );
    }
    return key;
}

const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The key goes to this address, so it must be encrypted on the way. */
function checkBaseUrl(text: string): string {
    let url: URL;
    try {
        url = new URL(text);
    } catch {
        throw new TypeError("baseUrl must be a full address, such as https://api.example.com");
    }
    const safe =
        url.protocol === "https:" ||
        (url.protocol === "http:" && THIS_COMPUTER.has(url.hostname));
    if (!safe) throw new TypeError("baseUrl must start with https://");
    if (url.username || url.password || url.search || url.hash) {
        throw new TypeError("baseUrl must be only an address: no password, ? or #");
    }
    return url.href.replace(/\/+$/, "");
}

function checkTimeout(ms: number): number {
    if (!(ms > 0 && ms <= MAX_TIMEOUT_MS)) {
        throw new TypeError("timeout must be a number of milliseconds above 0");
    }
    return ms;
}

function checkRetries(count: number): number {
    if (!(Number.isInteger(count) && count >= 0 && count <= 10)) {
        throw new TypeError("maxRetries must be a whole number from 0 to 10");
    }
    return count;
}

function refuseBrowser(): void {
    const { window } = globalThis as { window?: { document?: unknown } };
    if (window?.document !== undefined) {
        throw new Error(
            "CourierClient works on your server only. In a web page anyone could copy your key.",
        );
    }
}

// ------------------------------------------------------------------ retries

/** The longest we wait between two tries. A longer `Retry-After` is yours to plan. */
const MAX_WAIT_SECONDS = 60;
/** The first wait when Waysdrop named none. */
const FIRST_WAIT_SECONDS = 0.5;

const SENT_AGAIN: ReadonlySet<string> = new Set([
    "CONNECTION_FAILED",
    "REQUEST_TIMED_OUT",
    "SERVICE_BUSY",
    "INTERNAL_ERROR",
    "IDEMPOTENCY_REQUEST_IN_PROGRESS",
] satisfies (CourierErrorCode | CourierClientErrorCode)[]);

/** With these and no code of ours, something in front of the API answered. */
const GATEWAY_FAILED: ReadonlySet<number | null> = new Set([500, 502, 503, 504]);

/**
 * Seconds to wait before the same call is sent again, or null when it must not
 * be. Sent again: no answer, no answer in time, 429, a server that failed or
 * was busy, and our own first try that is still being handled. The key makes
 * that safe. Never by status alone: `CODE_UNAVAILABLE` needs a new code from
 * the receiver, and the old one would count as a wrong guess.
 *
 * The wait is `Retry-After` (or half a second), doubled for each retry before
 * this one, plus a random part of a second so that servers don't come back
 * together.
 */
export function retryWait(
    { code, statusCode, retryAfterSeconds }: CourierError,
    retriesDone: number,
    random: number,
): number | null {
    const again =
        SENT_AGAIN.has(code) ||
        statusCode === 429 ||
        (code === "UNEXPECTED_RESPONSE" && GATEWAY_FAILED.has(statusCode));
    if (!again) return null;
    const first = retryAfterSeconds ?? FIRST_WAIT_SECONDS;
    if (first > MAX_WAIT_SECONDS) return null;
    return Math.min(first * 2 ** retriesDone, MAX_WAIT_SECONDS) + random;
}

// --------------------------------------------------------------- the answer

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

function parsed(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return undefined; // not from the courier API: `UNEXPECTED_RESPONSE`
    }
}

const textOr = (value: unknown, other: string): string =>
    typeof value === "string" ? value : other;

/** Gives `data`, or throws the error the answer stands for. */
function open(
    response: Response,
    text: string,
    context: { operation: string; idempotencyKey: string | null },
): unknown {
    const body = parsed(text);
    if (response.ok && isObject(body) && "data" in body) return body.data;

    const statusCode = response.status;
    const headerId = response.headers.get("X-Correlation-Id");
    const wait = retryAfterSeconds(response.headers.get("Retry-After"));
    const details =
        isObject(body) && isObject(body.details)
            ? (body.details as CourierErrorDetails)
            : null;
    if (response.ok || !isObject(body) || typeof details?.code !== "string") {
        // Its text is not repeated: we don't know who wrote it.
        throw clientError(
            "UNEXPECTED_RESPONSE",
            `The answer (status ${statusCode}) is not from the courier API.`,
            {
                ...context,
                statusCode,
                correlationId: headerId,
                retryAfterSeconds: wait,
            },
        );
    }
    throw new CourierError({
        ...context,
        code: details.code,
        message: textOr(body.message, "This did not work."),
        nextStep: textOr(details.nextStep, "See the error's code in the documentation."),
        statusCode,
        details,
        correlationId: textOr(body.correlationId, headerId ?? "") || null,
        retryAfterSeconds: wait ?? details.retryAfterSeconds,
    });
}

/** `ECONNREFUSED` and the like. Nothing else of the cause, which may hold the request. */
function networkCode(err: unknown): string {
    const cause = isObject(err) && isObject(err.cause) ? err.cause : err;
    const code = isObject(cause) ? cause.code : undefined;
    return typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code)
        ? ` (${code})`
        : "";
}

// ------------------------------------------------------------------ sending

/** Sends calls with the key, and sends them again when that is safe. */
export class CourierHttp {
    // `#`: neither `console.log(client)` nor JSON shows the key.
    readonly #key: string;
    readonly #baseUrl: string;
    readonly #timeout: number;
    readonly #maxRetries: number;
    readonly #fetch: typeof fetch;

    constructor(options: CourierClientOptions) {
        refuseBrowser();
        this.#key = checkKey(options.apiKey);
        // Keys of our staging system start with wsc_staging_ and work only there.
        const home = this.#key.startsWith("wsc_staging_")
            ? STAGING_BASE_URL
            : BASE_URL;
        this.#baseUrl = checkBaseUrl(options.baseUrl ?? home);
        this.#timeout = checkTimeout(options.timeout ?? DEFAULT_TIMEOUT_MS);
        this.#maxRetries = checkRetries(options.maxRetries ?? DEFAULT_RETRIES);
        this.#fetch = options.fetch ?? fetch;
    }

    /** `Data` is the contract's type of `data`; the answer itself is not checked against it. */
    async send<Data>(call: Call, options: WriteOptions = {}): Promise<Data> {
        const idempotencyKey = this.#idempotencyKey(call, options);
        const timeout = checkTimeout(options.timeout ?? this.#timeout);
        const { signal } = options;
        const url = this.#url(call);
        const init = {
            method: call.method,
            headers: this.#headers(call, options, idempotencyKey),
            // Made once: every try sends the same bytes.
            body: call.form ?? JSON.stringify(call.json),
        };
        const context = { operation: call.operation, idempotencyKey };

        for (let retries = 0; ; retries++) {
            try {
                return (await this.#try(url, init, timeout, signal, context)) as Data;
            } catch (err) {
                const wait =
                    err instanceof CourierError && retries < this.#maxRetries
                        ? retryWait(err, retries, Math.random())
                        : null;
                if (wait === null) throw err;
                await sleep(wait * 1000, undefined, { signal }).catch(() => {
                    throw signal?.reason;
                });
            }
        }
    }

    async #try(
        url: string,
        init: RequestInit,
        timeout: number,
        signal: AbortSignal | undefined,
        context: { operation: string; idempotencyKey: string | null },
    ): Promise<unknown> {
        signal?.throwIfAborted();
        const controller = new AbortController();
        const stop = () => controller.abort();
        const timer = setTimeout(stop, timeout);
        signal?.addEventListener("abort", stop, { once: true });
        let response: Response;
        let text: string;
        try {
            response = await this.#fetch(url, {
                ...init,
                signal: controller.signal,
                // Followed, a redirect would carry the key to another address.
                redirect: "manual",
            });
            text = await response.text();
        } catch (err) {
            signal?.throwIfAborted();
            throw controller.signal.aborted
                ? clientError(
                      "REQUEST_TIMED_OUT",
                      `No answer within ${timeout} milliseconds.`,
                      context,
                  )
                : clientError(
                      "CONNECTION_FAILED",
                      `Could not reach Waysdrop${networkCode(err)}.`,
                      context,
                  );
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener("abort", stop);
        }
        return open(response, text, context);
    }

    #idempotencyKey(call: Call, options: WriteOptions): string | null {
        if (call.method === "GET" || call.keyed === false) return null;
        const key = options.idempotencyKey ?? randomUUID();
        if (!isIdempotencyKey(key)) throw new TypeError(BAD_IDEMPOTENCY_KEY);
        return key;
    }

    #url({ path, query = {} }: Call): string {
        const search = new URLSearchParams();
        for (const [name, value] of Object.entries(query)) {
            if (value !== undefined) search.set(name, String(value));
        }
        const text = search.toString();
        return `${this.#baseUrl}/api/courier${path}${text && `?${text}`}`;
    }

    #headers(
        call: Call,
        { correlationId }: WriteOptions,
        idempotencyKey: string | null,
    ): Record<string, string> {
        if (correlationId !== undefined && !/^[\x21-\x7e]+$/.test(correlationId)) {
            throw new TypeError("correlationId must be plain text without spaces. A UUID is best.");
        }
        return {
            Accept: "application/json",
            "api-key": this.#key,
            ...(correlationId !== undefined && { "X-Correlation-Id": correlationId }),
            ...(idempotencyKey !== null && { "Idempotency-Key": idempotencyKey }),
            // `fetch` writes the header of a form itself, with its boundary.
            ...(call.json !== undefined && { "Content-Type": "application/json" }),
        };
    }
}
