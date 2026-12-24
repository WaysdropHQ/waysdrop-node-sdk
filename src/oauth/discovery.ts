import { OAuthError } from "./errors.js";
import type { DiscoveryDocument } from "./types.js";
import { readAnswer } from "../request-rules.js";

/** `timeout`: how long it may take, in milliseconds. */
export async function fetchOpenIdConfiguration(
    issuer: string,
    fetchFn: typeof fetch = fetch,
    timeout = 30_000,
): Promise<DiscoveryDocument> {
    const base = issuer.replace(/\/$/, "");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        const res = await fetchFn(
            `${base}/oauth/.well-known/openid-configuration`,
            {
                signal: controller.signal,
                // Not followed: another address must not say where people sign in.
                redirect: "manual",
            },
        );
        const answer = readAnswer(res, await res.text());
        if (!res.ok || "fault" in answer) {
            throw new OAuthError(res.status, {
                message: `Discovery failed (${res.status})`,
            });
        }
        return answer.json as DiscoveryDocument;
    } finally {
        clearTimeout(timer);
    }
}
