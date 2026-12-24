/**
 * One of the values this version knows, or any other text: a newer API can
 * send a value that did not exist when this version was made. Your editor
 * still offers the known ones. Always handle "something else".
 */
export type Open<Known extends string> = Known | (string & {});

export type CourierClientOptions = {
    /**
     * The key from the courier website, under API. It decides everything:
     * `wsc_test_...` works with practice jobs, `wsc_live_...` with real ones.
     * Keep it on your server, in an environment variable or a secret store.
     */
    apiKey: string | undefined;
    /** Another address for the API, for example a test server of your own. Must be `https`, or this computer. */
    baseUrl?: string;
    /** How long one try may take, in milliseconds. Default 30,000. */
    timeout?: number;
    /** How many times a call is sent again when that is safe. Default 2; 0 turns it off. */
    maxRetries?: number;
    /** Your own `fetch`, for example one that goes through a proxy. */
    fetch?: typeof fetch;
};

export type RequestOptions = {
    /** Your own id for this call, to find it in your logs and ours. A UUID is best. Left out: Waysdrop makes one. */
    correlationId?: string;
    /** How long one try of this call may take, in milliseconds. Default: the client's `timeout`. */
    timeout?: number;
    /** Stops the call, the waits between tries included. It then rejects with the signal's `reason`. */
    signal?: AbortSignal;
};

export type WriteOptions = RequestOptions & {
    /**
     * Makes the action safe to repeat: for 24 hours, the same key never acts
     * twice. The client makes one for you and uses it again on its own
     * retries. Pass your own, saved with the action, when you want to be able
     * to repeat the call after your program restarts. A new key for each
     * action: 1 to 255 letters, digits, `_`, `.`, `:` or `-`. A UUID is best.
     */
    idempotencyKey?: string;
};
