/**
 * Storefront API (`/api/stores`, API 3.1.0): sell your own Waysdrop store on
 * your own website. Secret key only, from your server. Every route reaches
 * only your account's own stores; another account's store is a 404.
 *
 * Money is `MoneyWire` (integer minor units as a string). Lists are keyset
 * pages: pass `page.nextCursor` back as `cursor`. Shopper routes take the
 * `shopperToken` from `shoppers.verify` per call. It works only with the API
 * key and the store it was made for, and ends 30 minutes after its last use,
 * at the latest 2 hours after sign-in.
 */
import type { MoneyWire } from "./money.js";
import type { DeliveryStatus } from "./types.js";
import {
    badSecret,
    BAD_IDEMPOTENCY_KEY,
    isIdempotencyKey,
    isPlainSecret,
} from "./request-rules.js";

// ------------------------------------------------------------------ shared

/** One keyset page. `nextCursor` is null on the last page. */
export type StorefrontPage<T> = {
    items: T[];
    page: { limit: number; nextCursor: string | null };
};

/** `limit` 1-50 (default 20); `cursor` = the previous `page.nextCursor`. */
export type StorefrontPageParams = { limit?: number; cursor?: string };

export type StorefrontImage = {
    url: string;
    width: number | null;
    height: number | null;
    /** Smaller ready sizes, once they exist (can be empty). */
    sizes: Array<{ width: number; webp: string; avif: string }>;
};

export type StorefrontWeekday =
    | "SUNDAY"
    | "MONDAY"
    | "TUESDAY"
    | "WEDNESDAY"
    | "THURSDAY"
    | "FRIDAY"
    | "SATURDAY";

export type StorefrontHours = {
    /** null: the store set no hours, so it counts as open. */
    openNow: boolean | null;
    /** False while suspended, switched off or "Unavailable", and during a planned holiday. */
    takingOrders: boolean;
    opensAt: string | null;
    /**
     * During a holiday the store planned: when it opens again; else null.
     */
    closedUntil: string | null;
    timezone: string;
    /** Local times; `closes` before `opens` runs past midnight. */
    openingHours: Array<{ day: StorefrontWeekday; opens: string; closes: string }>;
};

export type StorefrontReturnPayer = "STORE" | "CUSTOMER" | "SPLIT";

// --------------------------------------------------------------- catalogue

export type StorefrontStore = StorefrontHours & {
    id: string;
    name: string | null;
    tag: string | null;
    /** The short banner line from the store's page settings. */
    tagline: string | null;
    logo: StorefrontImage | null;
    description: string | null;
    /** The store's own currency: the default for every price here. */
    currency: string;
    support: { email: string | null; phone: string | null };
    /** null: the store has stated no policy. */
    returnPolicy: {
        accepted: boolean;
        windowDays: number | null;
        note: string | null;
        paidBy: StorefrontReturnPayer | null;
        /** SPLIT only: the store's share in basis points (5000 = 50%). */
        storeShareBps: number | null;
    } | null;
    updatedAt: string;
};

export type StorefrontBranch = StorefrontHours & {
    /** Use as `branchId` for stock and pickup. */
    id: string;
    name: string | null;
    /** The store itself, selling from its main address. */
    main: boolean;
    address: {
        line1: string;
        line2: string | null;
        city: string | null;
        state: string | null;
        postalCode: string | null;
        country: string;
        countryCode: string | null;
    } | null;
    /** `lng` is the same as `lon`, under its first name. */
    location: { lat: number; lon: number; lng: number } | null;
    /** A buyer can collect an order here. */
    pickup: boolean;
    updatedAt: string;
};

/** `UNLIMITED`: not counted (`available` null). */
export type StorefrontStockState =
    | "IN_STOCK"
    | "LOW_STOCK"
    | "SOLD_OUT"
    | "UNLIMITED";

export type StorefrontVariant = {
    /** null: a product without variants, bought by its product id. */
    id: string | null;
    sku: string | null;
    /** `{ "Size": "M", "Colour": "Black" }` */
    options: Record<string, string>;
    image: StorefrontImage | null;
    /** What a buyer pays now. */
    price: MoneyWire;
    /** The usual price while an automatic offer lowers `price`. */
    compareAt: MoneyWire | null;
    offerEndsAt: string | null;
    currency: string;
    available: number | null;
    stockState: StorefrontStockState;
};

export type StorefrontAttribute = { key: string; value: string };

export type StorefrontProduct = {
    id: string;
    /** Readable name and short id; keeps working after a rename. */
    slug: string;
    name: string;
    sku: string | null;
    description: string | null;
    images: StorefrontImage[];
    /** Widest first, at most 3. */
    category: string[];
    attributes: StorefrontAttribute[];
    options: Array<{ name: string; values: string[] }>;
    /** At least one entry for a product that is for sale. */
    variants: StorefrontVariant[];
    /** The buyer must pick an add-on this API does not list. */
    needsChoices: boolean;
    /** A signed-in shopper can offer a lower price now (`priceOffers.make`). */
    takesPriceOffers: boolean;
    weightGrams: number;
    updatedAt: string;
};

export type ListStorefrontProductsParams = StorefrontPageParams & {
    /** Words in the name or SKU. */
    q?: string;
    /** A category name at any level. */
    category?: string;
    /** Attribute filters, all must match (at most 5): `[{ key: "range", value: "Active" }]`. */
    tags?: StorefrontAttribute[];
    /** Up to 50 product ids. */
    ids?: string[];
    /** Only products edited at or after this time. */
    updatedSince?: Date | string;
    /** ISO 4217; default the store's own. 422 `CURRENCY_UNAVAILABLE` without a rate. */
    currency?: string;
};

export type StorefrontOfferKind =
    | "DISCOUNT"
    | "BXGY"
    | "QTY_TIERS"
    | "SPEND_TIERS"
    | "GIFT"
    | "FREE_DELIVERY";

