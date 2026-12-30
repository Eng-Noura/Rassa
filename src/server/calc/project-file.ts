// The project file: the project's rows, signed and gzipped. Only a file this installation wrote is accepted,
// because the rows name stored files and shared records that a hand-edited file could point anywhere.
import { createHmac, timingSafeEqual } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

const sign = (data: string, secret: string) => createHmac("sha256", secret).update(`rassa-project-1:${data}`).digest("hex");

export function packProject(source: unknown, secret: string): Buffer {
  const data = JSON.stringify(source);
  return gzipSync(JSON.stringify({ sig: sign(data, secret), data }));
}

/** null = not a project file of this installation, or changed after it was written. */
export function unpackProject<T>(file: Buffer, secret: string): T | null {
  try {
    const { sig, data } = JSON.parse(gunzipSync(file, { maxOutputLength: 200 * 1024 * 1024 }).toString("utf8")) as { sig: string; data: string };
    const good = Buffer.from(sign(data, secret));
    const given = Buffer.from(String(sig));
    return good.length === given.length && timingSafeEqual(good, given) ? (JSON.parse(data) as T) : null;
  } catch {
    return null;
  }
}
