/** Reading images from the caller, for every call that uploads one. */
import { createReadStream } from "node:fs";

/**
 * An image to upload: its bytes, a `Blob`, a stream, or `{ path }` for a file
 * on this computer.
 */
export type ImageFile =
    | Uint8Array
    | Blob
    | AsyncIterable<Uint8Array>
    | { readonly path: string };

const MAX_BYTES = 9 * 1024 * 1024;

const NOT_A_FILE =
    'file must be bytes, a Blob, a stream or { path: "photo.jpg" }';

const isPath = (file: ImageFile): file is { readonly path: string } =>
    typeof (file as { path?: unknown }).path === "string" &&
    !(Symbol.asyncIterator in file);

function chunksOf(file: ImageFile): AsyncIterable<unknown> {
    if (file instanceof Blob) {
        return file.stream() as unknown as AsyncIterable<unknown>;
    }
    if (isPath(file)) return createReadStream(file.path);
    if (Symbol.asyncIterator in file) return file;
    throw new TypeError(NOT_A_FILE);
}

/**
 * The whole file in memory, so that a retry can send it again. Past 9 MB it
 * stops reading and throws `tooLarge()`: an endless stream can't fill the
 * memory. O(bytes).
 */
export async function readImage(
    file: ImageFile,
    tooLarge: () => Error,
): Promise<Blob> {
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
        if (size > MAX_BYTES) throw tooLarge();
        parts.push(part);
    };
    if (file instanceof Uint8Array) add(file);
    else for await (const part of chunksOf(file)) add(part);
    return new Blob(parts);
}
