// Sandbox only. A disposable index of opaque IDs, never a source of access
// decisions. Keep first-screen metadata in process for the synthetic run.
import { DatabaseSync } from "node:sqlite";
import type { FirstAnswer } from "../lib/firstPage";
import type { View } from "../lib/tableTypes";
import type { PerfMember } from "./perf-world.mts";

type First = Extract<FirstAnswer, {view: unknown}>;
type Entry = { seat: string; company: string };
type Source = {
  answer: First;
  order: Entry[];
};
const pageSize = 50;
const query = "SELECT seat, company FROM ranks WHERE member=? AND pos>=? ORDER BY pos LIMIT 51";
export class RoleIndex {
  private db: DatabaseSync;
  private meta = new Map<string, { version: string; at: number; first: First; order: Entry[] }>();
  private select;
  private cursor;
  private upsert;
  private truncate;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE ranks(member TEXT, pos INTEGER, seat TEXT NOT NULL, company TEXT NOT NULL,
        PRIMARY KEY(member,pos)) WITHOUT ROWID;
      CREATE INDEX seat_position ON ranks(member,seat);
    `);
    this.select = this.db.prepare(query);
    this.cursor = this.db.prepare("SELECT pos FROM ranks WHERE member=? AND seat=?");
    this.upsert = this.db.prepare(`INSERT INTO ranks VALUES(?,?,?,?)
      ON CONFLICT(member,pos) DO UPDATE SET seat=excluded.seat, company=excluded.company
      WHERE ranks.seat<>excluded.seat OR ranks.company<>excluded.company`);
    this.truncate = this.db.prepare("DELETE FROM ranks WHERE member=? AND pos>=?");
  }
  plan() {
    return this.db.prepare("EXPLAIN QUERY PLAN " + query).all("test", 0).map(r => r.detail);
  }
  close() { this.db.close(); }
  // A transaction publishes a new order atomically. The existing array
  // doubles as a memory-only control and permits skipping unchanged rows.
  publish({ answer, order }: Source) {
    const member = answer.view.me!.id;
    const old = this.meta.get(member)?.order;
    const version = answer.view.version!;
    let changed = 0;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (let i = 0; i < order.length; i++) {
        const r = order[i];
        if (old?.[i]?.seat === r.seat && old[i].company === r.company) continue;
        changed += Number(this.upsert.run(member, i, r.seat, r.company).changes);
      }
      changed += Number(this.truncate.run(member, order.length).changes);
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    const first = { ...answer, view: { ...answer.view, companies: [] } };
    this.meta.set(member, { at: Date.now(), version, first, order });
    return changed;
  }
  // There is one configured query per account in this experiment. Return a
  // miss for any different query, version, expired entry or invalid cursor.
  lookup(id: string, version: string, q: string, after: string, memory: boolean) {
    const m = this.meta.get(id);
    const age = m && Date.now() - m.at;
    if (!m || age === undefined || age < 0 || age >= 15000 || m.version !== version ||
        q !== m.first.first.rolePage?.query || Math.floor(m.at / 86400000) !== Math.floor(Date.now() / 86400000)) return null;
    let pos = 0;
    if (after) {
      const prev = memory ? m.order.findIndex(r => r.seat === after) : Number(this.cursor.get(id, after)?.pos);
      if (!Number.isInteger(prev) || prev < 0) return null;
      pos = prev + 1;
    }
    const rows = memory ? m.order.slice(pos, pos + pageSize + 1) : this.select.all(id, pos) as Entry[];
    const slice = rows.slice(0, pageSize);
    const page = { query: q, keys: slice.map(r => r.seat), more: rows.length > pageSize };
    return { first: m.first, page, ids: new Set(slice.map(r => r.company)) };
  }
}

export async function lab() {
  const { readFirstScreen } = await import("../lib/firstScreen");
  const { rolePage } = await import("../lib/rolePage");
  const { memberForToken, viewVersion, readRoleCompanies, isAdmin } = await import("../lib/table");
  const { packCompany } = await import("../lib/viewWire");
  const { inSlot } = await import("../lib/viewQueue");
  const params = new URLSearchParams({ first: "1", roles: "1", place: "?v=hiring&t=seats&af=1&f=-" });
  async function original(m: PerfMember, keep?: (v: View) => void) {
    const { answer } = await readFirstScreen(m.token, params, false, v => keep?.(v));
    if (!answer || !("view" in answer) || !answer.first.rolePage || answer.view.me?.id !== m.id)
      throw Error("Expected a signed-in Hiring Now page");
    return answer;
  }
  async function materialize(member: PerfMember): Promise<Source> {
    let view!: View;
    const answer = await original(member, v => { view = v; });
    const q = answer.first.rolePage!.query;
    if (answer.view.version !== viewVersion() || !answer.view.me?.onboarded || answer.view.me.admin)
      throw Error("Stale or unsupported projection");
    const company = new Map(view.companies.flatMap(c => c.engagements.map(e => [e.id, c.id] as const)));
    const order: Entry[] = [];
    for (;;) {
      const { page, reset } = rolePage(view, q, order.at(-1)?.seat ?? "");
      if (reset || !page.keys.length || order.length >= company.size) throw Error("Invalid fixture order");
      for (const seat of page.keys) order.push({ seat, company: company.get(seat)! });
      if (!page.more) break;
    }
    return { answer, order };
  }
  async function indexed(index: RoleIndex, member: PerfMember, q: string, memory: boolean, after = "") {
    return inSlot(async () => {
      const me = await memberForToken(member.token);
      if (!me || isAdmin(me) || me.id !== member.id) return null;
      const version = viewVersion();
      const hit = index.lookup(me.id, version, q, after, memory);
      if (!hit) return null;
      const records = await readRoleCompanies(member.token, me.id, version, hit.ids);
      if (!records || version !== viewVersion() || !index.lookup(me.id, version, q, "", true)) return null;
      const companies = records.map(packCompany);
      if (after) return { member: me.id, page: hit.page, reset: false, companies };
      return { view: { ...hit.first.view, companies }, first: { ...hit.first.first, rolePage: hit.page } };
    }, undefined, "screen");
  }
  return { original, materialize, indexed };
}
