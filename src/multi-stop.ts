/**
 * Multi-stop deliveries: `POST /api/deliveries/quote` and `POST /api/deliveries`
 * (API 3.0.0). One delivery is up to 10 pickups and 20 drop-offs (21 stops),
 * carried by one courier. Types follow the server DTOs; where the server
 * refuses a combination, the types make it unrepresentable (an either/or
 * create, a scheduled time without a slot, a callback URL with a wallet
 * payment, a courier choice without its id).
 */
import type { MoneyInput, MoneyWire } from "./money.js";
import type { DeliveryDetail } from "./responses.js";
import type {
    DeliveryFeePayer,
    PodRemitTo,
    UrgencyType,
} from "./types.js";

/**
 * Accepts every documented value with editor completion, and any other
 * string the API adds later (new values are additive; never fail on one).
 */
export type OpenEnum<Known extends string> = Known | (string & {});

// ---------------------------------------------------------------- request

/** Your handle for a pickup or package: `^[A-Za-z0-9_-]{1,40}$`, unique in the request. */
export type ClientRef = string;

export type AddressPinSource = "CONFIRMED_PIN" | "GPS" | "PLACE" | "GEOCODE";

/**
 * A stop's address: `address` text, `lat`/`lon`, `googlePlaceId` (any
 * combination), or `id` of an address saved on your account. A GPS or
 * geocoded pin more than 5 km from its text is 422 `ADDRESS_PIN_MISMATCH`.
 */
export type StopAddressInput = {
    id?: string;
    address?: string;
    floor?: string;
    lat?: number;
    lon?: number;
    googlePlaceId?: string;
    pinSource?: AddressPinSource;
    gpsAccuracyM?: number;
    gpsFixAt?: string;
    landmark?: string | null;
    deliveryInstructions?: string | null;
    contactName?: string;
    /** International format, `+` and country code. */
    contactPhone?: string;
    contactEmail?: string;
    additionalNote?: string;
};

/** A person at a stop. `phone` is international format (`+2348000000000`). */
export type StopContact = {
    name?: string;
    phone?: string;
};

/**
 * A drop-off's recipient. Their phone (else `address.contactPhone`) gets the
 * delivery code: required on every drop while codes are on, and always with
 * `payOnDelivery` (422 `RECIPIENT_PHONE_REQUIRED` otherwise).
 */
export type RecipientContact = StopContact & {
    /** Default true: the recipient's Waysdrop account (same verified phone) can track it. */
    shareTracking?: boolean;
};

export type PickupPackageInput = {
    ref: ClientRef;
    /** A package from `createOrUpdatePackage` not yet in a delivery. */
    packageId: string;
};

export type PickupInput = {
    ref: ClientRef;
    address: StopAddressInput;
    /** Who hands the packages over (default: the address contact). */
    contact?: StopContact;
    /** 1 to 20 packages collected here. */
    packages: PickupPackageInput[];
    /** ISO 8601. */
    windowStart?: string;
    windowEnd?: string;
};

/** Pay on delivery for one drop-off: the goods' price, never the delivery fee. */
export type DropoffPayOnDeliveryInput = {
    /** In the quote's currency, in minor units (see `minorUnits`). */
    amount: MoneyInput;
    /** Default `MY_WALLET`. `COURIER_WALLET` needs exactly one chosen courier. */
    remitTo?: PodRemitTo;
};

/** `HH:mm - HH:mm` on `date`, read in the request's `timeZone`. */
export type DeliverySlotInput = {
    /** `YYYY-MM-DD`. */
    date: string;
    /** For example `"09:00 - 12:00"`. */
    window: string;
};

/**
 * When the courier starts: `SCHEDULED` always with a `slot`, the others never
 * with one (400 `STOPS_INVALID_INPUT` otherwise).
 */
export type DeliveryTiming =
    | { urgency?: Exclude<UrgencyType, "SCHEDULED">; slot?: never }
    | { urgency: "SCHEDULED"; slot: DeliverySlotInput };

/**
 * Who should carry the delivery. SAVED and SPECIFIC open to everyone after
 * 2 h when nobody named takes it; COMPANY stays with that company.
 */
export type CourierChoice =
    | { mode: "ANYONE" }
    /** Your saved couriers: all of them, or these 1 to 10 of them. */
    | { mode: "SAVED"; courierProfileIds?: string[] }
    | { mode: "COMPANY"; companyProfileId: string }
    /** One courier in good standing, saved or not, never yourself. */
    | { mode: "SPECIFIC"; courierProfileId: string };

