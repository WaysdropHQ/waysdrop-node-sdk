import type {
    DisplayMoney,
    DeliveryStatus,
    PackageWeightUnit,
} from "./types.js";
import type { MoneyWire } from "./money.js";
import type {
    DeliveryEngine,
    V2DeliveryFields,
    LegacyDeliveryFields,
    WalletDebit,
} from "./multi-stop.js";

/**
 * The server's `RouteType`. `INTRA_CITY` was never sent and is removed;
 * `INTER_REGION` is deprecated on the server but can still appear.
 */
export type RouteType =
    | "INTER_CITY"
    | "INTER_STATE"
    | "INTER_REGION"
    | "INTER_COUNTRY"
    | "INTER_CONTINENT";

export type PaymentProcessor = "PAYSTACK" | "NOMBA" | "STRIPE";

/** The server's `DeliveryType`: `ORDER` is a store order. */
export type DeliveryType = "P2P" | "ORDER" | "ERRAND";

export type DistanceInfo = {
    distanceKm: number;
    etaSeconds: number;
};

export type GeoLocation = {
    id?: string;
    addressLine1?: string;
    lgaOrCity?: string;
    state?: string;
    country?: string;
    countryCode?: string;
    lat?: number;
    lon?: number;
    googlePlaceId?: string;
    floor?: string;
    contactName?: string;
    contactPhone?: string;
};

export type CountryLocation = {
    value: string;
    name: string;
    type: "INTER_COUNTRY";
    country: string;
    countryCode: string;
    countryCodeAlpha3?: string;
    continentCode?: string;
    continentName?: string;
};

export type StateLocation = {
    value: string;
    name: string;
    type: "INTER_STATE";
    state: string;
    country: string;
    countryCode: string;
    admin1Id?: string;
    admin1Name?: string;
};

export type CityLocation = {
    locationId?: string;
    value: string;
    country: string;
    countryCode: string;
    lat?: number;
    lon?: number;
    lgaOrCity?: string;
    state?: string;
    adminUnitName?: string;
};

export type FleetType = {
    id: string;
    name: string;
    icon?: string | null;
    description?: string | null;
};

export type PricingCosts = {
    base?: string | number;
    weight?: string | number;
    fleet?: string | number;
    insurance?: string | number;
    surcharge?: string | number;
    serviceFee?: string | number;
    deliverySubtotal?: string | number;
    total?: string | number;
    totalDisplay?: DisplayMoney;
};

export type PricingBreakdown = {
    baseCharge?: string | null;
    weightCharge?: string | null;
    insuranceCharge?: string | null;
    fleetCharge?: string | null;
    surchargeCharge?: string | null;
    serviceFeeCharge?: string | null;
};

export type DeliveryFeeShare = {
    amount?: string | number;
    amountDisplay?: DisplayMoney;
    paymentRequired?: boolean;
    checkoutUrl?: string;
};

export type DeliveryFeeBlock = {
    payer?: "CREATOR" | "RECIPIENT" | "SPLIT";
    gross?: { delivery?: string | number };
    creator?: DeliveryFeeShare;
    recipient?: DeliveryFeeShare;
    matchingEligible?: boolean;
};

export type PricingResponse = {
    distance: DistanceInfo;
    routeType: RouteType;
    costs: PricingCosts;
    breakdown?: PricingBreakdown;
    courierPricingRule?: Record<string, unknown> | null;
    paymentOptions?: {
        payNowDeliveryOnly?: string;
        payNowWithPackage?: string;
    };
    deliveryFee?: DeliveryFeeBlock;
    deliveryCost?: {
        totalValue?: string | number;
        totalValueDisplay?: DisplayMoney;
    };
    payOnDelivery?: {
        collectAmount?: string | number;
        collectAmountDisplay?: DisplayMoney;
    };
};

export type RouteDataResponse = {
    distance: DistanceInfo;
    routeType: RouteType;
    origin: GeoLocation;
    destination: GeoLocation;
};

