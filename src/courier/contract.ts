// Made by contract/generate.mjs from the API contract. Do not edit: run `npm run contract`.

import type { Open, RequestOptions, WriteOptions } from "./options.js";
import type { CourierEventOf } from "./events.js";
import type { CourierFile } from "./files.js";
import type { PageRequest } from "./pages.js";

/** Every error code of the Courier API with its HTTP status: what it means, and what to do. New codes can appear: fall back on `statusCode`. */
export const COURIER_ERROR_STATUS = {
    /**
     * Someone else was first.
     *
     * Drop the request. With `details.reason`: `PAYMENT_PENDING` means another courier accepted and the customer is paying, so it may open again; `UNPAID` means the request changed, so read it again. Null: it is gone.
     */
    ALREADY_ASSIGNED: 409,
    /**
     * The key is past its end date.
     *
     * Make a new one.
     */
    API_KEY_EXPIRED: 401,
    /**
     * We do not know this key.
     *
     * Check it, or make a new one.
     */
    API_KEY_INVALID: 401,
    /**
     * The key was in the web address, where servers and browsers save it.
     *
     * Replace the key, then send the new one in the header.
     */
    API_KEY_IN_URL: 401,
    /**
     * The call came from an address that is not on the key's list.
     *
     * The owner adds the address, or removes the list.
     */
    API_KEY_IP_NOT_ALLOWED: 403,
    /**
     * This is not a whole key: cut short, or with a space in it.
     *
     * Copy it again. `details` has both lengths.
     */
    API_KEY_MALFORMED: 401,
    /**
     * No key was sent.
     *
     * Send it in the `api-key` header.
     */
    API_KEY_MISSING: 401,
    /**
     * The key was switched off for good.
     *
     * Make a new one.
     */
    API_KEY_REVOKED: 401,
    /**
     * The key lacks the permission named in `x-scope`.
     *
     * Ask the owner to add `details.scope` to the key on the courier website, under API.
     */
    API_KEY_SCOPE_REQUIRED: 403,
    /**
     * The key was made for another Waysdrop system.
     *
     * Check the address and the key.
     */
    API_KEY_WRONG_ENVIRONMENT: 401,
    /**
     * The key was sent in `Authorization`.
     *
     * Move it to the `api-key` header.
     */
    API_KEY_WRONG_HEADER: 401,
    /**
     * This is a merchant key (`wsp_`).
     *
     * Make a courier key on the courier website.
     */
    API_KEY_WRONG_TYPE: 401,
    /**
     * The code is missing or wrong.
     *
     * Ask the receiver again. `details.attemptsLeft` tries are left (null when no code was sent).
     */
    CODE_INVALID: 422,
    /**
     * Too many wrong codes for this stop.
     *
     * Wait `details.retryAfterSeconds` seconds, then ask the receiver for their newest code.
     */
    CODE_LOCKED: 423,
    /**
     * The receiver had no working code, so a new one was just sent.
     *
     * Ask the receiver for the new code and send it. Don't send the same code again.
     */
    CODE_UNAVAILABLE: 409,
    /**
     * This pickup is finished by the sender confirming the rider's code, not by this call.
     *
     * Show the code from `getPickupCode`, or send `photoFallback` if nobody can confirm.
     */
    COLLECTION_CONFIRM_REQUIRED: 409,
    /**
     * The company is paused, suspended, closed or, for a live key, no longer verified.
     *
     * The owner must contact Waysdrop support.
     */
    COMPANY_NOT_ACTIVE: 403,
    /**
     * The `Idempotency-Key` has a wrong format.
     *
     * Use 1 to 255 letters, digits, `_`, `.`, `:` or `-`. A UUID is best.
     */
    IDEMPOTENCY_KEY_INVALID: 400,
    /**
     * The `Idempotency-Key` header is missing.
     *
     * Add it, with a new value for each action.
     */
    IDEMPOTENCY_KEY_REQUIRED: 400,
    /**
     * This key was used for a different request.
     *
     * Use a new key for a new action.
     */
    IDEMPOTENCY_KEY_REUSED: 409,
    /**
     * The first call with this key is still running.
     *
     * Wait for `Retry-After`, then send the same request with the same key.
     */
    IDEMPOTENCY_REQUEST_IN_PROGRESS: 409,
    /**
     * The action was done, but its answer was not kept.
     *
     * Read the job, rider or vehicle. Do not send the action again.
     */
    IDEMPOTENCY_RESPONSE_UNAVAILABLE: 409,
    /**
     * Something broke on our side.
     *
     * Try again with the same `Idempotency-Key`, more slowly each time. If it stays, send us the `correlationId`.
     */
    INTERNAL_ERROR: 500,
    /**
     * The `cursor` is not one we gave for this list.
     *
     * Start again without a cursor.
     */
    INVALID_CURSOR: 400,
    /**
     * A package was already collected.
     *
     * The riders hand the job over in the Waysdrop app.
     */
    JOB_ALREADY_COLLECTED: 409,
    /**
     * The job is over.
     *
     * Nothing to do.
     */
    JOB_NOT_ACTIVE: 409,
    /**
     * No request or job of yours has this id.
     *
     * Check the id. The request may have ended, or the job may have left your company.
     */
    JOB_NOT_FOUND: 404,
    /**
     * Another rider has the job now.
     *
     * Read the job, then decide again. `details.riderId` has it now.
     */
    JOB_RIDER_CHANGED: 409,
    /**
     * This rider has no open offer on the job.
     *
     * Read the request again: another rider may have one. `details.reason` can be `COURIER_BUSY` (has a job) or `COURIER_UNAVAILABLE` (cannot take jobs now).
     */
    OFFER_NOT_FOUND: 404,
    /**
     * The job goes through a sorting centre.
     *
     * Run it in the Waysdrop app.
     */
    ON_SORTING_ROUTE: 409,
    /**
     * The receiver has not paid yet.
     *
     * Ask them to pay with their own link. Try again when `collect.status` is `PAID`.
     */
    POD_UNPAID: 409,
    /**
     * This cannot happen to the practice job in its current state.
     *
     * Read the job, then choose an event that fits.
     */
    PRACTICE_EVENT_NOT_POSSIBLE: 409,
    /**
     * This stop already has 5 unused proofs.
     *
     * Use the ones you have, or wait until they expire.
     */
    PROOF_LIMIT_REACHED: 409,
    /**
     * A proof is unknown, used, older than 24 hours, or for another stop or rider.
     *
     * Upload it again with `uploadProof`.
     */
    PROOF_NOT_FOUND: 404,
    /**
     * There is no code to show now.
     *
     * See `details.reason`: `NOT_ARRIVED` (arrive first), `NOT_READY` (wait), `ALREADY_COLLECTED` or `FINISHED` (read the job), `NO_PROOF_NEEDED` (call `completeStop`).
     */
    QR_NOT_COLLECTABLE: 409,
    /**
     * Too many calls. `details.limit` names the limit.
     *
     * Wait `Retry-After` seconds, then double the wait each time it happens again.
     */
    RATE_LIMITED: 429,
    /**
     * This rider is already on your team.
     *
     * Find them with `listRiders`.
     */
    RIDER_ALREADY_ON_TEAM: 409,
    /**
     * No `phone` or `email` was sent.
     *
     * Send at least one.
     */
    RIDER_CONTACT_REQUIRED: 400,
    /**
     * The rider has a job.
     *
     * Finish it, or move it with `assignJob`, then try again.
     */
    RIDER_HAS_ACTIVE_JOB: 409,
    /**
     * This is the company owner.
     *
     * The owner cannot be invited, changed or removed.
     */
    RIDER_IS_OWNER: 409,
    /**
     * This rider cannot take the job or vehicle.
     *
     * See `details.reason` (`RiderIneligibleReason`) and fix it, or choose another rider.
     */
    RIDER_NOT_ELIGIBLE: 422,
    /**
     * No rider of yours has this id.
     *
     * Use an `id` from `listRiders`. An invited rider has none until they accept.
     */
    RIDER_NOT_FOUND: 404,
    /**
     * The call came from a web page, where anyone can copy the key.
     *
     * Call from your server, and replace this key.
     */
    SECRET_KEY_IN_BROWSER: 403,
    /**
     * We cannot take this call right now. Reads often still work; in maintenance nothing does.
     *
     * Wait `Retry-After` seconds, then send the same request again (with the same `Idempotency-Key`, on the calls that take one). Nothing was done.
     */
    SERVICE_BUSY: 503,
    /**
     * A value cannot be used here, for example an old `location.capturedAt`, or a `code` at a pickup.
     *
     * Fix the field in `details.field`.
     */
    STOPS_INVALID_INPUT: 400,
    /**
     * No such stop, or this rider does not have its job.
     *
     * Read the job: check `riderId` and the stop ids.
     */
    STOP_NOT_FOUND: 404,
    /**
     * Another stop comes first.
     *
     * Work on the job's `nextStopId`.
     */
    STOP_OUT_OF_ORDER: 409,
    /**
     * The stop cannot do this in its current state.
     *
     * Read the job and look at the `actions` of the stop. `details.refusal`, `details.canFailAt` or `details.graceEndsAt` can say more.
     */
    STOP_TRANSITION_CONFLICT: 409,
    /**
     * Practice calls need a test key.
     *
     * Use a key that starts with `wsc_test_`.
     */
    TEST_KEY_REQUIRED: 403,
    /**
     * The rider is not at the stop, as far as we can tell.
     *
     * Send a fresh location when they are within 300 m. `details.reason`: `TOO_FAR` (`details.distanceM` says how far), or `NOT_USED` (we could not trust this location).
     */
    TOO_FAR_FROM_STOP: 422,
    /**
     * The riders are handing the job over in the app.
     *
     * Wait until they finish or cancel it.
     */
    TRANSFER_IN_PROGRESS: 409,
    /**
     * HEIC photos are not accepted.
     *
     * Convert the photo to JPG and send it again.
     */
    UPLOAD_HEIC_UNSUPPORTED: 415,
    /**
     * The file is not a JPG, PNG, WebP or AVIF image.
     *
     * Send a different file.
     */
    UPLOAD_NOT_AN_IMAGE: 415,
    /**
     * The file is over 9 MB.
     *
     * Make it smaller and send it again.
     */
    UPLOAD_TOO_LARGE: 413,
    /**
     * The request has a missing, wrong or unknown field.
     *
     * Fix each field listed in `details.errors`.
     */
    VALIDATION_FAILED: 400,
    /**
     * A vehicle with this registration number or VIN is already on Waysdrop.
     *
     * Look for it with `listVehicles`. If it is not yours, contact support.
     */
    VEHICLE_ALREADY_EXISTS: 409,
    /**
     * No vehicle of yours has this id.
     *
     * Use an `id` from `listVehicles`.
     */
    VEHICLE_NOT_FOUND: 404,
    /**
     * The vehicle is on a job.
     *
     * Try again when the job is over, or move the job first.
     */
    VEHICLE_ON_ACTIVE_JOB: 409,
    /**
     * `imageUrl` is not an address we gave you.
     *
     * Upload the photo with `uploadVehiclePhoto` and use its `imageUrl`.
     */
    VEHICLE_PHOTO_NOT_FOUND: 422,
    /**
     * Unknown `typeId`.
     *
     * Take one from `listVehicleTypes`.
     */
    VEHICLE_TYPE_NOT_FOUND: 404,
} as const;

