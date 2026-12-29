// `client.uploadImages`: what is sent, and what is refused before sending.
import test from "node:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { WaysdropClient, WaysdropError, isWaysdropError } from "../dist/index.js";
import { ok, stubServer } from "./support/stub-server.mjs";

const KEY = "wsp_staging_" + "a".repeat(64);
const MB = 1024 * 1024;
const bytes = (text) => Buffer.from(text, "latin1");
const JPG = bytes("\xff\xd8\xff\xe0 a photo");
/** An `ftyp` box: size, `ftyp`, brand, version, then the compatible brands. */
const ftyp = (brand, ...compatible) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(16 + 4 * compatible.length);
    return Buffer.concat([size, bytes(`ftyp${brand}\0\0\0\0${compatible.join("")}`), bytes("rest of the file")]);
};

async function setup(t, reply = () => ok({ urls: ["https://cdn.example/1"] })) {
    const { baseUrl, requests } = await stubServer(t, reply);
    return { client: new WaysdropClient({ apiKey: KEY, baseUrl, displayCurrency: "NGN" }), requests };
}
const sentBytes = async (request) =>
    Promise.all(request.form.getAll("files").map(async (f) => Buffer.from(await f.arrayBuffer())));

test("takes bytes, a Blob, a stream and a path, in order and without names", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "waysdrop-"));
    t.after(() => rm(dir, { recursive: true }));
    const path = join(dir, "ada-obi-passport.jpg");
    await writeFile(path, Buffer.concat([JPG, bytes("4")]));
    async function* stream() {
        yield JPG.subarray(0, 2); // the type is only known after the second part
        yield JPG.subarray(2);
        yield bytes("3");
    }
    const urls = ["https://cdn.example/1", { error: "UPLOAD_FAILED" }, "https://cdn.example/3", "https://cdn.example/4"];
    const { client, requests } = await setup(t, () => ok({ urls }));

    const answer = await client.uploadImages([
        new Uint8Array([...JPG, 0x31]),
        new Blob([JPG, "2"]),
        stream(),
        { path },
    ]);

    assert.deepEqual(answer, { urls });
    const [sent] = requests;
    assert.equal(sent.method, "POST");
    assert.equal(sent.path, "/file/bulk-upload");
    assert.deepEqual(sent.query, [["use", "delivery"]]);
    assert.equal(sent.headers["api-key"], KEY);
    assert.match(sent.headers["content-type"], /^multipart\/form-data; ?boundary=/);
    assert.deepEqual(await sentBytes(sent), ["1", "2", "3", "4"].map((n) => Buffer.concat([JPG, bytes(n)])));
    assert.ok(!sent.raw.includes("ada-obi"));
});

test("takes every type the API takes", async (t) => {
    const { client, requests } = await setup(t);
    await client.uploadImages([
        JPG,
        bytes("\x89PNG\r\n\x1a\n rest"),
        bytes("GIF87a rest"),
        bytes("GIF89a rest"),
        bytes("RIFF\0\0\0\0WEBPVP8 "),
        ftyp("avif"),
        ftyp("mif1", "miaf", "avif"),
    ]);
    assert.equal(requests[0].form.getAll("files").length, 7);
});

test("9 MB is taken; one byte more is refused before sending", async (t) => {
    const { client, requests } = await setup(t);
    const big = Buffer.alloc(9 * MB + 1);
    JPG.copy(big);
    await client.uploadImages([big.subarray(0, 9 * MB)]);
    assert.equal(requests.length, 1);
    await assert.rejects(client.uploadImages([JPG, big]), {
        name: "TypeError",
        message: "Image 2 is over 9 MB. Make it smaller. Nothing was sent.",
    });
    assert.equal(requests.length, 1);
});

test("an endless stream is not read to the end", { timeout: 5_000 }, async (t) => {
    const { client, requests } = await setup(t);
    let given = 0;
    async function* endless() {
        for (;;) {
            given += MB;
            yield new Uint8Array(MB);
        }
    }
    await assert.rejects(client.uploadImages([endless()]), TypeError);
    assert.equal(given, 10 * MB);
    assert.equal(requests.length, 0);
});

test("what the API refuses is refused before sending, with the reason", async (t) => {
    const { client, requests } = await setup(t);
    const HEIC = /^Image 1 is a HEIC photo.*JPG or PNG\. Nothing was sent\.$/;
    const NOT_IMAGE = /^Image 1 is not a JPG, PNG, WebP, GIF or AVIF image\. Nothing was sent\.$/;
    const COUNT = /^files must be a list of 1 to 7 images\. Nothing was sent\.$/;
    for (const [files, message] of [
        [[ftyp("heic")], HEIC],
        [[ftyp("mif1", "heic")], HEIC],
        [[ftyp("mif1")], HEIC],
        [[ftyp("isom")], NOT_IMAGE],
        [[bytes("%PDF-1.7 a paper")], NOT_IMAGE],
        [[bytes("<svg></svg>")], NOT_IMAGE],
        [[bytes("RIFF\0\0\0\0WAVE")], NOT_IMAGE],
        [[new Uint8Array(0)], NOT_IMAGE],
        [[], COUNT],
        [Array(8).fill(JPG), COUNT],
        [JPG, COUNT],
        [undefined, COUNT],
        [["photo.jpg"], /^file must be bytes/],
        [[null], /^file must be bytes/],
        [[{}], /^file must be bytes/],
    ]) {
        await assert.rejects(client.uploadImages(files), { name: "TypeError", message });
    }
    await assert.rejects(client.uploadImages([{ path: "/no/such/photo.jpg" }]), { code: "ENOENT" });
    assert.equal(requests.length, 0);
});

test("the API's own refusals are a WaysdropError, with or without a code", async (t) => {
    const replies = [
        { status: 413, body: { statusCode: 413, message: "File too large" } },
        { status: 415, body: { statusCode: 415, message: "HEIC", details: { code: "UPLOAD_HEIC_UNSUPPORTED" } } },
    ];
    const { client } = await setup(t, (_, i) => replies[i]);
    const failure = () => client.uploadImages([JPG]).catch((e) => e);
    const tooLarge = await failure();
    assert.ok(tooLarge instanceof WaysdropError);
    assert.deepEqual([tooLarge.statusCode, tooLarge.code], [413, undefined]);
    assert.ok(isWaysdropError(await failure(), "UPLOAD_HEIC_UNSUPPORTED"));
});
