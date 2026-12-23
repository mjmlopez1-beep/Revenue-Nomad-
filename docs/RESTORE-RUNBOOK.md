# Restore runbook

How to bring Merlin's state back after a bad deploy, a damaged file or a lost volume, and how
much room the data volume has left. Tested end to end by `scripts/test-restore-drill.mts`
(run it with `npx tsx scripts/test-restore-drill.mts`; it is part of `npm run test:all`).

Railway volume snapshots are not available on this workspace's plan, so the app's own backups
are the only backups.

## What is backed up, and what is not

| What | Where | Backed up? |
|---|---|---|
| The state: members, credits (the ledger), unlocks, seats, facts, plans and billing records, pipelines, proposals and documents as records, messages | `/data/intel.json` | Yes, twice (below) |
| Daily copy of the state, last 14 days, gzipped | `/data/backups/intel-YYYY-MM-DD.json.gz` (older days may still be `.json`) | It is the backup (same volume) |
| Off-site copy of the state, gzipped, last 30 days | bucket `tp-backups`, key `backups/intel-YYYY-MM-DD.json.gz` | It is the backup (off the volume) |
| Signed PDFs, uploaded documents, signatures | `/data/proposals/`, `/data/documents/`, `/data/members/` | Yes, off-site: bucket key `files/<same path>`, listed in `files/manifest.json` |
| The PDF seal key, when `RN_SEAL_KEY` is not set | `/data/seal-key.pem` | **No.** Only on the volume |
| Company icons | `/data/icons/` | No (rebuilt on their own) |
| The member seed | in the image (`data/intel-seed.enc`) | Yes, in the repo |

How the backups are written (`lib/backup.ts`):

- **Daily, on the volume.** The first write of each UTC day saves the state, gzipped, as it is
  after that write. That file is not changed again that day. 14 days are kept (old uncompressed
  `.json` days count toward the 14 and still restore).
- **Hourly, off-site.** After a write, at most once an hour, the whole state is uploaded, gzipped,
  to the bucket under the day's name, replacing that day's object. So each day's object holds the
  state as of the last upload that day.
