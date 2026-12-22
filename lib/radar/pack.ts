/**
 * A large tree of plain data as lines of JSON, and back, a piece at a time (lib/radar/passFile.ts). Pure.
 *
 * The whole-table passes hold some 200,000 signals that share most of what they point at (a company's facts are one
 * object in all of its signals). Written as they stand they are 70 to 80 MB that must be read in one piece, over a
 * second of the thread. Here every object is one row, written once however often it is pointed at, after the ones it
 * points at: a list of its keys (shared by all objects with the same keys) and its values. Read back, an object shared before
 * is shared again, and the thread is handed on between pieces.
 */
const ROWS = 4000;

/** A row: [shape, ...values]. A value under a key marked "o" is the number of an earlier row. */
type Row = unknown[];
const ARRAY = 0;
const ARRAY_OF_ROWS = 1;
const MAP = 2;
const FIRST_SHAPE = 3;

export class NotPlain extends Error {}

/** The lines: each piece of rows with the shapes it brings, and last the root's row number. */
export async function pack(root: object, pause: () => Promise<void>): Promise<string[]> {
  const out: string[] = [];
  const ids = new Map<object, number>();
  const shapes = new Map<string, number>();
  let rows: Row[] = [];
  let fresh: string[] = [];
  let n = 0;
  const row = (r: Row): number => {
    rows.push(r);
    return n++;
  };
  const scalar = (v: unknown): unknown => {
    if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
    throw new NotPlain(typeof v);
  };
  const isObj = (v: unknown): v is object => typeof v === "object" && v !== null;
  /** One object's row, its children's first. */
  const add = (o: object): number => {
    const had = ids.get(o);
    if (had !== undefined) return had;
    let id: number;
    if (o instanceof Map) id = row([MAP, ...[...o].flatMap(([k, v]) => [scalar(k), isObj(v) ? add(v) : (() => { throw new NotPlain("map value"); })()])]);
    else if (Array.isArray(o)) {
      if (o.length && o.every(isObj)) id = row([ARRAY_OF_ROWS, ...o.map((x) => add(x as object))]);
      else id = row([ARRAY, ...o.map(scalar)]);
    } else {
      if (Object.getPrototypeOf(o) !== Object.prototype && Object.getPrototypeOf(o) !== null) throw new NotPlain("class");
      const vals: Row = [0];
      let key = "";
      const e = o as Record<string, unknown>;
      for (const k in e) {
        const v = e[k];
        if (v === undefined) continue;
        const child = isObj(v);
        key += `${child ? "o" : "s"}${k}\u0001`;
        vals.push(child ? add(v) : scalar(v));
      }
      let sh = shapes.get(key);
      if (sh === undefined) {
        shapes.set(key, (sh = shapes.size + FIRST_SHAPE));
        fresh.push(key);
      }
      vals[0] = sh;
      id = row(vals);
    }
    ids.set(o, id);
    return id;
  };
  const flush = async () => {
    out.push(JSON.stringify([fresh, rows]));
    rows = [];
    fresh = [];
    await pause();
  };
  // The root's long lists, a run at a time.
  const top: Record<string, number> = {};
  for (const [k, v] of Object.entries(root)) {
    if (!isObj(v)) throw new NotPlain("root");
    if (Array.isArray(v) && v.length > ROWS) for (let i = 0; i < v.length; i++) {
      if (!isObj(v[i])) throw new NotPlain("root list");
      add(v[i]);
      if (rows.length >= ROWS) await flush();
    }
    top[k] = add(v);
  }
  await flush();
  out.push(JSON.stringify(top));
  return out;
}

export async function unpack(lines: string[], pause: () => Promise<void>): Promise<Record<string, unknown>> {
  const all: unknown[] = [];
  const shapes: { keys: string[]; child: boolean[] }[] = [];
  for (let l = 0; l < lines.length - 1; l++) {
    const [fresh, rows] = JSON.parse(lines[l]) as [string[], Row[]];
    for (const key of fresh) {
      const ks = key.split("\u0001").slice(0, -1);
      shapes.push({ keys: ks.map((k) => k.slice(1)), child: ks.map((k) => k[0] === "o") });
    }
    for (const r of rows) {
      const kind = r[0] as number;
      if (kind >= FIRST_SHAPE) {
        const { keys, child } = shapes[kind - FIRST_SHAPE];
        const o: Record<string, unknown> = {};
        for (let i = 0; i < keys.length; i++) o[keys[i]] = child[i] ? all[r[i + 1] as number] : r[i + 1];
        all.push(o);
      } else if (kind === ARRAY) all.push(r.slice(1));
      else if (kind === ARRAY_OF_ROWS) {
        const a = new Array(r.length - 1);
        for (let i = 1; i < r.length; i++) a[i - 1] = all[r[i] as number];
        all.push(a);
      } else {
        const m = new Map<unknown, unknown>();
        for (let i = 1; i < r.length; i += 2) m.set(r[i], all[r[i + 1] as number]);
        all.push(m);
      }
    }
    await pause();
  }
  const top = JSON.parse(lines[lines.length - 1]) as Record<string, number>;
  return Object.fromEntries(Object.entries(top).map(([k, i]) => [k, all[i]]));
}