export type StorefrontOffer = {
    id: string;
    /** Ready to show: "15% off", "Buy 2, get 1 free". */
    title: string;
    subtitle: string;
    note: string | null;
    name: string | null;
    description: string | null;
    kind: StorefrontOfferKind;
    appliesTo: "ITEMS" | "DELIVERY_FEE" | "SERVICE_FEE";
    /** Decimal text: "12.5" = 12.5%. */
    percentOff: string | null;
    amountOff: MoneyWire | null;
    /** The most it takes off one order. */
    maxDiscount: MoneyWire | null;
    buyGet: { buy: number; get: number } | null;
    tiers: Array<{
        minQuantity: number | null;
        minSpend: MoneyWire | null;
        percentOff: string | null;
        amountOff: MoneyWire | null;
    }>;
    gift: { productId: string; name: string; unitsLeft: number | null } | null;
    minSpend: MoneyWire | null;
    maxSpend: MoneyWire | null;
    /** Empty: every product of the store. */
    products: Array<{ id: string; name: string }>;
    /**
     * Only these two are listed (offers for one shopper, new customers or the
     * app only are left out). PAST_BUYERS: only buyers with a delivered order
     * from this store.
     */
    audience: "EVERYONE" | "PAST_BUYERS";
    endsAt: string | null;
};

export type ListStorefrontOffersParams = StorefrontPageParams & {
    currency?: string;
};

// ------------------------------------------------------------------- stock

export type StorefrontBranchStock = {
    /** The store's product id; null when only the branch sells it. */
    productId: string | null;
    /** The store's variant id; also null for a product without variants. */
    variantId: string | null;
    /**
     * This branch's own id. To sell from this branch, quote and order with
     * `branchVariantId`, or with this one when that is null. The store's own
     * ids sell from the main store.
     */
    branchProductId: string;
    /** null for a product without variants. */
    branchVariantId: string | null;
    sku: string | null;
    available: number | null;
    stockState: StorefrontStockState;
};

type StockRowCount = {
    /** Units that can still be sold (0-1000000). Held units are not part of it. */
    available: number;
    /**
     * The `available` you last read, as listed (min(product, variant) for a
     * variant capped by its product). Given, the row is set only if the listed
     * `available` is still that, read under the lock; otherwise it comes back
     * `CONFLICT` / `STOCK_CHANGED`.
     */
    expected?: number;
};

/** Exactly one of `sku`, `variantId` and `productId` names the item. */
export type StorefrontStockRow = StockRowCount &
    (
        | { sku: string; variantId?: never; productId?: never }
        | { variantId: string; sku?: never; productId?: never }
        | { productId: string; sku?: never; variantId?: never }
    );

/** Row codes of a stock push (not HTTP errors). The list can grow. */
export type StorefrontStockRowErrorCode =
    | "STOCK_CHANGED"
    | "NOT_FOUND"
    | "AMBIGUOUS_SKU"
    | "VARIANT_REQUIRED"
    | "DUPLICATE_ROW"
    | "ONE_IDENTIFIER"
    | "TRY_AGAIN"
    | "REFUSED"
    | (string & {});

export type StorefrontStockResult = {
    /** The row's place in your request, from 0. */
    index: number;
    status: "UPDATED" | "UNCHANGED" | "CONFLICT" | "FAILED";
    /** The count now; on CONFLICT, the current listed `available`, read under the lock. */
    available: number | null;
    error: { code: StorefrontStockRowErrorCode; message: string } | null;
};

export type StorefrontStockPushResult = {
    updated: number;
    unchanged: number;
    conflicts: number;
    failed: number;
    items: StorefrontStockResult[];
};

// ------------------------------------------------------------ product sync

/** In the store's own currency, whole minor units above 0, as text. */
export type StorefrontSyncPrice = { amountMinor: string; currency: string };

export type StorefrontSyncVariant = {
    sku?: string;
    options: Record<string, string>;
    price?: StorefrontSyncPrice;
    /** One of the product's `images`. */
    image?: string;
};

/** Found by `sku`. A field left out keeps its value. */
export type StorefrontSyncProduct = {
    sku: string;
    name?: string;
    description?: string;
    price?: StorefrontSyncPrice;
    images?: string[];
    category?: string[];
    weightGrams?: number;
    attributes?: StorefrontAttribute[];
    options?: Array<{ name: string; values: string[] }>;
    variants?: StorefrontSyncVariant[];
    status?: "PUBLISHED" | "UNPUBLISHED";
};

export type StorefrontProductSyncRequest = {
    /** The branch whose own copies these are; left out, the main store. */
    branchId?: string;
    /** 1-100 products. */
    products: StorefrontSyncProduct[];
};

/** Row codes of a product sync (not HTTP errors). The list can grow. */
export type StorefrontSyncRowErrorCode =
    | "FIELDS_REQUIRED"
    | "PRICE_REQUIRED"
    | "PRICE_TOO_PRECISE"
    | "CURRENCY_MISMATCH"
    | "ATTRIBUTES_INVALID"
    | "OPTIONS_AND_VARIANTS"
    | "OPTION_TYPES_CHANGED"
    | "VARIANT_OPTIONS"
    | "VARIANT_SKU_REPEATED"
    | "VARIANT_IMAGE"
    | "IMAGE_HOST_NOT_ALLOWED"
    | "IMAGE_REFUSED"
    | "SKU_OF_DELETED_PRODUCT"
    | "DUPLICATE_ROW"
    | "TRY_AGAIN"
    | "REFUSED"
    | (string & {});

export type StorefrontSyncResult = {
    index: number;
    sku: string;
    status: "CREATED" | "UPDATED" | "UNCHANGED" | "FAILED";
    productId: string | null;
    /** Pictures still being copied; send the product again later for a variant's picture. */
    imagesPending: boolean;
    error: { code: StorefrontSyncRowErrorCode; message: string } | null;
};

export type StorefrontProductSyncResult = {
    created: number;
    updated: number;
    unchanged: number;
    failed: number;
    items: StorefrontSyncResult[];
};

// -------------------------------------------------------------------- bags

export type StorefrontAddressInput = {
    label?: string;
    /** Address text; or send `lat`/`lon`, or `googlePlaceId`. */
    address?: string;
    floor?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
    additionalNote?: string;
    lat?: number;
    lon?: number;
    googlePlaceId?: string;
    pinSource?: "CONFIRMED_PIN" | "GPS" | "PLACE" | "GEOCODE";
    gpsAccuracyM?: number;
    gpsFixAt?: string;
};

type BagItemBase = {
    /** 1-999. */
    quantity: number;
    /** Add-ons (not size or colour). */
    options?: Array<{ optionId: string; itemIds: string[] }>;
    /**
     * Buy at the price agreed on this offer (`canOrder`). Needs the shopper's
     * token and the offer's own variant, options and quantity. Never falls
     * back to the full price.
     */
    priceOfferId?: string;
};

/** A `variantId`, or a `productId` for a product without variants. */
export type StorefrontBagItem = BagItemBase &
    (
        | { variantId: string; productId?: string }
        | { productId: string; variantId?: never }
    );

