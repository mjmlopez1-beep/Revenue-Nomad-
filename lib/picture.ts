/**
 * A member's picture (Settings, Your picture): pick a Nomad variant, upload a headshot, or use
 * their company's logo. lib/pictureCore.ts says where each shows.
 *
 * A headshot is checked by its bytes (JPEG, PNG or WebP, whatever the name or type says), up to
 * PHOTO_MAX_BYTES, then decoded, turned upright, cropped to a square from its middle and resized
 * to PHOTO_PX, and written again as WebP with no metadata (no EXIF, no location, no camera). Only
 * that copy is kept, on the data volume next to the member's saved signature
 * (RN_DATA_DIR/members/<member id>/picture.webp, 0700 folder, 0600 file): never in the state, the
 * repo or the export, copied to the backup bucket with the member's other files (lib/backup.ts),
 * and deleted with the account's personal data (lib/account.ts). Nothing is sent anywhere: no face
 * detection, no outside service. Served by app/api/picture/[id] to signed-in members, and only for
 * a member whose name the viewer can see.
 *
 * The logo is the company's own-site logo (/api/logo, lib/logo.ts), for a company the member holds
 * a seat at. Nothing else is fetched.
 */
import { createHash, randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { avIndexOk } from "./avatar";
import { photoShows, picFor, type StoredPicture } from "./pictureCore";
import { limited } from "./rateLimit";
import { DATA_DIR, loadSeed, loadState, memberByToken, tableInternals as T, type State } from "./table";
import type { Pic } from "./tableTypes";

/** The largest headshot a member can upload. */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** The side of the square kept. */
export const PHOTO_PX = 256;
/** Uploads a member can make in an hour. */
export const PHOTO_PER_HOUR = 10;
/** Pixels a picture may have before it is refused undecoded (a guard against decompression bombs). */
const MAX_PIXELS = 40_000_000;

export const PIC_WORDS = {
  type: "Use a JPG, PNG or WebP photo.",
  big: "That photo is over 2 MB. Pick a smaller one.",
  empty: "The photo didn't come through. Try again.",
  bad: "That photo can't be read. Try another one.",
  busy: "That's a lot of uploads in one hour. Try again later.",
  off: "Uploading a photo isn't working right now. Pick an avatar for now.",
  noSeat: "Add the company as one of your seats first, then use its logo.",
  signedOut: "You're signed out. Sign in again to change your picture.",
} as const;

export class PictureProblem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** What the bytes are, read from their first bytes: JPEG, PNG, WebP, or nothing Merlin takes. */
export function sniffImage(b: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP") return "webp";
  return null;
}

type SharpFn = typeof import("sharp");
let sharpP: Promise<SharpFn | null> | null = null;
/** sharp, from Next's own dependencies; null where it can't load (uploads then say so). */
export const loadSharp = () =>
  (sharpP ??= import("sharp")
    .then((m) => ((m as unknown as { default?: SharpFn }).default ?? (m as unknown as SharpFn)))
    .catch(() => null));

/** A headshot as uploaded, made into the kept copy: square, PHOTO_PX, WebP, no metadata. Throws PictureProblem with the words to show. */
export async function processHeadshot(input: Uint8Array): Promise<Buffer> {
  if (!input.length) throw new PictureProblem(PIC_WORDS.empty);
  if (input.length > PHOTO_MAX_BYTES) throw new PictureProblem(PIC_WORDS.big, 413);
  if (!sniffImage(input)) throw new PictureProblem(PIC_WORDS.type, 415);
  const sharp = await loadSharp();
  if (!sharp) throw new PictureProblem(PIC_WORDS.off, 503);
  try {
    return await sharp(Buffer.from(input), { failOn: "error", limitInputPixels: MAX_PIXELS, animated: false })
      .rotate()
      .resize(PHOTO_PX, PHOTO_PX, { fit: "cover", position: "centre" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new PictureProblem(PIC_WORDS.bad);
  }
}

/* ---------- the file ---------- */

const MEMBER = /^[A-Za-z0-9_-]{1,64}$/;
export const photoFile = (memberId: string) => {
  if (!MEMBER.test(memberId)) throw new Error("bad member id");
  return path.join(DATA_DIR, "members", memberId, "picture.webp");
};
async function putPhoto(memberId: string, bytes: Uint8Array): Promise<void> {
  const file = photoFile(memberId);
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    await fs.writeFile(tmp, bytes, { mode: 0o600 });
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}
export const readPhoto = (memberId: string): Promise<Buffer | null> => (MEMBER.test(memberId) ? fs.readFile(photoFile(memberId)).catch(() => null) : Promise.resolve(null));
export const removePhoto = (memberId: string) => (MEMBER.test(memberId) ? fs.rm(photoFile(memberId), { force: true }).catch(() => {}) : Promise.resolve());

/* ---------- the member's own ---------- */

const meOf = async (token: string | null) => {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) throw new PictureProblem(PIC_WORDS.signedOut, 401);
  return { seed, s, me };
};

/** The companies whose logo the member may use: where they hold a seat, the current ones first. Public ids and names. */
async function seatCompanies(token: string | null): Promise<{ id: string; internal: string; name: string; now: boolean }[]> {
  const { seed, s, me } = await meOf(token);
  const { memberSeatCompanies } = await import("./fractionals");
  return memberSeatCompanies(seed, s, me).map((c) => ({ ...c, id: T.pubId(c.internal) }));
}

export interface PictureView {
  pic: Pic;
  kind: "default" | "set" | "photo" | "logo";
  /** The company whose logo it is, when it is one. */
  logoOf?: string;
  /** Companies the member holds a seat at, current first, whose logo they may use. */
  cos: { id: string; name: string; now: boolean }[];
}

const viewOf = (s: State, memberId: string, cos: { id: string; internal: string; name: string; now: boolean }[]): PictureView => {
  const p = s.profiles[memberId]?.picture as StoredPicture | undefined;
  const logoCo = p?.kind === "logo" ? cos.find((c) => c.internal === p.co) : undefined;
  return {
    pic: picFor(p, memberId, true, T.pubId),
    kind: !p ? "default" : p.kind,
    ...(logoCo ? { logoOf: logoCo.name } : {}),
    cos: cos.map(({ id, name, now }) => ({ id, name, now })),
  };
};

export async function getMyPicture(token: string | null): Promise<PictureView> {
  const { s, me } = await meOf(token);
  return viewOf(s, me.id, await seatCompanies(token));
}

async function setStored(token: string | null, next: StoredPicture | null): Promise<void> {
  const { seed } = await meOf(token);
  await T.mutate((s) => {
    const me = memberByToken(seed, token, s);
    if (!me) throw new PictureProblem(PIC_WORDS.signedOut, 401);
    const p = { ...(s.profiles[me.id] ?? {}) };
    if (next) p.picture = next;
    else delete p.picture;
    s.profiles[me.id] = p;
  });
}

/** Pick a Nomad variant (null: back to the one their id picks). */
export async function pickAvatar(token: string | null, n: number | null): Promise<PictureView> {
  const { me } = await meOf(token);
  if (n !== null && !avIndexOk(n)) throw new PictureProblem("Pick one of the avatars shown.");
  await setStored(token, n === null ? null : { kind: "set", n });
  await removePhoto(me.id);
  return getMyPicture(token);
}

/** Use the logo of a company they hold a seat at (its public id). */
export async function useCompanyLogo(token: string | null, companyPub: string): Promise<PictureView> {
  const { me } = await meOf(token);
  const co = (await seatCompanies(token)).find((c) => c.id === String(companyPub ?? ""));
  if (!co) throw new PictureProblem(PIC_WORDS.noSeat);
  await setStored(token, { kind: "logo", co: co.internal });
  await removePhoto(me.id);
  return getMyPicture(token);
}

/** Upload a headshot: checked, cropped, resized and stripped (processHeadshot), then kept. */
export async function uploadHeadshot(token: string | null, bytes: Uint8Array): Promise<PictureView> {
  const { me } = await meOf(token);
  if (limited(`picture:${me.id}`, PHOTO_PER_HOUR, 60 * 60 * 1000)) throw new PictureProblem(PIC_WORDS.busy, 429);
  const out = await processHeadshot(bytes);
  await putPhoto(me.id, out);
  const v = createHash("sha256").update(out).digest("hex").slice(0, 12);
  await setStored(token, { kind: "photo", v });
  return getMyPicture(token);
}

/** Remove their picture: the headshot's file goes, and the Nomad their id picks shows again. */
export async function removeMyPicture(token: string | null): Promise<PictureView> {
  const { me } = await meOf(token);
  await setStored(token, null);
  await removePhoto(me.id);
  return getMyPicture(token);
}

/* ---------- someone else's headshot ---------- */

/**
 * The headshot of the member with public id `pub`, for the signed-in viewer behind `token`, or
 * null. Only while it is their picture, and only where the viewer sees their name: their own; or a
 * member who doesn't hide their name, hasn't closed their account, hasn't blocked either way, and
 * is in the Fractionals directory or already talks with the viewer.
 */
export async function photoFor(token: string | null, pub: string): Promise<Buffer | null> {
  const { seed, s, me } = await meOf(token);
  const idx = T.memberIndex(seed, s);
  const them = idx.all.find((m) => T.pubId(m.id) === pub);
  if (!them) return null;
  const prof = s.profiles[them.id];
  if (prof?.picture?.kind !== "photo") return null;
  if (them.id !== me.id && !photoShows(s, them.id, me.id)) return null;
  return readPhoto(them.id);
}
