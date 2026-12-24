import { createServer } from "node:http";

export const TEST_KEY = "wsc_test_" + "ab12".repeat(16);

/** An error body of the Courier API. */
export const apiError = (statusCode, code, details = {}, headers = {}) => ({
    status: statusCode,
    headers,
    body: {
        statusCode,
        correlationId: "0f9a6c1e-7b8d-4c2a-9e51-3d2f1a7b6c90",
        method: "POST",
        timestamp: "2026-12-24T10:20:00.000Z",
        path: "/api/courier/x",
        message: `Words about ${code}.`,
        details: { code, nextStep: `What to do about ${code}.`, ...details },
    },
});

export const ok = (data, status = 200) => ({
    status,
    body: { success: true, message: "OK", data },
});

/**
 * A real HTTP server that answers with `answer(request, index)`: `{ status,
 * headers, body }`, where a string body is sent as it is, or `"drop"` to cut
 * the connection, or `"hang"` to say nothing. It closes with the test.
 */
export async function stubServer(t, answer) {
    const requests = [];
    const server = createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks);
        const url = new URL(req.url, "http://stub");
        const type = req.headers["content-type"] ?? "";
        const request = {
            method: req.method,
            path: url.pathname,
            query: [...url.searchParams],
            headers: req.headers,
            raw,
            json: type.startsWith("application/json") ? JSON.parse(raw) : undefined,
            form: type.startsWith("multipart/form-data")
                ? await new Response(raw, { headers: { "Content-Type": type } }).formData()
                : undefined,
        };
        requests.push(request);
        const reply = await answer(request, requests.length - 1);
        if (reply === "hang") return;
        if (reply === "drop") return void req.socket.destroy();
        const { status = 200, headers = {}, body } = reply;
        res.writeHead(status, { "Content-Type": "application/json", ...headers });
        res.end(typeof body === "string" ? body : JSON.stringify(body));
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    return { requests, baseUrl: `http://127.0.0.1:${server.address().port}` };
}
