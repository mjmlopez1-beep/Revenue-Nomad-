// Persistent, rebuildable hiring projection. Keep only opaque identifiers,
// public dates and relationships. No names, tokens or permission decisions.
import type { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
export type FeedSeat = { id:string; company:string; day:string; open:boolean };
const sql = `SELECT e.id, c.id AS company, e.rank AS position
 FROM engagement e JOIN company c ON c.id=e.company
 WHERE e.rank>? ORDER BY e.rank LIMIT 51`;

export class FeedStore {
  private db: DatabaseSync;
  private lookup;
  private cursor;
  constructor(dir:string) {
    mkdirSync(dir,{recursive:true,mode:0o700});
    const driver = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    this.db = new driver.DatabaseSync(join(dir,"hiring-v1.sqlite"));
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=100;
      CREATE TABLE IF NOT EXISTS company(id TEXT PRIMARY KEY) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS engagement(id TEXT PRIMARY KEY, company TEXT NOT NULL REFERENCES company(id),
        day TEXT NOT NULL, rank INTEGER UNIQUE) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_company ON engagement(company);
      CREATE TABLE IF NOT EXISTS revision(value TEXT PRIMARY KEY) WITHOUT ROWID;`);
    this.lookup = this.db.prepare(sql);
    this.cursor = this.db.prepare("SELECT rank FROM engagement WHERE id=? AND rank IS NOT NULL");
  }
  migrate(companies:string[], engagements:FeedSeat[]) {
    const fingerprint = createHash("sha256").update(JSON.stringify([companies,engagements])).digest("hex");
    if (this.db.prepare("SELECT 1 FROM revision WHERE value=?").get(fingerprint)) return false;
    const sorted = engagements.filter(e=>e.open).sort((a,b)=>b.day.localeCompare(a.day) || (a.id < b.id ? -1 : 1));
    const rank = new Map(sorted.map((e,i)=>[e.id,i+1]));
    const co = this.db.prepare("INSERT INTO company VALUES(?)");
    const seat = this.db.prepare("INSERT INTO engagement VALUES(?,?,?,?)");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("DELETE FROM engagement; DELETE FROM company; DELETE FROM revision");
      for (const id of companies) co.run(id);
      for (const e of engagements) seat.run(e.id,e.company,e.day,rank.get(e.id) ?? null);
      this.db.prepare("INSERT INTO revision VALUES(?)").run(fingerprint);
      this.db.exec("COMMIT");
      return true;
    } catch (err) { this.db.exec("ROLLBACK"); throw err; }
  }
  page(after:string) {
    const pos = after ? this.cursor.get(after)?.rank : 0;
    if (typeof pos !== "number") return null;
    const rows = this.lookup.all(pos) as { id:string; company:string; position:number }[];
    return { rows:rows.slice(0,50), more:rows.length > 50 };
  }
  plan() { return this.db.prepare("EXPLAIN QUERY PLAN "+sql).all(0).map(r=>r.detail); }
  close() { this.db.close(); }
}