/**
 * One drop-off. Its own `fleetTypeId`, timing or `courier` must equal the
 * other drop-offs' (one delivery, one courier), else 400 `STOPS_INVALID_INPUT`
 * with `reason` `VEHICLES_DIFFER`, `TIMING` or `COURIERS_DIFFER`.
 */
export type DropoffInput = {
    address: StopAddressInput;
    recipient?: RecipientContact;
    /** 1 to 20 package refs (from any pickup) delivered here. */
    packageRefs: ClientRef[];
    payOnDelivery?: DropoffPayOnDeliveryInput;
    windowStart?: string;
    windowEnd?: string;
    fleetTypeId?: string;
    courier?: CourierChoice;
} & DeliveryTiming;

/** The stops and their options: the quote body, or a create without `quoteId`. */
export type DeliveryStopsRequest = {
    /** 1 to 10. */
    pickups: PickupInput[];
    /** 1 to 20; pickups + drop-offs at most 21. */
    dropoffs: DropoffInput[];
    /** Default false: the stops are re-ordered for the shortest route. */
    keepOrder?: boolean;
    fleetTypeId?: string;
    /** IANA zone the `slot` is in. Default: the first pickup's. */
    timeZone?: string;
    /** Default `CREATOR`. `RECIPIENT` / `SPLIT` need exactly one drop-off with a phone. */
    feePayer?: DeliveryFeePayer;
    courier?: CourierChoice;
} & DeliveryTiming;

/** The fields a quote freezes: never sent beside a `quoteId`. */
type QuotedFields = keyof DeliveryStopsRequest | "urgency" | "slot";

/** Book a quote from `quoteMultiStopDelivery` made with the same API key. */
export type CreateFromQuote = { quoteId: string } & {
    [K in QuotedFields]?: never;
};

/** Book the stops directly; they are priced in the same call. */
export type CreateFromStops = DeliveryStopsRequest & { quoteId?: never };

/**
 * How you pay. `WALLET` debits your merchant wallet (the key needs the
 * `wallet:spend` scope); `CHECKOUT` returns a link to
 * Waysdrop's payment page.
 */
export type MultiStopPaymentInput =
    | {
          payment: {
              method: "WALLET";
              /** Pay from this merchant wallet currency. Default: pooled, the delivery's currency first. */
              walletCurrency?: string;
          };
          callbackUrl?: never;
      }
    | {
          payment: { method: "CHECKOUT"; walletCurrency?: never };
          /** Leave it out. Only pages of Waysdrop itself are accepted (400 otherwise). */
          callbackUrl?: string;
      };

export type MultiStopCreateOptions = {
    /** Max 128, unique per account: a repeat returns the delivery you already made. */
    externalReference?: string;
    /** Max 128. */
    note?: string;
    /** Default true. */
    requireCollectionProofCode?: boolean;
    /**
     * Default true: each drop-off completes with its recipient's code, so each
     * needs a phone. `false` turns codes off, except when any drop-off has
     * `payOnDelivery` (then it is ignored and every drop keeps its code).
     */
    requireDeliveryProofCode?: boolean;
    /** Default true. */
    notifyRecipients?: boolean;
};

/** `POST /api/deliveries` body: a quote or the stops, plus payment and options. */
export type CreateMultiStopDelivery = (CreateFromQuote | CreateFromStops) &
    MultiStopPaymentInput &
    MultiStopCreateOptions;

/** Per-call options of `createMultiStopDelivery`. */
export type CreateMultiStopDeliveryOptions = {
    /**
     * Required. 1 to 255 characters of `[A-Za-z0-9_.:-]`. Use a new UUID per
     * booking and the same one on every retry of it, with the same body: a
     * retry never charges twice. With another body it is a 409
     * `IDEMPOTENCY_KEY_REUSED`.
     */
    idempotencyKey: string;
    /** Display currency of `delivery` (query `currency`). */
    currency?: string;
};

// ---------------------------------------------------------------- quote

export type QuoteStopAddress = {
    readonly addressLine1: string;
    readonly floor?: string;
    readonly lat: number;
    readonly lng: number;
    readonly landmark?: string;
};

type QuoteStopBase = {
    /** `p0`, `p1`… (pickups) or `d0`, `d1`… (drop-offs) by index in your request. */
    readonly ref: string;
    /** 0-based visiting order. */
    readonly position: number;
    readonly status: "PENDING";
    readonly address: QuoteStopAddress;
    readonly windowStart?: string;
    readonly windowEnd?: string;
    /** Seconds allowed at the stop. */
    readonly serviceS: number;
    /** Pickups: packages collected there. Drop-offs: packages left there. */
    readonly packageIds: readonly string[];
};

