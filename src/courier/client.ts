import type * as api from "./contract.js";
import { uploadForm } from "./files.js";
import { CourierHttp, route } from "./http.js";
import type {
    CourierClientOptions,
    RequestOptions,
    WriteOptions,
} from "./options.js";
import { PageRequest, type Page } from "./pages.js";

/**
 * Runs your courier company's Waysdrop jobs from your own server.
 *
 * ```ts
 * const courier = new CourierClient({ apiKey: process.env.WAYSDROP_COURIER_KEY });
 * const { company } = await courier.getCourierAccount();
 * ```
 *
 * Every method has the name of the API's operation, and takes, in this order:
 * the ids in the path, the body or the filters, then options. It gives you
 * the answer's `data`, or rejects with a `CourierError`.
 */
export class CourierClient implements api.CourierApi {
    readonly #http: CourierHttp;

    constructor(options: CourierClientOptions) {
        this.#http = new CourierHttp(options);
    }

    #list<Item>(
        operation: string,
        path: string,
        query: Record<string, string | number | undefined> = {},
        options?: RequestOptions,
    ): PageRequest<Item> {
        return new PageRequest((cursor) =>
            this.#http.send<Page<Item>>(
                {
                    operation,
                    method: "GET",
                    path,
                    query: cursor === undefined ? query : { ...query, cursor },
                },
                options,
            ),
        );
    }

    // --------------------------------------------------------------- account

    async getCourierAccount(options?: RequestOptions) {
        return this.#http.send<api.CourierAccount>(
            { operation: "getCourierAccount", method: "GET", path: "/me" },
            options,
        );
    }

    // ------------------------------------------------------------------ jobs

    listJobRequests(query?: api.ListJobRequestsQuery, options?: RequestOptions) {
        return this.#list<api.JobRequest>("listJobRequests", "/jobs/requests", query, options);
    }

    listJobs(query?: api.ListJobsQuery, options?: RequestOptions) {
        return this.#list<api.Job>("listJobs", "/jobs", query, options);
    }

    async getJob(jobId: string, options?: RequestOptions) {
        return this.#http.send<api.JobOrRequest>(
            { operation: "getJob", method: "GET", path: route`/jobs/${jobId}` },
            options,
        );
    }

    async acceptJob(jobId: string, body: api.AcceptJobRequest, options?: WriteOptions) {
        return this.#http.send<api.AcceptJobResult>(
            { operation: "acceptJob", method: "POST", path: route`/jobs/${jobId}/accept`, json: body },
            options,
        );
    }

    async declineJob(jobId: string, body: api.DeclineJobRequest, options?: WriteOptions) {
        return this.#http.send<api.DeclineJobResult>(
            { operation: "declineJob", method: "POST", path: route`/jobs/${jobId}/decline`, json: body },
            options,
        );
    }

    async assignJob(jobId: string, body: api.AssignJobRequest, options?: WriteOptions) {
        return this.#http.send<api.JobProgress>(
            { operation: "assignJob", method: "POST", path: route`/jobs/${jobId}/assign`, json: body },
            options,
        );
    }

    // ----------------------------------------------------------------- stops

    async startStop(stopId: string, body: api.StartStopRequest, options?: WriteOptions) {
        return this.#http.send<api.StopActionResult>(
            { operation: "startStop", method: "POST", path: route`/stops/${stopId}/on-the-way`, json: body },
            options,
        );
    }

    async arriveAtStop(stopId: string, body: api.ArriveAtStopRequest, options?: WriteOptions) {
        return this.#http.send<api.StopActionResult>(
            { operation: "arriveAtStop", method: "POST", path: route`/stops/${stopId}/arrive`, json: body },
            options,
        );
    }

    async getPickupCode(stopId: string, query: api.GetPickupCodeQuery, options?: RequestOptions) {
        return this.#http.send<api.PickupCode>(
            { operation: "getPickupCode", method: "GET", path: route`/stops/${stopId}/pickup-code`, query },
            options,
        );
    }

    async uploadProof(body: api.UploadProofRequest, options?: WriteOptions) {
        const operation = "uploadProof";
        return this.#http.send<api.Proof>(
            { operation, method: "POST", path: "/proofs", form: await uploadForm(operation, body) },
            options,
        );
    }

    async completeStop(stopId: string, body: api.CompleteStopRequest, options?: WriteOptions) {
        return this.#http.send<api.StopActionResult>(
            { operation: "completeStop", method: "POST", path: route`/stops/${stopId}/complete`, json: body },
            options,
        );
    }

    async failStop(stopId: string, body: api.FailStopRequest, options?: WriteOptions) {
        return this.#http.send<api.StopActionResult>(
            { operation: "failStop", method: "POST", path: route`/stops/${stopId}/fail`, json: body },
            options,
        );
    }

    // -------------------------------------------------------------- practice

    async createPracticeJob(body: api.CreatePracticeJobRequest, options?: WriteOptions) {
        return this.#http.send<api.JobProgress>(
            { operation: "createPracticeJob", method: "POST", path: "/practice/jobs", json: body },
            options,
        );
    }

    async playPracticeEvent(jobId: string, body: api.PlayPracticeEventRequest, options?: WriteOptions) {
        return this.#http.send<api.JobProgress>(
            { operation: "playPracticeEvent", method: "POST", path: route`/practice/jobs/${jobId}/events`, json: body },
            options,
        );
    }

    async listPracticeEvents(options?: RequestOptions) {
        return this.#http.send<api.PracticeEventList>(
            { operation: "listPracticeEvents", method: "GET", path: "/practice/events" },
            options,
        );
    }

    // ---------------------------------------------------------------- riders

    listRiders(query?: api.ListRidersQuery, options?: RequestOptions) {
        return this.#list<api.Rider>("listRiders", "/riders", query, options);
    }

    async inviteRider(body: api.InviteRiderRequest, options?: WriteOptions) {
        return this.#http.send<api.InvitedRider>(
            { operation: "inviteRider", method: "POST", path: "/riders", json: body },
            options,
        );
    }

    async getRider(riderId: string, options?: RequestOptions) {
        return this.#http.send<api.Rider>(
            { operation: "getRider", method: "GET", path: route`/riders/${riderId}` },
            options,
        );
    }

    async updateRider(riderId: string, body: api.UpdateRiderRequest, options?: WriteOptions) {
        return this.#http.send<api.Rider>(
            { operation: "updateRider", method: "PATCH", path: route`/riders/${riderId}`, json: body },
            options,
        );
    }

    async removeRider(riderId: string, options?: WriteOptions) {
        return this.#http.send<api.RemovedRider>(
            { operation: "removeRider", method: "DELETE", path: route`/riders/${riderId}` },
            options,
        );
    }

    async sendRiderLocations(body: api.RiderLocationsRequest, options?: RequestOptions) {
        return this.#http.send<api.RiderLocationsResult>(
            { operation: "sendRiderLocations", method: "POST", path: "/riders/locations", json: body, keyed: false },
            options,
        );
    }

    // -------------------------------------------------------------- vehicles

    listVehicles(query?: api.ListVehiclesQuery, options?: RequestOptions) {
        return this.#list<api.Vehicle>("listVehicles", "/vehicles", query, options);
    }

    async addVehicle(body: api.AddVehicleRequest, options?: WriteOptions) {
        return this.#http.send<api.Vehicle>(
            { operation: "addVehicle", method: "POST", path: "/vehicles", json: body },
            options,
        );
    }

    async listVehicleTypes(options?: RequestOptions) {
        return this.#http.send<api.VehicleTypeList>(
            { operation: "listVehicleTypes", method: "GET", path: "/vehicle-types" },
            options,
        );
    }

    async uploadVehiclePhoto(body: api.UploadVehiclePhotoRequest, options?: WriteOptions) {
        const operation = "uploadVehiclePhoto";
        return this.#http.send<api.VehiclePhoto>(
            { operation, method: "POST", path: "/vehicle-photos", form: await uploadForm(operation, body) },
            options,
        );
    }

    async getVehicle(vehicleId: string, options?: RequestOptions) {
        return this.#http.send<api.Vehicle>(
            { operation: "getVehicle", method: "GET", path: route`/vehicles/${vehicleId}` },
            options,
        );
    }

    async updateVehicle(vehicleId: string, body: api.UpdateVehicleRequest, options?: WriteOptions) {
        return this.#http.send<api.Vehicle>(
            { operation: "updateVehicle", method: "PATCH", path: route`/vehicles/${vehicleId}`, json: body },
            options,
        );
    }

    async removeVehicle(vehicleId: string, options?: WriteOptions) {
        return this.#http.send<api.RemovedVehicle>(
            { operation: "removeVehicle", method: "DELETE", path: route`/vehicles/${vehicleId}` },
            options,
        );
    }
}
