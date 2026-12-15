import "server-only";
import { ApiError, errors } from "./http";

/** Reads a request body into memory, refusing it as soon as it exceeds `maxBytes`. */
export async function readBodyCapped(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw errors.tooLarge(`The upload exceeds ${formatLimit(maxBytes)}.`);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw errors.tooLarge(`The upload exceeds ${formatLimit(maxBytes)}.`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export type MultipartUpload = {
  file: Uint8Array;
  fields: Record<string, string>;
};

/**
 * Parses a multipart/form-data body with one file field named `file` and plain text fields.
 * The whole body is size-capped before parsing; the original file name is discarded.
 */
export async function readMultipart(request: Request, maxBytes: number): Promise<MultipartUpload> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) {
    throw new ApiError(415, "unsupported_media_type", "Send the file as multipart/form-data.");
  }
  const body = await readBodyCapped(request, maxBytes);
  let form: FormData;
  try {
    form = await new Response(body as BodyInit, { headers: { "content-type": type } }).formData();
  } catch {
    throw errors.badRequest("The upload could not be read as a form.");
  }
  let file: Uint8Array | null = null;
  const fields: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") {
      if (name in fields) throw errors.badRequest(`Field "${name.slice(0, 40)}" was sent twice.`);
      fields[name] = value;
    } else if (name === "file" && file === null) {
      file = new Uint8Array(await value.arrayBuffer());
    } else {
      throw errors.badRequest('Send exactly one file, in the field named "file".');
    }
  }
  if (!file) throw errors.validation([{ path: "file", message: "Choose a CSV file to upload." }]);
  return { file, fields };
}

function formatLimit(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / (1024 * 1024))} MB` : `${bytes} bytes`;
}
