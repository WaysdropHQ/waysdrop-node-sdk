import type {
    FleetType,
    CityLocation,
    StateLocation,
    AccountSummary,
    MerchantWallet,
    DeliveryDetail,
    CountryLocation,
    DeliveryPackage,
    PricingResponse,
    RouteDataResponse,
    ExchangeRateResponse,
    CreateDeliveryResponse,
    CancelDeliveryResponse,
    ResendCollectionLinkResponse,
    ListDeliveriesResponse,
    ConvertCurrencyResponse,
    PaymentCheckoutResponse,
    PaymentLookup,
} from "./responses.js";
import type {
    ApiGetRouteData,
    ListLocationsParams,
    ListDeliveriesParams,
    ApiCalculateRouteCost,
    WaysdropClientOptions,
    ApiCreateOrEditPackage,
    ApiCreatePaymentCheckout,
    ApiCreateDeliveryRequest,
    CreateDeliveryRequestOptions,
} from "./types.js";
import type {
    MultiStopQuote,
    DeliveryStopsRequest,
    CreateMultiStopDelivery,
    MultiStopDeliveryResult,
    CreateMultiStopDeliveryOptions,
} from "./multi-stop.js";
import crypto from "node:crypto";
import type { ImageFile } from "./files.js";
import { StorefrontApi } from "./storefront.js";
import { imagesForm, type UploadImagesResponse } from "./uploads.js";
import { WebhooksApi } from "./webhook-endpoints.js";
import {
    BAD_IDEMPOTENCY_KEY,
    checkPath,
    isIdempotencyKey,
    readAnswer,
    retryAfterSeconds,
} from "./request-rules.js";
import {
    inferBaseUrl,
    WaysdropError,
    validateApiKey,
    toWaysdropError,
    type WaysdropErrorBody,
} from "./errors.js";

type QueryParams = Record<string, string | number | undefined>;

export class WaysdropClient {
    // `#`: neither `console.log(client)` nor JSON shows the key.
    readonly #apiKey: string;
    private readonly baseUrl: string;
    private readonly timeout: number;
    private readonly displayCurrency?: string;
    private readonly correlationId?: string;
    private readonly fetchFn: typeof fetch;

    /**
     * The Storefront API (`/api/stores`): sell your own stores on your own
     * site. Secret key only. These routes never take the client's
     * `displayCurrency`: pass `currency` where a call offers it.
     */
    readonly storefront: StorefrontApi;

    /**
     * Webhook setup (`/v2/webhooks`): choose where Waysdrop sends events, see
     * what was sent, and send it again. Secret key only.
     */
    readonly webhooks: WebhooksApi;

    constructor(options: WaysdropClientOptions) {
        validateApiKey(options.apiKey);
        this.#apiKey = options.apiKey;
        this.baseUrl = (
            options.baseUrl ?? inferBaseUrl(options.apiKey)
        ).replace(/\/$/, "");
        this.timeout = options.timeout ?? 30_000;
        this.displayCurrency = options.displayCurrency;
        this.correlationId = options.correlationId;
        this.fetchFn = options.fetch ?? fetch;
        this.storefront = new StorefrontApi((method, path, body, headers) =>
            this.request(method, path, body, headers),
        );
        this.webhooks = new WebhooksApi((method, path, body) =>
            this.request(method, path, body),
        );
    }

    listCountries(
        params: ListLocationsParams = {},
    ): Promise<CountryLocation[]> {
        return this.get("/api/countries", params);
    }

    listStates(params: ListLocationsParams = {}): Promise<StateLocation[]> {
        return this.get("/api/states", params);
    }

    listCities(params: ListLocationsParams = {}): Promise<CityLocation[]> {
        return this.get("/api/cities", params);
    }

    getRoute(body: ApiGetRouteData): Promise<RouteDataResponse> {
        return this.post("/api/route", body);
    }

    listFleetTypes(): Promise<FleetType[]> {
        return this.get("/api/fleet-types");
    }

    getPricing(
        body: ApiCalculateRouteCost,
        currency?: string,
    ): Promise<PricingResponse> {
        return this.post(
            "/api/pricing",
            this.withCurrency(body, currency),
            currency,
        );
    }

    /**
     * `POST /api/request`: create a delivery. Pass `idempotencyKey` to make a
     * retry safe: use a new one for each delivery, and the same one on every
     * retry of it. The same key with the same body returns the first delivery
     * and charges nothing again. The same key with another body is a 409
     * `IDEMPOTENCY_KEY_REUSED`: nothing is created or charged. Without a key
     * every call creates a delivery. A malformed key rejects with `TypeError`
     * before any request.
     */
    createDeliveryRequest(
        body: ApiCreateDeliveryRequest,
        currency?: string,
        options: CreateDeliveryRequestOptions = {},
    ): Promise<CreateDeliveryResponse> {
        const key = options.idempotencyKey;
        if (key !== undefined && !isIdempotencyKey(key)) {
            return Promise.reject(new TypeError(BAD_IDEMPOTENCY_KEY));
        }
        const qs = this.buildQuery({}, currency);
        return this.request<CreateDeliveryResponse>(
            "POST",
            `/api/request${qs}`,
            this.withCurrency(body, currency),
            key === undefined ? {} : { "Idempotency-Key": key },
        );
    }

