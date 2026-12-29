/** `client.uploadImages`: photos of packages (`POST /file/bulk-upload`). */
import { readImage, type ImageFile } from "./files.js";

/**
 * One uploaded image: its address, or `{ error }` when this one could not be
 * saved (send that one again).
 */
export type UploadedImage = string | { error: "UPLOAD_FAILED" | (string & {}) };

export type UploadImagesResponse = {
    /** One entry per image, in the order you sent them. */
    urls: UploadedImage[];
};

const MAX_IMAGES = 7;
/** The server reads no further than this for the file's own type. */
const HEADER_BYTES = 4096;

const AVIF = ["avif", "avis"];
const HEIC = ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"];

/**
 * What the first bytes say the file is, by the server's own rules; its name
 * and stated type are never looked at. O(1): `header` is at most 4 KiB.
 */
function kindOf(header: Uint8Array): "accepted" | "heic" | "other" {
    const text = (from: number, to: number) =>
        String.fromCharCode(...header.subarray(from, to));
    if (text(0, 3) === "\xff\xd8\xff") return "accepted"; // JPG
    if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "accepted";
    if (["GIF87a", "GIF89a"].includes(text(0, 6))) return "accepted";
    if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "accepted";
    if (header.length < 16 || text(4, 8) !== "ftyp") return "other";

    // AVIF and HEIC share one container. It names its brand at 8, and the
    // ones it is compatible with from 16 to the end of the first box.
    const brand = text(8, 12);
    if (AVIF.includes(brand)) return "accepted";
    if (!HEIC.includes(brand)) return "other";
    if (brand === "mif1" || brand === "msf1") {
        const boxSize = new DataView(header.buffer, header.byteOffset).getUint32(0);
        const end = Math.min(header.length, Math.max(boxSize, 16));
        for (let at = 16; at + 4 <= end; at += 4) {
            if (AVIF.includes(text(at, at + 4))) return "accepted";
        }
    }
    return "heic";
}

/**
 * The form of an upload, checked against what the API takes. A `TypeError`
 * means nothing was sent. The files go without their names, which can say
 * something about a person. O(bytes).
 */
export async function imagesForm(files: readonly ImageFile[]): Promise<FormData> {
    if (!Array.isArray(files) || files.length < 1 || files.length > MAX_IMAGES) {
        throw new TypeError(
            `files must be a list of 1 to ${MAX_IMAGES} images. Nothing was sent.`,
        );
    }
    const form = new FormData();
    for (const [index, file] of files.entries()) {
        const refused = (why: string) =>
            new TypeError(`Image ${index + 1} ${why} Nothing was sent.`);
        const image = await readImage(file, () =>
            refused("is over 9 MB. Make it smaller."),
        );
        const header = await image.slice(0, HEADER_BYTES).arrayBuffer();
        const kind = kindOf(new Uint8Array(header));
        if (kind === "heic") {
            throw refused("is a HEIC photo (the iPhone format). Turn it into a JPG or PNG.");
        }
        if (kind === "other") {
            throw refused("is not a JPG, PNG, WebP, GIF or AVIF image.");
        }
        form.append("files", image, "image");
    }
    return form;
}
