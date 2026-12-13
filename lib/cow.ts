/**
 * Copy on write for the state (lib/table.ts flush): a change runs on a draft of the committed state, and only what it
 * changes is copied. Everything it never touched stays the very object the committed state holds, so a save copies a
 * few objects instead of the whole state (on production's 14 MB that copy took about 200 ms of the thread for every
 * change, sliced or not), and what was worked out from a part of the state that did not change can tell so by identity.
 *
 *   const d = draftOf(committed);   // reads like the state; writes copy only the path they change
 *   change(d.root);
 *   const next = d.finish();        // a new state: unchanged parts shared with `committed`, which is never changed
 *
 * The rules a change can rely on, the same as on a deep copy:
 *  - reading gives what the state holds, and what was written since; writing never changes `committed`;
 *  - a value read from the draft and written elsewhere in it is shared there in the result (as a deep copy kept
 *    shared references), and a fresh object written in is kept as it is (drafts inside it are replaced);
 *  - after finish, the drafts read as the result and refuse writes (a write after a save never reached the file before
 *    either: it changed a copy that was already committed).
 * Only plain objects and arrays are drafted: anything else (a Date, a Map) is handed out as it is, as the state from
 * JSON never holds one.
 *
 * structuredClone of a draft (or of an object holding one) clones what the draft reads: the global structuredClone is
 * wrapped once to do that, since the built-in refuses a Proxy.
 */

type Obj = Record<string | symbol, unknown>;
interface Draft {
  base: Obj;
  /** The shallow copy written to, once something under this draft changed. */
  copy: Obj | null;
  /** Drafts handed out for the base's own values, by key, while that key was not written. */
  kids: Map<string | symbol, Draft>;
  /** Keys written (set, deleted or defined) since the copy was made: their values are not the base's. */
  wrote: Set<string | symbol>;
  parent: Draft | null;
  key: string | symbol | null;
  root: Root;
  proxy: Obj;
  final?: Obj;
}
interface Root {
  done: boolean;
  /** Top-level keys of the root changed (written, or with a change below them). */
  touched: Set<string | symbol>;
}

