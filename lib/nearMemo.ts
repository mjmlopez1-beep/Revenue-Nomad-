/**
 * What is worked out for each member on a served state, for the newest states alone.
 *
 * A WeakMap by state looks as if it lets go of an old state with all kept for it. It does not when what is kept holds a
 * state (a closure over it, a field): an answer built on one state and read on the next holds the first, whose map holds
 * answers from the one before, and so on, so every state since the start stays (2026-12-22: megabytes for each member who opened
 * Warm paths, never given back). Here only the newest NEAR states have a map at all: an older one leads nowhere.
 *
 * `max`: answers a state, at most; the ones asked for longest ago go first. scripts/test-warm-memory.mts counts the states held.
 */
const NEAR = 2;
export class NearMemo<S extends object, V> {
  private near: { s: S; per: Map<string, V> }[] = [];
  constructor(private readonly max: number) {}
  private of(s: S) {
    return this.near.find((x) => x.s === s)?.per;
  }
  get(s: S, k: string): V | undefined {
    const per = this.of(s);
    const v = per?.get(k);
    if (v !== undefined) {
      per!.delete(k);
      per!.set(k, v);
    }
    return v;
  }
  set(s: S, k: string, v: V): void {
    let per = this.of(s);
    if (!per) {
      this.near.unshift({ s, per: (per = new Map()) });
      this.near.length = Math.min(this.near.length, NEAR);
    }
    per.delete(k);
    per.set(k, v);
    while (per.size > this.max) per.delete(per.keys().next().value!);
  }
}
