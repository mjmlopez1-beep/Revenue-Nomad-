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
| Daily copy of the state, last 14 days | `/data/backups/intel-YYYY-MM-DD.json` | It is the backup (same volume) |
| Off-site copy of the state | bucket `tp-backups`, key `backups/intel-YYYY-MM-DD.json` | It is the backup (off the volume) |
| Signed PDFs, uploaded documents, signatures | `/data/proposals/`, `/data/documents/`, `/data/members/` | **No.** Only on the volume |
| The PDF seal key, when `RN_SEAL_KEY` is not set | `/data/seal-key.pem` | **No.** Only on the volume |
| Company icons | `/data/icons/` | No (rebuilt on their own) |
| The member seed | in the image (`data/intel-seed.enc`) | Yes, in the repo |

How the two state backups are written (`lib/backup.ts`):

- **Daily, on the volume.** The first write of each UTC day saves the state as it is after that
  write. That file is not changed again that day. 14 days are kept.
- **Hourly, off-site.** After a write, at most once an hour, the whole state is uploaded to the
  bucket under the day's name, replacing that day's object. So each day's object holds the state
  as of the last upload that day.

When Merlin starts and `intel.json` is damaged or missing, it loads the newest daily backup that
reads, keeps the damaged file as `intel.json.corrupt-<time>`, logs `STATE DAMAGED` or
`STATE MISSING` and `STATE RESTORED from backups/...`, and `/api/health` says `"state":"restored"`.
After any restore, nothing is uploaded off-site until the next UTC day, so today's off-site copy
(possibly the best one left) is not replaced by an older state.

## The one rule

Never copy a file over `/data/intel.json` while the server runs. The server keeps the state in
memory and writes it back on the next change, so your file would be overwritten within seconds,
and the next upload could replace the off-site copy.

Instead put the state you want at **`/data/intel.restore.json`** and restart. On start Merlin
checks that it is a Merlin state, keeps the current file as `intel.json.replaced-<time>`, puts
the restore file in its place, renames it to `intel.restore.json.applied-<time>` (so the next
restart does not apply it again), holds off-site uploads for the day, and logs
`STATE RESTORED from intel.restore.json`. A file that is not a Merlin state is renamed to
`intel.restore.json.bad-<time>` and changes nothing.

## A. Roll back to one of the daily backups on the volume

Use this after a bad deploy or a bad change, when the volume is fine.

1. Open a shell in the running service: `railway ssh` (Railway CLI, linked to the project and the
   Merlin service), or the service's shell in the Railway dashboard.
2. See what there is: `ls -la /data/backups/`. Pick the day to go back to.
3. `cp /data/backups/intel-YYYY-MM-DD.json /data/intel.restore.json`
4. Restart the service (Railway dashboard: the service, the latest deployment, Restart).
5. Check: the deploy log has `STATE RESTORED from intel.restore.json`; `GET /api/health` answers
   `"state":"restored"`; Pilot metrics shows the members and counts you expect.

**Lost:** everything members did after that day's first write (a few minutes past midnight UTC
on that day, or later if that day was quiet). Daily files are the state at the start of the day.

## B. Restore from the off-site bucket (the volume is lost, or every local backup is bad)

1. In Railway, open the bucket `tp-backups`. Find `backups/intel-YYYY-MM-DD.json` for the
   newest day (check its size is close to the others).
2. Make a short-lived download link for it, from your own computer, with the bucket's credentials
   (Railway: the bucket, Credentials) and the AWS CLI:

   ```
   aws s3 presign s3://<RN_BACKUP_S3_BUCKET>/backups/intel-YYYY-MM-DD.json \
     --endpoint-url <RN_BACKUP_S3_ENDPOINT> --region auto --expires-in 900
   ```

   (The bucket's real name and endpoint are the service's `RN_BACKUP_S3_BUCKET` and
   `RN_BACKUP_S3_ENDPOINT` variables.) Or download the file from the bucket's page in Railway
   and upload it somewhere private you can fetch from for a few minutes.