export type StorefrontSpeed = "PRIORITY" | "STANDARD" | "SCHEDULED";

/** A pickup has no address, speed, date or slot; a delivery has no branch. */
export type StorefrontDelivery =
    | {
          method: "DELIVERY";
          address?: StorefrontAddressInput;
          speed?: Exclude<StorefrontSpeed, "SCHEDULED">;
          date?: never;
          slot?: never;
          notes?: string;
      }
    | {
          method: "DELIVERY";
          address?: StorefrontAddressInput;
          speed?: "SCHEDULED";
          /** `YYYY-MM-DD`. */
          date: string;
          /** e.g. "10:00 - 12:00", in the store's time zone. */
          slot: string;
          notes?: string;
      }
    | {
          method: "PICKUP";
          /**
           * Every item must be sold by it (`PICKUP_BRANCH_MISMATCH`): use
           * the branch's own ids from `stock.list`.
           */
          branchId?: string;
          notes?: string;
      };

export type StorefrontQuoteRequest = {
    /** 1-20 items. */
    items: StorefrontBagItem[];
    /** At most 5. Only codes your store pays for apply. */
    codes?: string[];
    delivery?: StorefrontDelivery;
};

export type StorefrontLineIssueCode =
    | "INSUFFICIENT_STOCK"
    | "PRODUCT_UNAVAILABLE"
    | "STORE_UNAVAILABLE"
    | "DELIVERY_BLOCKED"
    | "PICKUP_UNAVAILABLE"
    | "INVALID_OPTIONS"
    | "PRICE_OFFER_UNAVAILABLE"
    | (string & {});

/** The store's price, a promotion (deal, offer or gift), or an agreed price offer. */
export type StorefrontPriceSource = "LIST" | "OFFER" | "PRICE_OFFER";

/** Why a price offer cannot be used on a line. */
export type StorefrontPriceOfferMissReason =
    | "EXPIRED"
    | "QUANTITY_CHANGED"
    | "PRODUCT_CHANGED"
    | "CURRENCY"
    | "IN_USE"
    | (string & {});

export type StorefrontBagLine = {
    /** The item's place in your request; null for a gift an offer added. */
    item: number | null;
    productId: string;
    variantId: string | null;
    name: string;
    quantity: number;
    unitPrice: MoneyWire;
    gross: MoneyWire;
    discount: MoneyWire;
    net: MoneyWire;
    priceSource: StorefrontPriceSource;
    /** Set only when `priceSource` is PRICE_OFFER. */
    priceOfferId: string | null;
    giftOfferId: string | null;
    issue: {
        code: StorefrontLineIssueCode;
        message: string;
        available: number | null;
        /** On PRICE_OFFER_UNAVAILABLE: what is wrong with the price offer. null otherwise. */
        reason: StorefrontPriceOfferMissReason | null;
    } | null;
};

export type StorefrontPickupPlace = {
    addressLine1: string;
    area: string | null;
    landmark: string | null;
    countryCode: string | null;
    lat: number | null;
    lon: number | null;
};

export type StorefrontPodBlock =
    | "STORE_OFF"
    | "PICKUP"
    | "OVER_LIMIT"
    | "UNDER_MINIMUM"
    | "BUYER_BLOCKED"
    | "NOTHING_TO_COLLECT"
    | "PHONE_REQUIRED"
    | "UNAVAILABLE"
    | (string & {});

export type StorefrontShipment = {
    /** The store, or the branch that sells these items. Each becomes its own order. */
    branchId: string;
    name: string;
    method: "DELIVERY" | "PICKUP";
    status: "PRICED" | "NEEDS_ADDRESS" | "BLOCKED";
    fee: MoneyWire;
    feeBeforeDiscount: MoneyWire;
    serviceFee: MoneyWire;
    total: MoneyWire;
    distanceKm: number | null;
    etaSeconds: number | null;
    /** While closed, the order is placed and goes to the seller at `opensAt`. */
    opening: {
        isOpenNow: boolean | null;
        opensAt: string | null;
        opensLabel: string | null;
        /** During a planned holiday, when the seller is back. It takes no orders until then. */
        closedUntil: string | null;
        /** The same in the seller's time, ready to show. */
        closedUntilLabel: string | null;
    };
    pickup: { available: boolean; location: StorefrontPickupPlace | null };
    payOnDelivery: {
        available: boolean;
        reason: StorefrontPodBlock | null;
        collect: MoneyWire | null;
    };
    issues: Array<{ code: StorefrontLineIssueCode; message: string }>;
    lines: StorefrontBagLine[];
};

/** Why a code did not apply. `STORE_FUNDED_ONLY`: a Waysdrop code, app only. */
export type StorefrontCodeRefusal =
    | "UNKNOWN_CODE"
    | "NOT_FOR_THESE_STORES"
    | "NOT_FOR_THESE_ITEMS"
    | "NOT_ELIGIBLE"
    | "MISCONFIGURED"
    | "ONE_PLATFORM_CODE"
    | "ONE_STORE_CODE_PER_STORE"
    | "USED_UP"
    | "OWN_STORE"
    | "STORE_FUNDED_ONLY"
    | "NOT_APPLIED"
    | (string & {});

export type StorefrontBagQuote = {
    currency: string;
    /** Every shipment PRICED and nothing wrong: the bag can be ordered as quoted. */
    orderable: boolean;
    shipments: StorefrontShipment[];
    offers: Array<{
        id: string | null;
        name: string | null;
        code: string | null;
        /** How it works, as in the list of offers. */
        kind: StorefrontOfferKind;
        /** The same as `kind`, under its first name. */
        mechanic: StorefrontOfferKind;
        saving: MoneyWire;
    }>;
    refusedCodes: Array<{
        code: string;
        reasonCode: StorefrontCodeRefusal;
        reason: string;
    }>;
    progress: Array<{
        offerId: string;
        /** How it works, as in the list of offers. */
        kind: StorefrontOfferKind;
        /** The same as `kind`, under its first name. */
        mechanic: StorefrontOfferKind;
        text: string;
        moreUnits: number | null;
        moreAmount: MoneyWire | null;
        progressBps: number;
    }>;
    /** Each speed priced for this bag; empty without a delivery address. */
    deliveryChoices: Array<{
        speed: StorefrontSpeed;
        available: boolean;
        needs: Array<"date" | "slot">;
        fee: MoneyWire | null;
        total: MoneyWire | null;
    }>;
    totals: {
        items: MoneyWire;
        discount: MoneyWire;
        delivery: MoneyWire;
        serviceFee: MoneyWire;
        total: MoneyWire;
        dueNow: MoneyWire;
        dueOnDelivery: MoneyWire;
    };
    /** Send back (with `currency`) on `orders.create`. */
    expectedTotalMinor: string;
};

