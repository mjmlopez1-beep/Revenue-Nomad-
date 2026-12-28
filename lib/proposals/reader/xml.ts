/**
 * The XML inside Word and PowerPoint files, walked one tag at a time in a single pass, so a broken or
 * hostile file takes no longer than its length. Nothing in it is run or fetched. Pure.
 */
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
/** The characters a piece of XML text stands for. A code that is no character is left out. */
export const plainXml = (s: string): string =>
  s.includes("&")
    ? s.replace(/&(#x[0-9a-f]{1,8}|#\d{1,8}|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
        if (e[0] !== "#") return ENT[e.toLowerCase()];
        const c = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : "";
      })
    : s;
/** One attribute of a tag, by its whole name ("w:val"). */
export function attr(tag: string, name: string): string | undefined {
  const key = `${name}="`;
  let i = tag.indexOf(key);
  while (i > 0 && !/\s/.test(tag[i - 1])) i = tag.indexOf(key, i + 1);
  if (i <= 0) return undefined;
  const from = i + key.length;
  const to = tag.indexOf('"', from);
  return to < 0 ? undefined : plainXml(tag.slice(from, to));
}
export interface Walker {
  /** `tag` is everything between the brackets; `closed` when it holds nothing ("<w:tab/>"). */
  open(name: string, tag: string, closed: boolean): void;
  close(name: string): void;
  text?(t: string): void;
}
export function walk(x: string, on: Walker) {
  let i = 0;
  while (i < x.length) {
    const lt = x.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) on.text?.(x.slice(i, lt));
    if (x.startsWith("<!--", lt)) {
      const e = x.indexOf("-->", lt + 4);
      if (e < 0) break;
      i = e + 3;
      continue;
    }
    if (x.startsWith("<![CDATA[", lt)) {
      const e = x.indexOf("]]>", lt + 9);
      if (e < 0) break;
      i = e + 3;
      continue;
    }
    const gt = x.indexOf(">", lt + 1);
    if (gt < 0) break;
    i = gt + 1;
    const c = x[lt + 1];
    if (c === "?" || c === "!") continue;
    if (c === "/") {
      on.close(x.slice(lt + 2, gt).trim());
      continue;
    }
    const closed = x[gt - 1] === "/";
    const tag = x.slice(lt + 1, closed ? gt - 1 : gt);
    let n = 0;
    while (n < tag.length && tag.charCodeAt(n) > 32) n++;
    on.open(tag.slice(0, n), tag, closed);
  }
}