export type QuotePickupStop = QuoteStopBase & {
    readonly kind: "PICKUP";
    /** Your pickup `ref`. */
    readonly inputRef?: string;
};

export type QuoteDropoffStop = QuoteStopBase & {
    readonly kind: "DROPOFF";
    /** Refs (`pN`) of the pickups its packages come from. */
    readonly pickupRefs: readonly string[];
    /** This drop-off's share of `total`. */
    readonly feeShare: MoneyWire;
};

export type QuoteReturnStop = QuoteStopBase & {
    readonly kind: "RETURN";
    readonly pickupRefs: readonly string[];
};

export type QuoteStop = QuotePickupStop | QuoteDropoffStop | QuoteReturnStop;

export type QuoteLeg = {
    readonly seq: number;
    readonly fromRef: string;
    readonly toRef: string;
    readonly distanceM: number;
    readonly durationS: number;
    readonly source: string;
};

export type QuotePlan = {
    readonly version: number;
    readonly algorithm: string;
    readonly stops: readonly QuoteStop[];
    readonly legs: readonly QuoteLeg[];
    readonly totalDistanceM: number;
    readonly etaS: number;
    /** True when the road estimate fell back to a straight line. */
    readonly degraded: boolean;
    /** Metres saved against your order (only when re-ordered and it helped). */
    readonly optimizedSavingsM?: number;
};

export type PriceLineCode = OpenEnum<
    | "DISTANCE"
    | "EXTRA_STOPS"
    | "WEIGHT"
    | "SURCHARGE"
    | "PROMO"
    | "PACKAGE_HANDLING"
    | "PRIORITY"
>;

export type PriceLine = {
    readonly code: PriceLineCode;
    readonly label: string;
    readonly amount: MoneyWire;
};

export type RouteTypeV2 = OpenEnum<
    "INTER_CITY" | "INTER_STATE" | "INTER_REGION" | "INTER_COUNTRY" | "INTER_CONTINENT"
>;

export type CourierMatchingView = OpenEnum<
    "ANYONE" | "SPECIFIC" | "MERCHANT_SPECIAL_COURIERS"
>;

/** `POST /api/deliveries/quote` answer. Every amount is in `currency`. */
export type MultiStopQuote = {
    /** Send to `createMultiStopDelivery`; bound to this API key. */
    readonly quoteId: string;
    /** 15 minutes after the quote. */
    readonly expiresAt: string;
    /** The first pickup's currency. */
    readonly currency: string;
    readonly routeType: RouteTypeV2;
    readonly fleetTypeId: string | null;
    /** `null` is STANDARD. */
    readonly urgency: UrgencyType | null;
    readonly slot: {
        readonly date: string;
        readonly window: string;
        readonly timeZone?: string;
    } | null;
    readonly plan: QuotePlan;
    readonly priceLines: readonly PriceLine[];
    readonly total: MoneyWire;
    /** One entry per drop-off (`ref` `dN`); the amounts sum to `total`. */
    readonly perStopShare: readonly { readonly ref: string; readonly amount: MoneyWire }[];
    readonly courier: {
        readonly matching: CourierMatchingView;
        readonly courierProfileIds: readonly string[];
    };
    /** `creatorDue + recipientDue = total`. */
    readonly feePayer: {
        readonly payer: DeliveryFeePayer;
        readonly creatorDue: MoneyWire;
        readonly recipientDue: MoneyWire;
    };
};

// ---------------------------------------------------------------- delivery reads

export type DeliveryEngine = "V2" | "LEGACY";

export type DeliveryStopKind = OpenEnum<"PICKUP" | "DROPOFF" | "RETURN" | "HANDOVER">;

export type DeliveryStopStatus = OpenEnum<
    "PENDING" | "EN_ROUTE" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED" | "CANCELLED"
>;

export type DeliveryStopFailReason = OpenEnum<
    | "RECIPIENT_UNREACHABLE"
    | "ADDRESS_NOT_FOUND"
    | "RECIPIENT_REFUSED"
    | "ACCESS_DENIED"
    | "UNSAFE"
    | "OTHER"
>;

/**
 * A stop's address. In v2 webhooks every key is present (with `city`); on
 * `getDelivery` it has passed the partner address allowlist, which has no
 * `city`, so every key is optional here.
 */
export type DeliveryStopAddress = {
    readonly id?: string;
    readonly label?: string | null;
    readonly addressLine1?: string;
    readonly addressLine2?: string | null;
    readonly floor?: string | null;
    readonly city?: string | null;
    readonly state?: string | null;
    readonly region?: string | null;
    readonly country?: string | null;
    readonly countryCode?: string | null;
    readonly zipCode?: string | null;
    readonly lat?: number | null;
    readonly lon?: number | null;
    readonly contactName?: string | null;
    readonly contactPhone?: string | null;
    readonly contactEmail?: string | null;
    readonly note?: string | null;
};