/** An error code this version of the SDK knows. */
export type CourierErrorCode = keyof typeof COURIER_ERROR_STATUS;

/**
 * What a courier key may do. The owner ticks these when making the key.
 *
 * - `jobs:read`: read requests and jobs
 * - `jobs:respond`: accept, decline and choose the rider
 * - `jobs:run`: run stops, pickup codes and proofs
 * - `riders:manage`: read, invite, change and remove riders
 * - `vehicles:manage`: read, add, change and remove vehicles
 * - `location:write`: send riders' positions
 */
export type CourierScope = "jobs:read" | "jobs:respond" | "jobs:run" | "riders:manage" | "vehicles:manage" | "location:write";

/**
 * Where a job is. New values can appear: treat an unknown one as running and read the job again later.
 *
 * - `ASSIGNING`: looking for a courier. Only on a `job_request`. Next: `PACKAGE_ASSIGNED`. Do: accept or decline
 * - `PACKAGE_ASSIGNED`: your rider has it, nothing collected yet. Next: `PACKAGE_COLLECTED` or `CANCELLED`. Do: go to the pickup. The only state in which `assignJob` works
 * - `PACKAGE_COLLECTED`: the rider has the goods. Next: `IN_TRANSIT` or a final state. Do: go to the next stop
 * - `IN_TRANSIT`: on the way to, at, or between drop-offs. Next: a final state. Do: run the stop in `nextStopId`
 * - `DELIVERED`: final. Everything was delivered
 * - `PARTIALLY_DELIVERED`: final. Some drop-offs were delivered, others were not
 * - `RETURNED`: final. Nothing was delivered and everything went back to the sender
 * - `CANCELLED`: final. The job was cancelled. Do: tell the rider to stop
 */
export type JobStatus = "ASSIGNING" | "PACKAGE_ASSIGNED" | "PACKAGE_COLLECTED" | "IN_TRANSIT" | "DELIVERED" | "PARTIALLY_DELIVERED" | "RETURNED" | "CANCELLED";

/**
 * What happens at a stop.
 *
 * - `PICKUP`: the rider collects packages
 * - `DROPOFF`: the rider delivers packages
 * - `RETURN`: packages go back to the sender. Added when a drop-off fails
 * - `HANDOVER`: packages change rider at a sorting centre. Only in the app
 */
export type StopKind = "PICKUP" | "DROPOFF" | "RETURN" | "HANDOVER";

/**
 * Where a stop is.
 *
 * - `PENDING`: not started; an earlier stop comes first. Next: `EN_ROUTE`, `SKIPPED` or `CANCELLED`. Do: wait
 * - `EN_ROUTE`: the rider is on the way. Set by Waysdrop when the job is accepted or the stop before it ends. Next: `ARRIVED`, `COMPLETED`, `FAILED`, `SKIPPED` or `CANCELLED`. Do: call `arriveAtStop` when there
 * - `ARRIVED`: the rider is there. Next: `COMPLETED` or `FAILED`. Do: finish it
 * - `COMPLETED`: final. Done
 * - `FAILED`: final. It could not be done; `failedReason` says why
 * - `SKIPPED`: final. Not visited, because its packages were never collected
 * - `CANCELLED`: final. Removed with the job or by the sender
 */
export type StopStatus = "PENDING" | "EN_ROUTE" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED" | "CANCELLED";

/**
 * Whether we tell a rider about your invitation. It never tells whether the phone or email has a Waysdrop account.
 *
 * - `EMAIL`: we are emailing them
 * - `NO_EMAIL`: no email this time, for example when they had one today. Do: tell them yourself
 * - `PHONE_ONLY`: we do not text phone numbers. Do: tell them yourself
 */
export type InvitationNotice = "EMAIL" | "NO_EMAIL" | "PHONE_ONLY";

/**
 * Where a rider is with your company.
 *
 * - `PENDING`: invited, not answered. Next: `ACTIVE`, `DECLINED` or `EXPIRED`. Do: ask them to open the app
 * - `ACTIVE`: on your team; can get jobs. Next: `DETACHED`
 * - `DECLINED`: said no. Final. Do: invite again if you agree with them
 * - `EXPIRED`: 7 days passed, or you withdrew it or invited them again. Final. Do: invite again
 * - `DETACHED`: left or was removed. Final
 */
export type RiderStatus = "PENDING" | "ACTIVE" | "DECLINED" | "EXPIRED" | "DETACHED";

/**
 * Whether the vehicle can work. You set it.
 *
 * - `AVAILABLE`: can work. The only one that gets jobs
 * - `UNAVAILABLE`: not in use
 * - `IN_REPAIR`: being repaired
 * - `FAULTY`: broken
 */
export type VehicleStatus = "AVAILABLE" | "UNAVAILABLE" | "IN_REPAIR" | "FAULTY";

/**
 * Whether Waysdrop allows the vehicle. You can't set it. A vehicle you add is `VERIFIED` at once, and changing it does not alter this.
 *
 * - `VERIFIED`: allowed; it can get jobs
 * - `UNVERIFIED`: Waysdrop staff blocked it. It gets no new jobs until they allow it again. Do: contact support
 */
export type VehicleApproval = "VERIFIED" | "UNVERIFIED";

/**
 * A call you can make now.
 *
 * - `ACCEPT`: `acceptJob`
 * - `DECLINE`: `declineJob`
 * - `ASSIGN`: `assignJob`
 */
export type JobAction = "ACCEPT" | "DECLINE" | "ASSIGN";

/**
 * A call you can make now for this stop, for the rider who has the job. An empty list means nothing to do here yet, or ever.
 *
 * - `START`: `startStop`
 * - `ARRIVE`: `arriveAtStop`
 * - `GET_PICKUP_CODE`: `getPickupCode`
 * - `COMPLETE`: `completeStop`
 * - `FAIL`: `failStop`
 */
export type StopAction = "START" | "ARRIVE" | "GET_PICKUP_CODE" | "COMPLETE" | "FAIL";

/**
 * Why your riders decline.
 *
 * - `PRICE_TOO_LOW`: the pay is too low
 * - `TOO_FAR`: the pickup or route is too far
 * - `NOT_AVAILABLE`: not free now
 * - `CANT_CARRY`: the goods do not suit the vehicle
 * - `OTHER`: something else; add a `note`
 */
export type DeclineReason = "PRICE_TOO_LOW" | "TOO_FAR" | "NOT_AVAILABLE" | "CANT_CARRY" | "OTHER";

/**
 * Why a stop could not be done.
 *
 * - `RECIPIENT_UNREACHABLE`: nobody answers at the stop
 * - `ADDRESS_NOT_FOUND`: the place cannot be found
 * - `RECIPIENT_REFUSED`: they refuse to hand over or take the goods
 * - `ACCESS_DENIED`: the rider cannot get in
 * - `UNSAFE`: the place is not safe
 * - `OTHER`: something else; add a `note`
 */
export type StopFailReason = "RECIPIENT_UNREACHABLE" | "ADDRESS_NOT_FOUND" | "RECIPIENT_REFUSED" | "ACCESS_DENIED" | "UNSAFE" | "OTHER";

/**
 * Why a drop-off cannot be failed yet (`details.refusal`).
 *
 * - `NOT_ARRIVED`: arrive first
 * - `REPORTED_TOO_FAR`: the location you sent is not at the stop
 * - `NO_LIVE_LOCATION`: we have no position of the rider: send the location again
 * - `STALE_LIVE_LOCATION`: our last position is over 2 minutes old: send a new one
 * - `MOCK_LOCATION`: the position is marked as simulated
 * - `LOW_ACCURACY`: the position is not exact enough (over 100 m)
 * - `LIVE_TOO_FAR`: our last position is not at the stop
 * - `WAIT_LONGER`: wait until `details.canFailAt`
 */
export type StopFailRefusal = "NOT_ARRIVED" | "REPORTED_TOO_FAR" | "NO_LIVE_LOCATION" | "STALE_LIVE_LOCATION" | "MOCK_LOCATION" | "LOW_ACCURACY" | "LIVE_TOO_FAR" | "WAIT_LONGER";

/**
 * Why nobody could confirm the rider's pickup code.
 *
 * - `NO_PHONE_OR_INTERNET`: the sender has no phone or internet
 * - `LINK_NOT_RECEIVED`: their link did not arrive
 * - `CODE_NOT_ACCEPTED`: the code was refused
 * - `NOBODY_ABLE_TO_CONFIRM`: nobody there may confirm
 * - `OTHER`: something else; `note` is then required
 */
export type PhotoFallbackReason = "NO_PHONE_OR_INTERNET" | "LINK_NOT_RECEIVED" | "CODE_NOT_ACCEPTED" | "NOBODY_ABLE_TO_CONFIRM" | "OTHER";

/**
 * Why a rider cannot take the job or vehicle.
 *
 * - `COURIER_BUSY`: has a job already
 * - `PROFILE_NOT_ACTIVE`: their account is not active
 * - `ACCOUNT_NOT_IN_GOOD_STANDING`: they or the company are suspended or not verified
 * - `MATCHING_OFF`: they switched job requests off in the app
 * - `NO_ELIGIBLE_VEHICLE`: no vehicle that is `AVAILABLE`, not blocked, and of a type the job allows
 * - `PAPERS_EXPIRED`: a vehicle paper is past its date
 * - `MISSING_PACKAGE_TYPES`: they do not carry this kind of goods
 * - `PAY_ON_DELIVERY_OFF`: they cannot take pay-on-delivery jobs
 * - `NO_LOCATION`: no position yet: call `sendRiderLocations`
 * - `LOCATION_STALE`: their last position is over 24 hours old
 * - `SENDER_OR_THEIR_ORG`: they are the sender or work for them
 * - `TOO_MANY_UNPAID`: they accepted as many jobs as allowed that the customers have not paid yet
 * - `PERMISSION_OFF`: the owner switched this work off for them in Waysdrop
 * - `OWNS_VEHICLE`: they own a vehicle, so you cannot give them one
 */
