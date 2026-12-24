/**
 * Compile-time checks for `@waysdrop/sdk/courier`. Each `@ts-expect-error`
 * fails the build if the line beneath it ever starts to compile.
 */
import {
    constructCourierEvent,
    CourierClient,
    isCourierError,
    parseMinorUnits,
    type CourierErrorCode,
    type Job,
    type JobStatus,
} from "../../src/courier.js";

const courier = new CourierClient({ apiKey: process.env.WAYSDROP_COURIER_KEY });
const id = "0193b2f4-0000-7000-8000-00000000d001";
const location = { lat: 6.6, lon: 3.35 };

// getJob: `object` tells a request from a job.
const found = await courier.getJob(id);
if (found.object === "job_request") {
    const rider: string | undefined = found.offers[0]?.riderId;
    void rider;
    // @ts-expect-error a request has no riderId of its own
    void found.riderId;
} else {
    const job: Job = found;
    const amount: bigint = parseMinorUnits(job.pay);
    void amount;
    // @ts-expect-error the address can be hidden
    void job.stops[0]!.customer.addressLine1;
}

// Values we receive can be new; the ones we send must be known.
declare const job: Job;
const status: string = job.status;
void status;
// @ts-expect-error a status can be one this version does not know
const known: JobStatus = job.status;
void known;
void courier.failStop(id, { riderId: id, location, reason: "UNSAFE" });
// @ts-expect-error not a reason
void courier.failStop(id, { riderId: id, location, reason: "BORED" });
// @ts-expect-error a stop call always names the rider
void courier.arriveAtStop(id, { location });
// @ts-expect-error an unknown field would be refused by the API
void courier.acceptJob(id, { riderId: id, rider: id });
// @ts-expect-error the code is text: 0482 is a real one
void courier.completeStop(id, { riderId: id, location, code: 482 });

// An invited rider has no id yet.
const [rider] = (await courier.listRiders()).items;
// @ts-expect-error `id` can be null
void courier.getRider(rider!.id);
void courier.updateVehicle(id, { riderId: null });

// Reads and positions take no idempotency key.
void courier.acceptJob(id, { riderId: id }, { idempotencyKey: "a", timeout: 5_000 });
// @ts-expect-error a read has none
void courier.getJob(id, { idempotencyKey: "a" });
// @ts-expect-error the API takes none here
void courier.sendRiderLocations({ locations: [] }, { idempotencyKey: "a" });

// Lists: every item, or one page.
for await (const request of courier.listJobRequests({ limit: 50 })) {
    const pay: string = request.pay.amountMinor;
    void pay;
}
const cursor: string | null = (await courier.listJobs({ state: "PAST" })).page.nextCursor;
void cursor;

// Files: a bare string is refused.
void courier.uploadVehiclePhoto({ file: { path: "bike.jpg" } });
void courier.uploadProof({ riderId: id, stopId: id, kind: "PHOTO", file: Buffer.of() });
// @ts-expect-error say { path } for a file on this computer
void courier.uploadVehiclePhoto({ file: "bike.jpg" });

// Errors.
try {
    await courier.acceptJob(id, { riderId: id });
} catch (err) {
    if (isCourierError(err, "CODE_INVALID")) {
        const code: "CODE_INVALID" = err.code;
        const left: number | null | undefined = err.details.attemptsLeft;
        void [code, left];
    }
    // @ts-expect-error not a code of the API
    isCourierError(err, "CODE_INVALIDD");
    if (isCourierError(err)) {
        switch (err.code) {
            case "OFFER_NOT_FOUND" satisfies CourierErrorCode:
            case "REQUEST_TIMED_OUT":
                break;
            default:
                void err.statusCode;
        }
    }
}

// Events: `type` tells which fields `data.object` has.
declare const rawBody: Buffer;
declare const headers: import("node:http").IncomingHttpHeaders;
const event = constructCourierEvent(rawBody, headers["waysdrop-signature"], [
    process.env.WAYSDROP_WEBHOOK_SECRET,
    process.env.WAYSDROP_WEBHOOK_SECRET_PREVIOUS,
]);
switch (event.type) {
    case "job.requested":
        void event.data.object.offers[0]?.expiresAt;
        break;
    case "job.unassigned":
        void event.data.object.previousRiderId;
        // @ts-expect-error only job.requested has offers
        void event.data.object.offers;
        break;
    case "vehicle.updated":
        void event.data.object.approval;
        break;
    case "ping":
        void event.data.object.message;
        break;
    default:
        break;
}
