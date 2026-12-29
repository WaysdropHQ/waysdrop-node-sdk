import type { AddressPinSource } from "./multi-stop.js";

export type DisplayMoneyLocal = {
    currency: string;
    amount: number;
    symbol: string;
    /** true: the exchange rate is older than it should be. */
    isStale?: boolean;
    /** true: at the rate saved with the record, not today's. */
    fromSnapshot?: boolean;
};

export type DisplayMoney = {
    usd: number;
    local?: DisplayMoneyLocal;
};

export type RoutePoint = {
    address?: string;
    lat?: number;
    lon?: number;
    googlePlaceId?: string;
    /** Where `lat` and `lon` come from. `CONFIRMED_PIN` is never moved. */
    pinSource?: AddressPinSource;
    /** How exact a GPS pin is, in metres (0 to 5000). */
    gpsAccuracyM?: number;
    /** When the GPS pin was taken (ISO 8601). */
    gpsFixAt?: string;
    /** For the courier: "Opposite the blue gate". At most 120 characters. */
    landmark?: string | null;
    /** For the courier, at most 500 characters. */
    deliveryInstructions?: string | null;
};

export type UrgencyType = "PRIORITY" | "STANDARD" | "SCHEDULED";
export type CourierMatching =
    | "ANYONE"
    | "SPECIFIC"
    | "MERCHANT_SPECIAL_COURIERS";
export type P2pDeliveryType = "PICKUP" | "DROP_OFF";
export type DeliveryFeePayer = "CREATOR" | "RECIPIENT" | "SPLIT";
export type PodRemitTo = "MY_WALLET" | "COURIER_WALLET";
export type PaymentMethodType = "WALLET" | "CHECKOUT";
/** The server's `DeliveryStatus` (new values may be added: treat unknown ones as in progress). */
export type DeliveryStatus =
    | "REQUEST_CREATED"
    | "ASSIGNING"
    | "REASSIGNING"
    | "PACKAGE_ASSIGNED"
    | "AWAITING_COLLECTION"
    | "PACKAGE_COLLECTED"
    | "IN_TRANSIT"
    | "DELIVERED"
    | "CANCELLED"
    | "ORDER_ASSIGNED"
    | "ORDER_CONFIRMED"
    | "ORDER_COLLECTED"
    | "AWAITING_CONFIRMATION";

export type ApiGetRouteData = {
    origin: RoutePoint;
    destination: RoutePoint;
};

/** One kind of item in a price without saved packages. */
export type ApiPricingItem = {
    packageType: string;
    /** Kilograms of one. */
    weight: number;
    /** Default 1. */
    quantity?: number;
};

export type ApiCalculateRouteCost = ApiGetRouteData & {
    packagesId?: string[];
    totalWeight?: number;
    /** In US dollars. */
    totalValue?: number;
    /** What `totalWeight` is, such as `Electronics`. Not used with `packagesId` or `items`. */
    packageType?: string;
    /** What makes up `totalWeight`. Not used with `packagesId`. */
    items?: ApiPricingItem[];
    urgencyType?: UrgencyType;
    deliveryDate?: string;
    deliverySlot?: string;
    slot?: string;
    fleetTypeId?: string;
    courierSelection?: CourierMatching;
    courierId?: string;
    /** The couriers you choose with `SPECIFIC`. A price is for the first. */
    courierIds?: string[];
    courierProfileId?: string;
    deliveryFeePayer?: DeliveryFeePayer;
    currency?: string;
};

