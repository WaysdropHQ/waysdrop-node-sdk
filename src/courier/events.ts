import {
    constructWebhookEventV2,
    type RawWebhookBody,
    type VerifyWebhookV2Options,
    type WebhookSecretsV2,
} from "../webhooks-v2.js";
import type { CourierEvent } from "./contract.js";
import type { Open } from "./options.js";

/** What every event has around its `data.object`. */
export type CourierEventOf<Type extends string, Subject> = {
    /** `evt_` and a UUID. The same event can come twice, with the same id: skip one you have handled. */
    id: string;
    /** What happened. */
    type: Type;
    /** The shape of the body. */
    apiVersion: Open<"2026-11-25">;
    /** When it happened. */
    createdAt: string;
    /** True: a real job. False: a practice job. */
    livemode: boolean;
    /** The Waysdrop account your webhook address belongs to. */
    account: { id: string };
    /** Goes up for each job, rider or vehicle (`data.object.id`). Skip an event lower than the last one you used. It can jump. */
    sequence: number;
    data: {
        /** The job, rider or vehicle, as it is after the change. */
        object: Subject;
        /** Only the changed fields, when known. */
        previous?: Record<string, unknown>;
    };
};

/**
 * Checks that a webhook came from Waysdrop, and gives you the event. Needs no
 * API key.
 *
 * - `rawBody`: the bytes exactly as they arrived, not the parsed JSON.
 * - `signature`: the `Waysdrop-Signature` header.
 * - `secrets`: the secret of this webhook address (`whsec_...`). While you
 *   replace it, pass the new one and the old one; unset ones are skipped.
 *
 * `COURIER_EVENT_TYPES` has ten types, `ping` included: what the test button on
 * the courier website sends. A `ping` is not about a job: do nothing with it and
 * answer 2xx. A type this version does not know still comes through.
 *
 * Throws a `WebhookSignatureError` when it did not come from Waysdrop, or is
 * more than 5 minutes old: answer with status 400 and do nothing with it.
 */
export function constructCourierEvent(
    rawBody: RawWebhookBody,
    signature: string | readonly string[] | null | undefined,
    secrets: WebhookSecretsV2,
    options?: VerifyWebhookV2Options,
): CourierEvent {
    if (typeof rawBody !== "string" && !(rawBody instanceof Uint8Array)) {
        throw new TypeError(
            "rawBody must be the raw bytes of the request, not parsed JSON. With Express, use express.raw({ type: \"application/json\" }) on this route.",
        );
    }
    // Two headers are joined into one malformed one, which is refused.
    const header =
        typeof signature === "string" ? signature : signature?.join(",");
    const event: unknown = constructWebhookEventV2(
        rawBody,
        header,
        secrets,
        options,
    );
    return event as CourierEvent;
}