// ---------------------------------------------------------------- shoppers

/** Exactly one of `phone` (with its country code) and `email`. */
export type StorefrontContact =
    | { phone: string; email?: never }
    | { email: string; phone?: never };

export type StorefrontLoginCodeRequest = StorefrontContact & {
    /** The shopper's own IP, not your server's. */
    shopperIp?: string;
};

export type StorefrontLoginCodeSent = {
    loginId: string;
    channel: "sms" | "email";
    expiresInSeconds: number;
};

export type StorefrontVerifyRequest = StorefrontContact & {
    loginId: string;
    /** 6 digits. On staging it is always `000000`. */
    code: string;
};

/** How long a shopper stays signed in. */
export type StorefrontSessionLife = {
    /**
     * When the token ends if it is not used again: 30 minutes after its last
     * use. Every call with the token moves it, never past `sessionEndsAt`.
     */
    expiresAt: string;
    /** When it ends however much it is used: 2 hours after sign-in. */
    sessionEndsAt: string;
};

export type StorefrontShopperSession = StorefrontSessionLife & {
    /** Pass as `shopperToken`. This key and store only. It never changes. Keep it on your server. */
    shopperToken: string;
    /** false: an email sign-in, which can read orders but not order or book a return. */
    canOrder: boolean;
};

export type StorefrontOrderStatus =
    | "PENDING_PAYMENT"
    | "PENDING"
    | "CONFIRMED"
    | "PROCESSING"
    | "COMPLETED"
    | "DECLINED"
    | "CANCELLED";

export type StorefrontPaymentState =
    | "PENDING"
    | "PAID"
    | "PAY_ON_DELIVERY"
    | "NOT_PAID"
    | "REFUNDING"
    | "REFUNDED";

export type StorefrontOrderSummary = {
    orderId: string;
    orderNumber: string;
    branchId: string;
    branchName: string | null;
    status: StorefrontOrderStatus;
    method: "DELIVERY" | "PICKUP";
    placedAt: string;
    total: MoneyWire;
    payment: StorefrontPaymentState;
    /** Orders paid together share it, and the webhooks carry it. null on an old order. */
    checkoutId: string | null;
    /** The `ref` your return page gets. Orders paid together share it. null on an old order. */
    paymentReference: string | null;
};

/** One order of `orders.list`. */
export type StorefrontOrderListItem = StorefrontOrderSummary & {
    /** The last change to the order, its delivery or its refund: what `updatedSince` asks. */
    updatedAt: string;
};

export type ListStorefrontOrdersParams = StorefrontPageParams & {
    /** Only orders changed at or after this time. Keep it the same on every page. */
    updatedSince?: Date | string;
};

/** With when the shopper token ends, as this call left it. */
export type StorefrontShopper = StorefrontSessionLife & {
    name: string | null;
    /** Masked. */
    phone: string | null;
    /** Masked. */
    email: string | null;
    canOrder: boolean;
    orders: StorefrontPage<StorefrontOrderSummary>;
};

// ------------------------------------------------------------------ orders

export type StorefrontCreateOrderRequest = {
    items: StorefrontBagItem[];
    codes?: string[];
    delivery: StorefrontDelivery;
    /** The quote's `expectedTotalMinor`. */
    expectedTotalMinor: string;
    /** The quote's `currency`. */
    currency: string;
    /** Only when every shipment of the quote offers it. */
    payOnDelivery?: boolean;
    /** https, on an allowed origin of your public key. Gets `?ref=`. */
    returnUrl: string;
    cancelUrl: string;
};

export type StorefrontOrderPlaced = {
    /** One per seller, paid together. */
    orders: Array<{
        orderId: string;
        orderNumber: string;
        branchId: string;
        status: StorefrontOrderStatus;
        total: MoneyWire;
    }>;
    /** The payment these orders share. Orders and webhooks carry it too. */
    checkoutId: string;
    /** The `ref` your return page gets. Save it to match the shopper who comes back. */
    paymentReference: string | null;
    total: MoneyWire;
    dueNow: MoneyWire;
    dueOnDelivery: MoneyWire;
    /** Send the shopper here; null when nothing is due now. */
    paymentUrl: string | null;
    /** false: this provider has no cancel link. null without a payment page. */
    cancelUrlUsed: boolean | null;
    /** Unpaid by then, the order is cancelled. */
    payBefore: string | null;
};

export type StorefrontOrder = StorefrontOrderSummary & {
    preparation: "PREPARING" | "READY_FOR_PICKUP" | null;
    /** The courier side; null before a courier is involved. */
    deliveryStatus: DeliveryStatus | null;
    items: Array<{
        orderItemId: string;
        productId: string | null;
        variantId: string | null;
        name: string;
        quantity: number;
        gift: boolean;
        priceSource: StorefrontPriceSource;
        priceOfferId: string | null;
        /** After discounts; null on an order from before exact amounts. */
        total: MoneyWire | null;
    }>;
    totals: { total: MoneyWire; dueOnDelivery: MoneyWire };
    /** Only while `payment` is PENDING. */
    paymentUrl: string | null;
    payBefore: string | null;
    trackingUrl: string | null;
    /** CODE_NEEDED: the shopper gives their Waysdrop code at the handover (never in this API). */
    proofOfDelivery: {
        step: "NOT_YET" | "CODE_NEEDED" | "DONE" | "NOT_NEEDED";
        completedAt: string | null;
    };
    pickup: {
        location: StorefrontPickupPlace | null;
        readyAt: string | null;
        collectBy: string | null;
        expired: boolean;
    } | null;
};

// ------------------------------------------------------------ price offers

/** Open: the first three. Treat an unknown value as ended. */
export type StorefrontPriceOfferStatus =
    | "AWAITING_STORE"
    | "AWAITING_CUSTOMER"
    | "ACCEPTED"
    | "USED"
    | "LAPSED"
    | "DECLINED"
    | "WITHDRAWN"
    | "EXPIRED"
    | "CANCELLED"
    | (string & {});

export type StorefrontPriceOfferAction =
    | "ACCEPT"
    | "COUNTER"
    | "DECLINE"
    | "WITHDRAW"
    | (string & {});

