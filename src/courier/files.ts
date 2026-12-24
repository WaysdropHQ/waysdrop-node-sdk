import { createReadStream } from "node:fs";
import { CourierError } from "./errors.js";

/**
 * An image to upload: its bytes, a `Blob`, a stream, or `{ path }` for a file
 * on this computer. JPG, PNG, WebP or AVIF, up to 9 MB.
 */
export type CourierFile =
    | Uint8Array
    | Blob
    | AsyncIterable<Uint8Array>
    | { readonly path: string };

const MAX_BYTES = 9 * 1024 * 1024;

const NOT_A_FILE =
    'file must be bytes, a Blob, a stream or { path: "photo.jpg" }';

const isPath = (file: CourierFile): file is { readonly path: string } =>
    typeof (file as { path?: unknown }).path === "string" &&
    !(Symbol.asyncIterator in file);

function chunksOf(file: CourierFile): AsyncIterable<unknown> {
    if (file instanceof Blob) {
        return file.stream() as unknown as AsyncIterable<unknown>;
    }
    if (isPath(file)) return createReadStream(file.path);
    if (Symbol.asyncIterator in file) return file;
    throw new TypeError(NOT_A_FILE);
}

/**
 * The whole file in memory, so that a retry can send it again. Stops reading
 * past 9 MB: an endless stream can't fill the memory. O(bytes).
 */
async function bytesOf(file: CourierFile, operation: string): Promise<Blob> {
    if (typeof file !== "object" || file === null) {
        throw new TypeError(NOT_A_FILE);
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    const add = (part: unknown) => {
        if (!(part instanceof Uint8Array)) {
            throw new TypeError("the file stream must give bytes, not text");
        }
        size += part.byteLength;
        if (size > MAX_BYTES) {
            throw new CourierError({
                operation,
                code: "UPLOAD_TOO_LARGE",
                message: "The file is over 9 MB. It was not sent.",
                nextStep: "Make it smaller and send it again.",
            });
        }
        parts.push(part);
    };
    if (file instanceof Uint8Array) add(file);
    else for await (const part of chunksOf(file)) add(part);
    return new Blob(parts);
}

/**
 * The form of an upload. The file goes last and without its name, which can
 * say something about a person.
 */
export async function uploadForm(
    operation: string,
    { file, ...fields }: { file: CourierFile } & Record<string, unknown>,
): Promise<FormData> {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) {
        if (value !== undefined) form.set(name, String(value));
    }
    form.set("file", await bytesOf(file, operation), "image");
    return form;
}
