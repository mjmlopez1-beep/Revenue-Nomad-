/**
 * A logo the member uploads (server only): told by its bytes and never by its name, drawn again (./picture.ts), so nothing in
 * the file but the picture is kept, and measured the way a logo found on a website is.
 */
import { sniffIcon } from "../../about/fetch";
import { canDraw, drawAny, grounds, isDrawing } from "./picture";
import { LOGO_FILE_MAX, LOGO_TOO_BIG, type BrandLogo } from "./types";

export const LOGO_UNREAD = "Merlin can't open that file. Save the logo as a PNG or SVG and try again.";

export const LOGO_UNDRAWN = "Merlin can't draw that file. Save the logo as a PNG and try again.";

/** The logo ready to use, or the sentence that says what to do instead. */
export async function uploadedLogo(bytes: Uint8Array): Promise<BrandLogo | { problem: string }> {
  if (bytes.length > LOGO_FILE_MAX) return { problem: LOGO_TOO_BIG };
  if (!bytes.length || !(await canDraw())) return { problem: LOGO_UNREAD };
  const type = sniffIcon(bytes);
  const d = await drawAny(bytes, type);
  if (!d) return { problem: isDrawing(bytes) ? LOGO_UNDRAWN : LOGO_UNREAD };
  return { id: "up", src: d.src, w: d.w, h: d.h, ...grounds(d), mark: !d.letters && !d.photo, from: "upload", colors: d.colors.slice(0, 6), ...(d.inner ? { inner: d.inner } : {}), ...(d.box ? { box: d.box } : {}), ...(d.photo ? { photo: true } : {}) };
}