/** How long each side has to answer, and how long an agreed price is held. */
export type StorefrontPriceOfferWindows = {
    storeReplyHours: number;
    customerReplyHours: number;
    holdHours: number;
};

/** A `variantId`, or a `productId` for a product without variants. */
export type StorefrontPriceOfferItem = { quantity: number } & (
    | { variantId: string; productId?: string }
    | { productId: string; variantId?: never }
);

export type StorefrontPriceOfferBounds = {
    productId: string;
    variantId: string | null;
    quantity: number;
    listUnitPrice: MoneyWire;
    /** Waysdrop's rule for every store, never the store's own lowest price. */
    minUnitPrice: MoneyWire;
    maxUnitPrice: MoneyWire;
    step: MoneyWire;
    /** Offers left today on this product; `from`: when the next opens, with none left. */
    triesLeft: { left: number; max: number; from: string | null };
    windows: StorefrontPriceOfferWindows;
};

export type StorefrontMakePriceOfferRequest = StorefrontPriceOfferItem & {
    options?: Array<{ optionId: string; itemIds: string[] }>;
    /** The price for ONE, in minor units of the listed price's currency. */
    unitPriceMinor: string;
};

/** A `note` (at most 200 characters) needs a `reason`. */
export type StorefrontDeclinePriceOfferRequest =
    | { reason: "PRICE_TOO_HIGH" | "OTHER"; note?: string }
    | { reason?: undefined; note?: never };

export type StorefrontPriceOffer = {
    id: string;
    status: StorefrontPriceOfferStatus;
    /** The store or branch that sells the item. */
    branchId: string;
    productId: string;
    variantId: string | null;
    name: string;
    image: string | null;
    variantNames: string[];
    /** The add-ons the offer was made with; send them back to buy. */
    options: Array<{ optionId: string; itemIds: string[] }>;
    /** The price is only for exactly this many. */
    quantity: number;
    listUnitPrice: MoneyWire;
    shopperLastPrice: MoneyWire | null;
    storeLastPrice: MoneyWire | null;
    agreedUnitPrice: MoneyWire | null;
    /** Whoever's turn it is answers before this. */
    replyBy: string | null;
    /** The agreed price can be bought until this. */
    holdUntil: string | null;
    windows: StorefrontPriceOfferWindows;
    /** Show an unknown value as OTHER. */
    declineReason: string | null;
    /** The prices the shopper may counter with; null when they cannot. */
    counterRange: { min: MoneyWire; max: MoneyWire } | null;
    /** What the shopper can do now. */
    actions: StorefrontPriceOfferAction[];
    /** Send `priceOfferId` with the item to buy at the agreed price. */
    canOrder: boolean;
    /** The unpaid order holding the price; cancelled, the price is free again. */
    orderId: string | null;
    tryAgain: {
        allowed: boolean;
        from: string | null;
        reason: string | null;
        left: number;
    } | null;
    /** Oldest first: each price, then how it ended. */
    history: Array<{
        by: "SHOPPER" | "STORE" | "SYSTEM";
        action: string;
        unitPrice: MoneyWire | null;
        at: string;
    }>;
    createdAt: string;
};

// ----------------------------------------------------------------- returns

export type StorefrontReturnReason =
    | "WRONG_ITEM"
    | "DAMAGED"
    | "NOT_AS_DESCRIBED"
    | "CHANGED_MIND"
    | "OTHER";

export type StorefrontReturnIneligibleReason =
    | "NO_RETURN_POLICY"
    | "RETURNS_NOT_ACCEPTED"
    | "NOT_DELIVERED"
    | "WINDOW_CLOSED"
    | "RETURN_EXISTS"
    | "NOT_SUPPORTED"
    | "NEEDS_SUPPORT";

export type StorefrontReturnFee = {
    total: MoneyWire;
    storePays: MoneyWire;
    shopperPays: MoneyWire;
};

/**
 * `DUE`: on its way. `DECLINED`: no refund. `NEEDS_SUPPORT`: Waysdrop support
 * is finishing it by hand, so it is not a "no".
 */
export type StorefrontRefundStatus =
    | "AWAITING_STORE"
    | "DISPUTED"
    | "DUE"
    | "REFUNDED"
    | "DECLINED"
    | "NEEDS_SUPPORT"
    | (string & {});

export type StorefrontReturn = {
    orderId: string;
    eligible: boolean;
    reason: StorefrontReturnIneligibleReason | null;
    returnBy: string | null;
    items: Array<{
        orderItemId: string;
        productId: string | null;
        name: string;
        /** At most this many units go back. */
        quantity: number;
    }>;
    reasons: StorefrontReturnReason[];
    activeReturn: {
        status:
            | "REQUEST_CREATED"
            | "ASSIGNING"
            | "PACKAGE_ASSIGNED"
            | "PACKAGE_COLLECTED"
            | "IN_TRANSIT"
            | "DELIVERED"
            | "PARTIALLY_DELIVERED"
            | "RETURNED"
            | "CANCELLED";
        fee: StorefrontReturnFee;
        returnReason: {
            reason: StorefrontReturnReason;
            note: string | null;
            storeFault: boolean;
        } | null;
        /** Goes to the shopper's Waysdrop wallet; null until the items arrive. */
        refund: {
            status: StorefrontRefundStatus;
            receivedAt: string;
            storeDecideBy: string;
            storeConfirmedAt: string | null;
            amounts: {
                items: MoneyWire;
                cover: MoneyWire;
                deducted: MoneyWire;
                buyer: MoneyWire;
                store: MoneyWire;
            } | null;
            settledAt: string | null;
        } | null;
    } | null;
};

export type StorefrontReturnQuoteRequest = {
    items: Array<{ orderItemId: string; quantity: number }>;
    reason: StorefrontReturnReason;
    note?: string;
};

export type StorefrontReturnQuote = {
    quoteId: string;
    expiresAt: string;
    fee: StorefrontReturnFee;
    /** false: the shopper pays a share and books it in the Waysdrop app. */
    bookable: boolean;
};

export type StorefrontReturnBookRequest = {
    quoteId: string;
    /** The reason quoted with. */
    reason: StorefrontReturnReason;
};

// --------------------------------------------------------------- call options

export type ShopperOptions = { shopperToken: string };
export type OptionalShopperOptions = { shopperToken?: string };
export type IdempotentOptions = { idempotencyKey: string };

// -------------------------------------------------------------------- API

