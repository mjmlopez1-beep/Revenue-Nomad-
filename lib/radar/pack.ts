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

/**
 * A row: [kind, ...]. An object's kind is its shape's number (its keys and how each value is written), then its values.
 * How a value is written: "s" as JSON has it, "o" the number of an earlier row, "x" what JSON has no word for (EXTRA).
 */
type Row = unknown[];
type Mark = "s" | "o" | "x";
/** A list of JSON's own values, and a list of rows: nearly every list. */
const ARRAY = 0;
const ARRAY_OF_ROWS = 1;
/** Any other list, a Map (key, value, key, value) and a Set: each item with its mark before it. */
const MIXED = 2;
const MAP = 3;
const SET = 4;
/** A Date, by its time (null: no valid time). */
const DATE = 5;
const FIRST_SHAPE = 6;

/** What JSON has no word for: undefined, a hole in a list, the numbers it can't write, a bigint. */
const EXTRA = (v: unknown): string | null =>
  v === undefined ? "u" : typeof v === "bigint" ? `b${v}` : typeof v === "number" ? (Number.isNaN(v) ? "nan" : v === Infinity ? "inf" : v === -Infinity ? "-inf" : Object.is(v, -0) ? "-0" : null) : null;
const extraOf = (x: string): unknown => (x === "u" ? undefined : x === "nan" ? NaN : x === "inf" ? Infinity : x === "-inf" ? -Infinity : x === "-0" ? -0 : BigInt(x.slice(1)));
const HOLE = "h";

/**
 * A value this can't hold: a function, a symbol, an object of a class of its own, a loop. `type` says which, `path` where, by
 * the names of the fields on the way: only names on FIELDS, "*" for any other key (a key can be an id or a name).
 */
export class NotPlain extends Error {
  readonly path: string[] = [];
  constructor(readonly type: string) {
    super("a value that can't be kept");
    this.name = "NotPlain";
  }
  at(key: string) {
    this.path.unshift(key);
    return this;
  }
}
/** Every field name of a kept pass (scripts/test-pack.mts reads the types and fails when one is missing). */
export const FIELDS: ReadonlySet<string> = new Set(
  ("detect standing fills counts byStage total companies pick byEnd endAt byStatus statusAt base at opens key kind atMs happened ongoing companyId engagementId fn title round amount fundNote history co name " +
    "industry employees revenue country region model fit hiredFns ledFullTime stage owner ym recent endReason build from to gone level seenAt lead teamAt ft how since role confirmed addedMs reopen of tenure start months mark " +
    "ended end arrived team size standing sameAs holderId inv firmId firm day deal stake addOn sales activeFns filled w what alt short src on buyer per onlyFor notFor industries sellsTo customerSize businessModel motion dealSize salesCycle countries p gap why high keep listed first work say n again none news k help led open late more office vague").split(" "),
);
const named = (k: string) => (FIELDS.has(k) ? k : "*");

const isObj = (v: unknown): v is object => typeof v === "object" && v !== null;

/** The lines: each piece of rows with the shapes it brings, and last the root's row numbers. Every value comes back as it was (unpack). */
export async function pack(root: object, pause: () => Promise<void>): Promise<string[]> {
  const out: string[] = [];
  const ids = new Map<object, number>();
  const open = new Set<object>();
  const shapes = new Map<string, number>();
  let rows: Row[] = [];
  let fresh: string[] = [];
  let n = 0;
  const row = (r: Row): number => {
    rows.push(r);
    return n++;
  };
  /** How a value is written, and what with. */
  const put = (v: unknown): [Mark, unknown] => {
    if (isObj(v)) return ["o", add(v)];
    const x = EXTRA(v);
    if (x !== null) return ["x", x];
    if (v === null || typeof v === "string" || typeof v === "boolean" || typeof v === "number") return ["s", v];
    throw new NotPlain(typeof v);
  };
  /** One object's row, its children's first. */
  const add = (o: object): number => {
    const had = ids.get(o);
    if (had !== undefined) return had;
    if (open.has(o)) throw new NotPlain("a loop");
    open.add(o);
    let id: number;
    let where = "";
    try {
      if (Array.isArray(o)) {
        where = "[]";
        let easy = Object.keys(o).length === o.length;
        let objs = easy && o.length > 0;
        for (let i = 0; i < o.length && (easy || objs); i++) {
          if (isObj(o[i])) easy = false;
          else {
            objs = false;
            if (typeof o[i] !== "string" && typeof o[i] !== "boolean" && o[i] !== null && !(typeof o[i] === "number" && EXTRA(o[i]) === null)) easy = false;
          }
        }
        if (easy) id = row([ARRAY, ...o]);
        else if (objs) id = row([ARRAY_OF_ROWS, ...o.map((x) => add(x as object))]);
        else {
          const r: Row = [MIXED];
          for (let i = 0; i < o.length; i++) r.push(...(i in o ? put(o[i]) : ["x", HOLE]));
          id = row(r);
        }
      } else if (o instanceof Map) {
        where = "{}";
        const r: Row = [MAP];
        for (const [k, v] of o) r.push(...put(k), ...put(v));
        id = row(r);
      } else if (o instanceof Set) {
        where = "[]";
        const r: Row = [SET];
        for (const v of o) r.push(...put(v));
        id = row(r);
      } else if (o instanceof Date) {
        const ms = o.getTime();
        id = row([DATE, Number.isNaN(ms) ? null : ms]);
      } else {
        const proto = Object.getPrototypeOf(o);
        if (proto !== Object.prototype && proto !== null) throw new NotPlain(`class ${/^[A-Za-z]{1,40}$/.test(proto.constructor?.name ?? "") ? proto.constructor.name : "unnamed"}`);
        const vals: Row = [0];
        const e = o as Record<string, unknown>;
        // The shape as one string: each name's length first, so no two shapes read the same.
        let key = proto === null ? "n" : "p";
        for (const k in e) {
          if (!Object.hasOwn(e, k)) continue;
          where = k;
          const v = e[k];
          if (typeof v === "string" || typeof v === "boolean" || v === null) {
            key += `s${k.length}:${k}`;
            vals.push(v);
          } else {
            const [m, x] = put(v);
            key += `${m}${k.length}:${k}`;
            vals.push(x);
          }
        }
        let sh = shapes.get(key);
        if (sh === undefined) {
          shapes.set(key, (sh = shapes.size + FIRST_SHAPE));
          fresh.push(key);
        }
        vals[0] = sh;
        id = row(vals);
      }
    } catch (err) {
      throw err instanceof NotPlain && where ? err.at(where === "[]" || where === "{}" ? where : named(where)) : err;
    }
    open.delete(o);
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
    try {
      if (!isObj(v)) throw new NotPlain(typeof v);
      if (Array.isArray(v) && v.length > ROWS)
        for (let i = 0; i < v.length; i++) {
          if (isObj(v[i]))
            try {
              add(v[i]);
            } catch (err) {
              throw err instanceof NotPlain ? err.at("[]") : err;
            }
          if (rows.length >= ROWS) await flush();
        }
      top[k] = add(v);
    } catch (err) {
      throw err instanceof NotPlain ? err.at(named(k)) : err;
    }
  }
  await flush();
  out.push(JSON.stringify(top));
  return out;
}

