/**
 * Webhook setup (`/v2/webhooks`): tell Waysdrop which address of yours to
 * call when something happens, see what was sent, and send it again. Secret
 * key only, from your server. To check a webhook you receive, use
 * `constructWebhookEventV2`.
 */
import type { OpenEnum } from "./multi-stop.js";
import { isoTime, query, seg } from "./request-rules.js";
import type { WebhookEventTypeV2, WebhookObjectKindV2 } from "./webhooks-v2.js";

// --------------------------------------------------------------- endpoints

/**
 * What an endpoint is sent: one event type, or `"*"` for every event, also
 * the ones Waysdrop adds later. `ping` can't be chosen: it is only sent by
 * `webhooks.ping`.
 */
export type WebhookEnabledEvent = OpenEnum<
    "*" | Exclude<WebhookEventTypeV2, "ping">
>;

/**
 * `v2`: signed with the endpoint's own secret. `legacy`: the old
 * `{ event, data }` format, only on endpoints made from an API key's old
 * webhook address. New endpoints are always `v2`.
 */
export type WebhookEndpointFormat = "v2" | "legacy";
export type WebhookEndpointStatus = "enabled" | "disabled";

/**
 * Who switched it off. `manual`: you did. `gone`: your address answered 410.
 * `failing`: your address accepted nothing for 3 days.
 */
export type WebhookEndpointDisabledReason = OpenEnum<
    "manual" | "gone" | "failing"
>;

