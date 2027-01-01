/**
 * Room for what is kept for each member: at most `max` answers and at most `mb` megabytes, whichever comes first. The one
 * asked for longest ago goes first; an answer bigger than the room is not kept.
 *
 * A count alone is no bound: 500 answers are 5 MB or 500, by what one holds, and that grows with the member's file and with
 * the table. Plain facts only: the size of a function, and of the state it was made beside, can't be told (lib/nearMemo.ts
 * is for those). scripts/test-day-memory.mts checks the measure against the heap.
 */
const all: { name: string; room: { size: number; bytes: number }; max: number; mb: number }[] = [];
/** Every room there is, how full, and its two caps: for the checks. */
export const rooms = () => all.map((x) => ({ name: x.name, n: x.room.size, max: x.max, mb: Math.round((x.room.bytes / 1_048_576) * 10) / 10, maxMb: x.mb }));

/** About how much of the heap plain facts take. A record two answers share counts in each: never less than is held. */
export function roughBytes(v: unknown): number {
  let n = 0;
  const seen = new Set<object>();
  const todo: unknown[] = [v];
  while (todo.length) {
    const x = todo.pop();
    if (typeof x === "string") n += 24 + x.length;
    else if (typeof x === "number") n += 8;
    else if (x && typeof x === "object") {
      if (seen.has(x)) continue;
      seen.add(x);
      if (Array.isArray(x)) {
        n += 32 + 8 * x.length;
        for (const y of x) todo.push(y);
      } else if (x instanceof Map) {
        n += 64 + 40 * x.size;
        for (const [k, y] of x) todo.push(k, y);
      } else if (x instanceof Set) {
        n += 64 + 32 * x.size;
        for (const y of x) todo.push(y);
      } else {
        const ys = Object.values(x);
        n += 32 + 8 * ys.length;
        for (const y of ys) if (y !== null && typeof y !== "boolean") todo.push(y);
      }
    }
  }
  return n;
}

const nos = new WeakMap<object, number>();
let lastNo = 0;
/** A number for a big shared object (the seed), to keep beside an answer in its place: the same object, the same number. */
export function noOf(x: object): number {
  let n = nos.get(x);
  if (!n) nos.set(x, (n = ++lastNo));
  return n;
}

export class Room<V> {
  private readonly m = new Map<string, { v: V; n: number }>();
  bytes = 0;
  /** `name`: listed by rooms(); one made for each state has none. */
  constructor(name: string | null, private readonly max: number, private readonly mb: number) {
    if (name) all.push({ name, room: this, max, mb });
  }
  get size() {
    return this.m.size;
  }
  get(k: string): V | undefined {
    const x = this.m.get(k);
    if (!x) return undefined;
    this.m.delete(k);
    this.m.set(k, x);
    return x.v;
  }
  /** `bytes`: what it holds of its own, when it also points at a big list everyone shares (counted in each, that list would push the others out). */
  set(k: string, v: V, bytes = roughBytes(v)): void {
    this.delete(k);
    const n = bytes + 2 * k.length;
    if (n > this.mb * 1_048_576) return;
    this.m.set(k, { v, n });
    this.bytes += n;
    while (this.m.size > this.max || this.bytes > this.mb * 1_048_576) this.delete(this.m.keys().next().value!);
  }
  delete(k: string): void {
    const x = this.m.get(k);
    if (!x) return;
    this.bytes -= x.n;
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
    this.bytes = 0;
  }
}