- **Files, with the hourly upload.** Each file under `proposals/`, `documents/` and `members/`
  that is new or changed since it last went up is uploaded once, as `files/<path>`. What went up
  is tracked in `/data/backups/files-manifest.json` (paths, sizes, SHA-256; never contents), and a
  copy goes up as `files/manifest.json`. When an account is deleted (the 30-day delete after a
  closure, or an admin deleting a test member), that account's files are deleted on the volume
  **and their copies in the bucket**, and they leave the manifest; a copy that can't be deleted at
  once is retried with the next file backup. A file removed for any other reason is marked gone
  in the manifest; its copy stays in the bucket for 30 days (below). A file that changes (a
  member's saved signature) is replaced by its new version under the same key.
- **Kept 30 days off-site, then deleted by Merlin** (`pruneBackups`, once a day with the first
  write, never on a day uploads are held after a restore). Merlin lists `backups/` in the bucket
  and deletes every state copy (`intel-<day>.json.gz` or `.json`, and `before-*` safety copies)
  whose day is 30 or more days before today, and every file copy marked gone in the manifest on a
  day 30 or more days back (that entry then leaves the manifest). Today's copy and those of the
  last 29 days are never deleted, and `files/manifest.json` never is. On the volume the
  `before-*` safety copies and the state files kept aside after an incident
  (`intel.json.replaced-*`, `intel.json.corrupt-*`, `intel.restore.json.applied-*`,
  `intel.restore.json.bad-*`) go after the same 30 days. A delete that fails is tried again the
  next day. The log line is `backup prune: N off-site copies past 30 days deleted, N on the
  volume, N to retry tomorrow` (counts only). So data deleted in Merlin is gone from every copy
  within 30 days. To keep an old copy longer for an investigation, download it first.

When Merlin starts and `intel.json` is damaged or missing, it loads the newest daily backup that
reads, keeps the damaged file as `intel.json.corrupt-<time>`, logs `STATE DAMAGED` or
`STATE MISSING` and `STATE RESTORED from backups/...`, and `/api/health` says `"state":"restored"`.
After any restore, nothing is uploaded off-site until the next UTC day (files included), so
today's off-site copy (possibly the best one left) is not replaced by an older state.

## Which copy to use

| What happened | Use | What is lost |
|---|---|---|
| The volume is lost, or `intel.json` is gone, damaged or half of it is missing | **E, from Postgres** | normally the last second or so |
| Postgres is gone too | B, the off-site copy | up to about an hour, or since the last change that day |
| A bad change or deploy, to go back to this morning | A, a daily copy | everything since |

Before restarting, check that `RN_DB_MIRROR=1` runs a release with the guard (lib/db/guard.ts): it never lets a start on an
empty volume or an older file delete Postgres's rows. On an older release set `RN_DB_MIRROR=0` first, or Postgres is emptied
to match the volume.

## The one rule

Never copy a file over `/data/intel.json` while the server runs. The server keeps the state in
memory and writes it back on the next change, so your file would be overwritten within seconds,
and the next upload could replace the off-site copy.

If `RN_DB_WRITES` is set, unset it before any restore of an older state: with it on, members' follows, profiles, pipelines
and bells stay as Postgres has them, whatever the file says (`lib/db/README.md`, Writes). Set it again after.

Unset it for a stronger reason too: on a release from before December 23, 2026, a start with it on, over a backup made while it
was off, could delete from Postgres the follows, profiles, pipelines and bells the backup lacked, before the mirror had judged
the backup. Nothing was kept aside for those. Later releases wait while `intel.origin.json` is on the volume or the mirror is
refusing, and members' changes go to the file alone until then. Set it again only once `GET /api/admin/db-mirror` shows
`caughtUp: true` with nothing refused and `intel.origin.json` is gone.

Instead put the state you want at **`/data/intel.restore.json`** (plain JSON or gzipped, both
work: keep that name either way) and restart. On start Merlin
checks that it is a Merlin state, keeps the current file as `intel.json.replaced-<time>`, puts
the restore file in its place, renames it to `intel.restore.json.applied-<time>` (so the next
restart does not apply it again), holds off-site uploads for the day, and logs
`STATE RESTORED from intel.restore.json`. A file that is not a Merlin state is renamed to
`intel.restore.json.bad-<time>` and changes nothing.

## Going back to an older release (once `RN_LEDGER_APPEND=1` has ever been on)

**Never deploy a release from before the append-only ledger straight onto this state.** Undo, refunds and repairs are lines of
their own now, and an older release does not understand them. Members' balances start right, then go wrong: a refund can count an
undone unlock as still paid, and a waiting credit can be paid twice. Setting the switch to nothing is not enough: the
lines are still there.

If you have to go back:

1. On the release running now, set `RN_LEDGER_APPEND=fold` and restart. Members keep working; nothing is lost.
2. Wait for the log line `ledger: folded (N lines fewer). An older release can run on this state now.` If it says
   `ledger: NOT folded`, do not go on: restart to try again.
3. Deploy the older release. Leave the variable as it is: the older release does not read it.

If the release running now cannot start, so step 1 is not possible, deploy the oldest release that has the append-only ledger
and do step 1 there. Restoring a backup from before the switch was turned on also works, and loses everything since.

If an older release already ran on the state: go forward again to a release with the ledger at once. Then compare the credits it
gave in that time (`refund`, `fill`, `verify` lines dated in it) by hand; Merlin does not find those on its own.
A backup made while the switch was on holds such lines too: restore it only on a release with the append-only ledger.

## A. Roll back to one of the daily backups on the volume

Use this after a bad deploy or a bad change, when the volume is fine.

1. Open a shell in the running service: `railway ssh` (Railway CLI, linked to the project and the
   Merlin service), or the service's shell in the Railway dashboard.
2. See what there is: `ls -la /data/backups/`. Pick the day to go back to.
3. `cp /data/backups/intel-YYYY-MM-DD.json.gz /data/intel.restore.json` (or the `.json` file,
   for a day from before compression)
4. Restart the service (Railway dashboard: the service, the latest deployment, Restart).
5. Check: the deploy log has `STATE RESTORED from intel.restore.json`; `GET /api/health` answers
   `"state":"restored"`; Pilot metrics shows the members and counts you expect.

**Lost:** everything members did after that day's first write (a few minutes past midnight UTC
on that day, or later if that day was quiet). Daily files are the state at the start of the day.

## A2. Undo the one-time test records cleanup (December 2026)

