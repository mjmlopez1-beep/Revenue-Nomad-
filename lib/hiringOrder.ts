// The durable newest-first index is independent of members. Only opaque
// engagement IDs and sort timestamps survive a restart. Intersect it with
// authorized candidates on every read. Missing, changed and removed rows
// never rely on disk for membership or visibility.
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterScreens } from "./hiringStart";
import { viewLoad } from "./viewQueue";

type Pair = [string, string];
const compare = (a: Pair, b: Pair) => b[1].localeCompare(a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const cap = 50000;

export class HiringOrder {
  private rows: Pair[] = [];
  private saving?: Promise<void>;
  private dirty = false;
  private loading?: Promise<void>;
  constructor(private file: string) {}

  load() {
    return this.loading ??= (async () => {
      try {
        if ((await fs.stat(this.file)).size > 8_000_000) return;
        const data: unknown = JSON.parse(await fs.readFile(this.file, "utf8"));
        if (!Array.isArray(data) || data.length > cap || this.rows.length) return;
        const unique = new Set<string>();
        for (const p of data) {
          if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== "string" || typeof p[1] !== "string"
            || p[0].length > 128 || p[1].length > 64 || unique.has(p[0])) return;
          unique.add(p[0]);
        }
        const pairs = data as Pair[];
        if (pairs.some((p,i) => i && compare(pairs[i-1],p) > 0)) return;
        this.rows = pairs;
      } catch { /* Disposable index. Start from authorized results. */ }
    })();
  }

  project<T extends { key: string }>(items: T[], date: (item: T) => string) {
    const source = new Map(items.map(r => [r.key, r]));
    if (source.size !== items.length || items.length > cap) return null;
    const pending = new Map(items.map(r => [r.key, date(r)]));
    const kept: Pair[] = [];
    for (const p of this.rows) if (pending.get(p[0]) === p[1]) {
      kept.push(p);
      pending.delete(p[0]);
    }
    const delta = [...pending].sort(compare);
    const next: Pair[] = [];
    let i = 0, j = 0;
    while (i < kept.length || j < delta.length) {
      next.push(j === delta.length || (i < kept.length && compare(kept[i],delta[j]) < 0) ? kept[i++] : delta[j++]);
    }
    if (delta.length || kept.length !== this.rows.length) {
      this.rows = next;
      this.dirty = true;
      this.flush();
    }
    return { rows: next.map(p => source.get(p[0])!), reused: kept.length };
  }

  flush(): Promise<void> {
    if (this.saving) return this.saving;
    if (!this.dirty) return Promise.resolve();
    this.saving = (async () => {
      // Coalesce a burst into one atomic replace, outside the request queue.
      await new Promise<void>(resolve => setImmediate(resolve));
      await afterScreens();
      for (let n = 0; n < 20 && viewLoad(); n++) await new Promise(resolve => setTimeout(resolve, 50));
      this.dirty = false;
      const temp = this.file + "." + randomUUID();
      try {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.writeFile(temp, JSON.stringify(this.rows), { mode: 0o600, flag: "wx" });
        await fs.rename(temp, this.file);
      } catch {
        await fs.unlink(temp).catch(() => {});
      }
    })().finally(() => {
      this.saving = undefined;
      if (this.dirty) void this.flush();
    });
    return this.saving;
  }
}

export const hiringOrder = new HiringOrder(path.join(process.env.RN_DATA_DIR || path.join(process.cwd(),"data"), "hiring-order-v1.json"));