/** The client's transport: method, path with query, body, extra headers. */
export type StorefrontTransport = <T>(
    method: "GET" | "POST" | "PUT",
    path: string,
    body?: unknown,
    headers?: Readonly<Record<string, string>>,
) => Promise<T>;

const SHOPPER_TOKEN_HEADER = "X-Shopper-Token";

const seg = (value: string): string => encodeURIComponent(value);
const storePath = (storeId: string, rest = ""): string =>
    `/api/stores/${seg(storeId)}${rest}`;

type QueryValue = string | number | undefined;

/** `?a=1&b=2`; arrays repeat the key. Empty string when nothing is set. */
function query(entries: ReadonlyArray<readonly [string, QueryValue | readonly string[]]>): string {
    const params = new URLSearchParams();
    for (const [key, value] of entries) {
        if (value === undefined) continue;
        if (typeof value === "string" || typeof value === "number") {
            params.append(key, String(value));
        } else {
            for (const v of value) params.append(key, v);
        }
    }
    const s = params.toString();
    return s ? `?${s}` : "";
}

/** ISO 8601 text. Throws `RangeError` on an invalid `Date`. */
const isoTime = (time: Date | string | undefined): string | undefined =>
    time instanceof Date ? time.toISOString() : time;

const pageQuery = (p: StorefrontPageParams = {}) =>
    [
        ["limit", p.limit],
        ["cursor", p.cursor],
    ] as const;

/** Rejects (never throws) so `.catch` chains see it, before any request. */
function badOption(message: string): Promise<never> {
    return Promise.reject(new TypeError(message));
}

function idempotencyHeader(
    options: IdempotentOptions | undefined,
): Record<string, string> | TypeError {
    const key = options?.idempotencyKey;
    return isIdempotencyKey(key)
        ? { "Idempotency-Key": key }
        : new TypeError(BAD_IDEMPOTENCY_KEY);
}

function shopperHeader(
    token: string | undefined,
    required: boolean,
): Record<string, string> | TypeError {
    if (token === undefined && !required) return {};
    if (typeof token !== "string" || token.length === 0) {
        return new TypeError("shopperToken is required: sign the shopper in first");
    }
    return isPlainSecret(token)
        ? { [SHOPPER_TOKEN_HEADER]: token }
        : badSecret("shopperToken");
}

/** Merges header builders; the first TypeError wins. */
function headers(
    ...parts: Array<Record<string, string> | TypeError>
): Record<string, string> | TypeError {
    const out: Record<string, string> = {};
    for (const part of parts) {
        if (part instanceof TypeError) return part;
        Object.assign(out, part);
    }
    return out;
}

export class StorefrontCatalogue {
    constructor(private readonly send: StorefrontTransport) {}

    /** `GET /api/stores`: your account's main stores. */
    listStores(page?: StorefrontPageParams): Promise<StorefrontPage<StorefrontStore>> {
        return this.send("GET", `/api/stores${query(pageQuery(page))}`);
    }

    /** `GET /api/stores/{storeId}`: profile, return policy and hours. */
    getStore(storeId: string): Promise<StorefrontStore> {
        return this.send("GET", storePath(storeId));
    }

    /** The store itself (`main`) and its branches. */
    listBranches(
        storeId: string,
        page?: StorefrontPageParams,
    ): Promise<StorefrontPage<StorefrontBranch>> {
        return this.send("GET", storePath(storeId, `/branches${query(pageQuery(page))}`));
    }

    /** Published products, newest first. */
    listProducts(
        storeId: string,
        params: ListStorefrontProductsParams = {},
    ): Promise<StorefrontPage<StorefrontProduct>> {
        const qs = query([
            ...pageQuery(params),
            ["q", params.q],
            ["category", params.category],
            ["tag", params.tags?.map((t) => `${t.key}=${t.value}`)],
            ["ids", params.ids?.length ? params.ids.join(",") : undefined],
            ["updatedSince", isoTime(params.updatedSince)],
            ["currency", params.currency],
        ]);
        return this.send("GET", storePath(storeId, `/products${qs}`));
    }

    /** One published product, by id or slug. */
    getProduct(
        storeId: string,
        idOrSlug: string,
        options: { currency?: string } = {},
    ): Promise<StorefrontProduct> {
        const qs = query([["currency", options.currency]]);
        return this.send("GET", storePath(storeId, `/products/${seg(idOrSlug)}${qs}`));
    }

    /**
     * Live offers checkout applies by itself and your store pays for (never
     * codes, never Waysdrop-funded offers). Audiences EVERYONE and PAST_BUYERS
     * only, so a page can be short.
     */
    listOffers(
        storeId: string,
        params: ListStorefrontOffersParams = {},
    ): Promise<StorefrontPage<StorefrontOffer>> {
        const qs = query([...pageQuery(params), ["currency", params.currency]]);
        return this.send("GET", storePath(storeId, `/offers${qs}`));
    }

    /**
     * `POST /api/stores/{storeId}/products/sync`: create or update up to 100
     * products by SKU, row by row. Never deletes. Read each item's `status`.
     */
    syncProducts(
        storeId: string,
        body: StorefrontProductSyncRequest,
        options: IdempotentOptions,
    ): Promise<StorefrontProductSyncResult> {
        const h = idempotencyHeader(options);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, "/products/sync"), body, h);
    }
}

export class StorefrontStock {
    constructor(private readonly send: StorefrontTransport) {}

    /**
     * What a branch can sell now, per variant (a page counts products). To
     * sell from the branch, order with the row's `branchVariantId`, or its
     * `branchProductId` when that is null.
     */
    list(
        storeId: string,
        branchId: string,
        page?: StorefrontPageParams,
    ): Promise<StorefrontPage<StorefrontBranchStock>> {
        return this.send(
            "GET",
            storePath(storeId, `/branches/${seg(branchId)}/stock${query(pageQuery(page))}`),
        );
    }

    /**
     * `PUT .../branches/{branchId}/stock`: set up to 500 counts, row by row.
     * Send `expected` (the `available` you read) so a sale on Waysdrop since
     * your read is never undone: such a row comes back `CONFLICT` with
     * `STOCK_CHANGED` and the current listed figure. Use the store id as `branchId`
     * for the main store.
     */
    set(
        storeId: string,
        branchId: string,
        items: StorefrontStockRow[],
        options: IdempotentOptions,
    ): Promise<StorefrontStockPushResult> {
        const h = idempotencyHeader(options);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send(
            "PUT",
            storePath(storeId, `/branches/${seg(branchId)}/stock`),
            { items },
            h,
        );
    }
}