The first start after that deploy removed the test records the owner's audit found (`lib/testCleanup.ts`). Before it
changed anything it wrote the whole state to `/data/backups/before-test-cleanup-<time>.json.gz` (the name is in the log
line `Test records cleanup (one time): ...` and in the state at `flags.testCleanup.backup`). That file is not a daily
backup: it is never loaded on its own, and it is deleted (on the volume and in the bucket) 30 days after it was written. To go back to it:

1. Set `RN_TEST_CLEANUP=off` on the service, so the cleanup does not run again on the restored state.
2. `cp /data/backups/before-test-cleanup-<time>.json.gz /data/intel.restore.json`, then restart (as in A).
3. Anything members did after the cleanup ran is not in that file. Files of the removed contract are not brought back by this.

Merlin deletes the `before-test-cleanup-*` file 30 days after it was written; copy it somewhere else first to keep it longer.

## B. Restore from the off-site bucket (the volume is lost, or every local backup is bad)

1. In Railway, open the bucket `tp-backups`. Find `backups/intel-YYYY-MM-DD.json.gz` (or `.json`,
   for days from before compression) for the
   newest day (check its size is close to the others).
2. Make a short-lived download link for it, from your own computer, with the bucket's credentials
   (Railway: the bucket, Credentials) and the AWS CLI:

   ```
   aws s3 presign s3://<RN_BACKUP_S3_BUCKET>/backups/intel-YYYY-MM-DD.json.gz \
     --endpoint-url <RN_BACKUP_S3_ENDPOINT> --region auto --expires-in 900
   ```

   (The bucket's real name and endpoint are the service's `RN_BACKUP_S3_BUCKET` and
   `RN_BACKUP_S3_ENDPOINT` variables.) Or download the file from the bucket's page in Railway
   and upload it somewhere private you can fetch from for a few minutes.
3. In a shell in the service (`railway ssh`), fetch it to the restore name. The image has Node:

   ```
   node -e 'fetch(process.argv[1]).then(r=>{if(!r.ok)throw new Error("HTTP "+r.status);return r.arrayBuffer()}).then(a=>{const b=Buffer.from(a);const t=b[0]===0x1f&&b[1]===0x8b?require("zlib").gunzipSync(b).toString():b.toString();JSON.parse(t);require("fs").writeFileSync("/data/intel.restore.json",t);console.log("ok",t.length)})' '<the link>'
   ```

4. Restart the service, then check as in A, step 5.

On a brand-new empty volume this works the same: with only `intel.restore.json` there, Merlin
starts from it. (An empty volume with no restore file starts as an empty table and holds uploads
for the day, so it never replaces the off-site copy.)

5. If the volume was lost, put the files back too (step D).

**Lost:** what members did after that object's last upload (up to about an hour before the last
change that day). If the volume is lost and `RN_SEAL_KEY` is not set, also the PDF seal key, so
copies sealed before cannot be checked on `/check` any more.

## E. Rebuild the state from Postgres (the newest copy there is)

Every change is copied to Postgres within moments, so this loses the least. It needs the mirror to have been on; for an exact
copy, the change feed too (`RN_DB_FEED=1`, at least one start with it). `scripts/restore-from-postgres.mjs` only reads
Postgres, in one snapshot, and writes one new file. It never writes over a file, and never `intel.json` itself.

1. Do not confirm anything on the admin endpoint. If Merlin already started on an empty volume, its log says `REFUSING TO DELETE
   FROM POSTGRES` and Postgres is as it was.
2. Open a shell in the service (`railway ssh`), where `DATABASE_URL` is set already, and run:

   ```
   node /app/restore-from-postgres.mjs --out /data/intel.restore.json
   ```

   It prints the rows of each collection (counts only) and must end with `Verified: N of N collections have the same rows and
   hash as Postgres`, exit code 0. It reads the file back from the disk to say so. A production-sized state (60,000 rows) takes
   a second or two.
3. Restart the service. The log has `STATE RESTORED from intel.restore.json`, then `db mirror: Postgres already matches the
   state` (or a handful of rows the load itself tidied). Check as in A, step 5.
4. If the volume was lost, put the files back too (step D).

No shell in the service? Run it in a checkout of this repo with the database's public address, then bring the file in as in B,
steps 2 and 3 (`--out intel.restore.json.gz` writes it gzipped):