export type RiderIneligibleReason = "COURIER_BUSY" | "PROFILE_NOT_ACTIVE" | "ACCOUNT_NOT_IN_GOOD_STANDING" | "MATCHING_OFF" | "NO_ELIGIBLE_VEHICLE" | "PAPERS_EXPIRED" | "MISSING_PACKAGE_TYPES" | "PAY_ON_DELIVERY_OFF" | "NO_LOCATION" | "LOCATION_STALE" | "SENDER_OR_THEIR_ORG" | "TOO_MANY_UNPAID" | "PERMISSION_OFF" | "OWNS_VEHICLE";

/**
 * Where the payment of a pay-on-delivery drop-off is.
 *
 * - `NOT_OPEN`: the goods are not collected yet
 * - `AWAITING_PAYMENT`: the receiver can pay now
 * - `PAID`: paid. The stop can be completed
 * - `LOCKED`: Waysdrop support is looking at it
 * - `CLOSED`: ended unpaid
 * - `REFUNDED`: paid back
 */
export type CollectStatus = "NOT_OPEN" | "AWAITING_PAYMENT" | "PAID" | "LOCKED" | "CLOSED" | "REFUNDED";

/** One bad field. */
export type FieldError = {
    /** Which one, with dots for nesting. */
    field: string;
    /** What is wrong with it. */
    message: string;
};

/** An exact amount. Read it with a decimal or big-integer type, never a float. `150000` in NGN is 1,500.00 naira. */
export type MoneyWire = {
    /** Whole minor units (kobo, cents), as a string. */
    amountMinor: string;
    /** ISO 4217 code. It decides how many minor units make one: 100 for NGN and USD, 1 for JPY. */
    currency: string;
};

/** Where you are in a list. */
export type PageInfo = {
    /** The page size used. */
    limit: number;
    /** Send it as `cursor` for the next page. Null on the last page. */
    nextCursor: string | null;
};

/** The company, this key and the limits. */
export type CourierAccount = {
    /** Your company. */
    company: {
        /** The company. */
        id: string;
        /** Its name on Waysdrop. */
        name: string;
    };
    /** The key you called with. Never the secret itself. */
    key: {
        /** The name the owner gave it. */
        name: string;
        /** Its start and end, to tell keys apart. */
        hint: string;
        /** `test`: practice jobs only. `live`: real jobs. */
        mode: Open<"test" | "live">;
        /** What it may do. */
        scopes: Array<Open<CourierScope>>;
        /** When it stops working. Null: never. */
        expiresAt: string | null;
    };
    /** False with a test key, true with a live one. */
    livemode: boolean;
    /**
     * `NOT_REQUESTED`: the owner has not asked for live access, or Waysdrop said no (the courier website shows why, and the owner can ask again). `REQUESTED`: Waysdrop is checking the company. `APPROVED`: the owner can make live keys.
     *
     * There are no other values. A company that is paused, suspended, switched off or closed gets 403 `COMPANY_NOT_ACTIVE` on every call, this one included, with test and live keys. An approved company that is no longer verified gets the same 403 with a live key, while a test key still answers `APPROVED`.
     */
    liveAccess: Open<"NOT_REQUESTED" | "REQUESTED" | "APPROVED">;
    /** The limits in force now. See "Limits" at the top. */
    limits: {
        /** Calls with this key. */
        requestsPerMinute: number;
        /** Calls with all keys of the company in this mode. */
        companyRequestsPerMinute: number;
        /** Riders' positions, all keys together. */
        positionsPerMinute: number;
        /** Riders in one `sendRiderLocations` call. */
        locationsPerCall: number;
        /** Invitations. */
        riderInvitesPerDay: number;
        /** Vehicles added. */
        newVehiclesPerDay: number;
        /** `getJob` answers with customer details. */
        jobDetailReadsPerDay: number;
        /** Practice jobs. Test keys only. */
        practiceJobsPerDay: number;
    };
};

/** Roughly where a stop is. */
export type Area = {
    /** City or local area. Null when unknown. */
    city: string | null;
    /** State or region. Null when unknown. */
    state: string | null;
    /** ISO 3166 two letters. */
    countryCode: string;
};

/** The exact place and who to ask for. Personal data: show it to the rider and delete it when the job is over. */
export type StopCustomer = {
    /** Street address. */
    addressLine1: string;
    /** Floor or unit. Null when not given. */
    floor: string | null;
    /** Something near it. Null when not given. */
    landmark: string | null;
    /** Latitude of the pin. Null when there is no good pin: use the address. */
    lat: number | null;
    /** Longitude of the pin. Null together with `lat`. */
    lon: number | null;
    /** Who to ask for. Null when not given. */
    contactName: string | null;
    /** Their phone, with country code. Null when not given. */
    contactPhone: string | null;
    /** Their note for the rider. Null when not given. */
    instructions: string | null;
};

/** All packages together. */
export type TotalWeight = {
    /** Kilograms, as a decimal string. */
    kg: string;
    /** How many pieces. */
    quantity: number;
};

/** What is carried, without anything the sender typed. */
export type Goods = {
    /** Null when unknown. */
    totalWeight: TotalWeight | null;
    /** Names of the package types. */
    packageTypes: Array<string>;
    /** How to handle them. Empty: nothing special. */
    handling: Array<Open<"FRAGILE" | "KEEP_UPRIGHT" | "NO_STACKING" | "KEEP_DRY" | "KEEP_FLAT" | "PERISHABLE" | "TEMPERATURE_CONTROLLED" | "LIQUID">>;
    /** For goods that spoil: deliver within this time after pickup. Null: no limit. */
    deliverWithinMinutes: number | null;
    /** Worth a lot. The value itself is never shown. */
    highValue: boolean;
    /** The rider must check the receiver's ID. */
    checkRecipientId: boolean;
};

/** When to collect. */
export type PickupTiming = {
    /** `PRIORITY`: as fast as possible. `STANDARD`: now. `SCHEDULED`: in the window below. */
    urgency: Open<"PRIORITY" | "STANDARD" | "SCHEDULED">;
    /** Start of the window. Null unless `SCHEDULED`. */
    from: string | null;
    /** End of the window. Null unless `SCHEDULED`. */
    to: string | null;
    /** Time zone of the pickup, for showing the window. Null unless `SCHEDULED`. */
    timeZone: string | null;
};

/** One of your riders who can take this request. */
export type JobOffer = {
    /** Send it to `acceptJob` or `declineJob`. */
    riderId: string;
    /** Their name, so your dispatcher can choose. Null when unknown. */
    riderName: string | null;
    /** Answer before this. It can move later; the offer ends sooner only if the job is taken or cancelled. */
    expiresAt: string;
    /** About how far the rider is from the pickup, in a straight line, in whole kilometres. Null when unknown. */
    distanceToPickupKm: number | null;
    /** True: they are on a job now, and this one would follow it. */
    nextJob: boolean;
};

/** One stop of a request. Area only. */
export type JobRequestStop = {
    /** The stop. It keeps this id after you accept. */
    id: string;
    /** What happens there. */
    kind: Open<StopKind>;
    /** Its place in the route, from 1. */
    position: number | null;
    /** Roughly where. */
    area: Area;
    /** Do not come before this. Null: any time. */
    windowStart: string | null;
    /** Do not come after this. Null: any time. */
    windowEnd: string | null;
};

/** An accepted request that the customer still has to pay. */
export type WaitingForPayment = {
    /** Your rider who accepted. */
    riderId: string;
    /** The customer has until then. It can move a little later. */
    payBy: string;
};

/** A job your riders can take. Nothing about the customer is in it: accept first. */
export type JobRequest = {
    /** Always `job_request`. */
    object: "job_request";
    /** The job. It keeps this id after you accept. */
    id: string;
    /** True: a real job. False: a practice job. */
    livemode: boolean;
    /** Always `ASSIGNING`. */
    status: Open<JobStatus>;
    /** What you can do now. */
    actions: Array<Open<JobAction>>;
    /** Your riders who can take it, first deadline first. At least one. */
    offers: Array<JobOffer>;
    /** What your company gets, after Waysdrop's commission. */
    pay: MoneyWire;
    /** True: accepting agrees the price, and the job is yours only once the customer has paid. */
    customerPaysAfterAccept: boolean;
    /** A rider of yours accepted and the customer has not paid yet. Null: nobody of yours is waiting. */
    waitingForPayment: WaitingForPayment | null;
    /** True: a receiver pays for the goods on their own phone before you hand them over. */
    payOnDelivery: boolean;
    /** True: a buyer sends an order back to a store. */
    isReturn: boolean;
    /** When to collect. */
    timing: PickupTiming;
    /** The vehicle the customer asked for. Null: any. */
    vehicleType: string | null;
    /** What is carried. */
    goods: Goods;
    /** The route, in visiting order. */
    stops: Array<JobRequestStop>;
    /** Length of the whole route, in whole kilometres. Null when unknown. */
    distanceKm: number | null;
    /** When it was booked. */
    createdAt: string;
    /** Only on practice jobs. Live jobs do not have this field. */
    practice?: PracticeHelp;
};

/** Pay on delivery at this drop-off. The receiver pays Waysdrop on their own phone. The rider never takes money. */
export type Collect = {
    /** What the receiver pays. */
    amount: MoneyWire;
    /** Complete the stop only when `PAID`. */
    status: Open<CollectStatus>;
};

/** A package at a stop. */
export type StopPackage = {
    /** The package. The same id at its pickup and its drop-off. */
    id: string;
    /** What the sender called it. Null unless `customerDetails` is `VISIBLE`. */
    name: string | null;
    /** More about it. Null when not given, or unless `customerDetails` is `VISIBLE`. */
    description: string | null;
    /** How many pieces. */
    quantity: number;
    /** Its type. */
    packageType: string;
};

/**
 * Where the check of the trip pay is.
 *
 * - `UNDER_REVIEW`: staff are checking it; nothing is paid yet. Next: `APPROVED` or `REJECTED`. Do: nothing, wait for `job.changed`
 * - `APPROVED`: final. It is paid to your company: at once, or, for a drop-off approved while the job still runs, with the job's `pay`
 * - `REJECTED`: final. It is not paid. Contact support if you have a question
 */
export type TripPayReviewStatus = "UNDER_REVIEW" | "APPROVED" | "REJECTED";

/** The check of the pay for a failed pickup or drop-off. */
export type TripPayReview = {
    /** Where the check is. */
    status: Open<TripPayReviewStatus>;
    /** What your company gets if it is approved, after commission. */
    amount: MoneyWire;
};