export class StorefrontShoppers {
    constructor(private readonly send: StorefrontTransport) {}

    /** Send a 6-digit code. The answer is the same for a known and an unknown contact. */
    sendCode(
        storeId: string,
        body: StorefrontLoginCodeRequest,
    ): Promise<StorefrontLoginCodeSent> {
        return this.send("POST", storePath(storeId, "/shoppers/login-code"), body);
    }

    /** Check the code; returns the shopper token. */
    verify(
        storeId: string,
        body: StorefrontVerifyRequest,
    ): Promise<StorefrontShopperSession> {
        return this.send("POST", storePath(storeId, "/shoppers/verify"), body);
    }

    /** The shopper and their orders at this store, newest first. */
    me(
        storeId: string,
        options: ShopperOptions & StorefrontPageParams,
    ): Promise<StorefrontShopper> {
        const h = shopperHeader(options?.shopperToken, true);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send(
            "GET",
            storePath(storeId, `/shoppers/me${query(pageQuery(options))}`),
            undefined,
            h,
        );
    }

    /**
     * `POST .../shoppers/sign-out`: end this shopper token at once. The
     * shopper's other sign-ins stay. `SHOPPER_TOKEN_INVALID` means it had
     * ended already: treat it as signed out. After `SERVICE_BUSY` the token
     * still works: send the sign-out again.
     */
    signOut(storeId: string, options: ShopperOptions): Promise<{ signedOut: true }> {
        const h = shopperHeader(options?.shopperToken, true);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, "/shoppers/sign-out"), undefined, h);
    }
}

export class StorefrontOrders {
    constructor(private readonly send: StorefrontTransport) {}

    /** Price a bag. Writes nothing, holds no stock. A shopper token adds their offers. */
    quote(
        storeId: string,
        body: StorefrontQuoteRequest,
        options: OptionalShopperOptions = {},
    ): Promise<StorefrontBagQuote> {
        const h = shopperHeader(options.shopperToken, false);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, "/quote"), body, h);
    }

    /**
     * `POST /api/stores/{storeId}/orders`: place the quoted bag and open its
     * payment page. Needs a phone sign-in and one `idempotencyKey` per
     * checkout, reused on every retry (never two orders or charges). A
     * different total rejects with `TOTAL_CHANGED`. Coming back to
     * `returnUrl` is not proof of payment: read the order.
     */
    create(
        storeId: string,
        body: StorefrontCreateOrderRequest,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontOrderPlaced> {
        const h = headers(
            shopperHeader(options?.shopperToken, true),
            idempotencyHeader(options),
        );
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, "/orders"), body, h);
    }

    /**
     * `GET /api/stores/{storeId}/orders`: the orders of this store and its
     * branches placed with any of your account's API keys, newest first. No
     * shopper token, and nothing about the shopper. After your server was
     * down, send `updatedSince` and read every page; an order can come twice.
     */
    async list(
        storeId: string,
        params: ListStorefrontOrdersParams = {},
    ): Promise<StorefrontPage<StorefrontOrderListItem>> {
        const qs = query([
            ["updatedSince", isoTime(params.updatedSince)],
            ...pageQuery(params),
        ]);
        return this.send("GET", storePath(storeId, `/orders${qs}`));
    }

    /** With a shopper token: their order. Without: only orders placed through your keys. */
    get(
        storeId: string,
        orderId: string,
        options: OptionalShopperOptions = {},
    ): Promise<StorefrontOrder> {
        const h = shopperHeader(options.shopperToken, false);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("GET", storePath(storeId, `/orders/${seg(orderId)}`), undefined, h);
    }
}

/**
 * Prices a shopper offers your store ("offers" elsewhere are promotions).
 * Your store answers in Waysdrop, not here. Reads take any shopper token;
 * the rest need a phone sign-in and an `idempotencyKey`.
 */
export class StorefrontPriceOffers {
    constructor(private readonly send: StorefrontTransport) {}

    /** The prices the shopper may offer for an item. */
    bounds(
        storeId: string,
        item: StorefrontPriceOfferItem,
        options: ShopperOptions,
    ): Promise<StorefrontPriceOfferBounds> {
        const q = query([
            ["variantId", item.variantId],
            ["productId", item.productId],
            ["quantity", item.quantity],
        ]);
        return this.read(storeId, `/bounds${q}`, options);
    }

    /** Offer the store a price. It can come back already answered. */
    make(
        storeId: string,
        body: StorefrontMakePriceOfferRequest,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.write(storeId, "", body, options);
    }

    /** The shopper's price offers at this store, newest first. */
    list(
        storeId: string,
        options: ShopperOptions & StorefrontPageParams,
    ): Promise<StorefrontPage<StorefrontPriceOffer>> {
        return this.read(storeId, query(pageQuery(options)), options);
    }

    get(
        storeId: string,
        offerId: string,
        options: ShopperOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.read(storeId, `/${seg(offerId)}`, options);
    }

    /** Agree to the store's price. */
    accept(
        storeId: string,
        offerId: string,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.write(storeId, `/${seg(offerId)}/accept`, undefined, options);
    }

    /** Answer the store with another price, within `counterRange`. */
    counter(
        storeId: string,
        offerId: string,
        unitPriceMinor: string,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.write(storeId, `/${seg(offerId)}/counter`, { unitPriceMinor }, options);
    }

    decline(
        storeId: string,
        offerId: string,
        body: StorefrontDeclinePriceOfferRequest,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.write(storeId, `/${seg(offerId)}/decline`, body, options);
    }

    /** Take the offer back, or give up an agreed price no order holds. */
    withdraw(
        storeId: string,
        offerId: string,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        return this.write(storeId, `/${seg(offerId)}/withdraw`, undefined, options);
    }

    private read<T>(storeId: string, rest: string, options: ShopperOptions): Promise<T> {
        const h = shopperHeader(options?.shopperToken, true);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("GET", storePath(storeId, `/price-offers${rest}`), undefined, h);
    }

    private write(
        storeId: string,
        rest: string,
        body: unknown,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontPriceOffer> {
        const h = headers(
            shopperHeader(options?.shopperToken, true),
            idempotencyHeader(options),
        );
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, `/price-offers${rest}`), body, h);
    }
}

export class StorefrontReturns {
    constructor(private readonly send: StorefrontTransport) {}