```
DATABASE_URL='<Postgres, public address>' node scripts/restore-from-postgres.mjs --out intel.restore.json
```

If it stops:

- **`NOT EXACT`, exit 2, nothing written.** Some rows are not proven to be exactly what Merlin wrote: the change feed was never
  on, or a row was edited by hand. `--accept-inexact` writes the file anyway. Every record is there, but the keys inside a
  record are in another order and lists are sorted by time. After such a restore the mirror refuses (each credit line is known
  by its text, so all look new): compare the counts, then confirm as below.
- **`part way through a resync`.** The mirror was copying when it was cut off. Start Merlin on the right file and it finishes, or
  restore a Postgres backup from before.
- **`did not match Postgres and was removed`.** Nothing to use was left behind. Use B.

### A loss confirmed by mistake

Rows a confirmed loss (or a start) took out of Postgres are kept 30 days. `node /app/restore-from-postgres.mjs --list` names
the batches; add `--undo <batch>` to step 2 to put those rows back as they were. Rows written since stay.

### Rehearsed

`scripts/test-db-restore.mts` rehearses all of this at each CI run: 60,199 rows (6.7 MB) after 300 random commits came back
byte for byte in 1.1 seconds, Merlin started on the file, and the mirror went on from it.

## D. Put the uploaded files back from the bucket

Use this after a lost volume (after B), or when files are missing on the volume.

1. In the service's variables, set `RN_RESTORE_FILES=1` (the `RN_BACKUP_S3_*` variables must be set,
   as they are for the backups).
2. Restart the service. At start Merlin reads `files/manifest.json` from the bucket, and for every
   file listed that is missing on the volume (or differs), downloads `files/<path>`, checks its
   SHA-256 against the manifest and writes it in place (readable by the server alone). Files
   already there are left alone; nothing is deleted. A changed object, or a path outside
   `proposals/`, `documents/` and `members/`, is refused.
3. Check the log: `FILES RESTORED from the bucket: N put back, N already there, N could not be.`
   (counts only). `FILES NOT RESTORED: ...` means the bucket or its manifest could not be read.
4. Remove `RN_RESTORE_FILES` (running it again is harmless, but it reads the whole manifest at
   every start).

Files of deleted accounts are no longer in the bucket or its manifest, so they never come back.
Other files deleted on the volume before the last upload are marked gone in the manifest and are
not brought back either (their copies stay in the bucket for 30 days after they were marked gone, then Merlin deletes them).

**Lost:** files written after their last hourly upload.

## C. Restore from an admin export (last resort)

Pilot metrics, Download backup (`GET /api/table?export=1`, admins only) gives a copy of the
state. It is made for audits, so it leaves things out on purpose: one-time sign-in links,
and every member's private data: pipelines, proposals, documents, notes on companies, their
network and Google or Granola connections, writing voice, LinkedIn imports, the text of messages,
peer notes, AI usage, Evidence Bank, outbox, and who shared each benchmark rate. Members,
credits, unlocks, seats, facts, profiles and plans come back exactly (the drill checks this).

To use it, put the file somewhere you can fetch from (for example upload it to the bucket with
`aws s3 cp` and presign it as in B), then follow B, steps 3 and 4.

**Lost:** everything after the export was downloaded, and all the private data listed above.

## After any restore

- **From a daily or off-site copy (A, B, C), the Postgres mirror refuses to copy** until an admin confirms, because Postgres
  holds newer rows. First decide whether E would lose less. If the older copy is what you want: `GET /api/admin/db-mirror`
  shows `refusing` with the counts, then `POST` to it `{ "op": "confirm", "rows": <the count it names> }` as a signed-in admin.
  What Postgres held is kept aside for 30 days.

- **Never restart or deploy between a restore and the mirror's answer.** Wait until `GET /api/admin/db-mirror` shows either
  `refusing`, or `caughtUp: true` with nothing refused. If Postgres was down during the restore, wait for it to come back
  first. On a release from before the lasting refusal (one without `lib/db/origin.ts`) this is a must, and `refusing` is not
  enough: also check that Postgres has the row, `SELECT 1 FROM mirror_meta WHERE key = 'hold'`. Without it the next start takes
  the backup for the real file and deletes from Postgres what the backup lacks. If the row is not there, do not restart: decide
  now, by confirming or by restoring from Postgres (E). Later releases keep refusing over a restart, but waiting costs nothing.