3. In a shell in the service (`railway ssh`), fetch it to the restore name. The image has Node:

   ```
   node -e 'fetch(process.argv[1]).then(r=>{if(!r.ok)throw new Error("HTTP "+r.status);return r.text()}).then(t=>{JSON.parse(t);require("fs").writeFileSync("/data/intel.restore.json",t);console.log("ok",t.length)})' '<the link>'
   ```

4. Restart the service, then check as in A, step 5.

On a brand-new empty volume this works the same: with only `intel.restore.json` there, Merlin
starts from it. (An empty volume with no restore file starts as an empty table and holds uploads
for the day, so it never replaces the off-site copy.)

**Lost:** what members did after that object's last upload (up to about an hour before the last
change that day). If the volume is lost, also lost: signed PDFs, uploaded documents and saved
signatures (`proposals/`, `documents/`, `members/`), and, unless `RN_SEAL_KEY` is set, the PDF
seal key, so copies sealed before cannot be checked on `/check` any more. Records of those
proposals and documents come back with the state; their files do not.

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

- Today's off-site object is left as it was; uploads start again tomorrow under tomorrow's name.
- Members who signed up after the backup are gone and must join again. Payments made after it
  are still at Stripe: Stripe resends webhooks for up to 3 days, and the plan comes back on the
  member's next invoice or a resent event. Check Stripe's dashboard for payments in the lost window.
- Credits members earned or spent in the lost window are gone; there is no record to replay.

## Storage

Pilot metrics has a Storage card (admins only): the state file, the daily backups, uploaded files
by folder, and the volume's size, used and free space. Over 70% full the card says so, and the
server log has one line a day: `DISK WARNING: the data volume is N% full ...`.

The volume is 500 MB. Railway reported about 159 MB used (7-day peak 170 MB, low 91 MB).

### Growth (estimates)

These are **estimates** from the code and from measured row sizes, not measurements of
production. The Storage card shows the real numbers; check them against this monthly.

What takes room:

- **The state is stored 15 times**: `intel.json` plus 14 daily backups. Every byte the state
  grows costs about 15 bytes of volume.
- **Uploaded and signed files** (PDFs) are stored once and are never in a backup.

Per active member (measured: a ledger row is about 130 bytes, a fact about 140 bytes):

| Item | Estimate |
|---|---|
| Joining: member record, profile, sign-ins, visits | about 2 KB, once |
| Connecting Google contacts or a LinkedIn export (stored in the state) | about 100 to 300 KB, once, for members who connect |
| A month of use: about 60 ledger rows, 20 facts, pipeline and notes, messages, alerts, product signals, proposal and document records | about 30 to 60 KB a month (use 45 KB) |
| On the volume per month (state x 15) | about 0.7 MB |
| Uploaded and signed PDFs (Close members sending proposals or documents) | about 0.3 MB a month averaged over all members (1 MB for an active Close member; one upload can be up to 15 MB) |
| **Total per active member** | **about 1 MB a month, plus about 2 MB once (15 x 150 KB) if they connect a network** |

When 500 MB would fill, starting from 159 MB used (341 MB free; the 70% warning comes at 350 MB):

| Active members | One-time | Per month | 70% warning | Full |
|---|---|---|---|---|
| 10 | about 20 MB | about 10 MB | in about 17 months | in about 32 months |
| 100 | about 225 MB | about 100 MB | within the first weeks | in about 1 to 2 months |
| 1,000 | about 2.2 GB | about 1 GB | at once | does not fit |

Also growing, not per member: the weekly scan, Crystal Ball (120 days kept), company websites and
funding filings in the state (each x 15), and company icons.

What to do before about 100 active members (owner decisions, none made yet):

1. Grow the volume in Railway (the simplest).
2. Keep fewer daily copies on the volume (7 instead of 14), now that there is an off-site copy.
3. Compress the daily copies (JSON shrinks about 5 to 10 times with gzip); the restore code would
   then read `.json.gz` too.
4. Back up `proposals/` and `documents/` off-site as well: today they exist only on the volume.
