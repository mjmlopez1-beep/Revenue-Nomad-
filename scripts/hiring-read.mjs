// Dedicated worker. No tokens, billing data, credentials or durable member
// records. Only the already-authorized, packed first page enters this process.
import { DatabaseSync } from "node:sqlite";
import { parentPort } from "node:worker_threads";
const db = new DatabaseSync(":memory:");
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
  CREATE TABLE screens(k TEXT PRIMARY KEY, expires INTEGER NOT NULL) WITHOUT ROWID;
  CREATE TABLE companies(k TEXT, pos INTEGER, id TEXT, body TEXT NOT NULL,
    PRIMARY KEY(k,pos), UNIQUE(k,id), FOREIGN KEY(k) REFERENCES screens(k) ON DELETE CASCADE) WITHOUT ROWID;
  CREATE TABLE engagements(k TEXT, company TEXT, pos INTEGER, body TEXT NOT NULL,
    PRIMARY KEY(k,company,pos), FOREIGN KEY(k,company) REFERENCES companies(k,id) ON DELETE CASCADE) WITHOUT ROWID;
`);
const expire = db.prepare("DELETE FROM screens WHERE expires<=?");
const trim = db.prepare("DELETE FROM screens WHERE k IN (SELECT k FROM screens ORDER BY expires DESC LIMIT -1 OFFSET 48)");
const remove = db.prepare("DELETE FROM screens WHERE k=?");
const save = db.prepare("INSERT INTO screens VALUES(?,?)");
const company = db.prepare("INSERT INTO companies VALUES(?,?,?,?)");
const engagement = db.prepare("INSERT INTO engagements VALUES(?,?,?,?)");
const allowed = db.prepare("SELECT 1 FROM screens WHERE k=? AND expires>?");
const companies = db.prepare("SELECT id,body FROM companies WHERE k=? ORDER BY pos LIMIT 50");
const seats = db.prepare("SELECT body FROM engagements WHERE k=? AND company=? ORDER BY pos");
setInterval(() => expire.run(Date.now()), 5000).unref();
parentPort.on("message", ({ id, key, rows, expires }) => {
  try {
    if (rows) {
      if (rows.length > 50 || expires <= Date.now() || expires > Date.now()+15000) throw Error();
      db.exec("BEGIN");
      try {
        remove.run(key);
        save.run(key, expires);
        let bytes = 0;
        rows.forEach((row,i) => {
          const body = JSON.stringify({...row, engagements:[]});
          bytes += Buffer.byteLength(body);
          company.run(key,i,row.id,body);
          row.engagements.forEach((e,j) => {
            const item = JSON.stringify(e);
            bytes += Buffer.byteLength(item);
            engagement.run(key,row.id,j,item);
          });
          if (bytes > 512*1024) throw Error();
        });
        trim.run();
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      parentPort.postMessage({id, result:true});
    } else {
      const result = allowed.get(key,Date.now()) ? companies.all(key).map(c => ({
        ...JSON.parse(c.body), engagements: seats.all(key,c.id).map(e => JSON.parse(e.body)),
      })) : null;
      parentPort.postMessage({id,result});
    }
  } catch { parentPort.postMessage({id,result:null}); }
});
