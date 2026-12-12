/**
 * Checks of members' pictures (lib/avatar.ts, app/ui/Avatar.tsx, lib/picture.ts, lib/pictureCore.ts):
 *  1. the default avatars: the Nomad, head and shoulders, in the avatar palette only (the brand's
 *     loud colours and a few pops); the same id always the same variant; every variant gender
 *     neutral (hood, face, two eyes, nothing else on the face, no skin tones, no image files);
 *     contrast of 3:1 or more for cloak on field, face on cloak and pop on field; the brand's loud
 *     colours at full strength; below 40px the small detail is left out and the hood (or the
 *     headwear: a traveller's hat, a wizard's hat, a scarf collar), face and eyes stay;
 *  2. a headshot upload: type by content (not name), the 2 MB limit, an unreadable file refused,
 *     cropped to a square of 256, WebP, metadata (EXIF) stripped, kept on the volume only;
 *  3. where it shows: the member's own Me, their card in Fractionals and their seats, to a member
 *     who sees their name; never for a member who hides their name, one who hasn't chosen the
 *     directory, or one out of it; the file is refused to a viewer who may not see it;
 *  4. pick another avatar, use a company's logo (only a company they hold a seat at), remove it
 *     (the file goes), a saved signature's removal leaving the picture, the hourly upload limit.
 * In process on a made-up seed in a temporary data dir, fetch replaced, nothing leaves the
 * machine. Every person and company is made up.
 *
 *   npx tsx scripts/test-avatars.mts      exits 1 on any failure
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-avatars-"));
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const TEST_KEY = Buffer.alloc(32, 7).toString("base64");

const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Denver, CO" } });
const companies = [co("c_north", "Northwind Clinics"), co("c_cedar", "Cedar and Pine"), co("c_lark", "Larkspur Learning")];
const seat = (id: string, companyId: string, operator: string, role: string, fn: string) => ({
  id,
  companyId,
  verified: false,
  fields: { source: "Member success story", operator, role, function: fn, type: "Fractional", start: "2025-02", status: "Active", end: "Ongoing" },
});
const engagements = [
  seat("e_dana", "c_north", "Dana Whitfield", "Fractional CFO", "Finance"),
  seat("e_hid", "c_cedar", "Harper Quill", "Fractional CMO", "Marketing"),
  seat("e_theo", "c_lark", "Theo Wrenshaw", "Fractional CRO", "Sales"),
];
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@member.example`, title, token: `tok-${id}` });
const members = [M("mem_jordan", "Jordan Avery", "Fractional CMO"), M("mem_dana", "Dana Whitfield", "Fractional CFO"), M("mem_hid", "Harper Quill", "Fractional CMO"), M("mem_theo", "Theo Wrenshaw", "Fractional CRO")];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: ago(30 * DAY), members, companies, engagements, contacts: [] }));
const ids = members.map((m) => m.id);
// Jordan sees every company (unlocked), so the seats' holder names show where the rules allow.
const ledger = companies.map((c) => ({ memberId: "mem_jordan", delta: -2, reason: "unlock", ref: `${c.id}.identity`, at: ago(2 * DAY) }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger,
    values: {},
    unlocks: Object.fromEntries(ledger.map((l) => [l.ref, [l.memberId]])),
    seen: Object.fromEntries(ids.map((id) => [id, ago(HOUR)])),
    profiles: {
      ...Object.fromEntries(ids.map((id) => [id, { onboarded: true }])),
      mem_dana: { onboarded: true, function: "Finance", fractionals: true },
      mem_hid: { onboarded: true, function: "Marketing", fractionals: true, nameHidden: true },
      mem_theo: { onboarded: true, function: "Sales" },
    },
    namesHidden: ["mem_hid"],
    members: [],
  }),
);

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
});
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_BILLING"]) delete process.env[k];
let fetched = 0;
globalThis.fetch = (async () => (fetched++, new Response("{}", { status: 200 }))) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const problem = async (f: () => Promise<unknown>): Promise<{ message: string; status: number } | null> => {
  try {
    await f();
    return null;
  } catch (e) {
    return { message: e instanceof Error ? e.message : String(e), status: (e as { status?: number }).status ?? 0 };
  }
};

const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

async function main() {
  const av = await import("../lib/avatar");
  const core = await import("../lib/pictureCore");
  const pic = await import("../lib/picture");
  const t = await import("../lib/table");
  const fr = await import("../lib/fractionals");
  const files = await import("../lib/proposals/files");
  const sharp = (await import("sharp")).default;
  const pub = t.tableInternals.pubId;
  const JORDAN = "tok-mem_jordan";
  const DANA = "tok-mem_dana";
  const HID = "tok-mem_hid";
  const THEO = "tok-mem_theo";

  /* ---------- 1. the default avatars ---------- */
  console.log("\nThe default avatars");
  check("the same id always gives the same avatar", av.avatarIndex("mem_dana") === av.avatarIndex("mem_dana") && av.avatarIndex("p_1234") === av.avatarIndex("p_1234"));
  const spread = new Set(Array.from({ length: 300 }, (_, i) => av.avatarIndex(`m_${i}`)));
  check("different ids spread over the set", spread.size >= av.AV_COUNT * 0.8, { got: spread.size, of: av.AV_COUNT });
  check("a curated set: 60 variants (12 pairings, five versions each), every one in range", av.AV_COUNT === 60 && [...spread].every((n) => av.avIndexOk(n)), av.AV_COUNT);
  check("the server and the page pick the same one for a member (picFor with nothing chosen)", core.picFor(undefined, "mem_dana", true, pub).n === av.avatarIndex("mem_dana"));
  const palette = new Set<string>(Object.values(av.AV_HEX));
  let onlyBrand = true;
  let eyesOnly = true;
  let contrastOk = true;
  let smallOk = true;
  const details = new Set<string>();
  for (let n = 0; n < av.AV_COUNT; n++) {
    for (const px of [24, 32, 40, 64]) {
      const d = av.avatarDrawing(n, px);
      if (!d.pieces.every((p) => palette.has(p.fill))) onlyBrand = false;
      // The face is one sand piece, the eyes one pine piece of exactly two arches (two half circles), and nothing else on the face.
      const face = d.pieces.filter((p) => p.fill === av.AV_HEX.sand && p.d && p.d.includes("A60 60"));
      const eyes = d.pieces.filter((p) => p.d && (p.d.match(/A10 10/g) ?? []).length === 2);
      if (face.length !== 1 || eyes.length !== 1 || eyes[0].fill !== av.AV_HEX.pine) eyesOnly = false;
      if (contrast(d.bg, d.cloak) < 3 || contrast(d.cloak, av.AV_HEX.sand) < 3 || contrast(d.pop, d.bg) < 3) contrastOk = false;
      if (d.bg === d.cloak || d.pop === d.bg) contrastOk = false;
      if (px < av.SMALL_PX && ["ball", "spark", "staff"].includes(d.detail)) smallOk = false;
      if (av.AV_VARIANTS[n].detail !== d.detail && px >= av.SMALL_PX) smallOk = false;
      if (["hat", "wizard", "scarf"].includes(av.AV_VARIANTS[n].detail) && d.detail !== av.AV_VARIANTS[n].detail) smallOk = false;
      if (px >= av.SMALL_PX) details.add(d.detail);
    }
  }
  check("only the avatar palette (no skin tones, no other colour)", onlyBrand);
  // Bold, not muted: every pairing is its own, the brand's loud colours are there at full strength, and at least half the fields are a saturated colour (not a grey, sand or bone).
  const pairs = av.AV_PAIRS.map((p) => `${p.bg}/${p.cloak}`);
  check("10 to 12 pairings, no two alike", pairs.length >= 10 && pairs.length <= 12 && new Set(pairs).size === pairs.length, pairs);
  const hexOf = (k: string) => (av.AV_HEX as Record<string, string>)[k];
  check("the brand's loud colours at full strength: lime, gold, tide, evergreen", hexOf("lime") === "#c9f24d" && hexOf("gold") === "#f2b63a" && hexOf("tide") === "#1d6a7a" && hexOf("pine") === "#0b1d18" && ["lime", "gold", "tide", "pine"].every((k) => av.AV_PAIRS.some((p) => p.bg === k || p.cloak === k)));
  const sat = (h: string) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const mx = Math.max(...c);
    const mn = Math.min(...c);
    return mx === 0 ? 0 : (mx - mn) / mx;
  };
  check("bold fields: most are saturated colour", av.AV_PAIRS.filter((p) => sat(hexOf(p.bg)) >= 0.6).length >= 8, av.AV_PAIRS.map((p) => [p.bg, sat(hexOf(p.bg)).toFixed(2)]));
  check("a hood, a face and two eyes: no mouth, nose, hair or anything else on the face", eyesOnly);
  check("readable at 24 px: cloak on field, face on cloak and the pop on its field, each 3:1 or more", contrastOk);
  check("at 24 and 32 px the small detail is left out; the hood or headwear, face and eyes stay", smallOk);
  check("no rounded hood: each pairing is plain, its own detail, and the three headwears", av.AV_PAIRS.every((p, i) => av.AV_VARIANTS.filter((v) => v.pair === i).map((v) => v.detail).join() === `none,${p.extra},hat,wizard,scarf`) && !(av.AV_DETAILS as readonly string[]).includes("hood"));
  check("the first 36 keep their numbers: plain and detail where they were, the hat in the old rounded hood's place", av.AV_PAIRS.every((p, i) => av.AV_VARIANTS[i * 3].detail === "none" && av.AV_VARIANTS[i * 3 + 1].detail === p.extra && av.AV_VARIANTS[i * 3 + 2].detail === "hat" && av.AV_VARIANTS[i * 3 + 2].pair === i));
  check("each detail is in the set (none, a crystal ball, a spark, the staff, and the three headwears)", ["none", "ball", "spark", "staff", "hat", "wizard", "scarf"].every((k) => details.has(k)), [...details]);
  const src = [readFileSync("lib/avatar.ts", "utf8"), readFileSync("app/ui/Avatar.tsx", "utf8")].join("\n");
  check("no image files and no outside address: drawn in code", !/<image|\.png|\.jpe?g|\.svg["']|public\/brand|https?:\/\//i.test(src.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "")));
  check("no gendered parts anywhere in the drawing", !/\b(beard|lips|lipstick|hair|mustache|moustache|eyelash|male|female|man|woman|he|she)\b/i.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
  check("the svg markup is self-contained and sized", /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-\d. ]+" width="40" height="40">/.test(av.avatarSvg(3, 40)));

  /* ---------- 2. a headshot upload ---------- */
  console.log("\nUploading a headshot");
  const gif = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "binary");
  check("a GIF is refused (by its bytes)", (await problem(() => pic.processHeadshot(gif)))?.message === pic.PIC_WORDS.type);
  check("a text file named like a photo is refused", (await problem(() => pic.processHeadshot(Buffer.from("not a photo at all, just words"))))?.status === 415);
  check("an empty file is refused", (await problem(() => pic.processHeadshot(new Uint8Array())))?.message === pic.PIC_WORDS.empty);
  const big = Buffer.alloc(pic.PHOTO_MAX_BYTES + 1, 0);
  big.set([0xff, 0xd8, 0xff], 0);
  check("over 2 MB is refused, with the limit in the words", (await problem(() => pic.processHeadshot(big)))?.status === 413 && pic.PIC_WORDS.big.includes("2 MB"));
  const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]);
  check("a JPEG that doesn't decode is refused", (await problem(() => pic.processHeadshot(broken)))?.message === pic.PIC_WORDS.bad);
  // A 600 by 400 photo with EXIF (a camera, a copyright line) and an orientation.
  const photo = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#7a9b8c" } })
    .jpeg()
    .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: "Made-up camera owner", Make: "MadeUpCam" } } })
    .toBuffer();
  check("(the test photo carries EXIF)", !!(await sharp(photo).metadata()).exif);
  const out = await pic.processHeadshot(photo);
  const meta = await sharp(out).metadata();
  check("resized to a 256 square, as WebP", meta.width === 256 && meta.height === 256 && meta.format === "webp", meta);
  check("metadata stripped: no EXIF, no XMP, no orientation", !meta.exif && !meta.xmp && !meta.orientation && !out.includes(Buffer.from("MadeUpCam")));
  const png = await sharp({ create: { width: 300, height: 900, channels: 4, background: "#f2b63a" } }).png().toBuffer();
  const webp = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#0b1d18" } }).webp().toBuffer();
  check("PNG and WebP are taken too", (await sharp(await pic.processHeadshot(png)).metadata()).width === 256 && (await sharp(await pic.processHeadshot(webp)).metadata()).height === 256);

  /* ---------- 3. where it shows ---------- */
  console.log("\nWhere a picture shows");
  const before = await pic.getMyPicture(DANA);
  check("before anything: the avatar their id picks", before.kind === "default" && before.pic.n === av.avatarIndex("mem_dana") && !before.pic.src);
  const v1 = await pic.uploadHeadshot(DANA, photo);
  const danaFile = path.join(dir, "members", "mem_dana", "picture.webp");
  check("the upload is kept on the volume, the 256 copy only", v1.kind === "photo" && existsSync(danaFile) && (await sharp(readFileSync(danaFile)).metadata()).width === 256);
  check("its address names the public id, never the member id", !!v1.pic.src && v1.pic.src.startsWith(`/api/picture/${pub("mem_dana")}`) && !v1.pic.src.includes("mem_dana"));
  const state = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
  check("the state keeps a version, never the image", state.profiles.mem_dana.picture?.kind === "photo" && !JSON.stringify(state).includes("UklGR") && JSON.stringify(state.profiles.mem_dana.picture).length < 80);
  const meDana = (await t.buildView(DANA)).me;
  check("their own Me carries it", meDana.picture?.src === v1.pic.src);
  const dirJ = (await fr.fractionalsView(JORDAN))!;
  const danaRec = dirJ.records.find((r) => r.memberId === pub("mem_dana"));
  check("their card in Fractionals shows it to another member (they are in the directory)", danaRec?.pic?.src === v1.pic.src, danaRec?.pic);
  const viewJ = await t.buildView(JORDAN);
  const seatOf = (v: typeof viewJ, id: string) => v.companies.flatMap((c) => c.engagements).find((e) => e.id === pub(id));
  check("their seat shows it beside their name", seatOf(viewJ, "e_dana")?.holderPic?.src === v1.pic.src, seatOf(viewJ, "e_dana")?.holderPic);
  check("the file is served to a member who sees their name", !!(await pic.photoFor(JORDAN, pub("mem_dana"))));

  // A member who hides their name on their seats uploads a headshot too.
  const vh = await pic.uploadHeadshot(HID, photo);
  check("(the hidden-name member has a headshot)", vh.kind === "photo" && !!vh.pic.src);
  const viewJ2 = await t.buildView(JORDAN);
  const hidSeat = seatOf(viewJ2, "e_hid");
  check("hidden name: their seat carries no picture at all", !!hidSeat && !hidSeat.holderPic, hidSeat?.holderPic);
  check("hidden name: no address of theirs anywhere in another member's view", !JSON.stringify(viewJ2).includes(pub("mem_hid")));
  const dirJ2 = (await fr.fractionalsView(JORDAN))!;
  check("hidden name: no card, so no picture, in Fractionals", !dirJ2.records.some((r) => r.memberId === pub("mem_hid")) && !JSON.stringify(dirJ2).includes(`/api/picture/${pub("mem_hid")}`));
  check("hidden name: the file is refused to another member, even with its address", (await pic.photoFor(JORDAN, pub("mem_hid"))) === null);
  check("hidden name: they still see their own", !!(await pic.photoFor(HID, pub("mem_hid"))));
  check("photoShows: hidden, closed and blocked are never shown", !core.photoShows({ profiles: { a: { nameHidden: true, fractionals: true } } }, "a", "b") && !core.photoShows({ profiles: { a: { fractionals: true } }, closures: { a: {} } }, "a", "b") && !core.photoShows({ profiles: { a: { fractionals: true } }, blocks: { b: ["a"] } }, "a", "b"));

  // A member who hasn't chosen the directory: their name shows short, and a headshot never.
  await pic.uploadHeadshot(THEO, photo);
  const dirJ3 = (await fr.fractionalsView(JORDAN))!;
  const theoRec = dirJ3.records.find((r) => r.memberId === pub("mem_theo"));
  check("not in the directory: their card shows the avatar, not the headshot", !!theoRec && theoRec.pic?.n === av.avatarIndex("mem_theo") && !theoRec.pic?.src, theoRec?.pic);
  check("not in the directory: the file is refused to another member", (await pic.photoFor(JORDAN, pub("mem_theo"))) === null);
  check("a conversation between them opens it (their name shows there)", core.photoShows({ profiles: { a: {} }, conversations: [{ a: "b", b: "a" }] }, "a", "b"));

  /* ---------- 4. pick, logo, remove, limits ---------- */
  console.log("\nPick, logo, remove");
  check("a number outside the set is refused", !!(await problem(() => pic.pickAvatar(DANA, av.AV_COUNT + 3))));
  const v2 = await pic.pickAvatar(DANA, 5);
  check("picking an avatar: that one, and the uploaded file goes", v2.kind === "set" && v2.pic.n === 5 && !v2.pic.src && !existsSync(danaFile));
  const dirJ4 = (await fr.fractionalsView(JORDAN))!;
  check("others see the avatar they picked", dirJ4.records.find((r) => r.memberId === pub("mem_dana"))?.pic?.n === 5);
  check("their company's logo: only a company they hold a seat at", (await problem(() => pic.useCompanyLogo(DANA, pub("c_lark"))))?.message === pic.PIC_WORDS.noSeat);
  check("the companies offered are their own seats'", v2.cos.length === 1 && v2.cos[0].id === pub("c_north") && v2.cos[0].name === "Northwind Clinics" && v2.cos[0].now);
  const v3 = await pic.useCompanyLogo(DANA, pub("c_north"));
  check("their company's logo, through the own-site logo address only", v3.kind === "logo" && v3.pic.src === `/api/logo/${pub("c_north")}` && v3.pic.logo === true && v3.logoOf === "Northwind Clinics");
  await pic.uploadHeadshot(DANA, photo);
  writeFileSync(path.join(dir, "members", "mem_dana", "signature.png"), Buffer.from([0x89, 0x50]));
  await files.removeSavedSignature("mem_dana");
  check("deleting a saved signature leaves the picture", existsSync(danaFile) && !existsSync(path.join(dir, "members", "mem_dana", "signature.png")));
  const v4 = await pic.removeMyPicture(DANA);
  check("remove: the file goes, and their avatar shows again", v4.kind === "default" && !v4.pic.src && !existsSync(danaFile) && v4.pic.n === av.avatarIndex("mem_dana"));
  check("remove: others see no headshot and the file is refused", !(await fr.fractionalsView(JORDAN))!.records.find((r) => r.memberId === pub("mem_dana"))?.pic?.src && (await pic.photoFor(JORDAN, pub("mem_dana"))) === null);
  check("signed out: refused", (await problem(() => pic.uploadHeadshot("tok-nobody", photo)))?.status === 401);
  // The hourly limit: Theo already uploaded once above.
  let last: { status: number } | null = null;
  for (let i = 0; i < pic.PHOTO_PER_HOUR; i++) last = await problem(() => pic.uploadHeadshot(THEO, photo));
  check("uploads are limited to 10 an hour, with the words to say so", last?.status === 429 && pic.PIC_WORDS.busy.includes("hour"));
  check("nothing was sent anywhere (no outside service, no face detection)", fetched === 0, fetched);
  const words = Object.values(pic.PIC_WORDS).join(" ");
  check("the words: no em dashes, no AI words, Merlin never 'we'", !/—|\bAI\b|\bagent\b|\bwe\b/i.test(words + readFileSync("app/post/settings/PicturePicker.tsx", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
