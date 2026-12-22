/**
 * Own keys only: JSON from outside (a request, a file, another service) and the saved state are read through here, so no
 * record ever carries a key that is a word of the language and not a name of ours. Such a key is dropped quietly, and an
 * existing state still opens. scripts/test-own-keys.mts checks that every door reads this way.
 */
const NOT_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/** True for a word that may be a key of a record kept here. */
export const okKey = (k: string): boolean => !NOT_KEYS.has(k);

/** The same value with those keys taken out, at any depth (in place: it was just read). */
export function ownKeys<T>(x: T): T {
  const next: unknown[] = [x];
  while (next.length) {
    const v = next.pop();
    if (v === null || typeof v !== "object") continue;
    if (Array.isArray(v)) {
      for (const y of v) if (y !== null && typeof y === "object") next.push(y);
      continue;
    }
    for (const k of Object.keys(v)) {
      if (NOT_KEYS.has(k)) delete (v as Record<string, unknown>)[k];
      else next.push((v as Record<string, unknown>)[k]);
    }
  }
  return x;
}

/** JSON.parse, own keys only. The text is searched first, so a large state with none of them costs no walk. */
export function parseOwn(text: string): any {
  const x = JSON.parse(text);
  const may = text.includes('__proto__"') || text.includes('constructor"') || text.includes('prototype"') || (text.includes("\\u00") && /\\u00[2-7]/.test(text));
  return may ? ownKeys(x) : x;
}

/** A request's JSON body, own keys only. Throws as req.json() does. */
export const bodyOf = async (req: { text(): Promise<string> }): Promise<any> => parseOwn(await req.text());
