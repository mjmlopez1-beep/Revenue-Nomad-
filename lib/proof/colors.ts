/** The colors of a public page: the client's for their own case study, the member's for everything that is the member's. Pure. */
import { contrastOf, mix, until, type PaperColors } from "../cases/color";
import type { Company } from "./types";

export interface SeamColors {
  /** The now side, the bar on it, and the words on that bar. */
  deep: string;
  bar: string;
  onBar: string;
  /** The before side, its bar, its words and its number. */
  pale: string;
  dim: string;
  dimInk: string;
  dimNum: string;
  ink: string;
  /** From the first step to the last. */
  steps: { bg: string; fg: string }[];
}
const readable = (bg: string, ink: string) => (contrastOf(bg, "#ffffff") >= 4.6 ? "#ffffff" : ink);

export function seamColors(c: PaperColors, steps: number): SeamColors {
  const pale = mix(c.c, "#ffffff", 0.9);
  const dim = mix(c.c, "#ffffff", 0.76);
  const n = Math.max(steps, 2);
  return {
    deep: c.c,
    bar: c.a,
    onBar: until(c.ink, c.a, "#000000", 4.6),
    pale,
    dim,
    dimInk: until(mix(c.ink, "#ffffff", 0.3), pale, "#000000", 4.6),
    dimNum: until(mix(c.ink, "#ffffff", 0.24), dim, "#000000", 4.6),
    ink: c.ink,
    steps: Array.from({ length: steps }, (_, i) => {
      const raw = mix(c.c, "#ffffff", 0.9 * (1 - i / (n - 1)));
      // A middle tint too light for white and too dark for the ink goes a little lighter.
      const bg = Math.max(contrastOf(raw, "#ffffff"), contrastOf(raw, c.ink)) >= 4.6 ? raw : until(raw, c.ink, "#ffffff", 4.6);
      return { bg, fg: readable(bg, c.ink) };
    }),
  };
}

export interface OwnColors {
  /** The band and the button on white, and the words on both. */
  c: string;
  onC: string;
  /** The button on the band, and an "after" bar in a list of case studies. */
  a: string;
  onA: string;
  /** Quiet: a wash, a "before" bar and its number. */
  wash: string;
  dim: string;
  dimNum: string;
}
const PLAIN = { c: "#10261f", a: "#ffffff" };
/** The member's two colors made readable. No company, or none given: ink and white. */
export function ownColors(co: Pick<Company, "c" | "a"> | null): OwnColors {
  const c = until(co?.c || PLAIN.c, "#ffffff", "#000000", 7);
  let a = co?.a || PLAIN.a;
  // The second color must be seen on the first one. If it can't be, white is.
  if (contrastOf(a, c) < 3) a = until(a, c, "#ffffff", 3);
  const dim = mix(c, "#ffffff", 0.87);
  return { c, onC: "#ffffff", a, onA: contrastOf(a, c) >= 4.5 ? c : contrastOf(a, "#0b1210") >= 4.5 ? "#0b1210" : "#ffffff", wash: mix(c, "#ffffff", 0.93), dim, dimNum: until(mix(c, "#ffffff", 0.25), dim, "#000000", 4.6) };
}
/** An "after" bar on white: the second color, unless it would not be seen there. */
export const barOf = (o: OwnColors): { bg: string; fg: string } => (contrastOf(o.a, "#ffffff") >= 1.25 ? { bg: o.a, fg: o.onA } : { bg: o.c, fg: o.onC });