const drafts = new WeakMap<object, Draft>();
const isPlainObj = (v: unknown): v is Obj => {
  if (v === null || typeof v !== "object") return false;
  if (Array.isArray(v)) return true;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
/** The value is a draft handed out by draftOf (a Proxy). */
export const isDraft = (v: unknown): boolean => v !== null && typeof v === "object" && drafts.has(v as object);

function shallow(base: Obj): Obj {
  if (Array.isArray(base)) return (base as unknown[]).slice() as unknown as Obj;
  const out: Obj = Object.getPrototypeOf(base) === null ? Object.create(null) : {};
  for (const k of Object.keys(base)) {
    // An own "__proto__" key (JSON.parse can make one) is a value like any other, never the prototype.
    if (k === "__proto__") Object.defineProperty(out, k, { value: base[k], writable: true, enumerable: true, configurable: true });
    else out[k] = base[k];
  }
  return out;
}
const latest = (d: Draft): Obj => d.copy ?? d.base;

function changed(d: Draft): void {
  if (d.root.done) throw new TypeError("The state changed after its save: change it inside a change, never after.");
  // The root's own key this change is under (a write on the root itself is counted at finish).
  let top = d;
  while (top.parent && top.parent.parent) top = top.parent;
  if (top.parent && top.key !== null) d.root.touched.add(top.key);
  for (let x: Draft | null = d; x && !x.copy; x = x.parent) x.copy = shallow(x.base);
}

function make(base: Obj, parent: Draft | null, key: string | symbol | null, root: Root): Draft {
  const d = { base, copy: null, kids: new Map(), wrote: new Set(), parent, key, root } as unknown as Draft;
  const target = Array.isArray(base) ? [] : Object.getPrototypeOf(base) === null ? Object.create(null) : {};
  d.proxy = new Proxy(target, handler(d)) as Obj;
  drafts.set(d.proxy, d);
  return d;
}

function read(d: Draft, k: string | symbol): unknown {
  const kid = d.kids.get(k);
  if (kid) return kid.final ?? kid.proxy;
  const src = latest(d);
  const v = src[k];
  // A value of the base (never written over) that is an object: handed out as a draft of its own.
  if (!d.wrote.has(k) && isPlainObj(v) && Object.prototype.hasOwnProperty.call(src, k)) {
    if (d.root.done) return v;
    const kidD = make(v, d, k, d.root);
    d.kids.set(k, kidD);
    return kidD.proxy;
  }
  return v;
}

function handler(d: Draft): ProxyHandler<Obj> {
  return {
    get(_t, k) {
      if (k === "__proto__") return Object.getPrototypeOf(d.base);
      // Array methods and the like come from the prototype, as on the real thing.
      if (!Object.prototype.hasOwnProperty.call(latest(d), k)) return Reflect.get(latest(d), k, d.proxy);
      return read(d, k);
    },
    set(_t, k, v) {
      const kid = d.kids.get(k);
      if (kid && kid.proxy === v) return true;
      const src = latest(d);
      if (!kid && Object.prototype.hasOwnProperty.call(src, k) && src[k] === v && (v === null || typeof v !== "object")) return true;
      changed(d);
      // An array cut short: the drafts of what it no longer holds go with it.
      if (k === "length" && Array.isArray(src)) for (const key of [...d.kids.keys()]) if (typeof key === "string" && Number(key) >= Number(v)) d.kids.delete(key);
      d.kids.delete(k);
      d.wrote.add(k);
      if (k === "__proto__") Object.defineProperty(d.copy!, k, { value: v, writable: true, enumerable: true, configurable: true });
      else d.copy![k] = v;
      return true;
    },
    deleteProperty(_t, k) {
      if (!Object.prototype.hasOwnProperty.call(latest(d), k)) return true;
      changed(d);
      d.kids.delete(k);
      d.wrote.add(k);
      delete d.copy![k];
      return true;
    },
    defineProperty(_t, k, desc) {
      changed(d);
      d.kids.delete(k);
      d.wrote.add(k);
      if ("value" in desc) Object.defineProperty(d.copy!, k, { value: desc.value, writable: desc.writable ?? true, enumerable: desc.enumerable ?? true, configurable: desc.configurable ?? true });
      else Object.defineProperty(d.copy!, k, desc);
      return true;
    },
    has(_t, k) {
      return k in latest(d);
    },
    ownKeys() {
      return Reflect.ownKeys(latest(d));
    },
    getOwnPropertyDescriptor(_t, k) {
      const src = latest(d);
      const desc = Reflect.getOwnPropertyDescriptor(src, k);
      if (!desc) return undefined;
      if (Array.isArray(src) && k === "length") return { ...desc, configurable: false };
      // The value as it is held (no draft is made for it: Object.keys and for...in ask this of every key); a read of
      // the key itself gives the draft.
      const kid = d.kids.get(k);
      return { configurable: true, enumerable: desc.enumerable, writable: true, value: kid ? (kid.final ?? kid.proxy) : desc.value };
    },
    getPrototypeOf() {
      return Object.getPrototypeOf(d.base);
    },
    setPrototypeOf() {
      return false;
    },
    preventExtensions() {
      return false;
    },
    isExtensible() {
      return true;
    },
  };
}

/** The finished value of a draft: its base when nothing under it changed, else its copy with every draft in it finished. */
function finishDraft(d: Draft, walked: WeakSet<object>): Obj {
  if (d.final) return d.final;
  if (!d.copy) {
    d.final = d.base;
    return d.base;
  }
  const out = d.copy;
  d.final = out;
  for (const [k, kid] of d.kids) if (!d.wrote.has(k)) setKey(out, k, finishDraft(kid, walked));
  for (const k of d.wrote) if (Object.prototype.hasOwnProperty.call(out, k)) setKey(out, k, finishValue(out[k], walked));
  return out;
}
const setKey = (o: Obj, k: string | symbol, v: unknown) => {
  if (o[k] === v) return;
  if (k === "__proto__") Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
  else o[k] = v;
};
/** A value written into the draft: a draft is finished; a fresh object has the drafts inside it finished, in place. */
function finishValue(v: unknown, walked: WeakSet<object>): unknown {
  if (v === null || typeof v !== "object") return v;
  const d = drafts.get(v);
  if (d) return finishDraft(d, walked);
  if (!isPlainObj(v) || walked.has(v)) return v;
  walked.add(v);
  const o = v as Obj;
  for (const k of Object.keys(o)) {
    const c = o[k];
    if (c !== null && typeof c === "object") {
      const f = finishValue(c, walked);
      if (f !== c) setKey(o, k, f);
    }
  }
  return v;
}

export interface DraftOf<T> {
  /** The draft: read and change it as the state. */
  root: T;
  /** The changed state (the base itself when nothing changed). The drafts read as it after, and refuse writes. */
  finish(): T;
  /** A value a change returned, with the drafts in it replaced by what they finished as (after finish). */
  settle<V>(v: V): V;
  /** The top-level keys a change wrote or changed something under. */
  touched(): ReadonlySet<string>;
}

export function draftOf<T extends object>(base: T): DraftOf<T> {
  const root: Root = { done: false, touched: new Set() };
  const d = make(base as unknown as Obj, null, null, root);
  const walked = new WeakSet<object>();
  let final: Obj | null = null;
  return {
    root: d.proxy as unknown as T,
    finish() {
      if (!final) {
        // Writes on the root's own keys count as touched too.
        for (const k of d.wrote) root.touched.add(k);
        final = finishDraft(d, walked);
        root.done = true;
      }
      return final as unknown as T;
    },
    settle<V>(v: V): V {
      return finishValue(v, walked) as V;
    },
    touched: () => root.touched as ReadonlySet<string>,
  };
}

/** A plain deep copy of what a draft reads (for structuredClone, which refuses a Proxy). */
function plainOf(v: unknown, seen: Map<object, unknown>): unknown {
  if (v === null || typeof v !== "object") return v;
  const hit = seen.get(v);
  if (hit !== undefined) return hit;
  if (!isDraft(v) && !isPlainObj(v)) return v;
  const out: Obj = Array.isArray(v) ? (new Array((v as unknown[]).length) as unknown as Obj) : {};
  seen.set(v, out);
  for (const k of Object.keys(v)) {
    const c = plainOf((v as Obj)[k], seen);
    if (k === "__proto__") Object.defineProperty(out, k, { value: c, writable: true, enumerable: true, configurable: true });
    else out[k] = c;
  }
  return out;
}

{
  const g = globalThis as { structuredClone: typeof structuredClone; __merlinCowClone?: boolean };
  if (!g.__merlinCowClone && typeof g.structuredClone === "function") {
    g.__merlinCowClone = true;
    const native = g.structuredClone;
    g.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
      try {
        return native(value, options);
      } catch (e) {
        // A draft (a Proxy) in it: clone what it reads instead. Anything else is refused as before.
        if (e instanceof Error && e.name === "DataCloneError") {
          const plain = plainOf(value, new Map());
          if (plain !== value) return native(plain, options);
        }
        throw e;
      }
    }) as typeof structuredClone;
  }
}
