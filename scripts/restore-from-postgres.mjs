/**
 * Rebuild Merlin's state (intel.json) from Postgres, by hand (docs/RESTORE-RUNBOOK.md, E). It only reads Postgres, and it
 * writes one new file: a file that is already there is never touched.
 *
 *   DATABASE_URL=... node scripts/restore-from-postgres.mjs --out <new file> [--undo <batch>] [--accept-inexact]
 *   DATABASE_URL=... node scripts/restore-from-postgres.mjs --list
 *
 *  --out             the file to write (plain JSON; ending in .gz, gzipped). Merlin takes it as intel.restore.json.
 *  --undo <batch>    put back what a start or a confirmed loss took out of Postgres (replaced_rows): each row as it was before
 *                    that batch. Rows written since that are not in it stay, so nothing newer is dropped.
 *  --list            the batches kept aside, by count.
 *  --accept-inexact  write the file even when some rows are not proven exact (below). Without it, exit 2 and no file.
 *
 * Everything is read in one snapshot. Exact: with the change feed on (RN_DB_FEED) each row carries its own text, checked
 * here against its hash, and its place, so the file is the state byte for byte. A row without them (the feed was never on) is
 * rebuilt from its document: the same facts, its keys in another order, its array sorted by time. That counts as inexact.
 *
 * After writing, the file is read back, cut into rows again and compared with Postgres: per collection, the count and the
 * same set hash the mirror's own match check uses. Prints counts and collection names only.
 * Exit 0: exact and verified. 1: it could not (nothing was written, or the file it wrote was removed). 2: inexact.
 *
 * Plain JavaScript with only `pg`, so it runs in the production image (/app/restore-from-postgres.mjs) as in a checkout.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { createRequire } from "node:module";

// require: the image's traced copy of pg holds its CommonJS files.
const pg = createRequire(import.meta.url)("pg");

/** The state's keys without a layout in Postgres (the feed never on): the same lists as lib/db/collections.ts (the suite compares them). */
export const TABLES = {
  companies: ["companies", "a"], engagements: ["seats", "a"], contacts: ["people", "a"], members: ["members", "a"], values: ["facts", "r"], unlocks: ["unlocks", "r"],
  verifications: ["verifications", "r"], ledger: ["ledger", "a"], profiles: ["profiles", "r"], follows: ["follows", "r"], pipeline: ["pipeline", "r"], moves: ["moves", "r"],
  conversations: ["conversations", "a"], signals: ["signals", "a"],
};
export const SHARED_ARRAYS = [
  "namesHidden", "proves", "referralPaid", "reportLog", "fixLog", "held", "benchRates", "roleClaims", "seatClaims", "pendingSeats", "lockedViews", "firmReview", "starterPeople",
  "starterSeats", "seatInvites", "inviteJoins", "leaderDepartures", "leaderArrivals", "peopleSeen", "proposals", "documents", "messageReports", "signins", "signinWaits",
];

const sha = (t) => createHash("sha1").update(t).digest("base64url").slice(0, 20);
const setHash = (rows) => {
  let x = 0n;
  for (const [id, h] of rows) x ^= createHash("md5").update(`${id} ${h}`).digest().readBigInt64BE(0);
  return x;
};
/** An array element's row id (lib/db/collections.ts rowsOf). */
function idsOf(xs) {
  const seen = new Set();
  return xs.map(({ v, h }) => {
    let id = v && typeof v === "object" && typeof v.id === "string" ? v.id : typeof v === "string" && v.length <= 200 ? `=${v}` : `~${h}`;
    if (seen.has(id)) {
      let n = 2;
      while (seen.has(`${id}#${n}`)) n++;
      id = `${id}#${n}`;
    }
    seen.add(id);
    return id;
  });
}
const setKey = (o, k, v) => (k === "__proto__" ? Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true }) : (o[k] = v));