/** One stop of a job. */
export type JobStop = {
    /** The stop. Use it in the stop calls. */
    id: string;
    /** What happens there. */
    kind: Open<StopKind>;
    /** Where it is now. */
    status: Open<StopStatus>;
    /** Its place in the route, from 1. Null when it is skipped or cancelled. */
    position: number | null;
    /** What you can do now. Empty: nothing. */
    actions: Array<Open<StopAction>>;
    /** True: a code finishes this stop. At a `PICKUP` the rider shows it (`getPickupCode`). At a `DROPOFF` or `RETURN` the receiver reads theirs out and you send it (`completeStop`). */
    codeRequired: boolean;
    /** Roughly where. */
    area: Area;
    /** The exact place and contact. Null unless `customerDetails` is `VISIBLE`. */
    customer: StopCustomer | null;
    /** What to collect or hand over here. */
    packages: Array<StopPackage>;
    /** Pay on delivery here. Null: nothing to collect. */
    collect: Collect | null;
    /** Do not come before this. Null: any time. */
    windowStart: string | null;
    /** Do not come after this. Null: any time. */
    windowEnd: string | null;
    /** When the rider arrived. Null until then. */
    arrivedAt: string | null;
    /** When it was finished. Null until then. */
    completedAt: string | null;
    /** Why it failed. Null unless it failed, or while `graceEndsAt` runs. */
    failedReason: Open<StopFailReason> | null;
    /** What the trip to this failed stop earns, after commission. For a drop-off it is the way there and the way back, and it is set only if staff checked it: else that pay is just part of the job's `pay`. Null when it earns nothing, while staff check it, and when they reject it. */
    tripPay: MoneyWire | null;
    /** Set when Waysdrop staff check that pay first. It stays here after the job is over. Until they approve, the job's `pay` leaves it out. Null: no check. */
    tripPayReview: TripPayReview | null;
    /** A failure was reported, and counts from this time. Until then the stop can still be completed. Null: none reported. */
    graceEndsAt: string | null;
};

/** A job of your company. The same shape in the list and in `getJob`; only `getJob` fills in the customer's details. */
export type Job = {
    /** Always `job`. */
    object: "job";
    /** The job. */
    id: string;
    /** True: a real job. False: a practice job. */
    livemode: boolean;
    /** Where it is now. */
    status: Open<JobStatus>;
    /** The rider who has it. Send this id in every stop call. Null while the job rests at a sorting centre, between two riders. */
    riderId: string | null;
    /** What you can do with the job now. `ASSIGN` only before collection. */
    actions: Array<Open<JobAction>>;
    /** The stop to work on now. Null when the job is over. */
    nextStopId: string | null;
    /** Null: run it here or in the app. `SORTING_ROUTE`: it goes through a sorting centre, so run it in the app; stop calls answer 409 `ON_SORTING_ROUTE`. */
    appOnly: Open<"SORTING_ROUTE"> | null;
    /** `VISIBLE`: `customer` and package names are filled in. `NOT_INCLUDED`: this is a list; call `getJob` for them. `HIDDEN`: the job is over, so nobody gets them any more. */
    customerDetails: Open<"VISIBLE" | "NOT_INCLUDED" | "HIDDEN">;
    /** What your company gets, after Waysdrop's commission. It can change when stops change. On a `CANCELLED` job it is the pay that was agreed, not money you got: the stop's `tripPay` says what a trip to a failed stop earned. */
    pay: MoneyWire;
    /** True: a buyer sends an order back to a store. */
    isReturn: boolean;
    /** When to collect. */
    timing: PickupTiming;
    /** What is carried. Null when the job is over. */
    goods: Goods | null;
    /** The route, in visiting order. Stops that are skipped or cancelled come last. */
    stops: Array<JobStop>;
    /** When it was booked. */
    createdAt: string;
    /** The last change to the job or a stop. */
    updatedAt: string;
    /** Only on practice jobs. Live jobs do not have this field. */
    practice?: PracticeHelp;
};

/** Look at `object`: `job_request` or `job`. */
export type JobOrRequest = JobRequest | Job;

/** Where a stop is. */
export type StopProgress = {
    /** The stop. */
    id: string;
    /** What happens there. */
    kind: Open<StopKind>;
    /** Where it is now. */
    status: Open<StopStatus>;
    /** What you can do now. Empty: nothing. */
    actions: Array<Open<StopAction>>;
};

/** The answer of every write on a job: ids, states and what you can do next. Never customer details; call `getJob` for those. */
export type JobProgress = {
    /** The job. */
    jobId: string;
    /** Where the job is now. */
    status: Open<JobStatus>;
    /** The rider who has it. Null while it is a request, or while the job rests at a sorting centre, between two riders. */
    riderId: string | null;
    /** What you can do with the job now. */
    actions: Array<Open<JobAction>>;
    /** The stop to work on now. Null when the job is over, or not yours yet. */
    nextStopId: string | null;
    /** The route, in visiting order. */
    stops: Array<StopProgress>;
};

/** What a real person would know. Only on practice jobs. */
export type PracticeHelp = {
    /** The receiver's code: send it to `completeStop`. */
    dropoffCode: string;
    /** Send this one to see `CODE_INVALID`, and five times to see `CODE_LOCKED`. */
    wrongCode: string;
    /** Send this as `location` to be at the stop in `nextStopId`. */
    standHere: {
        /** Latitude. */
        lat: number;
        /** Longitude. */
        lon: number;
    };
    /** Send this one to see `TOO_FAR_FROM_STOP`. */
    standTooFar: {
        /** Latitude. */
        lat: number;
        /** Longitude. */
        lon: number;
    };
};

/** Which kind. */
export type CreatePracticeJobRequest = {
    /** What happens in it. */
    scenario: PracticeScenario;
};

/**
 * A kind of practice job.
 *
 * - `simple`: one pickup, one drop-off
 * - `three_drops`: one pickup, three drop-offs
 * - `pay_on_delivery`: the receiver pays before you hand over
 * - `price_offer`: the customer pays only after you accept, so `acceptJob` answers `PENDING_PAYMENT`
 * - `return`: nobody can take the drop-off. Arrive and call `failStop`, then take the goods back
 */
export type PracticeScenario = "simple" | "three_drops" | "pay_on_delivery" | "price_offer" | "return";

/**
 * What the other side does.
 *
 * - `sender_confirms_pickup`: the sender confirms the rider's code, once the rider has arrived
 * - `receiver_pays`: the receiver pays, in a `pay_on_delivery` job, once the goods are collected. No webhook: `collect.status` on the job turns `PAID`
 * - `customer_pays`: the customer pays, in a `price_offer` job you accepted. The job is then yours, unless that rider has another running job by now
 * - `customer_misses_payment`: the customer does not pay in time. The request opens again (`job.changed` with `PAYMENT_MISSED`), but the rider who accepted can't accept it again, as in a real job. The second time the job is cancelled (`job.request_closed`). When none of your other riders can take it, `job.request_closed` comes when the request ends: wait, or play `request_expires` or `another_courier_accepts`
 * - `customer_changes_address`: a drop-off the rider has not arrived at yet moves, on a job you have
 * - `customer_cancels`: the customer cancels. On a request you get `job.request_closed`; on your job `job.cancelled`, and only until the goods are collected
 * - `another_courier_accepts`: someone else takes the request. Not while the customer is paying
 * - `request_expires`: nobody answered in time. Not while the customer is paying
 */
export type PracticeEvent = "sender_confirms_pickup" | "receiver_pays" | "customer_pays" | "customer_misses_payment" | "customer_changes_address" | "customer_cancels" | "another_courier_accepts" | "request_expires";

/** What should happen. */
export type PlayPracticeEventRequest = {
    /** Who does what. */
    event: PracticeEvent;
};

/** What your webhook address would have got. */
export type PracticeEventList = {
    /** The last 100 practice events, newest first. No pages. */
    items: Array<CourierEvent>;
};

/** A page of requests. */
export type JobRequestPage = {
    /** Newest first. Empty: none now. */
    items: Array<JobRequest>;
    /** For the next page. */
    page: PageInfo;
};

/** A page of jobs. */
export type JobPage = {
    /** Newest first, without the customers' details. */
    items: Array<Job>;
    /** For the next page. */
    page: PageInfo;
};

/** Who takes it. */
export type AcceptJobRequest = {
    /** A rider from the request's `offers`. */
    riderId: string;
};

/** What accepting did. */
export type AcceptJobResult = {
    /** `ASSIGNED`: the job is yours. `PENDING_PAYMENT`: the price is agreed and the customer pays now. Wait for `job.assigned` (paid, it is yours). If they miss `payBy`, you get `job.changed` with `PAYMENT_MISSED` and the request opens again. The rider who accepted can't accept this job again, not even at a higher price. Another rider of yours can, while `getJob` lists them in `offers`. If it answers `JOB_NOT_FOUND`, none of your riders can. `job.request_closed` means it is gone. */
    status: Open<"ASSIGNED" | "PENDING_PAYMENT">;
    /** With `PENDING_PAYMENT`: the customer has until then. Else null. */
    payBy: string | null;
    /** The job. Null with `PENDING_PAYMENT`. Call `getJob` for the address and contacts. */
    job: JobProgress | null;
};

/** Who declines, and why. */
export type DeclineJobRequest = {
    /** Riders from the request's `offers`. Name all of them to refuse for the company. */
    riderIds: Array<string>;
    /** Why. Optional. */
    reason?: DeclineReason;
    /** More about it, for Waysdrop staff. Optional. */
    note?: string;
};

/** What declining did. */
export type DeclineJobResult = {
    /** Riders whose offer has ended. */
    declinedRiderIds: Array<string>;
    /** Your riders who can still take it. Empty: the request is closed for you. */
    remainingRiderIds: Array<string>;
};

/** From whom to whom. */
export type AssignJobRequest = {
    /** The rider who gets the job. */
    riderId: string;
    /** The rider who has it now (the job's `riderId`). If that changed, nothing moves and you get 409 `JOB_RIDER_CHANGED`. */
    expectedRiderId: string;
};

/** Where the rider is, as their phone measured it. */
export type RiderLocation = {
    /** Latitude. */
    lat: number;
    /** Longitude. */
    lon: number;
    /** How exact it is, in metres, as the phone says. Left out: unknown, and no accuracy is counted in your favour. */
    accuracyM?: number;
    /** When the phone measured it. At most 2 minutes ago in a stop call, 60 seconds in `sendRiderLocations`, and never in the future. Left out: now. */
    capturedAt?: string;
    /** True when the phone says the position is simulated. Always pass it on when you know it. Left out: false. */
    mocked?: boolean;
};

/** Who is on the way. */
export type StartStopRequest = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
};