/** An address of yours that Waysdrop sends events to. */
export type WebhookEndpoint = {
    id: string;
    url: string;
    description: string | null;
    enabledEvents: WebhookEnabledEvent[];
    /** The version of the event bodies: `2026-11-25`. */
    apiVersion: string;
    format: WebhookEndpointFormat;
    status: WebhookEndpointStatus;
    disabledReason: WebhookEndpointDisabledReason | null;
    disabledAt: string | null;
    /** true on the live API, false on staging. */
    livemode: boolean;
    /** The key a `legacy` endpoint belongs to; null on `v2`. */
    apiKeyId: string | null;
    /**
     * About the signing secret, never the secret itself. Null on a `legacy`
     * endpoint that has none.
     */
    secret: {
        /** Its first 10 characters, to tell two secrets apart. */
        prefix: string;
        createdAt: string;
        /** Until when the secret before it still signs; null when it doesn't. */
        previousExpiresAt: string | null;
    } | null;
    /** Since when every attempt failed; null after a success. */
    failingSince: string | null;
    lastSuccessAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type CreateWebhookEndpoint = {
    /**
     * `https`, reachable from the internet, on port 443 or 1024 to 65535,
     * without a user name or password. At most 2048 characters.
     */
    url: string;
    /** 1 to 40. */
    enabledEvents: WebhookEnabledEvent[];
    /** A note for your team, at most 280 characters. */
    description?: string;
    /** Left out: the newest version. */
    apiVersion?: string;
};

/** What to change. A field left out stays as it is. */
export type UpdateWebhookEndpoint = {
    url?: string;
    /** `null` removes it. An empty text changes nothing. */
    description?: string | null;
    /** Replaces the whole list. */
    enabledEvents?: WebhookEnabledEvent[];
    apiVersion?: string;
    /** `"v2"` moves a `legacy` endpoint to the new format. There is no way back. */
    format?: WebhookEndpointFormat;
    /** `"disabled"` also cancels what was waiting to be sent. */
    status?: WebhookEndpointStatus;
};

export type WebhookEndpointCreated = {
    endpoint: WebhookEndpoint;
    /** `whsec_...`: checks the signature. Save it now: it is never shown again. */
    secret: string;
};

export type WebhookEndpointUpdated = {
    endpoint: WebhookEndpoint;
    /** Only when a `legacy` endpoint without a secret moved to `v2`. Save it now. */
    secret?: string;
};

export type WebhookEndpointList = { items: WebhookEndpoint[] };
export type WebhookEndpointDeleted = { id: string; deleted: true };

export type RotateWebhookSecretOptions = {
    /**
     * How long the old secret goes on signing beside the new one, 0 to 604800
     * (7 days). Default 86400 (1 day); 0 stops it at once.
     */
    expiresInSeconds?: number;
};

export type WebhookSecretRotated = {
    /** The new secret. Save it now: it is never shown again. */
    secret: string;
    /** When the old one stops signing; null when it already has. */
    previousExpiresAt: string | null;
};

export type WebhookPingSent = {
    eventId: string;
    /** Read it with `webhooks.getDelivery` to see how the ping went. */
    deliveryId: string;
};

// --------------------------------------------------------------- catalogue

export type WebhookEventTypeInfo = {
    type: OpenEnum<WebhookEventTypeV2>;
    /** What `data.object` is in this event. */
    object: OpenEnum<WebhookObjectKindV2>;
    description: string;
};

export type WebhookEventCatalogue = {
    apiVersions: string[];
    types: WebhookEventTypeInfo[];
};

// -------------------------------------------------------------- deliveries

/**
 * `failed`: we stopped trying. `cancelled`: the endpoint was switched off or
 * deleted before it could be sent.
 */
export type WebhookDeliveryStatus =
    | "pending"
    | "sending"
    | "succeeded"
    | "failed"
    | "cancelled";

/**
 * Why the last attempt failed. `HTTP_STATUS`: your address answered with an
 * error, see `responseStatus`. New codes can be added.
 */
export type WebhookDeliveryErrorCode = OpenEnum<
    | "TIMEOUT"
    | "CONNECTION_FAILED"
    | "DNS_FAILED"
    | "TLS_FAILED"
    | "URL_REFUSED"
    | "HTTP_STATUS"
    | "REDIRECT_NOT_FOLLOWED"
    | "API_KEY_INACTIVE"
    | "NOT_A_LEGACY_EVENT"
    | "NOT_A_V2_EVENT"
    | "INTERNAL_ERROR"
    | "ENDPOINT_DISABLED"
    | "MAX_ATTEMPTS"
    | "DEADLINE_EXCEEDED"
>;

/** One event on its way to one endpoint, with all its attempts. */
export type WebhookDelivery = {
    /** The same as the `Waysdrop-Delivery-Id` header. */
    id: string;
    endpointId: string;
    /** `evt_...`: the same as `event.id` in what you receive. */
    eventId: string;
    /** On a `legacy` endpoint the old name, such as `p2p.delivery.created`. */
    eventType: string;
    status: WebhookDeliveryStatus;
    attempts: number;
    nextAttemptAt: string | null;
    lastAttemptAt: string | null;
    /** We stop trying at this time. */
    deadlineAt: string;
    /** The HTTP status your address answered with. */
    responseStatus: number | null;
    latencyMs: number | null;
    errorCode: WebhookDeliveryErrorCode | null;
    /** The first 1024 characters of what your address answered. */
    responseBody: string | null;
    createdAt: string;
    updatedAt: string;
};

export type WebhookDeliveryDetail = WebhookDelivery & {
    /** `body` is the exact text we sent; null before the first attempt. */
    request: { body: string | null };
};

export type ListWebhookDeliveriesParams = {
    /** 1 to 50. Default 20. */
    limit?: number;
    /** `page.nextCursor` of the page before. */
    cursor?: string;
    status?: WebhookDeliveryStatus;
    eventType?: string;
};

export type WebhookDeliveryPage = {
    /** Newest first. */
    items: WebhookDelivery[];
    /** `nextCursor` is null on the last page. */
    page: { limit: number; nextCursor: string | null };
};

export type ReplayWebhooks = {
    /** From this time on, at most 28 days ago. */
    from: Date | string;
    /** Up to, not including, this time: at most 7 days after `from`. */
    to: Date | string;
    /** At most 40. Left out: everything the endpoint is sent. */
    types?: WebhookEnabledEvent[];
    /**
     * `all` (default): also what your address already accepted.
     * `undelivered`: what it never accepted, or was never sent.
     * `failed`: only what we tried to send and could not.
     */
    scope?: "all" | "undelivered" | "failed";
};

export type WebhookReplayQueued = {
    /** How many events are on their way again. */
    queued: number;
    /** There is more: call again with this as `from`. Null when done. */
    nextFrom: string | null;
};

// --------------------------------------------------------------------- API

/** The client's transport: method, path with query, body. */
export type WebhooksTransport = <T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
) => Promise<T>;

