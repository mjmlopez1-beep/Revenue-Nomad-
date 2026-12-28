/**
 * The link of a described company on Revenue Nomad's page (lib/card): a one-day code in place of the company's public id,
 * since that id alone gives its logo (GET /api/logo/<id>, no sign-in).
 *
 *   /?sig=<day>&pick=<code>
 *
 * The code is the company's public id and when it ends, sealed with AES-256-GCM. The member it was made for is not in it: they
 * are part of what it is sealed with, so it opens for them signed in, and for anyone else it is noise. Nothing is stored. It
 * ends PICK_LATE_HOURS after the UTC day it was made on, so a page left open over midnight still works. The app asks POST
 * /api/pick what it opens (app/pickLink.ts). The key is its own, made from the server's secret with its own label: it is no
 * other key of Merlin's, and none can be worked out from it. With no secret set there is no code (null).
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { tableInternals as T } from "../table";

const DAY = 86_400_000;
export const PICK_LATE_HOURS = 6;
/** Every code is as long as the next: the id is padded to this many bytes. */
const ID_BYTES = 32;

let own: Buffer | null = null;
const key = (): Buffer | null => (T.ID_KEY === "rn-dev-ids" ? null : (own ??= Buffer.from(hkdfSync("sha256", T.ID_KEY, "merlin", "rn-card-pick:v1", 32))));
const forWho = (memberId: string) => Buffer.from(`pick:v1:${memberId}`);

/** The code that opens this company (its public id) for this member, or null when none can be made. */
export function pickCode(memberId: string, companyPubId: string, nowMs: number): string | null {
  const k = key();
  const id = Buffer.from(companyPubId);
  if (!k || !id.length || id.length > ID_BYTES) return null;
  const plain = Buffer.alloc(4 + ID_BYTES);
  plain.writeUInt32BE(Math.floor(((Math.floor(nowMs / DAY) + 1) * DAY + PICK_LATE_HOURS * 3_600_000) / 1000));
  id.copy(plain, 4);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  c.setAAD(forWho(memberId));
  const sealed = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), sealed]).toString("base64url");
}

/** The public id of the company this code opens for this member now, or null: another member's, ended, or no code at all. */
export function openPick(code: unknown, memberId: string, nowMs: number): string | null {
  const k = key();
  if (!k || typeof code !== "string" || !/^[A-Za-z0-9_-]{86}$/.test(code)) return null;
  const raw = Buffer.from(code, "base64url");
  if (raw.length !== 12 + 16 + 4 + ID_BYTES) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12), { authTagLength: 16 });
    d.setAAD(forWho(memberId));
    d.setAuthTag(raw.subarray(12, 28));
    const plain = Buffer.concat([d.update(raw.subarray(28)), d.final()]);
    return plain.readUInt32BE(0) * 1000 > nowMs ? plain.subarray(4).toString().replace(/\0+$/, "") : null;
  } catch {
    return null;
  }
}