    /** What can go back, and the return under way. */
    get(storeId: string, orderId: string, options: ShopperOptions): Promise<StorefrontReturn> {
        const h = shopperHeader(options?.shopperToken, true);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("GET", storePath(storeId, `/orders/${seg(orderId)}/return`), undefined, h);
    }

    /** What sending items back costs, and who pays. Books nothing. */
    quote(
        storeId: string,
        orderId: string,
        body: StorefrontReturnQuoteRequest,
        options: ShopperOptions,
    ): Promise<StorefrontReturnQuote> {
        const h = shopperHeader(options?.shopperToken, true);
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send(
            "POST",
            storePath(storeId, `/orders/${seg(orderId)}/return/quote`),
            body,
            h,
        );
    }

    /**
     * Book a return your store pays for in full (its share comes from your
     * store wallet). A return the shopper pays part of rejects with
     * `RETURN_FEE_DUE`: the shopper books it in the Waysdrop app.
     */
    book(
        storeId: string,
        orderId: string,
        body: StorefrontReturnBookRequest,
        options: ShopperOptions & IdempotentOptions,
    ): Promise<StorefrontReturn> {
        const h = headers(
            shopperHeader(options?.shopperToken, true),
            idempotencyHeader(options),
        );
        if (h instanceof TypeError) return Promise.reject(h);
        return this.send("POST", storePath(storeId, `/orders/${seg(orderId)}/return`), body, h);
    }
}

/** `client.storefront`: the Storefront API, grouped. */
export class StorefrontApi {
    readonly catalogue: StorefrontCatalogue;
    readonly stock: StorefrontStock;
    readonly shoppers: StorefrontShoppers;
    readonly orders: StorefrontOrders;
    readonly priceOffers: StorefrontPriceOffers;
    readonly returns: StorefrontReturns;

    constructor(send: StorefrontTransport) {
        this.catalogue = new StorefrontCatalogue(send);
        this.stock = new StorefrontStock(send);
        this.shoppers = new StorefrontShoppers(send);
        this.orders = new StorefrontOrders(send);
        this.priceOffers = new StorefrontPriceOffers(send);
        this.returns = new StorefrontReturns(send);
    }
}

// ------------------------------------------------------- webhooks (v2)

/**
 * Webhooks v2 types about your store's catalogue (API 3.1.0). They say what
 * changed, not the new price: read the rest from the Storefront API.
 * `store.updated` also reaches endpoints that subscribe to the product or
 * inventory events. `price_offer.updated` is sent once per change to a price
 * offer at your store.
 */
export const STOREFRONT_WEBHOOK_EVENT_TYPES = [
    "product.updated",
    "product.deleted",
    "inventory.updated",
    "offer.updated",
    "store.updated",
    "price_offer.updated",
] as const;

export type StorefrontWebhookEventType =
    (typeof STOREFRONT_WEBHOOK_EVENT_TYPES)[number];

export type StorefrontProductEventObject = {
    object: "product";
    id: string;
    /** The main store. */
    storeId: string;
    /** As it last was on sale; null when it never was. */
    slug: string | null;
    sku: string | null;
    name: string | null;
    updatedAt: string;
};

export type StorefrontInventoryEventObject = {
    object: "inventory";
    /** `<branchId>:<variantId or productId>`: not a UUID. */
    id: string;
    storeId: string;
    branchId: string;
    productId: string | null;
    variantId: string | null;
    sku: string | null;
    available: number | null;
    stockState: StorefrontStockState;
    updatedAt: string;
};

export type StorefrontOfferEventObject = {
    object: "offer";
    id: string;
    storeId: string;
    title: string | null;
    /** false: it ended or was taken down. */
    live: boolean;
    endsAt: string | null;
    updatedAt: string;
};

export type StorefrontReloadList = "products" | "inventory" | "offers";

export type StorefrontStoreEventObject = {
    object: "store";
    id: string;
    name: string | null;
    /** Lists to read again in full (too much changed, or a listener is new). */
    reload: StorefrontReloadList[];
    updatedAt: string;
};

/** A price offer after one change. It never says who the shopper is. */
export type StorefrontPriceOfferEventObject = {
    object: "price_offer";
    id: string;
    /** The main store. */
    storeId: string;
    productId: string;
    variantId: string | null;
    quantity: number;
    status: StorefrontPriceOfferStatus;
    /** Who answers next; null when nobody does. */
    turn: "SHOPPER" | "STORE" | null;
    listUnitPrice: MoneyWire;
    /** The last price for one that either side named. */
    lastUnitPrice: MoneyWire;
    agreedUnitPrice: MoneyWire | null;
    replyBy: string | null;
    holdUntil: string | null;
    updatedAt: string;
};

export type StorefrontWebhookObjectMap = {
    "product.updated": StorefrontProductEventObject & {
        status: "PUBLISHED" | "UNPUBLISHED";
    };
    "product.deleted": StorefrontProductEventObject & { status: "DELETED" };
    "inventory.updated": StorefrontInventoryEventObject;
    "offer.updated": StorefrontOfferEventObject;
    "store.updated": StorefrontStoreEventObject;
    "price_offer.updated": StorefrontPriceOfferEventObject;
};

/**
 * The v2 envelope of one storefront event. `sequence` grows per `object` +
 * `id`: drop an event older than the last one you applied for that id.
 * Verify the `Waysdrop-Signature` header on the raw body before parsing.
 */
export type StorefrontWebhookEvent = {
    [K in StorefrontWebhookEventType]: {
        id: string;
        type: K;
        apiVersion: string;
        createdAt: string;
        livemode: boolean;
        account: { id: string };
        sequence: number;
        data: { object: StorefrontWebhookObjectMap[K] };
    };
}[StorefrontWebhookEventType];

const STOREFRONT_EVENT_TYPE_SET: ReadonlySet<string> = new Set(
    STOREFRONT_WEBHOOK_EVENT_TYPES,
);

/**
 * Narrows a parsed v2 event to a storefront event (optionally one type).
 * Checks `type` only; the signature must already be verified. O(1).
 */
export function isStorefrontWebhookEvent<K extends StorefrontWebhookEventType>(
    event: unknown,
    type?: K,
): event is Extract<StorefrontWebhookEvent, { type: K }> {
    if (typeof event !== "object" || event === null) return false;
    const t = (event as { type?: unknown }).type;
    return (
        typeof t === "string" &&
        STOREFRONT_EVENT_TYPE_SET.has(t) &&
        (type === undefined || t === type)
    );
}