function ssl(url) {
  const h = new URL(url).hostname;
  const mode = process.env.RN_DB_SSL ?? "";
  if (mode === "off" || /sslmode=disable/.test(url)) return false;
  if (mode === "verify") return { rejectUnauthorized: true };
  return mode !== "on" && (["localhost", "127.0.0.1", "::1"].includes(h) || h.endsWith(".railway.internal")) ? false : { rejectUnauthorized: false };
}

/** Read the state out of Postgres. */
export async function readState(db, undo = null) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const has = async (t, c) => (await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2", [t, c])).rows.length > 0;
    if (!(await has("state_kv", "doc"))) throw new Error("This database holds no Merlin mirror.");
    const exactly = await has("state_kv", "body");
    if (await has("mirror_version", "syncing")) {
      const v = (await db.query("SELECT syncing FROM mirror_version WHERE id = 1")).rows[0];
      if (v?.syncing) throw new Error("Postgres is part way through a resync and holds no version whole. Let the mirror finish, or restore a Postgres backup from before it.");
    }
    const meta = (await db.query("SELECT key, value, updated_at FROM mirror_meta")).rows;
    const mirror = meta.find((m) => m.key === "mirror");
    const layout = exactly ? mirror?.value.layout ?? null : null;
    const cols = exactly ? "body, pos" : "NULL AS body, NULL::float8 AS pos";
    const rows = new Map(); // collection -> id -> row
    const add = (name, r) => (rows.get(name) ?? rows.set(name, new Map()).get(name)).set(r.id, { doc: r.doc, body: r.body, pos: r.pos, hash: r.hash });
    // The whole table's text, a page at a time.
    const read = async (table, collection) => {
      const cur = `c_${table}`;
      await db.query(`DECLARE ${cur} NO SCROLL CURSOR FOR SELECT ${collection ? "collection, " : ""}id, doc::text AS doc, hash, ${cols} FROM ${table}`);
      for (;;) {
        const r = (await db.query(`FETCH 5000 FROM ${cur}`)).rows;
        for (const x of r) add(collection ? x.collection : Object.keys(TABLES).find((k) => TABLES[k][0] === table) ?? "(kv)", x);
        if (r.length < 5000) break;
      }
      await db.query(`CLOSE ${cur}`);
    };
    for (const [t] of Object.values(TABLES)) await read(t, false);
    await read("state_rows", true);
    await read("state_kv", false);
    const aggs = new Map([...rows].map(([k, m]) => [k, { n: m.size, x: setHash([...m].map(([id, r]) => [id, r.hash])) }]));
    let undone = 0;
    if (undo !== null) {
      const kept = (await has("replaced_rows", "body")) ? "body, pos" : "NULL AS body, NULL::float8 AS pos";
      const old = (await db.query(`SELECT DISTINCT ON (collection, id) collection, id, doc::text AS doc, ${kept} FROM replaced_rows WHERE version >= $1 ORDER BY collection, id, seq`, [undo])).rows;
      if (!old.length) throw new Error("No row is kept aside for that batch. See --list.");
      for (const r of old) {
        add(r.collection, { ...r, hash: r.body === null ? null : sha(r.body) });
        undone++;
      }
    }
    return { rows, aggs, layout, exactly, undone, at: mirror?.updated_at ?? null, held: meta.find((m) => m.key === "hold")?.value ?? null };
  } finally {
    await db.query("ROLLBACK");
  }
}