export type PackageWeightDetail = {
    /** Stored kg, a decimal string. */
    kg: string;
    display: { value: string; unit: PackageWeightUnit };
};

export type DeliveryPackage = {
    id: string;
    name: string;
    packageType?: string | null;
    image?: string | null;
    description?: string | null;
    quantity: number;
    /** Stored kg. */
    weight: string | number;
    /** The weight as entered; kg (an estimate) when no unit was stored. */
    weightDetail?: PackageWeightDetail;
    value: string | number;
    valueDisplay?: DisplayMoney;
    type?: string;
    p2pDeliveryId?: string | null;
    userId?: string;
    createdAt?: string;
    updatedAt?: string;
    deletedAt?: string | null;
};

export type DeliverySummary = {
    id: string;
    trackingId: string;
    status: DeliveryStatus;
    type?: DeliveryType;
    routeType?: RouteType;
    deliveryFee?: string | number;
    deliveryFeeDisplay?: DisplayMoney;
    distanceKm?: number;
    etaSeconds?: number;
    courierMatching?: string;
    origin?: GeoLocation;
    destination?: GeoLocation;
    createdAt?: string;
    updatedAt?: string;
};

export type DeliveryStep = {
    id?: string;
    step: string;
    active: boolean;
    updatedAt?: string;
};

export type DeliveryProof = {
    id: string;
    type: string;
    /** Null until scanned, and always null for a courier pickup (`COLLECTION`). */
    code?: string | null;
    scannedAt?: string | null;
};

export type CourierFleet = {
    regNo?: string;
    make?: string;
    model?: string;
    colour?: string;
    typeId?: string;
};

export type CourierInfo = {
    name: string;
    phone: string;
    profilePhoto?: string;
    fleet?: CourierFleet | null;
    currentLocation?: GeoLocation | null;
    eta?: { from: string; to: string } | null;
};

export type P2pDeliverySummary = {
    id: string;
    status: string;
    type?: "PICKUP" | "DROP_OFF";
    totalWeight?: string | number;
    totalValue?: string | number;
    totalValueDisplay?: DisplayMoney;
    deliveryId?: string;
    userId?: string;
    profileId?: string;
};

export type DeliveryDetailBase = DeliverySummary & {
    deliverySteps?: DeliveryStep[];
    proofs?: DeliveryProof[];
    fleetType?: FleetType;
    p2pDelivery?: P2pDeliverySummary;
    /** Absent until a courier is assigned. */
    courier?: CourierInfo;
    p2pDeliveryId?: string;
};

/**
 * `GET /api/deliveries/:id`. Narrow on `engine`: a `V2` delivery (every
 * Partner API delivery since V2, multi-stop or not) carries its `stops` in
 * visiting order, `planVersion` and `outcome`; `origin` is its first pickup
 * and `destination` its last drop-off.
 */
export type DeliveryDetail = DeliveryDetailBase &
    (V2DeliveryFields | LegacyDeliveryFields);

export type HostedCheckoutFields = {
    processor: PaymentProcessor;
    reference: string;
    charge_currency: string;
    charge_amount: number;
    amount_usd?: number;
    authorization_url?: string;
    checkout_url?: string;
};

/** What was taken from one wallet. */
export type DeliveryRequestDebit = Pick<WalletDebit, "amount" | "covers">;

/**
 * Your part of the payment of a `createDeliveryRequest`. A retry with the same
 * `idempotencyKey` can leave out every field but `status`.
 */
export type DeliveryRequestPayment = {
    /** `PAID` also when you owe nothing (`RECIPIENT`). `PENDING`: the CHECKOUT is not paid yet. */
    status: "PAID" | "PENDING";
    /** How the delivery was paid. A retry leaves it out when you owed nothing. */
    method?: "WALLET" | "CHECKOUT";
    walletChannel?: "MERCHANT";
    /** As in the `payment.*` webhooks. */
    reference?: string;
    /** Your part of the delivery fee; 0 when the recipient pays it all. */
    due?: MoneyWire;
    debits?: DeliveryRequestDebit[];
    /** With `payPackageValue`: the package value taken with the fee. */
    packageValue?: { amount: MoneyWire; debits: DeliveryRequestDebit[] };
};

