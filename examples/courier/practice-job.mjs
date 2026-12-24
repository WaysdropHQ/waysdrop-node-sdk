/**
 * One practice job, from request to delivered. It rings nobody and moves no
 * money. You need a test key: the company's owner makes one on the courier
 * website, under API.
 *
 *     export WAYSDROP_COURIER_KEY="wsc_test_..."
 *     node examples/courier/practice-job.mjs              # one drop-off
 *     node examples/courier/practice-job.mjs three_drops  # three of them
 */
import { CourierClient, isCourierError } from "@waysdrop/sdk/courier";

const courier = new CourierClient({
    apiKey: process.env.WAYSDROP_COURIER_KEY,
    baseUrl: process.env.WAYSDROP_COURIER_BASE_URL, // leave it out: only for a test server of your own
});

async function run(scenario) {
    const { company, livemode } = await courier.getCourierAccount();
    if (livemode) throw new Error("This is a live key. Use a test key here.");
    console.log(`Hello, ${company.name}`);

    // 1. A customer books a delivery. In real life you hear it from `job.requested`.
    const { jobId } = await courier.createPracticeJob({ scenario });

    // 2. Find the request, and a rider who can take it.
    const request = await findRequest(jobId);
    const [{ riderId, riderName }] = request.offers;
    console.log(`A request, for ${request.pay.amountMinor} ${request.pay.currency} (in the smallest unit)`);

    // 3. Accept it for that rider.
    const { status } = await courier.acceptJob(jobId, { riderId });
    if (status !== "ASSIGNED") throw new Error(`Now ${status}: the customer has to pay first.`);
    console.log(`${riderName} has the job`);

    // 4. Run it, stop by stop. `nextStopId` is null when the job is over.
    let job = await courier.getJob(jobId);
    while (job.object === "job" && job.nextStopId) {
        const stop = job.stops.find(({ id }) => id === job.nextStopId);
        await runStop(job, stop);
        console.log(`${stop.kind} ${stop.position} done`);
        job = await courier.getJob(jobId);
    }
    console.log(`The job is ${job.status}`);

    // 5. What your webhook address would have received.
    const { items } = await courier.listPracticeEvents();
    const ours = items.filter((event) => event.data.object.id === jobId).reverse();
    console.log(`Events: ${ours.map((event) => event.type).join(", ")}`);
}

async function findRequest(jobId) {
    for await (const request of courier.listJobRequests()) {
        if (request.id === jobId) return request;
    }
    throw new Error("The request is gone already. Run this again.");
}

async function runStop({ id: jobId, riderId, practice }, stop) {
    // In real life: where the rider's phone says they are.
    const location = practice.standHere;
    await courier.arriveAtStop(stop.id, { riderId, location });

    if (stop.kind === "PICKUP" && stop.codeRequired) {
        // The rider shows this code, and the sender confirms it. Never log it.
        await courier.getPickupCode(stop.id, { riderId });
        await courier.playPracticeEvent(jobId, { event: "sender_confirms_pickup" });
        return;
    }
    // At a drop-off the receiver tells the rider their code.
    const code = stop.codeRequired ? practice.dropoffCode : undefined;
    await courier.completeStop(stop.id, { riderId, location, code });
}

try {
    await run(process.argv[2] ?? "simple");
} catch (err) {
    if (!isCourierError(err)) throw err;
    console.error(`${err.operation}: ${err.message} (${err.code})`);
    console.error(err.nextStep);
    console.error(`For support: ${err.correlationId}`);
    process.exitCode = 1;
}
