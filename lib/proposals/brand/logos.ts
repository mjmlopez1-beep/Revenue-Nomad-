/**
 * A logo is kept once and pointed at (server only). A proposal, each time it was shared, its copies and the member's own firm's
 * look hold "logo:<member>/<fingerprint>"; the picture itself is one file in the member's own folder on the data volume
 * (members/<id>/logos/<fingerprint>), so it is backed up once with their other files (lib/backup.ts) and goes with them when
 * their account is closed (lib/proposals/files.ts removeMemberFiles). The fingerprint stands in a sent page's hash, as the
 * picture did. A pointer never leaves the server: what is answered holds the picture, or the name in letters when it is gone.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, promises as fs } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../../table";
import type { Client3 } from "../p3/types";
import type { BrandPicks, KeptLook, PageBrand } from "./types";

const POINT = /^logo:([A-Za-z0-9_-]{1,64})\/([0-9a-f]{40})$/;
const PICTURE = /^data:image\/(png|svg\+xml|jpeg|webp);base64,/;
/** A logo nobody points at any more is kept this long: an older copy of the state may still name it. */
const SPARE_MS = 31 * 24 * 60 * 60 * 1000;
/** Pictures held in memory, in letters. */
const HOLD_MOST = 4_000_000;

const folder = (member: string) => path.join(DATA_DIR, "members", member, "logos");
const prints = new Map<string, string>();
let held = 0;
function hold(at: string, src: string) {
  if (prints.has(at)) return;
  prints.set(at, src);
  held += src.length;
  for (const [k, v] of prints) {
    if (held <= HOLD_MOST || k === at) break;
    prints.delete(k), (held -= v.length);
  }
}
/** Tests: forget what memory holds. */
export const forgetLogos = (): void => void (prints.clear(), (held = 0));

/** Which picture this is, whether it is written out or pointed at. */
export const printOf = (src: string): string => POINT.exec(src)?.[2] ?? createHash("sha256").update(src).digest("hex").slice(0, 40);
/** Keeps the picture and gives its pointer. When it cannot be kept, the picture itself: a page never loses its logo to a full disk. */
export function pack(member: string, src: string): string {
  if (POINT.exec(src)?.[1] === member || !/^[A-Za-z0-9_-]{1,64}$/.test(member)) return src;
  const picture = unpack(src);
  if (!picture) return src;
  const print = printOf(src);
  const at = `logo:${member}/${print}`;
  const file = path.join(folder(member), print);
  try {
    if (!existsSync(file)) {
      mkdirSync(folder(member), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, picture, { mode: 0o600 });
      renameSync(tmp, file);
    }
    hold(at, picture);
    return at;
  } catch {
    return picture;
  }
}
/** The picture itself, or null when it is gone. */
export function unpack(src: string): string | null {
  const m = POINT.exec(src);
  if (!m) return PICTURE.test(src) ? src : null;
  const had = prints.get(src);
  if (had) return had;
  try {
    const picture = readFileSync(path.join(folder(m[1]), m[2]), "utf8");
    if (!PICTURE.test(picture)) return null;
    hold(src, picture);
    return picture;
  } catch {
    return null;
  }
}

const onPage = (p: PageBrand, one: (src: string) => string | null): PageBrand => {
  if (!p.logo) return p;
  const src = one(p.logo.src);
  return { ...p, logo: src ? { ...p.logo, src } : null, ...(src ? {} : { strip: false }) };
};
export function onPicks(p: BrandPicks, one: (src: string) => string | null): BrandPicks {
  if (!p.upload) return p;
  const src = one(p.upload.src);
  if (src) return { ...p, upload: { ...p.upload, src } };
  const { upload: _, logo, ...rest } = p;
  return { ...rest, ...(logo && logo !== "up" ? { logo } : {}) };
}
const onLook = (l: KeptLook, one: (src: string) => string | null): KeptLook => ({ ...l, picks: onPicks(l.picks, one), page: onPage(l.page, one), ...(l.other ? { other: onPage(l.other, one) } : {}) });
export const packLook = (member: string, l: KeptLook): KeptLook => onLook(l, (s) => pack(member, s));
export const unpackLook = (l: KeptLook): KeptLook => onLook(l, unpack);
/** A client's page as it is answered: its logo in it. */
export const shown = (c: Client3): Client3 => (c.brand.page ? { ...c, brand: { ...c.brand, page: onPage(c.brand.page, unpack) } } : c);

/** Removes the member's logos that nothing of theirs names any more and that are old enough. `state`: all that may name one, as text. */
export async function sweepLogos(member: string, state: string, nowMs = Date.now()): Promise<number> {
  let n = 0;
  for (const f of await fs.readdir(folder(member)).catch(() => [] as string[])) {
    if (/^[0-9a-f]{40}$/.test(f) && state.includes(f)) continue;
    const file = path.join(folder(member), f);
    const at = await fs.stat(file).catch(() => null);
    if (at && nowMs - at.mtimeMs > SPARE_MS) await fs.rm(file, { force: true }).then(() => n++, () => undefined);
  }
  return n;
}
