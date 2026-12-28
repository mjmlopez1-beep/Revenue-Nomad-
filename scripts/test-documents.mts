/**
 * Checks of documents to sign (lib/documents, app/api/documents, the document side of app/api/sign).
 * No server: lib/table.ts runs in process on a made-up seed in a temporary data dir, billing live
 * with made-up Stripe settings, email "on" with a fake endpoint, and fetch replaced, so nothing
 * leaves the machine and every email is caught. The PDFs are made here with pdf-lib.
 *
 *   npx tsx scripts/test-documents.mts      exits 1 on any failure
 *
 * Covered: the upload (a PDF only, a Word file and a broken file refused in words, the size cap,
 * kept on the data volume and private, its SHA-256), placing fields (every kind, kept on the page,
 * a new signer's fields keep their signer), signers in order (the sender too), the plan gate,
 * sending (only the first signer's link, the pipeline told), the signer's side (waiting for their
 * turn, the email code, consent, the hash, required fields, typed and drawn signatures, only their
 * own fields), the next signer told, the final PDF (the values stamped in, read back with pdf.js,
 * page count with pdf-lib, the audit trail page with both fingerprints, emails, IPs, browsers and
 * the consent version), the final file's SHA-256 recorded, everyone emailed the PDF, the finished
 * page and its download, decline and void, an expired or tampered link, and privacy (another
 * member, the export, the table).
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";

const dir = mkdtempSync(path.join(tmpdir(), "rn-documents-"));
const DAY = 86_400_000;
const t0 = Date.now();
const iso = (ms: number) => new Date(t0 + ms).toISOString();

const co = (id: string, name: string, site: string) => ({ id, fields: { name, website: site, industry: "Manufacturing", employees: "51–200", revenue: "$5M–$20M", hq: "Columbus, OH" } });
const member = (id: string, name: string, title: string) => ({ id, name, email: `${id.slice(4)}.docs@example.com`, title, token: `tok-${id.slice(4)}-docs` });
const members = [member("mem_pat", "Pat Rowan", "Fractional VP Sales"), member("mem_oth", "Oona Other", "Fractional CMO"), member("mem_fre", "Fred Free", "Fractional VP Sales")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies: [co("c_acme", "Acme Robotics", "acmerobotics.example")], engagements: [], contacts: [] }));
const trial = { trialStartedAt: iso(-5 * DAY), trialEndsAt: iso(16 * DAY) };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: Object.fromEntries(members.map((m) => [m.id, iso(-DAY)])),
    profiles: { mem_pat: { function: "Sales", title: "Fractional VP Sales", onboarded: true }, mem_oth: { function: "Marketing", onboarded: true }, mem_fre: { function: "Sales", onboarded: true } },
    billing: { members: { mem_pat: trial, mem_oth: trial, mem_fre: { trialStartedAt: iso(-30 * DAY), trialEndsAt: iso(-9 * DAY) } }, events: [], payments: [], ended: [] },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_ID_SECRET: "test-id-secret-documents",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_FREE_COMPANY: "off",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  RN_DOC_MAX_MB: "2",
  STRIPE_SECRET_KEY: "sk_test_documents",
  STRIPE_WEBHOOK_SECRET: "whsec_test_documents",
  STRIPE_PRICE_MONTH: "price_month_documents",
  STRIPE_PRICE_YEAR: "price_year_documents",
  RESEND_API_KEY: "test-key-documents",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RN_GOOGLE", "RN_EMAIL_REPLY_TO", "RN_AI_DRAFTS"]) delete process.env[k];

type Mail = { to: string; subject: string; text: string; html: string; attachments?: { filename: string; content: string }[] };
const mails: Mail[] = [];
let others = 0;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === "http://127.0.0.1:9/fake-email") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to[0], subject: b.subject, text: b.text, html: b.html, attachments: b.attachments });
    return new Response(JSON.stringify({ id: "fake" }), { status: 200 });
  }
  others++;
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};
const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** A tiny PNG (a drawn signature), made here. */
function png(w = 40, h = 12): string {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0), ihdr.writeUInt32BE(h, 4), (ihdr[8] = 8), (ihdr[9] = 6);
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, (_, x) => Buffer.from(x === y * 3 ? [10, 26, 19, 255] : [0, 0, 0, 0])))])));
  const b = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${b.toString("base64")}`;
}

async function main() {
  const T = await import("../lib/table");
  const S = await import("../lib/documents/store");
  const PS = await import("../lib/proposals/store");
  const H = await import("../lib/proposals/pipelineHook");
  const { CONSENT_VERSION } = await import("../lib/proposals/types");
  const { PDFDocument, StandardFonts, degrees } = await import("pdf-lib");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const textOf = async (bytes: Uint8Array) => {
    const d = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
    const out: string[] = [];
    for (let i = 1; i <= d.numPages; i++) out.push(((await (await d.getPage(i)).getTextContent()).items as { str: string }[]).map((x) => x.str).join(" "));
    return out;
  };

  const BASE = "https://post.example.com";
  const PAT = "tok-pat-docs";
  const OTH = "tok-oth-docs";
  const FRE = "tok-fre-docs";
  const who = { ip: "203.0.113.9", ua: "Mozilla/5.0 (made-up signer browser)" };
  const who2 = { ip: "198.51.100.4", ua: "Mozilla/5.0 (second made-up browser)" };
  const ACME = T.tableInternals.pubId("c_acme");
  const pipe: { companyId: string; kind: string; from?: unknown }[] = [];
  H.setPipelineHook((s, memberId, companyId, kind, at, from) => {
    pipe.push({ companyId, kind, from });
    return H.proposalToPipeline(s, memberId, companyId, kind, at, from);
  });
  const deals = async () => ((await T.loadState()).pipeline?.mem_pat?.entries ?? []).filter((e) => e.companyId === "c_acme");
  const tokenOf = (t: string) => t.match(/\/sign\/(ds_[^\s"<]+)/)?.[1] ?? "";
  const lastTo = (to: string) => [...mails].reverse().find((m) => m.to === to);

  // A made-up agreement, two pages, the second one turned (a landscape schedule).
  const src = await PDFDocument.create();
  const f = await src.embedFont(StandardFonts.Helvetica);
  const p1 = src.addPage([612, 792]);
  p1.drawText("Consulting Agreement between Pat Rowan and Acme Robotics", { x: 54, y: 730, size: 14, font: f });
  p1.drawText("Client signature:", { x: 54, y: 200, size: 10, font: f });
  const p2 = src.addPage([612, 792]);
  p2.setRotation(degrees(90));
  p2.drawText("Schedule A", { x: 54, y: 730, size: 14, font: f });
  const original = await src.save();

  /* ================= upload ================= */
  console.log("\nupload");
  check("not a PDF: refused", (await refused(S.uploadDocument(PAT, "notes.pdf", Buffer.from("hello there, not a pdf"), BASE)))?.includes("isn't a PDF"));
  check("a Word file: PDF only, and how to make one", (await refused(S.uploadDocument(PAT, "contract.docx", Buffer.from("PK..."), BASE)))?.includes("Save as or Download, then PDF"));
  check("a broken PDF: refused in words", /didn't open|no pages/.test((await refused(S.uploadDocument(PAT, "x.pdf", Buffer.from("%PDF-1.7\nnot really"), BASE))) ?? ""));
  check("over the size cap (RN_DOC_MAX_MB): refused", (await refused(S.uploadDocument(PAT, "big.pdf", Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(2.2 * 1024 * 1024)]), BASE)))?.includes("over 2 MB"));
  check("signed out: refused", (await refused(S.uploadDocument(null, "a.pdf", original, BASE)))?.includes("signed out"));
  let d = await S.uploadDocument(PAT, "Acme consulting agreement.pdf", original, BASE);
  check("uploaded: a draft, its pages as shown (the turned page landscape), its SHA-256", d.status === "draft" && d.pages.length === 2 && d.pages[0].w === 612 && d.pages[1].w === 792 && d.pages[1].h === 612 && d.sha256 === sha(original) && d.title === "Acme consulting agreement", d.pages);
  const file = path.join(dir, "documents", d.id, "original.pdf");
  check("the PDF is on the data volume, private to the server (0600), byte for byte", existsSync(file) && (statSync(file).mode & 0o777) === 0o600 && sha(readFileSync(file)) === sha(original));
  check("never in the state", !readFileSync(path.join(dir, "intel.json"), "utf8").includes(Buffer.from(original).subarray(0, 400).toString("base64").slice(0, 60)) && readFileSync(path.join(dir, "intel.json"), "utf8").length < 20_000);
  check("it lists with the proposals", (await PS.listProposals(PAT, BASE)).documents.some((x) => x.id === d.id));

  /* ================= fields and signers ================= */
  console.log("\nfields and signers");
  await T.perform(PAT, { type: "unlock", entity: "company", id: ACME, field: "identity" } as never, BASE);
  const fieldsFor = (dana: string, me: string) => [
    { id: "sig1", page: 0, x: 0.1, y: 0.72, w: 0.3, h: 0.05, kind: "signature", signer: dana },
    { id: "dat1", page: 0, x: 0.5, y: 0.72, w: 0.18, h: 0.03, kind: "date", signer: dana },
    { id: "nam1", page: 0, x: 0.1, y: 0.8, w: 0.3, h: 0.03, kind: "name", signer: dana },
    { id: "ini1", page: 1, x: 0.8, y: 0.85, w: 0.08, h: 0.05, kind: "initials", signer: dana },
    { id: "txt1", page: 0, x: 0.5, y: 0.8, w: 0.3, h: 0.03, kind: "text", signer: dana, label: "Start date", required: true },
    { id: "box1", page: 0, x: 0.1, y: 0.86, w: 0.03, h: 0.023, kind: "checkbox", signer: dana, required: true },
    { id: "sig2", page: 0, x: 0.5, y: 0.9, w: 0.3, h: 0.05, kind: "signature", signer: me },
    { id: "bad1", page: 7, x: 0.1, y: 0.1, w: 0.1, h: 0.1, kind: "signature", signer: dana },
    { id: "bad2", page: 0, x: 0.1, y: 0.1, w: 0.1, h: 0.1, kind: "stamp", signer: dana },
    { id: "far1", page: 0, x: 1.4, y: -2, w: 0.2, h: 0.04, kind: "text", signer: dana, required: false },
  ];
  d = await S.updateDocument(
    PAT,
    d.id,
    {
      title: "Acme consulting agreement",
      companyId: ACME,
      signers: [
        { id: "new_dana", name: "Dana Whitfield", email: "Dana@AcmeRobotics.example", title: "COO" },
        { id: "new_me", name: "Pat Rowan", email: "pat.docs@example.com" },
      ],
      fields: fieldsFor("new_dana", "new_me"),
    },
    BASE,
  );
  const dana = d.signers[0];
  const meS = d.signers[1];
  check("signers in order, emails lowercased, Merlin's own ids", d.signers.map((x) => x.email).join() === "dana@acmerobotics.example,pat.docs@example.com" && /^ds_/.test(dana.id) && /^ds_/.test(meS.id) && d.ordered);
  check("the member as a signer is marked as the sender", meS.sender && !dana.sender);
  check("fields placed in the same change keep their new signer", d.fields.filter((x) => x.signer === dana.id).length === 7 && d.fields.find((x) => x.id === "sig2")?.signer === meS.id, d.fields.map((x) => [x.id, x.signer]));
  check("a field off the pages or of no known kind is dropped; one off the edge is kept on the page", !d.fields.some((x) => x.id === "bad1" || x.id === "bad2") && (() => { const x = d.fields.find((y) => y.id === "far1")!; return x.x === 0.8 && x.y === 0; })(), d.fields.find((y) => y.id === "far1"));
  check("the company attached, named as she can see it", d.company.id === ACME && d.company.name === "Acme Robotics");
  check("the same email twice is refused", (await refused(S.updateDocument(PAT, d.id, { signers: [{ name: "A B", email: "x@y.example" }, { name: "C D", email: "X@y.example" }] }, BASE)))?.includes("twice"));
  check("a signer needs a name and an email", (await refused(S.updateDocument(PAT, d.id, { signers: [{ name: "", email: "x@y.example" }] }, BASE)))?.includes("name"));

  /* ================= plans and readiness ================= */
  console.log("\nplans");
  const fd = await S.uploadDocument(FRE, "free.pdf", original, BASE);
  check("Free: can upload and prepare a document", fd.status === "draft");
  const fsend = await S.sendDocument(FRE, fd.id, {}, BASE).then(() => null, (e: InstanceType<typeof PS.ProposalProblem>) => e);
  // Sending is Ultra's while Ultra is on sale, Pro's while it is coming soon (lib/soon.ts closeHiddenOn, production's default).
  const sendTop = (await import("../lib/soon")).closeHiddenOn() ? "Pro: \\$59 a month" : "Ultra: \\$79 a month";
  check(`Free: sending is ${sendTop.split(":")[0]}'s, with the price and the upgrade link`, fsend?.status === 403 && new RegExp(`on ${sendTop}`).test(fsend.message) && /p=billing/.test(fsend.upgrade ?? ""), fsend?.message);
  const nod = await S.uploadDocument(PAT, "nobody.pdf", original, BASE);
  check("no signers: can't go out", (await refused(S.sendDocument(PAT, nod.id, {}, BASE)))?.includes("Add who signs"));
  await S.updateDocument(PAT, nod.id, { signers: [{ id: "new_a", name: "Ann Lee", email: "ann@lee.example" }], fields: [{ page: 0, x: 0.1, y: 0.1, w: 0.2, h: 0.03, kind: "date", signer: "new_a" }] }, BASE);
  check("a signer without a Signature field: can't go out", (await refused(S.sendDocument(PAT, nod.id, {}, BASE)))?.includes("Place a Signature field for Ann Lee"));

  /* ================= send ================= */
  console.log("\nsend");
  const m0 = mails.length;
  const sent = await S.sendDocument(PAT, d.id, { message: "Here's the agreement we discussed." }, BASE);
  d = sent.document;
  const out1 = mails.slice(m0);
  check("in order: only the first signer gets their link", out1.length === 1 && out1[0].to === "dana@acmerobotics.example" && /sent you a document to sign: Acme Consulting Agreement/.test(out1[0].subject) && /Here's the agreement we discussed/.test(out1[0].text), out1.map((m) => [m.to, m.subject]));
  check("status Sent, the others waiting, 30 days", d.status === "sent" && d.signers[0].status === "sent" && d.signers[1].status === "waiting" && Date.parse(d.expiresAt!) - Date.parse(d.sentAt!) === 30 * DAY);
  check("the pipeline moves to Proposal, to the first signer who isn't the sender", pipe.some((x) => x.kind === "proposal_sent" && x.companyId === "c_acme") && (await deals())[0]?.stage === "proposal" && (await deals())[0]?.to.name === "Dana Whitfield", await deals());
  check("once sent it can't change", (await refused(S.updateDocument(PAT, d.id, { title: "Changed" }, BASE)))?.includes("can't change"));
  check("nor be deleted while it's out", (await refused(S.deleteDocument(PAT, d.id)))?.includes("Void it first"));
  const danaTok = tokenOf(out1[0]?.text ?? "");
  check("the link is the signer's own, signed", S.readDocSignToken(danaTok)?.signerId === dana.id);

  /* ================= the first signer ================= */
  console.log("\nthe first signer");
  let v = await S.docSignerView(danaTok, who, BASE);
  check("her view: open, her own fields only, the pages and the document's hash", v.status === "open" && v.fields.length === 7 && v.fields.every((x) => x.signer === dana.id) && v.pages.length === 2 && v.sha256 === d.sha256 && v.from.name === "Pat Rowan");
  check("who else signs, never their email", v.others.length === 1 && v.others[0].name === "Pat Rowan" && !JSON.stringify(v).includes("pat.docs@example.com"));
  check("the consent is the proposals' words, for a document, with its version", /electronic signature for this document/.test(v.consent) && /drawing my signature/.test(v.consent) && v.consentVersion === CONSENT_VERSION);
  check("the original PDF, from her link", sha(await S.signerFile(danaTok)) === sha(original));
  check("the first open is on the trail, with her IP and browser", (await S.getDocument(PAT, d.id, BASE)).events.some((e) => e.kind === "viewed" && e.who === "dana@acmerobotics.example" && e.ip === who.ip && e.ua === who.ua));
  const meTok = (await S.myDocLink(PAT, d.id, BASE).then(() => "", (e: Error) => e.message));
  check("the sender's own link waits for their turn", meTok.includes("isn't your turn"));
  check("signing before the code is refused", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: true, hash: v.sha256, values: { txt1: "Dec 1", box1: true } }, who, BASE)))?.includes("code first"));
  await S.docRequestCode(danaTok, who);
  const code = lastTo("dana@acmerobotics.example")?.text.match(/Your code: (\d{6})/)?.[1] ?? "";
  check("a 6-digit code to her email", /^\d{6}$/.test(code));
  check("a wrong code is refused and counted", (await refused(S.docVerifyCode(danaTok, code === "000000" ? "111111" : "000000", who, BASE)))?.includes("didn't match"));
  v = await S.docVerifyCode(danaTok, code, who, BASE);
  check("the right code confirms her email", v.codeVerified);
  check("consent is needed", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: false, hash: v.sha256, values: {} }, who, BASE)))?.includes("Tick the box"));
  // [fix4] Any real name signs a contract (one word too); a refused one is told why.
  check("[fix4] a name of one letter is refused, with why", (await refused(S.docSign(danaTok, { name: "D", consent: true, hash: v.sha256, values: {} }, who, BASE))) === "Type at least 2 letters of your name.");
  check("[fix4] a name with a character no name has is refused, naming the character", /Take out \$ /.test((await refused(S.docSign(danaTok, { name: "Dana Whitfield$", consent: true, hash: v.sha256, values: {} }, who, BASE))) ?? ""));
  check("the document she read must be the one signed", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: true, hash: "0".repeat(64), values: {} }, who, BASE)))?.includes("out of date"));
  check("a required text field must be filled", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: true, hash: v.sha256, values: { box1: true } }, who, BASE)))?.includes('"Start date"'));
  check("a required box must be ticked", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: true, hash: v.sha256, values: { txt1: "December 1, 2026" } }, who, BASE)))?.includes("Tick"));
  const m1 = mails.length;
  v = await S.docSign(danaTok, { name: "Dana Whitfield", method: "typed", consent: true, hash: v.sha256, values: { txt1: "December 1, 2026", box1: true, ini1: "dw", sig2: "not hers" } }, who, BASE);
  check("signed: her view says so, and it's not complete yet", v.status === "signed" && !v.copyUrl);
  const afterDana = mails.slice(m1);
  check("the next signer (the sender) gets their link, told who signed before", afterDana.length === 1 && afterDana[0].to === "pat.docs@example.com" && /Your turn to sign/.test(afterDana[0].subject) && /Dana Whitfield signed it/.test(afterDana[0].text), afterDana.map((m) => [m.to, m.subject]));
  const st = (await T.loadState()).documents!.find((x) => x.id === d.id)!;
  const sd = st.signers[0];
  check("only her own fields took her values (another signer's field ignored)", sd.values?.txt1 === "December 1, 2026" && sd.values.box1 === "yes" && sd.values.ini1 === "DW" && !("sig2" in (sd.values ?? {})), sd.values);
  check("her signature: time, IP, browser, typed, consent and version, the hash", sd.signed?.ip === who.ip && sd.signed.ua === who.ua && sd.signed.method === "typed" && sd.signed.consentVersion === CONSENT_VERSION && sd.signed.hash === sha(original) && /electronic signature/.test(sd.signed.consent));
  check("she can't sign twice", (await refused(S.docSign(danaTok, { name: "Dana Whitfield", consent: true, hash: v.sha256, values: {} }, who, BASE)))?.includes("signed it already"));
  check("the pipeline isn't Won until everyone has signed", (await deals())[0]?.stage === "proposal");

  /* ================= the sender signs last: drawn ================= */
  console.log("\nthe second signer, drawn");
  const myLink = (await S.myDocLink(PAT, d.id, BASE)).link;
  const meTok2 = tokenOf(myLink);
  check("the sender's own link, now it's their turn", S.readDocSignToken(meTok2)?.signerId === meS.id && tokenOf(afterDana[0]?.text ?? "") === meTok2);
  check("another member can't get it", (await refused(S.myDocLink(OTH, d.id, BASE)))?.includes("isn't there"));
  await S.docSignerView(meTok2, who2, BASE);
  await S.docRequestCode(meTok2, who2);
  const code2 = lastTo("pat.docs@example.com")?.text.match(/Your code: (\d{6})/)?.[1] ?? "";
  await S.docVerifyCode(meTok2, code2, who2, BASE);
  check("a drawing that isn't a PNG is refused", (await refused(S.docSign(meTok2, { name: "Pat Rowan", method: "drawn", png: "data:image/png;base64,AAAA", consent: true, hash: d.sha256, values: {} }, who2, BASE)))?.includes("drawing didn't come through"));
  const m2 = mails.length;
  v = await S.docSign(meTok2, { name: "Pat Rowan", method: "drawn", png: png(), consent: true, hash: d.sha256, values: {} }, who2, BASE);
  check("the last signature finishes it", v.status === "done" && !!v.copyUrl);
  d = await S.getDocument(PAT, d.id, BASE);
  check("status Signed, with the final file's SHA-256", d.status === "signed" && !!d.completedAt && /^[0-9a-f]{64}$/.test(d.finalSha256 ?? ""));
  const finalBytes = readFileSync(path.join(dir, "documents", d.id, "final.pdf"));
  check("the final file is on the volume, private, and its SHA-256 is the one recorded", (statSync(path.join(dir, "documents", d.id, "final.pdf")).mode & 0o777) === 0o600 && sha(finalBytes) === d.finalSha256);
  const fpdf = await PDFDocument.load(finalBytes);
  check("pdf-lib: the original's 2 pages, then the audit trail", fpdf.getPageCount() >= 3 && fpdf.getPage(1).getRotation().angle === 90, fpdf.getPageCount());
  const pages = await textOf(finalBytes);
  check("page 1 has the stamped values: her name (signature and full name), the text field, the box ticked, the date", (pages[0].match(/Dana Whitfield/g) ?? []).length >= 2 && pages[0].includes("December 1, 2026") && / X( |$)/.test(pages[0]) && pages[0].includes(new Date(sd.signed!.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })), pages[0]);
  check("the turned page has her initials", pages[1].includes("DW"), pages[1]);
  const audit = pages.slice(2).join(" ");
  check("the audit page: the original's SHA-256 and the signed pages'", audit.includes("Audit trail") && audit.includes(sha(original)) && audit.includes((await T.loadState()).documents!.find((x) => x.id === d.id)!.completed!.signedPagesSha256), audit.slice(0, 300));
  check("the audit page: every signer's email, IP, browser, how they signed, timestamps", ["dana@acmerobotics.example", "pat.docs@example.com", who.ip, who2.ip, "made-up signer browser", "drawing their signature", 'typing "Dana Whitfield"', "Email confirmed with the code", " UTC"].every((t) => audit.includes(t)), audit.slice(0, 1200));
  check("the audit page: the consent and its version", audit.includes(`version ${CONSENT_VERSION}`) && audit.includes("electronic signature for this document"));
  const done = mails.slice(m2).filter((m) => /Signed by everyone/.test(m.subject));
  check("everyone gets the final PDF attached, with its page and fingerprint", done.length === 2 && done.map((m) => m.to).sort().join() === "dana@acmerobotics.example,pat.docs@example.com" && done.every((m) => m.attachments?.length === 1 && sha(Buffer.from(m.attachments[0].content, "base64")) === d.finalSha256 && m.text.includes(d.finalSha256!) && /\/signed\/dc_/.test(m.text)), done.map((m) => [m.to, m.attachments?.length]));
  check("the trail: completed and the copies sent", d.events.some((e) => e.kind === "completed") && d.events.some((e) => e.kind === "copy_sent"));
  check("the pipeline: Won", pipe.some((x) => x.kind === "signed" && x.companyId === "c_acme") && (await deals())[0]?.stage === "won", await deals());
  const copyTok = d.copyUrl!.split("/signed/")[1];
  const page = await S.docCopy(copyTok, BASE);
  check("the finished page: who signed, how, the three fingerprints and the download", page?.signers.length === 2 && page.signers[1].method === "drawn" && page.sha256 === sha(original) && page.finalSha256 === d.finalSha256 && /api\/documents\/file\?c=/.test(page.download));
  check("the download from the finished page's link is the final file", sha((await S.copyFile(copyTok))!.bytes) === d.finalSha256);
  // Always a different ending: a signature that already ends in "xx" would not be tampered with at all.
  const tampered = `${copyTok.slice(0, -2)}${copyTok.endsWith("xx") ? "yy" : "xx"}`;
  check("a tampered finished link: nothing", tampered !== copyTok && (await S.docCopy(tampered, BASE)) === null && (await S.copyFile(tampered)) === null);
  check("the member's own download: the final file", sha((await S.ownerFile(PAT, d.id, true)).bytes) === d.finalSha256);
  check("signed: kept, can't be deleted or voided", (await refused(S.deleteDocument(PAT, d.id)))?.includes("kept") && (await refused(S.voidDocument(PAT, d.id, BASE)))?.includes("can't be voided"));
  const copy = await S.copyDocument(PAT, d.id, BASE);
  check("copy: a new draft from the same PDF, signers and fields, nobody signed", copy.status === "draft" && copy.sha256 === d.sha256 && copy.fields.length === d.fields.length && copy.signers.every((x) => x.status === "waiting") && copy.signers.every((x, i) => x.id !== d.signers[i].id));

  /* ================= at once, decline, void, expiry ================= */
  console.log("\ndecline, void, expiry");
  const two = await S.uploadDocument(PAT, "nda.pdf", original, BASE);
  await S.updateDocument(
    PAT,
    two.id,
    {
      ordered: false,
      companyId: ACME,
      signers: [
        { id: "new_a", name: "Ann Lee", email: "ann@lee.example" },
        { id: "new_b", name: "Ben Ode", email: "ben@ode.example" },
      ],
      fields: [
        { page: 0, x: 0.1, y: 0.1, w: 0.3, h: 0.05, kind: "signature", signer: "new_a" },
        { page: 0, x: 0.5, y: 0.1, w: 0.3, h: 0.05, kind: "signature", signer: "new_b" },
      ],
    },
    BASE,
  );
  const m3 = mails.length;
  await S.sendDocument(PAT, two.id, {}, BASE);
  const both = mails.slice(m3);
  check("all at once: both get their link", both.map((m) => m.to).sort().join() === "ann@lee.example,ben@ode.example");
  const annTok = tokenOf(both.find((m) => m.to === "ann@lee.example")!.text);
  const benTok = tokenOf(both.find((m) => m.to === "ben@ode.example")!.text);
  // Declining needs the email code first, as signing does.
  check("decline before the email code: refused", /Confirm your email with the code first/.test(String(await refused(S.docDecline(annTok, { reason: "No" }, who, BASE)))));
  const mc = mails.length;
  await S.docRequestCode(annTok, who);
  await S.docVerifyCode(annTok, mails.slice(mc).find((m) => m.to === "ann@lee.example")!.text.match(/\b(\d{6})\b/)![1], who, BASE);
  const m4 = mails.length;
  const dv = await S.docDecline(annTok, { reason: "We need a shorter term." }, who, BASE);
  check("decline: her view, the member emailed with the reason", dv.status === "declined" && mails.slice(m4).some((m) => m.to === "pat.docs@example.com" && /Ann Lee declined nda/.test(m.subject) && /shorter term/.test(m.text)));
  check("decline: the document is Declined and the other link stops", (await S.getDocument(PAT, two.id, BASE)).status === "declined" && (await S.docSignerView(benTok, who, BASE)).status === "declined" && (await refused(S.docRequestCode(benTok, who)))?.includes("declined"));
  check("decline: the pipeline moves to Lost", pipe.some((x) => x.kind === "declined") && pipe.filter((x) => x.kind === "declined").every((x) => (x.from as { document?: unknown })?.document));
  check("the signer's file stops with it", (await refused(S.signerFile(benTok)))?.includes("declined"));

  // [fix4] Two signers, one signs, then the other declines: the one who signed is told it will not complete, on the page and by email.
  {
    const four = await S.copyDocument(PAT, two.id, BASE);
    const m5 = mails.length;
    await S.sendDocument(PAT, four.id, {}, BASE);
    const sent4 = mails.slice(m5);
    const ann4 = tokenOf(sent4.find((m) => m.to === "ann@lee.example")!.text);
    const ben4 = tokenOf(sent4.find((m) => m.to === "ben@ode.example")!.text);
    const codeFor = async (tok: string, to: string) => {
      const at = mails.length;
      await S.docRequestCode(tok, who);
      return S.docVerifyCode(tok, mails.slice(at).find((m) => m.to === to)!.text.match(/\b(\d{6})\b/)![1], who, BASE);
    };
    const bv = await codeFor(ben4, "ben@ode.example");
    const benSigned = await S.docSign(ben4, { name: "Ben Ode", consent: true, hash: bv.sha256, values: {} }, who, BASE);
    check("[fix4] one of two signed: he reads You signed it, waiting on the other", benSigned.status === "signed" && !!benSigned.signedAt);
    await codeFor(ann4, "ann@lee.example");
    const m6 = mails.length;
    await S.docDecline(ann4, { reason: "Not this year." }, who, BASE);
    const benAfter = await S.docSignerView(ben4, who, BASE);
    check("[fix4] after the other declined, the signer who signed sees it was declined (not 'You signed it')", benAfter.status === "declined" && !!benAfter.signedAt && benAfter.copyUrl === null, { status: benAfter.status, signedAt: benAfter.signedAt });
    const toBen = mails.slice(m6).filter((m) => m.to === "ben@ode.example");
    check("[fix4]   and gets one short email saying it will not be completed", toBen.length === 1 && /^nda \(copy\) was declined and will not be completed$/.test(toBen[0].subject) && /You signed nda \(copy\), but Ann Lee declined to sign it\. The document will not be completed, and your signature on it is not used\./.test(toBen[0].text) && !/—/.test(toBen[0].text) && !/\bwe\b/i.test(toBen[0].text) && !/Their reason|Not this year/.test(toBen[0].text), toBen.map((m) => [m.subject, m.text]));
    check("[fix4]   the member still gets theirs, with the reason; the one who declined gets none", mails.slice(m6).some((m) => m.to === "pat.docs@example.com" && /Ann Lee declined/.test(m.subject) && /Not this year/.test(m.text)) && !mails.slice(m6).some((m) => m.to === "ann@lee.example"));
    const pages = readFileSync(path.join(process.cwd(), "app/sign/DocSign.tsx"), "utf8") + readFileSync(path.join(process.cwd(), "app/sign/DocSign2.tsx"), "utf8");
    const words = readFileSync(path.join(process.cwd(), "app/sign/doc.tsx"), "utf8");
    check("[fix4]   both signing pages say so to a signer who signed: declined, will not be completed", (pages.match(/v\.status === "declined" && v\.signedAt \? DECLINED_AFTER_SIGNING : SAY\[v\.status\]/g) ?? []).length === 4 && /You signed it, but someone else declined to sign, so it will not be completed\. Your signature on it is not used\./.test(words));
    check("[fix4]   nobody who never signed is emailed (the first decline above sent the member's only)", mails.slice(m4).filter((m) => /will not be completed/.test(m.subject)).length === 1);
  }

  const three = await S.copyDocument(PAT, two.id, BASE);
  const m5 = mails.length;
  await S.sendDocument(PAT, three.id, {}, BASE);
  const t3 = tokenOf(mails.slice(m5).find((m) => m.to === "ann@lee.example")!.text);
  const voided = await S.voidDocument(PAT, three.id, BASE);
  check("void: Voided, the links stop", voided.status === "void" && (await S.docSignerView(t3, who, BASE)).status === "void" && (await refused(S.docSign(t3, { name: "Ann Lee", consent: true, hash: three.sha256, values: {} }, who, BASE)))?.includes("withdrew"));
  check("void: once", (await refused(S.voidDocument(PAT, three.id, BASE)))?.includes("isn't out"));
  check("a voided draft can be deleted, and its files go", (await S.deleteDocument(PAT, three.id), !existsSync(path.join(dir, "documents", three.id))));

  const four = await S.copyDocument(PAT, two.id, BASE);
  const m6 = mails.length;
  await S.sendDocument(PAT, four.id, {}, BASE);
  const t4 = tokenOf(mails.slice(m6).find((m) => m.to === "ben@ode.example")!.text);
  check("an expired link says so", (await S.docSignerView(t4, who, BASE, Date.now() + 31 * DAY)).status === "expired" && (await refused(S.docRequestCode(t4, who, Date.now() + 31 * DAY)))?.includes("expired"));
  check("a tampered link: nothing", (await refused(S.docSignerView(`${t4.slice(0, -3)}abc`, who, BASE)))?.includes("doesn't work") && (await refused(S.docSignerView("ds_notarealsigner.1.x", who, BASE)))?.includes("doesn't work"));
  check("a proposal's link isn't a document's", !S.isDocToken("s_abcdefghijkl.x.y") && S.isDocToken(t4));

  /* ================= signing integrity (QA DG-06, DG-08, DG-09) ================= */
  console.log("\nsigning integrity");
  // One signer, a signature field and a name field, sent, the code confirmed: ready to sign.
  const oneSigner = async (title: string, name: string, email: string) => {
    let x = await S.uploadDocument(PAT, `${title}.pdf`, original, BASE);
    x = await S.updateDocument(PAT, x.id, { signers: [{ id: "new_s", name, email }], fields: [{ page: 0, x: 0.1, y: 0.7, w: 0.4, h: 0.06, kind: "signature", signer: "new_s" }, { page: 0, x: 0.1, y: 0.8, w: 0.4, h: 0.03, kind: "name", signer: "new_s" }] }, BASE);
    const mk = mails.length;
    await S.sendDocument(PAT, x.id, {}, BASE);
    const tk = tokenOf(mails.slice(mk).find((m) => m.to === email.toLowerCase())!.text);
    await S.docSignerView(tk, who, BASE);
    await S.docRequestCode(tk, who);
    await S.docVerifyCode(tk, lastTo(email.toLowerCase())!.text.match(/Your code: (\d{6})/)![1], who, BASE);
    return { doc: x, tok: tk };
  };
  // DG-06: ten drawn signatures, ten different drawings, at once, for one signer.
  const race = await oneSigner("race", "Rae Racer", "rae@racer.example");
  const drawings = Array.from({ length: 10 }, (_, i) => png(40 + i * 3, 12 + i));
  const results = await Promise.allSettled(drawings.map((p) => S.docSign(race.tok, { name: "Rae Racer", method: "drawn", png: p, consent: true, hash: race.doc.sha256, values: {} }, who, BASE)));
  const won = results.filter((x) => x.status === "fulfilled");
  check("DG-06: ten drawn signatures at once: exactly one signs, the rest are refused", won.length === 1 && results.filter((x) => x.status === "rejected").every((x) => /signed it already|isn't open|finished|signed/i.test(String((x as PromiseRejectedResult).reason?.message))), results.map((x) => x.status === "fulfilled" ? "ok" : (x as PromiseRejectedResult).reason?.message));
  const raceDir = path.join(dir, "documents", race.doc.id);
  const sigFiles = readdirSync(raceDir);
  const raceSigner = (await T.loadState()).documents!.find((x) => x.id === race.doc.id)!.signers[0];
  const onDisk = readFileSync(path.join(raceDir, `sig-${raceSigner.id}.png`));
  const which = drawings.findIndex((p) => Buffer.from(p.split(",")[1], "base64").equals(onDisk));
  check("DG-06: one drawing on disk, whole, and no temporary file left behind", which >= 0 && !sigFiles.some((n) => n.endsWith(".tmp")) && sigFiles.filter((n) => n.startsWith("sig-")).length === 1, sigFiles);
  const raceFinal = await PDFDocument.load(readFileSync(path.join(raceDir, "final.pdf")));
  const xo = raceFinal.getPage(0).node.Resources()?.lookup((await import("pdf-lib")).PDFName.of("XObject"));
  check("DG-06: the final PDF carries the drawing that was recorded (its size)", !!xo && (() => {
    const [w, h] = [40 + which * 3, 12 + which];
    const s = Buffer.from(raceFinal.context.enumerateIndirectObjects().map(([, o]) => String((o as { dict?: unknown }).dict ?? "")).join(" "));
    return s.includes(`/Width ${w}`) && s.includes(`/Height ${h}`);
  })(), which);
  // DG-08: a broken drawing is refused, not stamped as a typed name under "drew their signature".
  const bad = await oneSigner("bad png", "Bea Broken", "bea@broken.example");
  const fake = `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("not really a png at all, just junk after the magic")]).toString("base64")}`;
  check("DG-08: a fake PNG (the magic, then junk) is refused", (await refused(S.docSign(bad.tok, { name: "Bea Broken", method: "drawn", png: fake, consent: true, hash: bad.doc.sha256, values: {} }, who, BASE)))?.includes("drawing didn't come through"));
  const cut = png(60, 20);
  const truncated = `data:image/png;base64,${Buffer.from(cut.split(",")[1], "base64").subarray(0, 50).toString("base64")}`;
  check("DG-08: a cut-off PNG is refused too, and a GIF", (await refused(S.docSign(bad.tok, { name: "Bea Broken", method: "drawn", png: truncated, consent: true, hash: bad.doc.sha256, values: {} }, who, BASE)))?.includes("drawing didn't come through") && (await refused(S.docSign(bad.tok, { name: "Bea Broken", method: "drawn", png: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", consent: true, hash: bad.doc.sha256, values: {} }, who, BASE)))?.includes("drawing didn't come through"));
  check("nothing of the refused drawings was kept", !readdirSync(path.join(dir, "documents", bad.doc.id)).some((n) => n.startsWith("sig-")));
  // DG-08: names outside Latin print as themselves.
  const ar = await oneSigner("arabic", "سام سينر", "sam@signer.example");
  await S.docSign(ar.tok, { name: "سام سينر", method: "typed", consent: true, hash: ar.doc.sha256, values: {} }, who, BASE);
  const arBytes = readFileSync(path.join(dir, "documents", ar.doc.id, "final.pdf"));
  const arText = await textOf(arBytes);
  const arabic = /[؀-ۿﹰ-ﻼ]/;
  check("DG-08: an Arabic name prints in Arabic, not ???, on the page and in the audit trail", arabic.test(arText[0]) && !arText[0].includes("???") && arabic.test(arText.slice(2).join(" ")) && !/\?\?\? \?\?\?\?/.test(arText.join(" ")), arText[0].slice(0, 200));
  check("DG-08: in the bundled Unicode font (DejaVu Sans, subset)", Buffer.from(arBytes).toString("latin1").includes("DejaVuSans") && existsSync(path.join(process.cwd(), "public/fonts/DejaVuSans.ttf")) && existsSync(path.join(process.cwd(), "public/fonts/DejaVuSans-LICENSE.txt")));
  // Shaped and read in order: the glyphs pdf.js reads back, laid out again, are the letters as typed.
  const arDoc = await pdfjs.getDocument({ data: new Uint8Array(arBytes), verbosity: 0 }).promise;
  const arItems = ((await (await arDoc.getPage(1)).getTextContent()).items as { str: string }[]).map((x) => x.str).filter((t) => arabic.test(t));
  check("DG-08: the name's letters come back from the file (shaped, right to left)", arItems.length >= 2 && arItems.every((t) => [...t.normalize("NFKC")].filter((c) => c.trim()).sort().join("") === [..."سام سينر"].filter((c) => c.trim()).sort().join("")), arItems);
  const he = await oneSigner("hebrew", "Zoë Łukasz שלום", "zoe@signer.example");
  await S.docSign(he.tok, { name: "Zoë Łukasz שלום", method: "typed", consent: true, hash: he.doc.sha256, values: {} }, who, BASE);
  const heText = (await textOf(readFileSync(path.join(dir, "documents", he.doc.id, "final.pdf")))).join(" ");
  check("Latin Extended and Hebrew print too", heText.includes("Łukasz") && heText.includes("Zoë") && /[֐-׿]/.test(heText), heText.slice(0, 200));
  const cjk = await oneSigner("cjk", "山田 太郎", "taro@signer.example");
  await S.docSign(cjk.tok, { name: "山田 太郎", method: "typed", consent: true, hash: cjk.doc.sha256, values: {} }, who, BASE);
  const cjkText = await textOf(readFileSync(path.join(dir, "documents", cjk.doc.id, "final.pdf")));
  check("a CJK name (outside the bundled font): its fields show the signer's email, never ???", cjkText[0].includes("taro@signer.example") && !cjkText[0].includes("??"), cjkText[0].slice(0, 200));
  check("and the audit trail says so, with the name as typed in Unicode", cjkText.slice(2).join(" ").includes("can't print") && cjkText.slice(2).join(" ").includes("U+5C71 U+7530 U+0020 U+592A U+90CE"), cjkText.slice(2).join(" ").slice(0, 400));
  // DG-09: bidi overrides and zero-width characters never reach a title or a text.
  const bidi = await S.uploadDocument(PAT, "‮gnp.exe.pdf", original, BASE);
  check("DG-09: an uploaded file name with a right-to-left override: the title and file name have none", !/[‪-‮]/.test(bidi.title) && !/[‪-‮]/.test(bidi.fileName) && bidi.title === "gnp.exe", [bidi.title, bidi.fileName]);
  const bidi2 = await S.updateDocument(PAT, bidi.id, { title: "Pay​ment ⁦terms⁩﻿ ‭now‬" }, BASE);
  check("DG-09: a title with zero-width and isolate characters: cleaned", bidi2.title === "Payment terms now", JSON.stringify(bidi2.title));
  check("DG-09: proposals' text and titles too", (() => {
    const t = PS.proposalInternals.cleanText("a‮b‍c⁧d﻿e‏f", 100);
    return t === "abcdef" && PS.proposalInternals.cleanLine("‮ Title ​", 50) === "Title";
  })());

  /* ================= saved contracts (lib/documents/templates.ts) ================= */
  console.log("\nsaved contracts");
  const TP = await import("../lib/documents/templates");
  const kept = await TP.saveContract(PAT, d.id, {});
  check("save to reuse: its fields and places kept, the client's name gone from its title", kept.fields === d.fields.length && kept.roles.length === 1 && kept.meSigns && kept.uses === 0 && kept.name === "Acme consulting agreement" && /^dc_/.test(kept.id) && kept.id !== d.id, kept);
  const keptRec = (await T.loadState()).documents!.find((x) => x.id === kept.id)!;
  check("  the other side's name and email are not kept, only their place (and title)", keptRec.signers.filter((x) => !x.sender).every((x) => x.name === "" && x.email === "") && !JSON.stringify(keptRec).includes("dana@acmerobotics.example") && !keptRec.fields.some((f) => f.prefill));
  check("  its own copy of the PDF, private on the volume", existsSync(path.join(dir, "documents", kept.id, "original.pdf")) && (statSync(path.join(dir, "documents", kept.id, "original.pdf")).mode & 0o777) === 0o600);
  check("  never in the list of documents, and listed as saved", !(await PS.listProposals(PAT, BASE)).documents.some((x) => x.id === kept.id) && (await TP.listSaved(PAT)).some((x) => x.id === kept.id));
  check("  never changed or sent itself", (await refused(S.updateDocument(PAT, kept.id, { title: "x" }, BASE)))?.includes("saved contract") && (await refused(S.sendDocument(PAT, kept.id, {}, BASE)))?.includes("saved contract") && (await refused(S.copyDocument(PAT, kept.id, BASE)))?.includes("saved contract"));
  check("  using it needs who signs, never your own email", (await refused(TP.useContract(PAT, kept.id, { signers: [] }, BASE)))?.includes("who signs") && (await refused(TP.useContract(PAT, kept.id, { signers: [{ name: "Pat Rowan", email: "pat.docs@example.com" }] }, BASE)))?.includes("your own email"));
  const used = await TP.useContract(PAT, kept.id, { signers: [{ name: "Owen Reyes", email: "owen@larkspur.example", title: "CEO" }], companyId: ACME }, BASE);
  check("used: a new draft with the same fields, the new signer in its place and the member last", used.status === "draft" && used.fields.length === d.fields.length && used.signers.map((x) => x.email).join() === "owen@larkspur.example,pat.docs@example.com" && used.signers[1].sender && used.company.id === ACME && used.title === "Acme Robotics · Acme consulting agreement", used);
  check("  ready to send as it is", S.notReady((await T.loadState()).documents!.find((x) => x.id === used.id)!) === null);
  check("  the saved one counts the use", (await TP.listSaved(PAT)).find((x) => x.id === kept.id)?.uses === 1);
  const usedNoMe = await TP.useContract(PAT, kept.id, { signers: [{ name: "Owen Reyes", email: "owen@larkspur.example" }], me: false }, BASE);
  check("  without the member this time: their place and fields left off", usedNoMe.signers.length === 1 && usedNoMe.fields.every((f) => f.signer === usedNoMe.signers[0].id));
  check("  another member can't see, use or delete it", (await TP.listSaved(OTH)).length === 0 && (await refused(TP.useContract(OTH, kept.id, { signers: [{ name: "A B", email: "a@b.example" }] }, BASE)))?.includes("isn't there") && (await refused(TP.removeSaved(OTH, kept.id)))?.includes("isn't there"));
  check("  a draft with no fields can't be saved", (await refused(TP.saveContract(PAT, (await S.uploadDocument(PAT, "blank.pdf", original, BASE)).id, {})))?.includes("Place its fields"));
  await TP.removeSaved(PAT, kept.id);
  check("delete a saved contract: gone with its file; the contracts made from it keep theirs", !(await TP.listSaved(PAT)).some((x) => x.id === kept.id) && !existsSync(path.join(dir, "documents", kept.id)) && existsSync(path.join(dir, "documents", used.id, "original.pdf")));

  /* ================= privacy ================= */
  console.log("\nprivacy");
  check("another member can't read it", (await refused(S.getDocument(OTH, d.id, BASE)))?.includes("isn't there"));
  check("nor its file", (await refused(S.ownerFile(OTH, d.id, false)))?.includes("isn't there") && (await refused(S.ownerFile(OTH, d.id, true)))?.includes("isn't there"));
  check("nor change, send, void, copy or delete it", (await refused(S.updateDocument(OTH, nod.id, { title: "Mine" }, BASE)))?.includes("isn't there") && (await refused(S.sendDocument(OTH, nod.id, {}, BASE)))?.includes("isn't there") && (await refused(S.voidDocument(OTH, four.id, BASE)))?.includes("isn't there") && (await refused(S.copyDocument(OTH, d.id, BASE)))?.includes("isn't there") && (await refused(S.deleteDocument(OTH, nod.id)))?.includes("isn't there"));
  check("their list is their own", (await PS.listProposals(OTH, BASE)).documents.length === 0);
  check("nothing of it in another member's table", !JSON.stringify(await T.buildView(OTH)).includes("Acme consulting agreement"));
  const ex = JSON.stringify(await T.exportState());
  check("nothing of it in the export", !ex.includes("Acme consulting agreement") && !ex.includes('"documents"') && !ex.includes("dana@acmerobotics.example"));
  check("a signer's view never carries the member's email or another document", !JSON.stringify(await S.docSignerView(t4, who, BASE)).includes("pat.docs@example.com"));

  check("nothing but the fake email endpoint was called", others === 0, others);
  H.setPipelineHook(null);
  console.log(`\n${passes} passed, ${failures} failed`);
  if (!failures) rmSync(dir, { recursive: true, force: true });
  else console.log(`state kept in ${dir}`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