/** One stop: `GET /api/deliveries/:id` `stops[]`, and `data.object` of `delivery.stop.*` webhooks. */
export type DeliveryStop = {
    readonly object: "delivery_stop";
    readonly id: string;
    readonly deliveryId: string;
    readonly trackingId: string | null;
    /** Stop number (pickups, then drop-offs, request order). Visiting order is the array order. */
    readonly sequence: number;
    readonly kind: DeliveryStopKind;
    readonly status: DeliveryStopStatus;
    readonly address: DeliveryStopAddress | null;
    readonly arrivedAt: string | null;
    readonly completedAt: string | null;
    /** Set when `status` is FAILED. */
    readonly failedReason: DeliveryStopFailReason | null;
};

/** How the drop-offs ended once the delivery is DELIVERED. */
export type DropOutcome = "ALL" | "SOME" | "NONE";

/** The multi-stop part of a V2 delivery read. */
export type V2DeliveryFields = {
    readonly engine: "V2";
    /** Every stop in visiting order (stops no longer in the plan last). */
    readonly stops: readonly DeliveryStop[];
    readonly planVersion: number | null;
    /** `null` until `status` is DELIVERED. */
    readonly outcome: DropOutcome | null;
};

export type LegacyDeliveryFields = {
    readonly engine: "LEGACY";
    readonly stops?: never;
    readonly planVersion?: never;
    readonly outcome?: never;
};

// ---------------------------------------------------------------- create result

export type WalletDebit = {
    /** What left that wallet, in its own currency. */
    readonly amount: MoneyWire;
    /** The part of the charge it paid, in the delivery's currency. */
    readonly covers: MoneyWire;
    readonly fx: {
        readonly rateUsdToLocal: string | null;
        /** @deprecated Waysdrop's own name for where the rate came from. */
        readonly source: string | null;
        readonly capturedAt: string | null;
    };
};

/** The provider's hosted checkout session (its own snake_case keys). */
export type HostedCheckoutSession = {
    readonly reference?: string;
    readonly checkout_url?: string;
    readonly authorization_url?: string;
    readonly access_code?: string;
    readonly processor?: OpenEnum<"PAYSTACK" | "NOMBA" | "STRIPE">;
    readonly charge_currency?: string;
    /** Major units, a JSON number: display only, never for arithmetic. */
    readonly charge_amount?: number;
    readonly amount_usd?: number;
};

type PaymentCommon = {
    readonly reference?: string;
    readonly payer?: DeliveryFeePayer;
    /** What you pay (0 when the recipient pays it all). */
    readonly due?: MoneyWire;
    /** The upfront package value taken with the fee (when the delivery has one). */
    readonly packageValue?: {
        readonly amount: MoneyWire;
        readonly debits: readonly WalletDebit[];
    };
};

/**
 * Your part of the payment. Fields other than `status` are absent when the
 * create was answered from an earlier one (a replay after 24 hours).
 */
export type MultiStopPayment =
    | (PaymentCommon & {
          /** Paid from your wallet, or nothing owed by you (`RECIPIENT`). */
          readonly status: "PAID";
          /** Each merchant wallet debited, in its own currency. */
          readonly debits?: readonly WalletDebit[];
          readonly walletChannel?: "MERCHANT" | "PRIMARY";
      })
    | (PaymentCommon & {
          /** CHECKOUT not paid yet. */
          readonly status: "PENDING";
          readonly checkoutUrl?: string | null;
          readonly hostedCheckout?: HostedCheckoutSession;
      });

/** RECIPIENT / SPLIT: the recipient's part, paid through their own link. */
export type RecipientPayment = {
    readonly status: "PENDING" | "PAID" | "EXPIRED" | "FAILED";
    readonly amount: MoneyWire;
    /** `null` when the link could not be opened yet: retry the create (same key). */
    readonly checkoutUrl: string | null;
};

/**
 * `POST /api/deliveries` answer. A new (or replayed) delivery carries your
 * `payment`; a repeated `externalReference` answers with the delivery you
 * already made and `payment` / `recipient` null.
 */
export type MultiStopDeliveryResult =
    | {
          readonly engine: "V2";
          readonly delivery: DeliveryDetail;
          readonly payment: MultiStopPayment;
          readonly recipient: RecipientPayment | null;
      }
    | {
          readonly engine: DeliveryEngine;
          readonly delivery: DeliveryDetail;
          readonly payment: null;
          readonly recipient: null;
      };