/** Who arrived, and where they are. */
export type ArriveAtStopRequest = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
    /** Where they are now. */
    location: RiderLocation;
};

/** Only for a pickup nobody can confirm. */
export type PhotoFallback = {
    /** Why. */
    reason: PhotoFallbackReason;
    /** More about it. Required with `OTHER`. */
    note?: string;
};

/** How the stop was finished. */
export type CompleteStopRequest = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
    /** Where the rider is now. */
    location: RiderLocation;
    /** The receiver's 4 digits. Required at a drop-off or return with `codeRequired: true`. Do not send it at a pickup. Keep it as text: `0482` is a real code. */
    code?: string;
    /** Up to one photo and one signature from `uploadProof`. Optional, except with `photoFallback` (one photo). */
    proofIds?: Array<string>;
    /** Who took it. Optional. Drop-offs and returns only. */
    receiverName?: string;
    /** Only at a pickup, when nobody can confirm the code. */
    photoFallback?: PhotoFallback;
};

/** Why the stop could not be done. */
export type FailStopRequest = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
    /** Where the rider is now. */
    location: RiderLocation;
    /** What happened. */
    reason: StopFailReason;
    /** More about it. Optional. */
    note?: string;
};

/** What the action did. */
export type StopActionResult = {
    /** The stop you acted on. */
    stopId: string;
    /** The job as it is now. Go on with `nextStopId`. */
    job: JobProgress;
    /** Returns to the sender that a failed drop-off added. Else empty. */
    returnStopIds: Array<string>;
    /** Drop-offs a failed pickup made pointless. Else empty. */
    skippedStopIds: Array<string>;
    /** What the trip to a failed stop earns, after commission. For a drop-off, set only if staff checked it. Null when it earns nothing, while staff check it, and when they reject it. */
    tripPay: MoneyWire | null;
    /** Set when Waysdrop staff check the trip pay of a failed pickup or drop-off before paying it. A drop-off is checked when only your server said the rider was there. Null: no check. */
    tripPayReview: TripPayReview | null;
};

/** What the rider shows at a pickup. Secret. */
export type PickupCode = {
    /** The pickup. */
    stopId: string;
    /** Only this rider may show it. */
    riderId: string;
    /** 4 digits. Keep it as text. */
    code: string;
    /** Draw exactly this text as a QR code, unchanged: the same one the Waysdrop app shows. Works once. About 230 characters, so use the low error correction level (L), dark on a white background, and no logo. */
    qrText: string;
    /** The QR stops working then, about 45 seconds after you asked. Ask again for a new one, about every 30 seconds while it is on screen. The digits stay the same. */
    expiresAt: string;
    /** Who confirms: the `STORE`, the `SENDER` in their app, or the `CONTACT` at the pickup, through a link we send them. */
    confirmBy: Open<"STORE" | "SENDER" | "CONTACT">;
    /** True: the contact has their link. */
    linkSent: boolean;
};

/** One image for one stop. */
export type UploadProofRequest = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
    /** The stop it proves. */
    stopId: string;
    /** What the image is. */
    kind: "PHOTO" | "SIGNATURE";
    /** The image: JPG, PNG, WebP or AVIF, up to 9 MB. */
    file: CourierFile;
};

/** A stored image, not used yet. */
export type Proof = {
    /** Send it in `proofIds`. */
    id: string;
    /** What it is. */
    kind: Open<"PHOTO" | "SIGNATURE">;
    /** The only stop it works for. */
    stopId: string;
    /** The only rider it works for. */
    riderId: string;
    /** It is deleted then if you have not used it. */
    expiresAt: string;
};

/** A rider, or an invitation nobody accepted yet. */
export type Rider = {
    /** The rider. This is the `riderId` in every other call. Null until they accept the invitation. */
    id: string | null;
    /** The invitation. It stays after they accept, so you can match the two. Null for the owner. */
    invitationId: string | null;
    /** Where they are with your company. */
    status: Open<RiderStatus>;
    /** `OWNER`: the company owner, who can ride too. `MEMBER`: everyone else. */
    role: Open<"OWNER" | "MEMBER">;
    /** Their name on Waysdrop, or the one you invited. Null when you gave none. */
    name: string | null;
    /** Job title in your company. Null for the owner. */
    title: string | null;
    /** The vehicle they ride. Null: none, so they get no jobs. */
    vehicleId: string | null;
    /** Jobs they have now. */
    activeJobIds: Array<string>;
    /** When we last got a position. Null: not in the last 24 hours, so they get no requests. */
    lastSeenAt: string | null;
    /** When the invitation ends. Null unless `PENDING`. */
    inviteExpiresAt: string | null;
    /** When they were invited or joined. */
    createdAt: string;
};

/** The invitation you sent, and whether we tell them about it. */
export type InvitedRider = {
    /** The rider. This is the `riderId` in every other call. Null until they accept the invitation. */
    id: string | null;
    /** The invitation. It stays after they accept, so you can match the two. Null for the owner. */
    invitationId: string | null;
    /** Where they are with your company. */
    status: Open<RiderStatus>;
    /** `OWNER`: the company owner, who can ride too. `MEMBER`: everyone else. */
    role: Open<"OWNER" | "MEMBER">;
    /** Their name on Waysdrop, or the one you invited. Null when you gave none. */
    name: string | null;
    /** Job title in your company. Null for the owner. */
    title: string | null;
    /** The vehicle they ride. Null: none, so they get no jobs. */
    vehicleId: string | null;
    /** Jobs they have now. */
    activeJobIds: Array<string>;
    /** When we last got a position. Null: not in the last 24 hours, so they get no requests. */
    lastSeenAt: string | null;
    /** When the invitation ends. Null unless `PENDING`. */
    inviteExpiresAt: string | null;
    /** When they were invited or joined. */
    createdAt: string;
    /** Whether we tell them. It never tells whether the phone or email has a Waysdrop account. */
    notice: Open<InvitationNotice>;
};

/** A page of riders. */
export type RiderPage = {
    /** Newest first. */
    items: Array<Rider>;
    /** For the next page. */
    page: PageInfo;
};

/** Who to invite. At least a phone or an email. */
export type InviteRiderRequest = {
    /** Their name, for your list. */
    name: string;
    /** With country code. They must have verified this number on Waysdrop. */
    phone?: string;
    /** They must have verified this address on Waysdrop. */
    email?: string;
    /** Job title. Left out: `Employee`. */
    title?: string;
};

/** What changes. */
export type UpdateRiderRequest = {
    /** New job title. */
    title: string;
};

/** Done. */
export type RemovedRider = {
    /** The rider. Null for a withdrawn invitation. */
    id: string | null;
    /** The invitation, when there was one. */
    invitationId: string | null;
    /** `DETACHED`, or `EXPIRED` for a withdrawn invitation. */
    status: Open<RiderStatus>;
};

/** One rider. */
export type RiderLocationEntry = {
    /** The rider this is about. Required: we never guess it from the key. */
    riderId: string;
    /** Latitude. */
    lat: number;
    /** Longitude. */
    lon: number;
    /** How exact it is, in metres, as the phone says. Left out: unknown, and no accuracy is counted in your favour. */
    accuracyM?: number;
    /** When the phone measured it. At most 2 minutes ago in a stop call, 60 seconds in `sendRiderLocations`, and never in the future. Left out: now. */
    capturedAt?: string;
    /** True when the phone says the position is simulated. Always pass it on when you know it. Left out: false. */
    mocked?: boolean;
};

/** Many riders in one call. */
export type RiderLocationsRequest = {
    /** 1 to 100 entries, each rider once. */
    locations: Array<RiderLocationEntry>;
};

/** One result per entry, in your order. */
export type RiderLocationsResult = {
    /** The results. */
    results: Array<{
        /** The rider. */
        riderId: string;
        /** True: this is their position now. */
        saved: boolean;
        /** Why it was not saved. `RIDER_NOT_FOUND`: not a rider of yours; stop sending it. `TOO_SOON`: less than half a second after the last one. `TOO_OLD`: `capturedAt` is over 60 seconds old or in the future; check your clock. `PHONE_USED`: the rider's own Waysdrop app sent one in the last 60 seconds, and that counts. `NOT_USED`: we could not trust it. After the last four, send the next one as usual. Null when saved. */
        reason: Open<"RIDER_NOT_FOUND" | "TOO_SOON" | "TOO_OLD" | "PHONE_USED" | "NOT_USED"> | null;
    }>;
};

/** One paper of a vehicle. The file is never shown. */
export type VehiclePaper = {
    /** Which paper. */
    paper: Open<"VEHICLE_INSURANCE" | "VEHICLE_LICENSE" | "DRIVER_LICENSE" | "RIDERS_CARD" | "HACKNEY_PERMIT" | "CMR_PAPER" | "NURTW_MEMBERSHIP_CARD">;
    /** True: we have it. */
    onFile: boolean;
    /** The date on it. After that date the vehicle can lose jobs that need it. Null when nobody said. */
    expiresOn: string | null;
};

/** A vehicle of your company. */
export type Vehicle = {
    /** The vehicle. */
    id: string;
    /** What it is. */
    type: {
        /** From `listVehicleTypes`. */
        id: string;
        /** Its name. */
        name: string;
    };
    /** Who rides it. Null: nobody. */
    riderId: string | null;
    /** Whether it can work. */
    status: Open<VehicleStatus>;
    /** `VERIFIED` unless Waysdrop staff blocked it. */
    approval: Open<VehicleApproval>;
    /** Number plate. Null when not given. */
    registrationNumber: string | null;
    /** Chassis number. Null when not given. */
    vin: string | null;
    /** Maker. Null when not given. */
    make: string | null;
    /** Model. Null when not given. */
    model: string | null;
    /** Year made. Null when not given. */
    year: string | null;
    /** Colour. Null when not given. */
    colour: string | null;
    /** A photo of it. */
    imageUrl: string;
    /** Its papers. Empty: none known. */
    papers: Array<VehiclePaper>;
    /** When it was added. */
    createdAt: string;
    /** The last change. */
    updatedAt: string;
};

/** A page of vehicles. */
export type VehiclePage = {
    /** Newest first. */
    items: Array<Vehicle>;
    /** For the next page. */
    page: PageInfo;
};

/** The new vehicle. */
export type AddVehicleRequest = {
    /** From `listVehicleTypes`. */
    typeId: string;
    /** Number plate. */
    registrationNumber?: string;
    /** Chassis number. */
    vin?: string;
    /** Maker. */
    make?: string;
    /** Model. */
    model?: string;
    /** Year made, 4 digits. */
    year: string;
    /** Colour. */
    colour?: string;
    /** A photo: the `imageUrl` from `uploadVehiclePhoto`. */
    imageUrl: string;
    /** Whether it can work. */
    status: VehicleStatus;
};