    cancelDeliveryRequest(deliveryId: string): Promise<CancelDeliveryResponse> {
        return this.post(`/api/request/${encodeURIComponent(deliveryId)}/cancel`, {});
    }

    /**
     * Send the pickup contact a new link to confirm the courier's code (the
     * old link stops working). 1 a minute and 5 a day per pickup; throws a
     * `WaysdropError` with `details.code` `COLLECTION_LINK_LIMIT`,
     * `COLLECTION_NOT_READY` or `COLLECTION_LINK_NOT_NEEDED` when it cannot.
     */
    resendCollectionLink(
        deliveryId: string,
    ): Promise<ResendCollectionLinkResponse> {
        return this.post(
            `/api/deliveries/${encodeURIComponent(deliveryId)}/collection-link`,
            {},
        );
    }

    createOrUpdatePackage(
        body: ApiCreateOrEditPackage,
        currency?: string,
    ): Promise<DeliveryPackage> {
        return this.post(
            "/api/package",
            this.withCurrency(body, currency),
            currency,
        );
    }

    async deletePackage(packageId: string): Promise<void> {
        await this.request("DELETE", `/api/package/${encodeURIComponent(packageId)}`);
    }

    listPackages(currency?: string): Promise<DeliveryPackage[]> {
        return this.get("/api/packages", {}, currency);
    }

    getWallet(currency?: string): Promise<MerchantWallet> {
        return this.get("/api/wallet", {}, currency);
    }

    createPaymentCheckout(
        body: ApiCreatePaymentCheckout,
        currency?: string,
    ): Promise<PaymentCheckoutResponse> {
        return this.post(
            "/api/payments/checkout",
            this.withCurrency(body, currency),
            currency,
        );
    }

    getAccount(): Promise<AccountSummary> {
        return this.get("/api/account");
    }

    getExchangeRate(from: string, to: string): Promise<ExchangeRateResponse> {
        return this.get("/api/exchange-rate", { from, to });
    }

    convertCurrency(
        amount: number,
        from: string,
        to: string,
    ): Promise<ConvertCurrencyResponse> {
        return this.get("/api/convert", { amount, from, to });
    }

    listDeliveries(
        params: ListDeliveriesParams = {},
    ): Promise<ListDeliveriesResponse> {
        const { currency, ...rest } = params;
        return this.get("/api/deliveries", rest, currency);
    }

    getDelivery(
        deliveryId: string,
        currency?: string,
    ): Promise<DeliveryDetail> {
        return this.get(
            `/api/deliveries/${encodeURIComponent(deliveryId)}`,
            {},
            currency,
        );
    }

    /**
     * `POST /api/deliveries/quote`: plan and price up to 10 pickups and 20
     * drop-offs as one delivery. Free; nothing is created but the quote,
     * which only this API key can book, for 15 minutes.
     */
    quoteMultiStopDelivery(body: DeliveryStopsRequest): Promise<MultiStopQuote> {
        // The route takes no display currency: never add the client default.
        return this.request<MultiStopQuote>(
            "POST",
            "/api/deliveries/quote",
            body,
        );
    }

    /**
     * `POST /api/deliveries`: book a quote (`quoteId`) or the stops, paid from
     * your merchant wallet (`WALLET`, needs the `wallet:spend` scope) or by
     * hosted checkout (`CHECKOUT`). `idempotencyKey` is required: retry with
     * the same key and body and you get the first answer, never a second
     * charge. The same key with another body is a 409
     * `IDEMPOTENCY_KEY_REUSED`: use a new key for a new booking. A malformed key rejects with `TypeError` before any request.
     */
    createMultiStopDelivery(
        body: CreateMultiStopDelivery,
        options: CreateMultiStopDeliveryOptions,
    ): Promise<MultiStopDeliveryResult> {
        const key = options.idempotencyKey;
        if (!isIdempotencyKey(key)) {
            // Rejected, not thrown: callers chaining `.catch` see it too.
            return Promise.reject(new TypeError(BAD_IDEMPOTENCY_KEY));
        }
        const qs = this.buildQuery({}, options.currency);
        return this.request<MultiStopDeliveryResult>(
            "POST",
            `/api/deliveries${qs}`,
            body,
            { "Idempotency-Key": key },
        );
    }

    getPaymentByExternalReference(
        externalReference: string,
    ): Promise<PaymentLookup> {
        return this.get(
            `/api/payments/by-external-reference/${encodeURIComponent(externalReference)}`,
        );
    }