/** The state's JSON text, and how many rows are not proven exact, by collection. */
export function buildState({ rows, layout }) {
  const inexact = new Map();
  const doubt = (k) => inexact.set(k, (inexact.get(k) ?? 0) + 1);
  const textOf = (name, r) => {
    if (r.body !== null && (r.hash === null || sha(r.body) === r.hash)) return r.body;
    doubt(name);
    const d = JSON.parse(r.doc);
    const whole = d && typeof d === "object" && typeof d.$json === "string" ? d.$json : null;
    // A wrapped document holds its text whole.
    if (whole !== null && sha(whole) === r.hash) return inexact.set(name, inexact.get(name) - 1), whole;
    return whole ?? r.doc;
  };
  const kv = rows.get("(kv)") ?? new Map();
  const kinds = new Map(layout?.map(([k, kind]) => [k, kind]) ?? []);
  // Rows of a key the layout does not name (put back by --undo) go after it.
  const all = new Set([...kinds.keys(), ...(layout ? [] : Object.keys(TABLES)), ...[...rows.keys()].filter((k) => k !== "(kv)"), ...kv.keys()]);
  const inOrder = (name, m) =>
    [...m].sort(([ia, a], [ib, b]) => {
      if (a.pos !== null && b.pos !== null) return a.pos - b.pos;
      const t = (r) => (r.t ??= String(((d) => (d && typeof d === "object" ? d.at ?? d.createdAt ?? "" : ""))(JSON.parse(r.doc))));
      return t(a) < t(b) ? -1 : t(a) > t(b) ? 1 : ia < ib ? -1 : 1;
    });
  const out = [];
  for (const k of all) {
    if (kinds.get(k) === "k" || (!kinds.has(k) && kv.has(k) && !rows.has(k))) {
      const r = kv.get(k);
      if (r) out.push(`${JSON.stringify(k)}:${textOf("(kv)", r)}`);
      continue;
    }
    const m = rows.get(k) ?? new Map();
    const kind = kinds.get(k) ?? TABLES[k]?.[1] ?? (SHARED_ARRAYS.includes(k) ? "a" : "r");
    if ([...m.values()].some((r) => r.pos === null)) doubt(`${k} (order)`);
    const parts = inOrder(k, m).map(([id, r]) => (kind === "a" ? textOf(k, r) : `${JSON.stringify(id)}:${textOf(k, r)}`));
    out.push(`${JSON.stringify(k)}:${kind === "a" ? "[" : "{"}${parts.join(",")}${kind === "a" ? "]" : "}"}`);
  }
  for (const [k, n] of inexact) if (!n) inexact.delete(k);
  return { text: `{${out.join(",")}}`, inexact, kinds: new Map([...all].map((k) => [k, kinds.get(k) ?? TABLES[k]?.[1] ?? (rows.has(k) ? (SHARED_ARRAYS.includes(k) ? "a" : "r") : "k")])) };
}

/** A state's rows again, from its text: per collection, the count and the set hash. */
export function aggsOf(text, kinds) {
  const s = JSON.parse(text);
  const out = new Map();
  const kv = [];
  for (const k of Object.keys(s)) {
    const kind = kinds.get(k);
    if (kind === "k") kv.push([k, sha(JSON.stringify(s[k]))]);
    else {
      const rows = kind === "a" ? ((xs) => ((ids) => xs.map((x, i) => [ids[i], x.h]))(idsOf(xs)))(s[k].map((v) => ({ v, h: sha(JSON.stringify(v)) }))) : Object.keys(s[k]).map((id) => [id, sha(JSON.stringify(s[k][id]))]);
      if (rows.length) out.set(k, { n: rows.length, x: setHash(rows) });
    }
  }
  if (kv.length) out.set("(kv)", { n: kv.length, x: setHash(kv) });
  return out;
}