/** Only what changes. A field you leave out stays as it is. */
export type UpdateVehicleRequest = {
    /** Number plate. */
    registrationNumber?: string;
    /** Chassis number. */
    vin?: string;
    /** Maker. */
    make?: string;
    /** Model. */
    model?: string;
    /** Year made, 4 digits. */
    year?: string;
    /** Colour. */
    colour?: string;
    /** A photo: the `imageUrl` from `uploadVehiclePhoto`. */
    imageUrl?: string;
    /** Whether it can work. */
    status?: VehicleStatus;
    /** Who rides it. Null takes it back from its rider. */
    riderId?: string | null;
};

/** Done. */
export type RemovedVehicle = {
    /** The vehicle. */
    id: string;
    /** Always true. */
    removed: true;
};

/** A kind of vehicle. */
export type VehicleType = {
    /** Send it as `typeId`. */
    id: string;
    /** Its name. */
    name: string;
};

/** Every kind. */
export type VehicleTypeList = {
    /** All of them, by name. No pages. */
    items: Array<VehicleType>;
};

/** One photo. */
export type UploadVehiclePhotoRequest = {
    /** The photo: JPG, PNG, WebP or AVIF, up to 9 MB. */
    file: CourierFile;
};

/** A stored photo. */
export type VehiclePhoto = {
    /** Send it as `imageUrl`. Anyone with this address can see the photo. */
    imageUrl: string;
};

/**
 * `job.requested`: Your riders can take a job.
 *
 * Sent when: an offer reaches a rider of the company. One event per company and job, not per rider. It is sent again when a new round of offers starts after the request closed: treat the newest one as current.
 */
export type JobRequestedEvent = CourierEventOf<"job.requested", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    status: "ASSIGNING";
    /** The riders of the company who can take it now. A newer job.requested for the same job replaces this list. */
    offers: Array<{
        /** A rider who can take it. */
        riderId: string;
        /** Answer before this. */
        expiresAt: string;
    }>;
    /** The last of these deadlines. */
    expiresAt: string;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.request_closed`: None of your riders can take the job any more.
 *
 * Sent when: the company's last open offer on the job ends without the job becoming its own. A request that simply ran out is announced when the next round of offers starts, not at the exact minute: go by `expiresAt`.
 */
export type JobRequestClosedEvent = CourierEventOf<"job.request_closed", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    /** TAKEN: another company or rider has it. EXPIRED: nobody answered in time; sent when the next round of offers starts, not at the exact minute. DECLINED: your riders declined. CLOSED: it was cancelled, or changed so that your riders cannot take it. */
    closeReason: Open<"TAKEN" | "EXPIRED" | "DECLINED" | "CLOSED">;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.assigned`: A rider of yours has the job.
 *
 * Sent when: a rider of the company accepts, or the job moves to another of its riders, through the API or the app.
 */
export type JobAssignedEvent = CourierEventOf<"job.assigned", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    /** Where the job is now. */
    status: Open<"PACKAGE_ASSIGNED" | "PACKAGE_COLLECTED" | "IN_TRANSIT">;
    /** The rider who has the job. */
    riderId: string;
    /** The rider of yours who had it before. Null: it is new to your company. */
    previousRiderId: string | null;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.unassigned`: The job left your company.
 *
 * Sent when: a handover in the app gives the job to a rider outside the company. The reason `OTHER` is reserved, nothing sends it today.
 */
export type JobUnassignedEvent = CourierEventOf<"job.unassigned", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    /** The rider of yours who had it. */
    previousRiderId: string;
    /** HANDED_OVER: given to a rider outside your company. OTHER: reserved, nothing sends it today. Handle it, and any reason you don't know, the same way: the job is no longer yours. */
    reason: Open<"HANDED_OVER" | "OTHER">;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.changed`: The state, stops or pay of your job changed, or a request got more time or opened again.
 *
 * Sent when: the job or one of its stops moves to another state, stops are added or removed, the pay changes, the deadline of a request moves, or an accepted request is not paid in time and opens again, or staff decide about the pay of a failed pickup or drop-off. Not for a change that has its own event (assigned, cancelled, completed). A collection sends several events, first with STOPS and then with STATUS: read the job after each. With PAYMENT_MISSED and expiresAt null, none of your riders can take the job now; job.request_closed follows when the request ends.
 */
