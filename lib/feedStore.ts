// Rebuildable feed read model. Only opaque IDs, rank and dates in the clear.
// The encrypted listing never contains member sessions or access decisions.
import type { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes, createHmac } from "node:crypto";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
export type FeedSeat = { id:string; company:string; day:string; open:boolean };
const fallback = randomBytes(32);
const sql = `SELECT e.id, c.id AS company, e.rank AS position, e.payload
 FROM engagement e JOIN company c ON c.id=e.company
 WHERE e.rank>? ORDER BY e.rank LIMIT 51`;

export class FeedStore {
  private key = createHmac("sha256", process.env.RN_INTEL_SEED_KEY || process.env.RN_ID_SECRET || fallback)
    .update("merlin/feed/v2").digest();
  private seal(id:string, body:string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm",this.key,iv);
    cipher.setAAD(Buffer.from(id));
    return Buffer.concat([iv,cipher.update(body,"utf8"),cipher.final(),cipher.getAuthTag()]);
  }
  private open(id:string, bytes:Uint8Array) {
    const d = createDecipheriv("aes-256-gcm",this.key,bytes.subarray(0,12));
    d.setAAD(Buffer.from(id));
    d.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString("utf8");
  }
  private db: DatabaseSync;
  private lookup;
  private cursor;
  constructor(dir:string) {
    mkdirSync(dir,{recursive:true,mode:0o700});
    const driver = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    this.db = new driver.DatabaseSync(join(dir,"hiring-v2.sqlite"));
    this.db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=100;
      CREATE TABLE IF NOT EXISTS company(id TEXT PRIMARY KEY) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS engagement(id TEXT PRIMARY KEY, company TEXT NOT NULL REFERENCES company(id),
        day TEXT NOT NULL, rank INTEGER UNIQUE, payload BLOB) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_company ON engagement(company);
      CREATE TABLE IF NOT EXISTS revision(value TEXT PRIMARY KEY) WITHOUT ROWID;`);
    this.lookup = this.db.prepare(sql);
    this.cursor = this.db.prepare("SELECT rank FROM engagement WHERE id=? AND rank IS NOT NULL");
  }
  migrate(companies:string[], engagements:FeedSeat[], records=new Map<string,string>()) {
    const h = createHmac("sha256",this.key).update(JSON.stringify([companies,engagements]));
    for (const [id,body] of records) h.update(JSON.stringify([id,body]));
    const fingerprint = h.digest("hex");
    if (this.db.prepare("SELECT 1 FROM revision WHERE value=?").get(fingerprint)) return false;
    const sorted = engagements.filter(e=>e.open).sort((a,b)=>b.day.localeCompare(a.day) || (a.id < b.id ? -1 : 1));
    const rank = new Map(sorted.map((e,i)=>[e.id,i+1]));
    const co = this.db.prepare("INSERT INTO company VALUES(?)");
    const seat = this.db.prepare("INSERT INTO engagement VALUES(?,?,?,?,?)");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("DELETE FROM engagement; DELETE FROM company; DELETE FROM revision");
      for (const id of companies) co.run(id);
      for (const e of engagements) seat.run(e.id,e.company,e.day,rank.get(e.id) ?? null, records.has(e.id) ? this.seal(e.id,records.get(e.id)!) : null);
      this.db.prepare("INSERT INTO revision VALUES(?)").run(fingerprint);
      this.db.exec("COMMIT");
      return true;
    } catch (err) { this.db.exec("ROLLBACK"); throw err; }
  }
  page(after:string) {
    const pos = after ? this.cursor.get(after)?.rank : 0;
    if (typeof pos !== "number") return null;
    const rows = this.lookup.all(pos) as { id:string; company:string; position:number; payload:Uint8Array|null }[];
    return { rows:rows.slice(0,50).map(({payload,...r})=>({...r,record:payload ? this.open(r.id,payload) : null})), more:rows.length > 50 };
  }
  plan() { return this.db.prepare("EXPLAIN QUERY PLAN "+sql).all(0).map(r=>r.detail); }
  close() { this.db.close(); }
}