const ENDPOINTS = "/v2/webhooks/endpoints";
const endpointPath = (id: string, rest = ""): string =>
    `${ENDPOINTS}/${seg(id)}${rest}`;
const deliveryPath = (id: string, rest = ""): string =>
    `/v2/webhooks/deliveries/${seg(id)}${rest}`;

/** `client.webhooks`: set up where Waysdrop sends events. None of it is billed. */
export class WebhooksApi {
    constructor(private readonly send: WebhooksTransport) {}

    /** Every event type an endpoint can be sent, with what it means. */
    listEventTypes(): Promise<WebhookEventCatalogue> {
        return this.send("GET", "/v2/webhooks/event-types");
    }

    /**
     * Adds an address. Save `secret` at once: it is shown only here. Not safe
     * to repeat: a second call makes a second endpoint, so after a lost answer
     * look in `listEndpoints` first. At most 16 per account.
     */
    createEndpoint(body: CreateWebhookEndpoint): Promise<WebhookEndpointCreated> {
        return this.send("POST", ENDPOINTS, body);
    }

    /** All your endpoints, newest first. There are no pages. */
    listEndpoints(): Promise<WebhookEndpointList> {
        return this.send("GET", ENDPOINTS);
    }

    getEndpoint(endpointId: string): Promise<WebhookEndpoint> {
        return this.send("GET", endpointPath(endpointId));
    }

    /** Changes the fields you send. `description: null` removes the note. */
    updateEndpoint(
        endpointId: string,
        body: UpdateWebhookEndpoint,
    ): Promise<WebhookEndpointUpdated> {
        return this.send("PATCH", endpointPath(endpointId), body);
    }

    /** Deletes it for good. A second time is a 404 `WEBHOOK_ENDPOINT_NOT_FOUND`. */
    deleteEndpoint(endpointId: string): Promise<WebhookEndpointDeleted> {
        return this.send("DELETE", endpointPath(endpointId));
    }

    /**
     * Makes a new signing secret, shown only here. The old one goes on signing
     * for a day, or `expiresInSeconds`: check with both until then.
     */
    rotateSecret(
        endpointId: string,
        options: RotateWebhookSecretOptions = {},
    ): Promise<WebhookSecretRotated> {
        return this.send("POST", endpointPath(endpointId, "/secret/rotate"), options);
    }

    /** Sends a test event of type `ping`. At most 5 a minute per endpoint. */
    ping(endpointId: string): Promise<WebhookPingSent> {
        return this.send("POST", endpointPath(endpointId, "/ping"));
    }

    /** What was sent to an endpoint, or is waiting. */
    listDeliveries(
        endpointId: string,
        params: ListWebhookDeliveriesParams = {},
    ): Promise<WebhookDeliveryPage> {
        const qs = query([
            ["limit", params.limit],
            ["cursor", params.cursor],
            ["status", params.status],
            ["eventType", params.eventType],
        ]);
        return this.send("GET", endpointPath(endpointId, `/deliveries${qs}`));
    }

    /**
     * Sends past events again, for example after your server was down. At
     * most 500 a call: while `nextFrom` is not null, call again with it as
     * `from`. Your address can get an event it already has: skip those by
     * `event.id`. An invalid `Date` rejects with `RangeError` before anything
     * is sent.
     */
    async replay(
        endpointId: string,
        body: ReplayWebhooks,
    ): Promise<WebhookReplayQueued> {
        return this.send("POST", endpointPath(endpointId, "/replay"), {
            ...body,
            from: isoTime(body.from),
            to: isoTime(body.to),
        });
    }

    /** One delivery, with the exact body we sent. Accepted ones are kept 28 days. */
    getDelivery(deliveryId: string): Promise<WebhookDeliveryDetail> {
        return this.send("GET", deliveryPath(deliveryId));
    }

    /** Sends one delivery again now, whatever became of it before. */
    resendDelivery(deliveryId: string): Promise<WebhookDelivery> {
        return this.send("POST", deliveryPath(deliveryId, "/resend"));
    }
}