export type JobChangedEvent = CourierEventOf<"job.changed", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    /** Where the job is now. ASSIGNING: still a request. A final state comes here only with TRIP_PAY_REVIEW. */
    status: Open<"ASSIGNING" | "PACKAGE_ASSIGNED" | "PACKAGE_COLLECTED" | "IN_TRANSIT" | "DELIVERED" | "PARTIALLY_DELIVERED" | "RETURNED" | "CANCELLED">;
    /** The rider who has the job. Null for a request, or while the job rests at a sorting centre, between two riders. */
    riderId: string | null;
    /** What changed. For PAY, read the job. PAYMENT_MISSED: you accepted, the customer did not pay in time, and the request is open again. The rider who accepted can't accept it again; another rider of yours can, while the job lists them in offers. A collection sends separate STOPS and STATUS events. TRIP_PAY_REVIEW: staff decided about the pay of a failed pickup or drop-off; read the job. This one can come after the job is over. */
    changes: Array<Open<"STATUS" | "STOPS" | "PAY" | "EXPIRES_AT" | "PAYMENT_MISSED" | "TRIP_PAY_REVIEW">>;
    /** Answer the request before this. Null for a job. */
    expiresAt: string | null;
    /** Every stop, in visiting order. */
    stops: Array<{
        /** The stop. */
        id: string;
        /** What happens there. */
        kind: Open<"PICKUP" | "DROPOFF" | "RETURN" | "HANDOVER">;
        /** Its place in the route. Null when skipped or cancelled. */
        position: number | null;
        /** Where it is now. */
        status: Open<"PENDING" | "EN_ROUTE" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED" | "CANCELLED">;
    }>;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.cancelled`: Your job was cancelled.
 *
 * Sent when: the customer or Waysdrop cancels, or a failed pickup leaves nothing to deliver.
 */
export type JobCancelledEvent = CourierEventOf<"job.cancelled", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    status: "CANCELLED";
    /** The rider who had it. Tell them to stop. Null when the job was resting at a sorting centre, between two riders. */
    riderId: string | null;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `job.completed`: Your job is over.
 *
 * Sent when: the last stop ends.
 */
export type JobCompletedEvent = CourierEventOf<"job.completed", {
    object: "job";
    /** The job. Read it with GET /api/courier/jobs/{id}. */
    id: string;
    /** DELIVERED: everything. PARTIALLY_DELIVERED: some of it. RETURNED: all went back to the sender. */
    status: Open<"DELIVERED" | "PARTIALLY_DELIVERED" | "RETURNED">;
    /** The rider who did it. */
    riderId: string;
    /** Every stop, in visiting order. */
    stops: Array<{
        /** The stop. */
        id: string;
        /** What happens there. */
        kind: Open<"PICKUP" | "DROPOFF" | "RETURN" | "HANDOVER">;
        /** Its place in the route. Null when skipped or cancelled. */
        position: number | null;
        /** Where it is now. */
        status: Open<"PENDING" | "EN_ROUTE" | "ARRIVED" | "COMPLETED" | "FAILED" | "SKIPPED" | "CANCELLED">;
    }>;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `rider.updated`: A rider or an invitation changed.
 *
 * Sent when: an invitation is made, answered, withdrawn or runs out; a rider leaves or is removed; or their vehicle changes.
 */
export type RiderUpdatedEvent = CourierEventOf<"rider.updated", {
    object: "rider";
    /** The rider's id, or the invitation's while nobody has accepted. */
    id: string;
    /** The rider, for every other call. Null until they accept. */
    riderId: string | null;
    /** The invitation. Null for the owner. */
    invitationId: string | null;
    /** Where they are with the company. */
    status: Open<"PENDING" | "ACTIVE" | "DECLINED" | "EXPIRED" | "DETACHED">;
    /** The vehicle they ride. Null: none. */
    vehicleId: string | null;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `vehicle.updated`: A vehicle changed.
 *
 * Sent when: a vehicle is added, changed, given to a rider, taken back or removed, or Waysdrop staff block it or allow it again.
 */
export type VehicleUpdatedEvent = CourierEventOf<"vehicle.updated", {
    object: "vehicle";
    /** The vehicle. */
    id: string;
    /** What kind it is. */
    typeId: string;
    /** Whether it can work. */
    status: Open<"AVAILABLE" | "UNAVAILABLE" | "IN_REPAIR" | "FAULTY">;
    /** VERIFIED unless Waysdrop staff blocked it (UNVERIFIED). */
    approval: Open<"VERIFIED" | "UNVERIFIED">;
    /** Who rides it. Null: nobody. */
    riderId: string | null;
    /** True: you removed it. */
    removed: boolean;
    /** When this happened. */
    updatedAt: string;
}>;

/**
 * `ping`: A test event.
 *
 * Sent when: the owner sends a test event to an address on the courier website. `livemode` follows the address: true for a live one, false for a test one. No job changed. Answer with any 2xx.
 */
export type PingEvent = CourierEventOf<"ping", {
    object: "ping";
    id: string;
    message: string;
}>;

/** The nine event types Waysdrop sends a courier company. */
export const COURIER_EVENT_TYPES = [
    "job.requested",
    "job.request_closed",
    "job.assigned",
    "job.unassigned",
    "job.changed",
    "job.cancelled",
    "job.completed",
    "rider.updated",
    "vehicle.updated",
    "ping",
] as const;

export type CourierEventType = (typeof COURIER_EVENT_TYPES)[number];

/** An event. Switch on `type`, and `data.object` has that event's fields. New types can appear: do nothing for one you don't know. */
export type CourierEvent =
    | JobRequestedEvent
    | JobRequestClosedEvent
    | JobAssignedEvent
    | JobUnassignedEvent
    | JobChangedEvent
    | JobCancelledEvent
    | JobCompletedEvent
    | RiderUpdatedEvent
    | VehicleUpdatedEvent
    | PingEvent;

export type ListJobRequestsQuery = {
    /** Only for this rider. Left out: all your riders. */
    riderId?: string;
    /** How many per page, 1 to 50. Default 20. */
    limit?: number;
    /** `page.nextCursor` of the page before. Leave it out for the first page. Keep the other filters the same. Anything we did not give answers `INVALID_CURSOR`. */
    cursor?: string;
};

export type ListJobsQuery = {
    /** `ACTIVE`: running jobs. `PAST`: finished and cancelled ones. Default `ACTIVE`. */
    state?: "ACTIVE" | "PAST";
    /** Only for this rider. Left out: all your riders. */
    riderId?: string;
    /** How many per page, 1 to 50. Default 20. */
    limit?: number;
    /** `page.nextCursor` of the page before. Leave it out for the first page. Keep the other filters the same. Anything we did not give answers `INVALID_CURSOR`. */
    cursor?: string;
};

export type GetPickupCodeQuery = {
    /** The rider who has the job and will show the code. */
    riderId: string;
};

export type ListRidersQuery = {
    /** Only riders with this status. Default `ACTIVE`. */
    status?: "PENDING" | "ACTIVE" | "DECLINED" | "EXPIRED";
    /** How many per page, 1 to 50. Default 20. */
    limit?: number;
    /** `page.nextCursor` of the page before. Leave it out for the first page. Keep the other filters the same. Anything we did not give answers `INVALID_CURSOR`. */
    cursor?: string;
};

export type ListVehiclesQuery = {
    /** Only for this rider. Left out: all your riders. */
    riderId?: string;
    /** How many per page, 1 to 50. Default 20. */
    limit?: number;
    /** `page.nextCursor` of the page before. Leave it out for the first page. Keep the other filters the same. Anything we did not give answers `INVALID_CURSOR`. */
    cursor?: string;
};

/** Every call of the Courier API. The names are the operation names of the API: an error or a guide that says `getPickupCode` means this method. */
export interface CourierApi {
    /**
     * Check your key.
     *
     * Make this call first. It proves the key works and shows your company, what the key may do and the limits in force.
     *
     * **Permission:** none; any courier key.
     */
    getCourierAccount(options?: RequestOptions): Promise<CourierAccount>;

    /**
     * Requests your riders can take.
     *
     * Jobs waiting for an answer. Each is listed once, with the riders of yours who can take it (`offers`) and when each offer ends.
     *
     * Waysdrop chooses who is asked. A rider is asked only when they are `ACTIVE`, ride a vehicle that is `AVAILABLE`, keep job requests switched on in the app, and sent a position in the last 24 hours (`sendRiderLocations`). **An empty list usually means one of these is missing.**
     *
     * A request leaves the list when it is taken, declined, cancelled or out of time. Use the `job.requested` webhook to hear about new ones at once.
     *
     * **Permission:** `jobs:read`.
     *
     * **Errors to handle:** `INVALID_CURSOR`, `RIDER_NOT_FOUND`.
     */
    listJobRequests(query?: ListJobRequestsQuery, options?: RequestOptions): PageRequest<JobRequest>;

    /**
     * Your jobs.
     *
     * Jobs your riders accepted, here or in the app: running ones by default, `state=PAST` for finished and cancelled ones.
     *
     * No customer details in lists. Call `getJob` for those.
     *
     * **Permission:** `jobs:read`.
     *
     * **Errors to handle:** `INVALID_CURSOR`, `RIDER_NOT_FOUND`.
     */
    listJobs(query?: ListJobsQuery, options?: RequestOptions): PageRequest<Job>;

    /**
     * One job, with the address and contacts.
     *
     * The only call that gives the customer's address and contact, and only while your company has the job. When it is over they are hidden again.
     *
     * If the id is a request you have not accepted, `data.object` is `job_request` and there is only the area. The answer is never cached.
     *
     * **Permission:** `jobs:read`.
     *
     * **Errors to handle:** `JOB_NOT_FOUND`.
     */
    getJob(jobId: string, options?: RequestOptions): Promise<JobOrRequest>;

    /**
     * Accept a request.
     *
     * Takes the job for one rider from the request's `offers`. The first stop is then on the way; you don't need to call anything for that. It also ends that rider's other requests: when none of your other riders can take one, you get `job.request_closed` for it.
     *
     * Next: call `getJob` for the address and contacts, and tell the rider. If `status` is `PENDING_PAYMENT`, the customer still has to pay (usually within 20 minutes): don't send the rider yet, and wait for `job.assigned`. If nobody pays in time, the request opens again; the second time, the job is cancelled. The rider who accepted can't accept this job again, not even at a higher price. Another rider of yours can, while `getJob` lists them in `offers`. If it answers `JOB_NOT_FOUND`, none of your riders can.
     *
     * **Permission:** `jobs:respond`.
     *
     * **Errors to handle:** `ALREADY_ASSIGNED`, `OFFER_NOT_FOUND`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`.
     */
    acceptJob(jobId: string, body: AcceptJobRequest, options?: WriteOptions): Promise<AcceptJobResult>;

    /**
     * Decline a request.
     *
     * Ends the offers of the riders you name; your other riders keep theirs. A rider who declined is not asked again unless the price goes up. Declining twice is fine.
     *
     * If one of the riders has no offer and never had one, nobody is declined and you get `OFFER_NOT_FOUND`.
     *
     * **Permission:** `jobs:respond`.
     *
     * **Errors to handle:** `OFFER_NOT_FOUND`, `RIDER_NOT_FOUND`.
     */
    declineJob(jobId: string, body: DeclineJobRequest, options?: WriteOptions): Promise<DeclineJobResult>;

    /**
     * Give the job to another of your riders.
     *
     * Only when you change your mind: `acceptJob` already chose the first rider. It works while the job is `PACKAGE_ASSIGNED`. After collection the riders hand it over in the app.
     *
     * The new rider must be free and able to take the job, with a position from the last 24 hours (`sendRiderLocations`), else `RIDER_NOT_ELIGIBLE` with `NO_LOCATION` or `LOCATION_STALE`. The old rider's pickup code stops working at once, so ask for a new one with `getPickupCode`. The customer is told who comes. Your pay stays the same.
     *
     * `JOB_RIDER_CHANGED` names the rider who has the job now in `details.riderId`. When the job changed during your call, `riderId` can be missing: read the job again.
     *
     * **Permission:** `jobs:respond`.
     *
     * **Errors to handle:** `JOB_ALREADY_COLLECTED`, `JOB_NOT_ACTIVE`, `JOB_NOT_FOUND`, `JOB_RIDER_CHANGED`, `ON_SORTING_ROUTE`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `TRANSFER_IN_PROGRESS`.
     */
    assignJob(jobId: string, body: AssignJobRequest, options?: WriteOptions): Promise<JobProgress>;

    /**
     * The rider is on the way.
     *
     * You rarely need this. Waysdrop does it when a job is accepted and when a stop is finished, so the stop in `nextStopId` is normally `EN_ROUTE` already. Calling it then changes nothing and answers normally.
     *
     * Use it when the stop's `actions` contain `START`.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `ON_SORTING_ROUTE`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOP_NOT_FOUND`, `STOP_OUT_OF_ORDER`, `STOP_TRANSITION_CONFLICT`, `TRANSFER_IN_PROGRESS`.
     */
    startStop(stopId: string, body: StartStopRequest, options?: WriteOptions): Promise<StopActionResult>;

    /**
     * The rider arrived.
     *
     * Send where the rider is now. They must be within 300 metres of the stop. If the phone is unsure, up to 100 metres of `accuracyM` count in their favour. Calling it again when they already arrived is fine.
     *
     * Next: at a pickup, `getPickupCode`. At a drop-off, `completeStop`.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `ON_SORTING_ROUTE`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOPS_INVALID_INPUT`, `STOP_NOT_FOUND`, `STOP_OUT_OF_ORDER`, `STOP_TRANSITION_CONFLICT`, `TOO_FAR_FROM_STOP`, `TRANSFER_IN_PROGRESS`.
     */
    arriveAtStop(stopId: string, body: ArriveAtStopRequest, options?: WriteOptions): Promise<StopActionResult>;

    /**
     * The code the rider shows at a pickup.
     *
     * At a pickup the **rider shows** a code, and the person handing over scans or types it on their side. That finishes the pickup. You send nothing: wait for the `job.changed` webhook, or read `listJobs` every 5 seconds until the stop is `COMPLETED` (one read covers all your running jobs). Don't loop on `getJob`: each read with customer details counts against `jobDetailReadsPerDay`. In a practice job, play `sender_confirms_pickup`.
     *
     * Show it on that rider's screen only. Don't store it, log it or send it to the sender. The answer is never cached. The first call may also send the pickup contact their link to confirm.
     *
     * A stop that is not a pickup is `STOP_NOT_FOUND`.
     *
     * A job on a sorting route has no code here: `QR_NOT_COLLECTABLE` with reason `NOT_READY`. Waiting doesn't change that. `getJob` shows `appOnly: SORTING_ROUTE`, and the rider runs the job in the Waysdrop app.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `QR_NOT_COLLECTABLE`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOP_NOT_FOUND`.
     */
    getPickupCode(stopId: string, query: GetPickupCodeQuery, options?: RequestOptions): Promise<PickupCode>;

    /**
     * Upload a photo or signature.
     *
     * One image for one stop, as `multipart/form-data`. Then send its `id` in `proofIds` of `completeStop`, within 24 hours. It works once, for that stop and rider.
     *
     * The image is private, and place data inside the file is removed. Up to 5 unused proofs per stop.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `PROOF_LIMIT_REACHED`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOP_NOT_FOUND`, `UPLOAD_HEIC_UNSUPPORTED`, `UPLOAD_NOT_AN_IMAGE`, `UPLOAD_TOO_LARGE`.
     */
    uploadProof(body: UploadProofRequest, options?: WriteOptions): Promise<Proof>;

    /**
     * Finish a stop.
     *
     * **At a drop-off or return:** with `codeRequired: true`, ask the receiver for their 4-digit code and send it in `code`. A photo, signature and the receiver's name can go with it; they never replace the code. With `codeRequired: false`, send no code.
     *
     * **At a pickup:** with `codeRequired: true` you don't call this; the sender confirms the rider's code (`getPickupCode`). Only if nobody there can, send one `PHOTO` proof and `photoFallback`: the pickup goes ahead and Waysdrop staff look at it later. With `codeRequired: false`, call this with just the location.
     *
     * The rider must be at the stop, as for `arriveAtStop`. Wrong codes are counted per stop, here and in the app together: after 5 the stop is locked for a while and the receiver gets a new code. Finishing a finished stop is fine.
     *
     * Next: `job.nextStopId`. Null means the job is over.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `CODE_INVALID`, `CODE_LOCKED`, `CODE_UNAVAILABLE`, `COLLECTION_CONFIRM_REQUIRED`, `ON_SORTING_ROUTE`, `POD_UNPAID`, `PROOF_NOT_FOUND`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOPS_INVALID_INPUT`, `STOP_NOT_FOUND`, `STOP_OUT_OF_ORDER`, `STOP_TRANSITION_CONFLICT`, `TOO_FAR_FROM_STOP`, `TRANSFER_IN_PROGRESS`.
     */
    completeStop(stopId: string, body: CompleteStopRequest, options?: WriteOptions): Promise<StopActionResult>;

    /**
     * The stop could not be done.
     *
     * **At a drop-off** the rider must have arrived, still be there and have waited 5 minutes (no wait for `UNSAFE`). The location you send must be under 2 minutes old. `details.refusal` (`StopFailRefusal`) says what is missing.
     *
     * **At a pickup** the rider can report it before or after arriving; `RECIPIENT_UNREACHABLE` only after.
     *
     * **A last wait of 10 minutes** starts for `RECIPIENT_UNREACHABLE`, and for a pickup where the rider had arrived (except `UNSAFE`). The stop then has `graceEndsAt` (see `getJob`), and stays `ARRIVED`. Until that time it can still be completed; after it, it fails by itself and you get `job.changed`. Reporting it again during the wait is `STOP_TRANSITION_CONFLICT` with `details.graceEndsAt`.
     *
     * A failed drop-off adds a `RETURN` stop: take the goods back. A failed pickup skips the drop-offs that needed it, and ends the job (`CANCELLED`) when nothing is left. A return can't fail: contact support.
     *
     * **Pay for a failed stop.** The trip can still earn pay: to a failed pickup, and to a failed drop-off and back. If only your API calls said where the rider was, and the rider's own Waysdrop app did not, staff check the trip before we pay it. We can also check other trips to a pickup. While they check, `tripPay` is null and `tripPayReview` is:
     * ```
     * { "status": "UNDER_REVIEW", "amount": { "amountMinor": "50000", "currency": "NGN" } }
     * ```
     * You see it in this answer when the stop fails at once, and always on the stop in `getJob`, also after the job is over. You need to do nothing: `job.changed` comes when it is `APPROVED` (paid, and `tripPay` is filled in) or `REJECTED` (not paid). This check is not needed when the rider had the Waysdrop app open at the stop, both on arriving and when it failed.
     *
     * A failed drop-off that waits still adds its `RETURN` stop at once: take the goods back as usual. Until staff approve, the job's `pay` leaves out the whole trip to that drop-off and back. A job that ends first is paid without it, and an approval pays it on its own.
     *
     * **Permission:** `jobs:run`.
     *
     * **Errors to handle:** `ON_SORTING_ROUTE`, `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `STOPS_INVALID_INPUT`, `STOP_NOT_FOUND`, `STOP_OUT_OF_ORDER`, `STOP_TRANSITION_CONFLICT`, `TOO_FAR_FROM_STOP`, `TRANSFER_IN_PROGRESS`.
     */
    failStop(stopId: string, body: FailStopRequest, options?: WriteOptions): Promise<StopActionResult>;

    /**
     * Make a practice job.
     *
     * Makes a request that the two invented riders can take, and your own practice riders who are ready (see Riders in practice). It rings nobody and moves no money. Next: `listJobRequests`.
     *
     * 50 a day. Practice jobs are deleted after 7 days.
     *
     * **Permission:** `jobs:respond`.
     *
     * **Errors to handle:** `TEST_KEY_REQUIRED`.
     */
    createPracticeJob(body: CreatePracticeJobRequest, options?: WriteOptions): Promise<JobProgress>;

    /**
     * Play the other side.
     *
     * Does what a sender, receiver, customer or another courier would do. Then see the answers and webhooks your system gets.
     *
     * **Permission:** `jobs:respond`.
     *
     * **Errors to handle:** `JOB_NOT_FOUND`, `PRACTICE_EVENT_NOT_POSSIBLE`, `TEST_KEY_REQUIRED`.
     */
    playPracticeEvent(jobId: string, body: PlayPracticeEventRequest, options?: WriteOptions): Promise<JobProgress>;

    /**
     * See your practice events.
     *
     * The same bodies a webhook address gets, so you can learn them before you have one. They cover practice jobs, riders and vehicles of the last 7 days.
     *
     * **Permission:** `jobs:read`.
     *
     * **Errors to handle:** `TEST_KEY_REQUIRED`.
     */
    listPracticeEvents(options?: RequestOptions): Promise<PracticeEventList>;

    /**
     * Your riders.
     *
     * Active riders by default, the owner included. Use `status=PENDING` for open invitations.
     *
     * **Permission:** `riders:manage`.
     *
     * **Errors to handle:** `INVALID_CURSOR`.
     */
    listRiders(query?: ListRidersQuery, options?: RequestOptions): PageRequest<Rider>;

    /**
     * Invite a rider.
     *
     * The rider must accept in the Waysdrop app within 7 days. Until then `id` is null and they get no jobs.
     *
     * They need a Waysdrop courier profile, a verified identity, the invited phone or email verified, and no vehicle of their own. If they have no account yet, ask them to make one with that phone or email. `rider.updated` tells you their answer: match it by `invitationId`.
     *
     * `notice` says whether we tell them. If not, tell them yourself. It never tells whether the phone or email has a Waysdrop account.
     *
     * Inviting the same phone or email again replaces the earlier invitation. Riders get the normal rider permissions; only the owner can change those, in Waysdrop.
     *
     * **Permission:** `riders:manage`.
     *
     * **Errors to handle:** `RIDER_ALREADY_ON_TEAM`, `RIDER_CONTACT_REQUIRED`, `RIDER_IS_OWNER`.
     */
    inviteRider(body: InviteRiderRequest, options?: WriteOptions): Promise<InvitedRider>;

    /**
     * One rider.
     *
     * By rider id, or by `invitationId`: before they accept you get the open invitation, after it the rider, with their `id`.
     *
     * **Permission:** `riders:manage`.
     *
     * **Errors to handle:** `RIDER_NOT_FOUND`.
     */
    getRider(riderId: string, options?: RequestOptions): Promise<Rider>;

    /**
     * Change a rider's job title.
     *
     * Only the title can change. Name, phone and photo belong to the rider. To give them a vehicle, use `updateVehicle`. An invitation cannot be changed: send a new one.
     *
     * **Permission:** `riders:manage`.
     *
     * **Errors to handle:** `RIDER_IS_OWNER`, `RIDER_NOT_FOUND`.
     */
    updateRider(riderId: string, body: UpdateRiderRequest, options?: WriteOptions): Promise<Rider>;

    /**
     * Remove a rider or withdraw an invitation.
     *
     * Their vehicle becomes free. Past jobs stay in your lists. To withdraw an invitation, send its `invitationId`.
     *
     * **Permission:** `riders:manage`.
     *
     * **Errors to handle:** `RIDER_HAS_ACTIVE_JOB`, `RIDER_IS_OWNER`, `RIDER_NOT_FOUND`.
     */
    removeRider(riderId: string, options?: WriteOptions): Promise<RemovedRider>;

    /**
     * Send your riders' positions.
     *
     * Up to 100 riders in one call. Send about every 10 seconds for a rider on a job, and every minute for a free one. Without positions your riders get no requests, so send them even when nobody has a job.
     *
     * Each entry is judged alone, so one bad rider does not stop the others. Send what the phone measured and never make a position up.
     *
     * The rider's own phone wins: if their Waysdrop app sent a position in the last 60 seconds, yours is not used (`PHONE_USED`). That is normal; keep sending. No `Idempotency-Key` here: sending a position twice does no harm.
     *
     * **Permission:** `location:write`.
     */
    sendRiderLocations(body: RiderLocationsRequest, options?: RequestOptions): Promise<RiderLocationsResult>;

    /**
     * Your vehicles.
     *
     * Every vehicle of your company, with who rides it.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `INVALID_CURSOR`, `RIDER_NOT_FOUND`.
     */
    listVehicles(query?: ListVehiclesQuery, options?: RequestOptions): PageRequest<Vehicle>;

    /**
     * Add a vehicle.
     *
     * 1. `listVehicleTypes` for the type's id.
     * 2. `uploadVehiclePhoto` for the `imageUrl`.
     * 3. Call this. The vehicle is ready at once, as in the app.
     * 4. Give it to a rider with `updateVehicle`. With `status: AVAILABLE` it can get jobs straight away.
     *
     * Waysdrop staff can block a vehicle later: `approval` is then `UNVERIFIED`, and it gets no new jobs until they allow it again.
     *
     * Papers (insurance, licences) are added in the app for now.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `VEHICLE_ALREADY_EXISTS`, `VEHICLE_PHOTO_NOT_FOUND`, `VEHICLE_TYPE_NOT_FOUND`.
     */
    addVehicle(body: AddVehicleRequest, options?: WriteOptions): Promise<Vehicle>;

    /**
     * The kinds of vehicle.
     *
     * The list seldom changes, so you can keep it for a day.
     *
     * **Permission:** `vehicles:manage`.
     */
    listVehicleTypes(options?: RequestOptions): Promise<VehicleTypeList>;

    /**
     * Upload a photo of a vehicle.
     *
     * One photo, as `multipart/form-data`. Use the answer in `addVehicle` or `updateVehicle`. This photo is public: no people or papers in it.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `UPLOAD_HEIC_UNSUPPORTED`, `UPLOAD_NOT_AN_IMAGE`, `UPLOAD_TOO_LARGE`.
     */
    uploadVehiclePhoto(body: UploadVehiclePhotoRequest, options?: WriteOptions): Promise<VehiclePhoto>;

    /**
     * One vehicle.
     *
     * A vehicle of your company.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `VEHICLE_NOT_FOUND`.
     */
    getVehicle(vehicleId: string, options?: RequestOptions): Promise<Vehicle>;

    /**
     * Change a vehicle or its rider.
     *
     * Send only what changes. `riderId` gives it to a rider, null takes it back. Its rider and status can't change while it is on a job. The type can't change: remove it and add the right one. The change counts at once.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `RIDER_NOT_ELIGIBLE`, `RIDER_NOT_FOUND`, `VEHICLE_ALREADY_EXISTS`, `VEHICLE_NOT_FOUND`, `VEHICLE_ON_ACTIVE_JOB`, `VEHICLE_PHOTO_NOT_FOUND`.
     */
    updateVehicle(vehicleId: string, body: UpdateVehicleRequest, options?: WriteOptions): Promise<Vehicle>;

    /**
     * Remove a vehicle.
     *
     * Its rider gets no more jobs with it. Past jobs stay.
     *
     * **Permission:** `vehicles:manage`.
     *
     * **Errors to handle:** `VEHICLE_NOT_FOUND`, `VEHICLE_ON_ACTIVE_JOB`.
     */
    removeVehicle(vehicleId: string, options?: WriteOptions): Promise<RemovedVehicle>;
}
