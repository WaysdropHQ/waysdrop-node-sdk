/** Runs the example against a small stand-in for practice mode, which refuses a step out of order. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { answerOf, operationsOf, readContract } from "../contract/generate.mjs";
import { apiError, ok, stubServer, TEST_KEY } from "./support/stub-server.mjs";

const EXAMPLE = fileURLToPath(new URL("../examples/courier/practice-job.mjs", import.meta.url));
const run = promisify(execFile);
const examples = Object.fromEntries(
    operationsOf(readContract()).map(({ name, operation }) => [
        name,
        answerOf(operation).example.data,
    ]),
);

/** A practice job with one pickup and `drops` drop-offs. */
function practiceServer(drops) {
    const jobId = examples.createPracticeJob.jobId;
    const riderId = examples.listJobRequests.items[0].offers[0].riderId;
    const [template] = examples.getJob.stops;
    const stops = Array.from({ length: drops + 1 }, (_, i) => ({
        ...template,
        id: `stop-${i}`,
        kind: i === 0 ? "PICKUP" : "DROPOFF",
        position: i + 1,
        codeRequired: true,
    }));
    const place = (i) => ({ lat: 6 + i / 10, lon: 3 });
    let taken = false;
    let arrived = false;
    let next = 0;

    const job = () => ({
        ...examples.getJob,
        id: jobId,
        riderId,
        status: next < stops.length ? "IN_TRANSIT" : "DELIVERED",
        nextStopId: stops[next]?.id ?? null,
        stops,
        practice: { ...examples.listJobRequests.items[0].practice, dropoffCode: "0482", standHere: place(next) },
    });
    const finish = () => {
        next++;
        arrived = false;
        return ok({});
    };
    const conflict = () => apiError(409, "STOP_TRANSITION_CONFLICT");

    return ({ method, path, json }) => {
        const call = `${method} ${path.replace("/api/courier", "").replace(jobId, "{job}")}`;
        const stop = stops[next];
        const here = json?.riderId === riderId && json.location?.lat === place(next).lat;
        switch (call) {
            case "GET /me": return ok(examples.getCourierAccount);
            case "POST /practice/jobs": return ok(examples.createPracticeJob, 201);
            case "GET /jobs/requests": return ok(examples.listJobRequests);
            case "POST /jobs/{job}/accept":
                taken = json.riderId === riderId;
                return ok({ status: "ASSIGNED", payBy: null, job: null });
            case "GET /jobs/{job}": return taken ? ok(job()) : apiError(404, "JOB_NOT_FOUND");
            case `POST /stops/${stop?.id}/arrive`:
                arrived = here;
                return here ? ok({}) : apiError(422, "TOO_FAR_FROM_STOP");
            case `GET /stops/${stop?.id}/pickup-code`:
                return arrived ? ok(examples.getPickupCode) : conflict();
            case "POST /practice/jobs/{job}/events":
                return arrived && next === 0 && json.event === "sender_confirms_pickup" ? finish() : conflict();
            case `POST /stops/${stop?.id}/complete`:
                return arrived && here && next > 0 && json.code === "0482" ? finish() : conflict();
            case "GET /practice/events": return ok(examples.listPracticeEvents);
            default: return apiError(404, "NOT_FOUND");
        }
    };
}

const start = (baseUrl, ...args) =>
    run(process.execPath, [EXAMPLE, ...args], {
        env: { ...process.env, WAYSDROP_COURIER_KEY: TEST_KEY, WAYSDROP_COURIER_BASE_URL: baseUrl },
    });

for (const [scenario, drops] of [["simple", 1], ["three_drops", 3]]) {
    test(`the example runs a whole ${scenario} job, and shows no code or key`, async (t) => {
        const { baseUrl } = await stubServer(t, practiceServer(drops));
        const { stdout, stderr } = await start(baseUrl, scenario);
        assert.equal(stderr, "");
        assert.match(stdout, /PICKUP 1 done/);
        assert.equal(stdout.match(/DROPOFF \d done/g).length, drops);
        assert.match(stdout, /The job is DELIVERED/);
        for (const secret of ["0482", TEST_KEY]) assert.ok(!stdout.includes(secret));
    });
}

test("the example says what to do when a call fails", async (t) => {
    const { baseUrl } = await stubServer(t, () => apiError(401, "API_KEY_REVOKED"));
    const err = await start(baseUrl).then(() => assert.fail(), (e) => e);
    assert.equal(err.code, 1);
    assert.match(err.stderr, /getCourierAccount: .*\(API_KEY_REVOKED\)\nWhat to do about/);
});