/** An own field whatever its name ("__proto__" would set the object's class). */
const set = (o: Record<string, unknown>, k: string, v: unknown) => {
  if (k === "__proto__") Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true });
  else o[k] = v;
};

export async function unpack(lines: string[], pause: () => Promise<void>): Promise<Record<string, unknown>> {
  const all: unknown[] = [];
  const shapes: { keys: string[]; marks: Mark[]; bare: boolean; odd: boolean }[] = [];
  const get = (m: Mark, v: unknown): unknown => (m === "o" ? all[v as number] : m === "x" ? extraOf(v as string) : v);
  for (let l = 0; l < lines.length - 1; l++) {
    const [fresh, rows] = JSON.parse(lines[l]) as [string[], Row[]];
    for (const key of fresh) {
      const keys: string[] = [];
      const marks: Mark[] = [];
      for (let i = 1; i < key.length; ) {
        const c = key.indexOf(":", i);
        const end = c + 1 + Number(key.slice(i + 1, c));
        marks.push(key[i] as Mark);
        keys.push(key.slice(c + 1, end));
        i = end;
      }
      shapes.push({ keys, marks, bare: key[0] === "n", odd: keys.includes("__proto__") });
    }
    for (const r of rows) {
      const kind = r[0] as number;
      if (kind >= FIRST_SHAPE) {
        const { keys, marks, bare, odd } = shapes[kind - FIRST_SHAPE];
        const o: Record<string, unknown> = bare ? Object.create(null) : {};
        for (let i = 0; i < keys.length; i++) {
          const m = marks[i];
          const v = m === "s" ? r[i + 1] : m === "o" ? all[r[i + 1] as number] : extraOf(r[i + 1] as string);
          if (odd) set(o, keys[i], v);
          else o[keys[i]] = v;
        }
        all.push(o);
      } else if (kind === ARRAY) all.push(r.slice(1));
      else if (kind === ARRAY_OF_ROWS) {
        const a = new Array(r.length - 1);
        for (let i = 1; i < r.length; i++) a[i - 1] = all[r[i] as number];
        all.push(a);
      } else if (kind === MIXED) {
        const a = new Array((r.length - 1) / 2);
        for (let i = 1; i < r.length; i += 2) if (!(r[i] === "x" && r[i + 1] === HOLE)) a[(i - 1) / 2] = get(r[i] as Mark, r[i + 1]);
        all.push(a);
      } else if (kind === MAP) {
        const m = new Map<unknown, unknown>();
        for (let i = 1; i < r.length; i += 4) m.set(get(r[i] as Mark, r[i + 1]), get(r[i + 2] as Mark, r[i + 3]));
        all.push(m);
      } else if (kind === SET) {
        const s = new Set<unknown>();
        for (let i = 1; i < r.length; i += 2) s.add(get(r[i] as Mark, r[i + 1]));
        all.push(s);
      } else all.push(new Date(r[1] === null ? NaN : (r[1] as number)));
    }
    await pause();
  }
  const top = JSON.parse(lines[lines.length - 1]) as Record<string, number>;
  return Object.fromEntries(Object.entries(top).map(([k, i]) => [k, all[i]]));
}
