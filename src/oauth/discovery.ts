import { OAuthError } from "./errors.js";
import type { DiscoveryDocument } from "./types.js";
import { readAnswer } from "../request-rules.js";

export async function fetchOpenIdConfiguration(
    issuer: string,
    fetchFn: typeof fetch = fetch,
): Promise<DiscoveryDocument> {
    const base = issuer.replace(/\/$/, "");
    // Not followed: another address must not say where people sign in.
    const res = await fetchFn(
        `${base}/oauth/.well-known/openid-configuration`,
        { redirect: "manual" },
    );
    const answer = readAnswer(res, await res.text());
    if (!res.ok || "fault" in answer) {
        throw new OAuthError(res.status, {
            message: `Discovery failed (${res.status})`,
        });
    }
    return answer.json as DiscoveryDocument;
}