    /**
     * `POST /file/bulk-upload`: upload 1 to 7 photos of packages. Send an
     * address you get back as the `image` of `createOrUpdatePackage`, within 24
     * hours. The photos are kept private: an address opens for 15 to 30
     * minutes only.
     *
     * JPG, PNG, WebP, GIF or AVIF, at most 9 MB each. Anything else, or
     * another number of files, rejects with `TypeError` before any request.
     * Many large photos can take longer than the client's `timeout`.
     */
    async uploadImages(
        files: readonly ImageFile[],
    ): Promise<UploadImagesResponse> {
        const form = await imagesForm(files);
        return this.request<UploadImagesResponse>(
            "POST",
            "/file/bulk-upload?use=delivery",
            form,
        );
    }

    private withCurrency<T extends Record<string, unknown>>(
        body: T,
        currency?: string,
    ): T {
        const c = currency ?? this.displayCurrency;
        if (!c || body.currency) return body;
        return { ...body, currency: c };
    }

    private get<T = unknown>(
        path: string,
        query: QueryParams = {},
        currency?: string,
    ): Promise<T> {
        const qs = this.buildQuery(query, currency);
        return this.request<T>("GET", `${path}${qs}`);
    }

    private post<T = unknown>(
        path: string,
        body: unknown,
        currency?: string,
    ): Promise<T> {
        const qs = this.buildQuery({}, currency);
        return this.request<T>("POST", `${path}${qs}`, body);
    }

    private buildQuery(query: QueryParams, currency?: string): string {
        const params = new URLSearchParams();
        const c = currency ?? this.displayCurrency;
        if (c) params.set("currency", c);
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined) params.set(key, String(value));
        }
        const s = params.toString();
        return s ? `?${s}` : "";
    }

    private async request<T>(
        method: string,
        path: string,
        body?: unknown,
        extraHeaders: Readonly<Record<string, string>> = {},
    ): Promise<T> {
        checkPath(path);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeout);

        const headers: Record<string, string> = {
            ...extraHeaders,
            "api-key": this.#apiKey,
            Accept: "application/json",
        };
        if (this.correlationId) {
            headers["X-Correlation-Id"] = this.correlationId;
        }
        // `fetch` names a form's type itself: only it knows the boundary.
        const isForm = body instanceof FormData;
        if (body !== undefined && !isForm) {
            headers["Content-Type"] = "application/json";
        }

        try {
            const response = await this.fetchFn(`${this.baseUrl}${path}`, {
                method,
                headers,
                body: isForm || body === undefined ? body : JSON.stringify(body),
                signal: controller.signal,
                // Followed, a redirect would carry the key to another address.
                redirect: "manual",
            });

            if (response.status === 204) {
                return undefined as T;
            }

            const answer = readAnswer(response, await response.text());
            const wait = retryAfterSeconds(response.headers.get("Retry-After"));
            const callId = response.headers.get("X-Correlation-Id") ?? undefined;
            if ("fault" in answer) {
                throw new WaysdropError({
                    statusCode: response.status,
                    message: answer.fault,
                    correlationId: callId,
                    retryAfterSeconds: wait,
                });
            }
            const parsed = answer.json;

            if (!response.ok) {
                const body = parsed as Partial<WaysdropErrorBody>;
                throw toWaysdropError({
                    statusCode: body.statusCode ?? response.status,
                    message: body.message ?? response.statusText,
                    details: body.details,
                    errors: body.errors,
                    quota: body.quota,
                    path: body.path,
                    correlationId: body.correlationId ?? callId,
                    retryAfterSeconds: wait,
                });
            }

            if (
                parsed &&
                typeof parsed === "object" &&
                "success" in parsed &&
                "data" in parsed
            ) {
                return parsed.data as T;
            }

            return parsed as T;
        } finally {
            clearTimeout(timer);
        }
    }
}

export function verifySignature(
    rawBody: Buffer | Uint8Array | string,
    signatureHeader: string | null | undefined,
    apiKey: string,
): boolean {
    if (!signatureHeader) return false;
    const body = typeof rawBody === "string" ? rawBody : Buffer.from(rawBody);
    const expected = crypto
        .createHmac("sha256", apiKey)
        .update(body)
        .digest("hex");
    try {
        return crypto.timingSafeEqual(
            Buffer.from(expected, "utf8"),
            Buffer.from(signatureHeader, "utf8"),
        );
    } catch {
        return false;
    }
}

export function parseWebhook<T = Record<string, unknown>>(
    rawBody: Buffer | Uint8Array | string,
): { event: string; data: T } {
    const text =
        typeof rawBody === "string"
            ? rawBody
            : Buffer.from(rawBody).toString("utf8");
    const payload = JSON.parse(text) as { event?: string; data?: T };
    if (!payload.event || payload.data === undefined) {
        throw new Error("Invalid webhook payload: expected { event, data }");
    }
    return { event: payload.event, data: payload.data };
}
