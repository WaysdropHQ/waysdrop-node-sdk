import type {
    UserInfo,
    TokenResponse,
    OAuthErrorBody,
    DiscoveryDocument,
    OAuthClientOptions,
    ExchangeCodeParams,
    BuildAuthorizeUrlParams,
} from "./types.js";
import { buildAuthorizeUrl } from "./authorize.js";
import { fetchOpenIdConfiguration } from "./discovery.js";
import { badSecret, isPlainSecret, readAnswer } from "../request-rules.js";
import { OAuthError, inferOAuthIssuer, validateClientId } from "./errors.js";

export class OAuthClient {
    private readonly clientId: string;
    // `#`: neither `console.log(client)` nor JSON shows the secret.
    readonly #clientSecret?: string;
    private readonly redirectUri: string;
    private readonly issuer: string;
    private readonly timeout: number;
    private readonly fetchFn: typeof fetch;
    private discoveryCache?: DiscoveryDocument;

    constructor(options: OAuthClientOptions) {
        validateClientId(options.clientId);
        // Empty or left out: a public app, which has no secret.
        if (options.clientSecret && !isPlainSecret(options.clientSecret)) {
            throw badSecret("clientSecret");
        }
        this.clientId = options.clientId;
        this.#clientSecret = options.clientSecret;
        this.redirectUri = options.redirectUri;
        this.issuer = (
            options.issuer ?? inferOAuthIssuer(options.clientId)
        ).replace(/\/$/, "");
        this.timeout = options.timeout ?? 30_000;
        this.fetchFn = options.fetch ?? fetch;
    }

    async getDiscovery(): Promise<DiscoveryDocument> {
        if (this.discoveryCache) return this.discoveryCache;
        this.discoveryCache = await fetchOpenIdConfiguration(
            this.issuer,
            this.fetchFn,
            this.timeout,
        );
        return this.discoveryCache;
    }

    buildAuthorizeUrl(params: BuildAuthorizeUrlParams = {}): string {
        const endpoint = `${this.issuer}/oauth/authorize`;
        return buildAuthorizeUrl(
            endpoint,
            this.clientId,
            this.redirectUri,
            params,
        );
    }

    async exchangeCode(params: ExchangeCodeParams): Promise<TokenResponse> {
        return this.tokenRequest({
            grant_type: "authorization_code",
            code: params.code,
            redirect_uri: this.redirectUri,
            client_id: this.clientId,
            ...(this.#clientSecret ? { client_secret: this.#clientSecret } : {}),
            ...(params.codeVerifier
                ? { code_verifier: params.codeVerifier }
                : {}),
        });
    }

    async refreshToken(refreshToken: string): Promise<TokenResponse> {
        return this.tokenRequest({
            grant_type: "refresh_token",
            refresh_token: refreshToken,
            client_id: this.clientId,
            ...(this.#clientSecret ? { client_secret: this.#clientSecret } : {}),
        });
    }

    async revokeToken(token: string): Promise<void> {
        await this.request("POST", "/oauth/revoke", {
            token,
            client_id: this.clientId,
            ...(this.#clientSecret ? { client_secret: this.#clientSecret } : {}),
        });
    }

    async getUserInfo(accessToken: string): Promise<UserInfo> {
        if (!isPlainSecret(accessToken)) throw badSecret("accessToken");
        return this.request<UserInfo>("GET", "/oauth/userinfo", undefined, {
            Authorization: `Bearer ${accessToken}`,
        });
    }

    private async tokenRequest(
        body: Record<string, string>,
    ): Promise<TokenResponse> {
        return this.request<TokenResponse>("POST", "/oauth/token", body);
    }

    private async request<T>(
        method: string,
        path: string,
        body?: Record<string, string>,
        extraHeaders: Record<string, string> = {},
    ): Promise<T> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeout);

        try {
            const res = await this.fetchFn(`${this.issuer}${path}`, {
                method,
                headers: {
                    Accept: "application/json",
                    ...(body ? { "Content-Type": "application/json" } : {}),
                    ...extraHeaders,
                },
                body: body ? JSON.stringify(body) : undefined,
                signal: controller.signal,
                // Followed, a redirect would carry the secret or token to another address.
                redirect: "manual",
            });

            const answer = readAnswer(res, await res.text());
            if ("fault" in answer) {
                throw new OAuthError(res.status, { message: answer.fault });
            }
            if (!res.ok) {
                throw new OAuthError(res.status, answer.json as OAuthErrorBody);
            }

            return answer.json as T;
        } finally {
            clearTimeout(timer);
        }
    }
}