async function main(argv) {
  const arg = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const say = (x) => console.log(x);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to Merlin's Postgres.");
  const out = arg("--out");
  if (!argv.includes("--list") && !out) throw new Error("Name a new file: --out <file>.");
  if (out && existsSync(out)) throw new Error("That file is already there. This never writes over one: name a new file.");
  if (out && /(^|[\\/])intel\.json$/.test(out)) throw new Error("Never write intel.json itself: name it intel.restore.json (docs/RESTORE-RUNBOOK.md, The one rule).");
  const t0 = Date.now();
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  const db = new pg.Client({ connectionString: u.toString(), ssl: ssl(url), connectionTimeoutMillis: 10_000, application_name: "merlin-restore" });
  await db.connect();
  try {
    if (argv.includes("--list")) {
      if (!(await db.query("SELECT to_regclass('replaced_rows') AS t")).rows[0].t) return say("Nothing is kept aside."), 0;
      const r = (await db.query("SELECT version::text AS batch, min(at) AS at, count(*)::int AS rows, count(DISTINCT collection)::int AS collections FROM replaced_rows GROUP BY version ORDER BY version")).rows;
      say(r.length ? r.map((x) => `batch ${x.batch}  ${x.at.toISOString()}  ${x.rows} rows in ${x.collections} collections`).join("\n") : "Nothing is kept aside.");
      return 0;
    }
    const undo = arg("--undo") ?? null;
    if (undo !== null && !/^\d+$/.test(undo)) throw new Error("--undo takes a batch number (see --list).");
    const from = await readState(db, undo);
    const read = Date.now();
    if (from.held) say(`Note: the mirror is refusing to copy (${from.held.missing} rows missing from the server's own state). Postgres is as it was at ${from.at?.toISOString()}.`);
    const { text, inexact, kinds } = buildState(from);
    const total = [...from.rows.values()].reduce((n, m) => n + m.size, 0);
    if (!from.rows.get("ledger") && !from.rows.get("members")) throw new Error("Postgres holds no credit history and no members: there is nothing to restore.");
    say(`${total} rows in ${from.rows.size} collections, as Postgres held them at ${from.at?.toISOString() ?? "an unknown time"}${from.undone ? `, with ${from.undone} rows put back from batch ${undo}` : ""}.`);
    for (const [k, m] of [...from.rows].sort((a, b) => b[1].size - a[1].size)) say(`  ${k} ${m.size}`);
    if (inexact.size) {
      say(`NOT EXACT: ${[...inexact].map(([k, n]) => `${k}${/order/.test(k) ? "" : ` ${n}`}`).join(", ")}.`);
      say(from.exactly ? "These rows have no text of their own that fits their hash." : "The change feed (RN_DB_FEED) was never on here, so rows were rebuilt from their documents, in time order.");
      if (!argv.includes("--accept-inexact")) return say("Nothing was written. Add --accept-inexact to write it anyway."), 2;
    }
    writeFileSync(out, out.endsWith(".gz") ? gzipSync(text) : text, { flag: "wx", mode: 0o600 });
    // Read back from the disk and cut into rows again: what Merlin will load, against what Postgres holds.
    const back = readFileSync(out);
    const got = aggsOf((out.endsWith(".gz") ? gunzipSync(back) : back).toString("utf8"), kinds);
    const bad = [];
    let same = 0;
    if (!undo) for (const k of new Set([...from.aggs.keys(), ...got.keys()])) {
      const [a, b] = [from.aggs.get(k), got.get(k)];
      if (a?.n !== b?.n) bad.push(`${k}: ${a?.n ?? 0} rows in Postgres, ${b?.n ?? 0} in the file`);
      else if (a.x === b.x) same++;
      else if (![...inexact.keys()].some((x) => x === k)) bad.push(`${k}: the rows differ`);
    }
    if (bad.length) {
      unlinkSync(out);
      throw new Error(`The file did not match Postgres and was removed. ${bad.join("; ")}`);
    }
    say(`${undo ? "Written" : `Verified: ${same} of ${from.aggs.size} collections have the same rows and hash as Postgres`}. ${out} (${(statSync(out).size / 1e6).toFixed(1)} MB). Read ${read - t0} ms, all ${Date.now() - t0} ms.`);
    return inexact.size ? 2 : 0;
  } finally {
    await db.end().catch(() => {});
  }
}
if (/restore-from-postgres\.mjs$/.test(process.argv[1] ?? ""))
  main(process.argv.slice(2)).then(
    (c) => process.exit(c),
    (e) => {
      // pg's connection errors can name the host, never a password; a code is enough.
      console.error(`Not restored: ${e.code && e.code !== "ERR_ASSERTION" ? `Postgres or the disk said ${e.code}` : e.message}`);
      process.exit(1);
    },
  );
