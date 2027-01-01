/**
 * A table answer's ETag (GET /api/table): a hash of the answer without its version, so an unchanged table is a 304.
 * A table is tens of MB of text, and hashing it in one piece held the server's one thread for about 100 ms a request
 * (2026-12-10). etagOfSliced reads it a piece at a time and gives the thread back between pieces: the same tag.
 */
import { createHash } from "crypto";
import { giveWay } from "./stateCopy";

const marker = (version: string) => `"version":${JSON.stringify(version)}`;

export const etagOf = (body: string, version: string) => `"v1-${createHash("sha1").update(version ? body.split(marker(version)).join("") : body).digest("base64url")}"`;

/** etagOf in pieces of `step` characters, never cut between the two halves of one character. */
export async function etagOfSliced(body: string, version: string, step = 1 << 19, wait: () => Promise<void> | void = () => giveWay()): Promise<string> {
  const h = createHash("sha1");
  for (const part of version ? body.split(marker(version)) : [body]) {
    for (let i = 0; i < part.length; ) {
      let j = Math.min(part.length, i + Math.max(1, step));
      if (j < part.length && (part.charCodeAt(j) & 0xfc00) === 0xdc00) j++;
      h.update(part.slice(i, j), "utf8");
      i = j;
      await wait();
    }
  }
  return `"v1-${h.digest("base64url")}"`;
}