- **Leave `intel.origin.json` on the volume.** It says the state came from a backup, so a restart is refused too. Merlin
  removes it by itself. What a start removed by mistake can be put back for 30 days (`--undo`, E).

- **With `RN_DB_CLAIMS` naming `money`** (or `all`), Postgres still knows of payments the older file does not hold, and Stripe's
  events for them are answered "send it again" until an admin decides. With one web process running and the older copy being
  the one you want: `GET /api/admin/db-mirror` shows `claims.missing` (events and credits), then `POST` to it
  `{ "op": "forget-money", "keys": <the two added up> }`. Stripe's next delivery gives the credits again. Do it within the
  3 days Stripe keeps trying, or resend the events from its dashboard.
- Today's off-site object is left as it was; uploads start again tomorrow under tomorrow's name.
- Members who signed up after the backup are gone and must join again. Payments made after it
  are still at Stripe: Stripe resends webhooks for up to 3 days, and the plan comes back on the
  member's next invoice or a resent event. Check Stripe's dashboard for payments in the lost window.
- Credits members earned or spent in the lost window are gone; there is no record to replay.

## Storage

Pilot metrics has a Storage card (admins only): the state file, the daily backups (compressed),
uploaded files by folder, how many uploaded files have a copy in the bucket, and the volume's
size, used and free space. Over 70% full the card says so, and the server log has one line a day:
`DISK WARNING: the data volume is N% full ...`.

The volume is 500 MB. Railway reported about 159 MB used (7-day peak 170 MB, low 91 MB), with
14 uncompressed daily copies of the state.

### Growth (estimates)

These are **estimates** from the code and from measured sizes, not measurements of production.
The Storage card shows the real numbers; check them against this monthly.

What takes room:

- **The state is stored once in full and 14 times gzipped.** gzip made the drill's state 8.1
  times smaller (measured: 16,623 bytes to 2,057). So every byte the state grows costs about
  1 + 14 / 8 = **2.75 bytes** of volume (it was 15 before compression).
- **Uploaded and signed files** (PDFs, signatures) are stored once on the volume. Their off-site
  copies are in the bucket and take no room on the volume (the manifest is a few KB).
- The volume will drop by itself over the 14 days after this ships, as the old uncompressed daily
  copies age out. If most of today's 159 MB is state copies, it settles at **about 30 to 40 MB**
  (estimate); the table starts from 40 MB.

Per active member (measured: a ledger row is about 130 bytes, a fact about 140 bytes):

| Item | Estimate |
|---|---|
| Joining: member record, profile, sign-ins, visits | about 2 KB of state, once |
| Connecting Google contacts or a LinkedIn export (stored in the state) | about 100 to 300 KB of state, once (use 150 KB averaged over all members) |
| A month of use: about 60 ledger rows, 20 facts, pipeline and notes, messages, alerts, product signals, proposal and document records | about 30 to 60 KB of state a month (use 45 KB) |
| On the volume per month for the state (x 2.75) | about 0.12 MB |
| Uploaded and signed PDFs (Close members sending proposals or documents) | about 0.3 MB a month averaged over all members (1 MB for an active Close member; one upload can be up to 15 MB) |
| **Total per active member** | **about 0.4 MB a month, plus about 0.4 MB once** |

PDFs are now most of the growth, and they compress poorly.

When 500 MB would fill, starting from about 40 MB used (460 MB free; the 70% warning comes at 350 MB):

| Active members | One-time | Per month | 70% warning | Full |
|---|---|---|---|---|
| 10 | about 4 MB | about 4 MB | in about 6 years | in about 9 years |
| 100 | about 40 MB | about 42 MB | in about 6 months | in about 10 months |
| 1,000 | about 410 MB | about 420 MB | at once | within days of them joining |

(Before compression the same table read: 10 members full in about 32 months, 100 in 1 to 2
months, 1,000 did not fit.)

Also growing, not per member: the weekly scan, Crystal Ball (120 days kept), company websites and
funding filings in the state (each x 2.75 now), and company icons.

What to do before a few hundred active members (owner decisions, none made yet):

1. Grow the volume in Railway (the simplest).
2. Keep fewer daily copies on the volume (7 instead of 14), now that there is an off-site copy.
3. Move uploaded PDFs off the volume (the bucket already holds a copy of each).