export type ApiCreateDeliveryRequest = ApiCalculateRouteCost & {
    originContactEmail?: string;
    originContactPhone?: string;
    originContactName?: string;
    destinationContactEmail: string;
    destinationContactPhone: string;
    destinationContactName: string;
    note?: string;
    link3rdPartyByContactInfo?: boolean;
    packagesId: string[];
    type: P2pDeliveryType;
    /**
     * Default `true`: the courier shows a code and the pickup contact confirms
     * it (they get a link; no app). `false`: no code, no link, no message.
     */
    requireCollectionProofCode?: boolean;
    /** Default `true`: the recipient gives the courier a code at drop-off. */
    requireDeliveryProofCode?: boolean;
    payPackageValue?: boolean;
    payOnDelivery?: boolean;
    podRemitTo?: PodRemitTo;
    podCourierProfileId?: string;
    paymentMethodType?: PaymentMethodType;
    notify3rdParty?: boolean;
    courierSelection: CourierMatching;
    courierId?: string;
    /** Leave it out. Only pages of Waysdrop itself are accepted (400 otherwise). */
    callbackUrl?: string;
    externalReference?: string;
};

/** Package weight units: 1 t = 1000 kg; 1 l counts as 0.98 kg. */
export type PackageWeightUnit = "kg" | "g" | "lb" | "t" | "l";

/** One unit's weight as the sender states it (> 0, at most 5 decimal places; a decimal string is preferred). */
export type PackageWeightInput = {
    value: string | number;
    unit: PackageWeightUnit;
};

type PackageFields = {
    packageType?: string;
    /** At most 128 characters. On edit, `null` clears the note; absent leaves it unchanged. */
    description?: string | null;
    value?: number;
    inputCurrency?: string;
    /** An address from `uploadImages`, sent within 24 hours. */
    image?: string;
};

/**
 * `POST /api/package` create: `weight` is required. Package `size` was
 * removed in API 3.0.0 (a body carrying it is 400 PACKAGE_SIZE_REMOVED).
 */
export type ApiCreatePackage = PackageFields & {
    packageId?: never;
    name: string;
    quantity: number;
    weight: PackageWeightInput;
};

/** `POST /api/package` edit: only `packageId` is required; absent fields are unchanged. */
export type ApiEditPackage = PackageFields & {
    packageId: string;
    name?: string;
    quantity?: number;
    weight?: PackageWeightInput;
};

/** Per-call options of `createDeliveryRequest`. */
export type CreateDeliveryRequestOptions = {
    /**
     * Makes a retry safe: 1 to 255 characters of `[A-Za-z0-9_.:-]`. Use one per
     * delivery and the same one on every retry of it, with the same body.
     * With another body it is a 409 `IDEMPOTENCY_KEY_REUSED`.
     */
    idempotencyKey?: string;
};

export type ApiCreateOrEditPackage = ApiCreatePackage | ApiEditPackage;

export type ApiCreatePaymentCheckout = {
    amount: number;
    customerEmail: string;
    merchantReference?: string;
    externalReference?: string;
    currencyCode?: string;
    inputCurrency?: string;
    /** Leave it out. Only pages of Waysdrop itself are accepted (400 otherwise). */
    callbackUrl?: string;
};

export type ListDeliveriesParams = {
    status?: DeliveryStatus;
    search?: string;
    page?: number;
    limit?: number;
    currency?: string;
    externalReference?: string;
};

export type ListLocationsParams = {
    search?: string;
    limit?: number;
};

export type WebhookEventName =
    | "p2p.delivery.created"
    | "p2p.delivery.cancelled"
    | "errand.delivery.created"
    | "errand.delivery.cancelled"
    | "delivery.request.accepted"
    | "delivery.request.declined"
    | "delivery.awaiting.collection"
    | "delivery.collected"
    | "delivery.in.transit"
    | "delivery.delivered"
    | "delivery.reassignment.created"
    | "delivery.reassignment.direct_assigned"
    | "delivery.reassignment.requested"
    | "delivery.reassignment.collected"
    | "payment.received"
    | "refund.processed"
    | "order.created"
    | "order.cancelled"
    | "order.confirmed"
    | "order.declined"
    | "order.requested";

export type WebhookEnvelope<
    T extends WebhookEventName = WebhookEventName,
    D = Record<string, unknown>,
> = {
    event: T;
    data: D;
};

export type WaysdropClientOptions = {
    apiKey: string;
    baseUrl?: string;
    timeout?: number;
    displayCurrency?: string;
    correlationId?: string;
    fetch?: typeof fetch;
};