export type CreateDeliveryResponse = P2pDeliverySummary & {
    /** The next three are absent when `externalReference` matched an older delivery. */
    engine?: "V2";
    payment?: DeliveryRequestPayment;
    /** `total`: the whole delivery fee, whoever pays it. */
    quote?: { total: MoneyWire | null };
    delivery?: DeliverySummary;
    deliveryFee?: DeliveryFeeBlock;
    paymentMethodType?: "WALLET" | "CHECKOUT";
    payPackageValue?: boolean;
} & Partial<HostedCheckoutFields>;

export type CancelDeliveryResponse = {
    delivery: { id: string };
    refundAmount?: string | number;
    refundAmountDisplay?: DisplayMoney;
};

export type CollectionLinkChannel = "SMS" | "WHATSAPP" | "EMAIL";

export type ResendCollectionLinkResponse = {
    /** Where the new link went. Ignore a channel you do not know. */
    sentTo: (CollectionLinkChannel | (string & {}))[];
    /** ISO time the new link stops working. */
    expiresAt: string;
};

export type MerchantWallet = {
    id: string;
    currencyCode: string;
    balance: string;
    balanceDisplay?: DisplayMoney;
};

/**
 * An amount in the currency's smallest unit, as text: `{ minor: "500000",
 * currency: "NGN" }` is NGN 5,000.00. Use `BigInt(minor)`, never a float.
 */
export type MinorAmount = { minor: string; currency: string };

export type PaymentCheckoutResponse = HostedCheckoutFields & {
    /**
     * What your wallet gets when this is paid in full. It can be another
     * amount and currency than `charge_amount`, which the payer pays. Null
     * when it can't be said exactly.
     */
    credit?: MinorAmount | null;
};

/** A payment found by your own reference. */
export type PaymentLookup = Record<string, unknown> & {
    /** Waysdrop's reference. */
    reference: string;
    status: string;
    /** A decimal text, such as `"2500.00"`. */
    amount: string;
    /** The currency of `amount`; null means US dollars. */
    currency: string | null;
    externalReference: string | null;
    merchantReference: string | null;
    deliveryId: string | null;
    trackingId: string | null;
    createdAt: string;
    updatedAt: string;
};

export type StoreProfile = {
    id: string;
    name: string;
    tag: string;
};

export type AccountSummary = {
    userId: string;
    countryCode: string;
    displayCurrency: string;
    merchantWalletCurrencyCode: string;
    storeProfile: StoreProfile | null;
};

export type ExchangeRateResponse = {
    from: string;
    to: string;
    rate: number;
    isStale?: boolean;
};

export type ConvertCurrencyResponse = {
    from: string;
    to: string;
    amount: number;
    convertedAmount: number;
    rate: number;
};

export type PaginatedMeta = {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
};

/** One row of `GET /api/deliveries` (a summary; read stops with `getDelivery`). */
export type DeliveryListItem = {
    id: string;
    trackingId: string | null;
    status: DeliveryStatus;
    type: DeliveryType;
    createdAt: string;
    /** Catalog USD, a decimal string. */
    deliveryFee: string;
    deliveryFeeDisplay: DisplayMoney;
    p2pDelivery: {
        id: string;
        totalValue: string;
        totalValueDisplay: DisplayMoney;
    } | null;
    engine: DeliveryEngine;
    /** V2: the stop rows (pickups, drop-offs, return or handover stops). LEGACY: 2. */
    stopCount: number;
};

export type ListDeliveriesResponse = {
    data: DeliveryListItem[];
    meta: PaginatedMeta;
};
