/**
 * The logo of the card's named company (lib/card): whether Merlin has it, and the color to put behind it. Merlin's own copy is
 * asked (lib/logo.ts), as GET /api/logo/<id> does, for LOGO_WAIT_MS at most: a logo still being looked up is left out
 * today, and the look-up goes on for the next time.
 */
import { BUSY, RETRY_LATER, logoImage, type Img } from "../logo";
import { loadSharp } from "../picture";
import { logoDomain } from "../table";

const LOGO_WAIT_MS = 700;
const WHITE = "#FFFFFF";
const DARK = "#0F172B";

/** "#FFFFFF", or a dark tile for a pale logo with a see-through background, which a white one would hide. */
export async function tileFor(img: Img): Promise<string> {
  try {
    const sharp = await loadSharp();
    if (!sharp) return WHITE;
    const { data } = await sharp(Buffer.from(img.body), { limitInputPixels: 4_000_000, animated: false }).resize(48, 48, { fit: "inside" }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let clear = 0;
    let ink = 0;
    let light = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] < 128) {
        clear++;
        continue;
      }
      ink++;
      light += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    return ink && clear / (clear + ink) > 0.1 && light / ink > 205 ? DARK : WHITE;
  } catch {
    return WHITE;
  }
}

/** The color behind this company's logo, or null when Merlin has no logo to show. `publicId` as the member's table has it. */
export async function iconFor(publicId: string, waitMs = LOGO_WAIT_MS): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = (async () => {
    const domain = await logoDomain(publicId);
    const img = domain ? await logoImage(domain) : null;
    return img && img !== BUSY && img !== RETRY_LATER ? tileFor(img) : null;
  })().catch(() => null);
  try {
    return await Promise.race([look, new Promise<null>((done) => (timer = setTimeout(() => done(null), waitMs)))]);
  } finally {
    clearTimeout(timer);
  }
}
