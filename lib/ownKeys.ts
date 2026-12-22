/**
 * Own keys only: JSON from outside (a request, a file, another service) and the saved state are read through here. "__proto__"
 * is never a name a person gives, so it is dropped wherever it is a key. Every other word is an ordinary key and is kept
 * ("constructor" may be a proposal's own field, or the end of a profile link). A record kept by words a person or a website
 * chose is read with ownOf, so a word it does not hold reads as nothing. scripts/test-own-keys.mts checks both.
 */
const DROPPED = "__proto__";
/** Words every plain object answers to, or a function does: a change's draft (lib/cow.ts) reads one it does not hold as nothing. */
const SHARED_WORDS: ReadonlySet<string> = new Set([DROPPED, "constructor", "prototype"]);
export const sharedWord = (k: string): boolean => SHARED_WORDS.has(k);

/** A record's own value under a key chosen outside, or undefined: never what every object has under that word. */
export const ownOf = <T>(o: Record<string, T> | null | undefined, k: string): T | undefined => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

/** An id a request chose may name a step or a field only when no object answers to it already. */
export const freeId = (id: string): boolean => !sharedWord(id) && !(id in {});

/** Takes that key out at any depth (in place: the value was just read). Returns how many went. */
function dropFrom(x: unknown): number {
  let n = 0;
  const next: unknown[] = [x];
  while (next.length) {
    const v = next.pop();
    if (v === null || typeof v !== "object") continue;
    if (Array.isArray(v)) {
      for (const y of v) if (y !== null && typeof y === "object") next.push(y);
      continue;
    }
    if (Object.hasOwn(v, DROPPED)) {
      delete (v as Record<string, unknown>)[DROPPED];
      n++;
    }
    for (const k of Object.keys(v)) next.push((v as Record<string, unknown>)[k]);
  }
  return n;
}

/** The same value without that key, at any depth. */
export function ownKeys<T>(x: T): T {
  dropFrom(x);
  return x;
}

/** JSON.parse, own keys only. The text is searched first, so a large state with none of them costs no walk. */
export function parseOwn(text: string): any {
  const x = JSON.parse(text);
  return mayHold(text) ? ownKeys(x) : x;
}
const mayHold = (text: string) => text.includes('__proto__"') || (text.includes("\\u00") && /\\u00[2-7]/.test(text));

/** What was last said of each file: one read again and again says it once. */
const said = new Map<string, string>();
/**
 * parseOwn for a file whose records are ours (the saved state, the member seed): when a key was dropped, one log line says how
 * many and in which top-level parts. Never a key or a value.
 */
export function parseKept(text: string, what: "state" | "seed"): any {
  const x: unknown = JSON.parse(text);
  if (!mayHold(text) || x === null || typeof x !== "object") return x;
  const parts: string[] = [];
  let n = 0;
  if (Object.hasOwn(x, DROPPED)) {
    delete (x as Record<string, unknown>)[DROPPED];
    n++;
    parts.push("(top)");
  }
  for (const [part, v] of Object.entries(x)) {
    const gone = dropFrom(v);
    n += gone;
    if (gone) parts.push(part);
  }
  const line = n ? `own-keys: ${n} dropped as the ${what} was read, in ${parts.sort().join(", ")}` : "";
  if (line && said.get(what) !== line) console.warn(line);
  said.set(what, line);
  return x;
}

/** A request's JSON body, own keys only. Throws as req.json() does. */
export const bodyOf = async (req: { text(): Promise<string> }): Promise<any> => parseOwn(await req.text());
