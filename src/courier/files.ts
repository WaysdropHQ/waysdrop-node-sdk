import { readImage, type ImageFile } from "../files.js";
import { CourierError } from "./errors.js";

/**
 * An image to upload: its bytes, a `Blob`, a stream, or `{ path }` for a file
 * on this computer. JPG, PNG, WebP or AVIF, up to 9 MB.
 */
export type CourierFile = ImageFile;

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
    const image = await readImage(
        file,
        () =>
            new CourierError({
                operation,
                code: "UPLOAD_TOO_LARGE",
                message: "The file is over 9 MB. It was not sent.",
                nextStep: "Make it smaller and send it again.",
            }),
    );
    form.set("file", image, "image");
    return form;
}
