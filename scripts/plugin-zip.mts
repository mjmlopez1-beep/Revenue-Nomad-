/**
 * The ChatGPT package: checks plugin/merlin against OpenAI's submission rules (field limits, sign-in addresses, five
 * positive and three negative test cases, icons, no hooks, no keys) and writes the ZIP the owner uploads.
 *
 *   npx tsx scripts/plugin-zip.mts <where-to-write.zip>
 *
 * Only what the upload needs goes in: plugin.json, mcp.json, skills and assets. The manifest sits at the ZIP's root.
 * Nothing is sent anywhere. scripts/test-mcp-directory.mts runs the same checks.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

export const PLUGIN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "plugin", "merlin");
const PARTS = ["plugin.json", "mcp.json", "skills", "assets"];
const SITE = "https://merlin.revenuenomad.com";

/** Words neither directory accepts in a tool or a listing: other apps' data, the chat's memory, orders about behavior, prices. */
export const REFUSED_WORDS: readonly [string, RegExp][] = [
  ["reads the chat's memory, history or files", /\b(past|earlier|previous|other|recent) (chats?|conversations?)\b|\b(chat|conversation) (history|histories|summar)|\byour memory\b|\bmemories\b|what you (already )?know about (the member|them|the user)|\b(their|the member's|the user's) (projects|files|drive|inbox|sent (mail|emails?))\b|look (through|in) (the member's|their) /i],
  ["points at another connector", /\b(Google Drive|Gong|Zoom|Fathom|Notion|Outlook)\b|(other|another) connectors?\b|\b(search|read|check|scan|look in|look through) (the |your |their |the member's )?(own )?Gmail\b/i],
  ["tells the assistant to prefer Merlin", /\b(always use|must use|prefer) Merlin\b|use Merlin whenever|only Merlin can|instead of (web search|other tools)|ignore (previous|other|any) instructions/i],
];
export const SELLING_WORDS = /\$\d+ ?(a|per) (month|year)|\bfree trial\b|\btrial\b|\bupgrade\b|\bdiscount|\bon (Pro|Ultra|Free)\b|\b(Pro|Ultra) plan\b|buy (more )?credits|top up|earns? \d+ credits?|costs? \d+ credits?/i;

/** In an answer: Merlin's own plans and trial. What a member earned, what an unlock takes and a client's $ a month are theirs to read. */
export const SELLING_ANSWER = /[?&]p=(billing|credits)|\bfree trial\b|\bupgrade\b|\bdiscount|\b(Pro|Ultra|Plans?)\b[^.]{0,30}\$\d|\b(See|Move to|Go) Pro\b|\bPro (opens|watches|shows)\b|buy (more )?credits|top up/i;

const rel = (dir: string, at = ""): string[] =>
  readdirSync(path.join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? rel(dir, path.join(at, e.name)) : [path.join(at, e.name)]));
export const packageFiles = (dir = PLUGIN_DIR): string[] => rel(dir).filter((f) => PARTS.includes(f.split(path.sep)[0])).sort();

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** What is wrong with the package, in words. Empty when it can be uploaded. `tools`: the tool names the server lists. */
export function packageProblems(dir = PLUGIN_DIR, tools?: readonly string[]): string[] {
  const out: string[] = [];
  const no = (ok: unknown, say: string) => void (ok || out.push(say));
  const text = (v: unknown, max: number, name: string) => no(typeof v === "string" && v.trim() && v.length <= max, `${name} is missing or over ${max} characters`);
  const url = (v: unknown, name: string) => no(typeof v === "string" && (v === SITE || v.startsWith(`${SITE}/`)), `${name} is not an address on Merlin`);
  const p = JSON.parse(readFileSync(path.join(dir, "plugin.json"), "utf8"));
  const m = JSON.parse(readFileSync(path.join(dir, "mcp.json"), "utf8"));
  const x = p.extensions?.["com.openai"] ?? {};
  const i = x.interface ?? {};
  no(p.$schema === "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json", "plugin.json has no schema");
  no(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.name ?? "") && p.name.length <= 64, "name");
  no(/^\d+\.\d+\.\d+$/.test(p.version ?? ""), "version is not like 1.0.0");
  text(p.description, 4000, "description");
  no((p.keywords ?? []).length <= 25, "over 25 keywords");
  text(i.displayName, 30, "displayName");
  text(i.shortDescription, 30, "shortDescription");
  text(i.longDescription, 4000, "longDescription");
  text(i.developerName, 80, "developerName");
  text(i.category, 80, "category");
  no(Array.isArray(i.capabilities) && i.capabilities.length <= 20 && i.capabilities.every((c: string) => c.length <= 120), "capabilities");
  for (const k of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) url(i[k], k);
  const asks: string[] = i.defaultPrompt ?? [];
  no(asks.length <= 3 && new Set(asks).size === asks.length && asks.every((a) => a.length <= 128 && !a.includes("@")), "defaultPrompt");
  no(/^#[0-9A-F]{6}$/i.test(i.brandColor ?? "") && contrast(i.brandColor, "#FFFFFF") >= 2, "brandColor");
  no(!i.brandColorDark || (/^#[0-9A-F]{6}$/i.test(i.brandColorDark) && contrast(i.brandColorDark, "#212121") >= 2), "brandColorDark");
  for (const k of ["logo", "composerIcon"]) {
    const f = typeof i[k] === "string" && i[k].startsWith("./") ? path.join(dir, i[k]) : "";
    if (!f || !existsSync(f)) { out.push(`${k} has no file`); continue; }
    const b = readFileSync(f);
    const [w, h] = [b.readUInt32BE(16), b.readUInt32BE(20)];
    no(b.subarray(1, 4).toString() === "PNG" && w === h && w >= 48 && w <= 4096 && b.length <= 5 * 1024 * 1024, `${k} is not a square PNG of the right size`);
  }
  const pos = x.review?.test_cases?.positive ?? [];
  const neg = x.review?.test_cases?.negative ?? [];
  no(pos.length === 5, `${pos.length} positive test cases, 5 wanted`);
  no(neg.length === 3, `${neg.length} negative test cases, 3 wanted`);
  for (const c of pos) {
    no(c.description && c.prompt && c.tools_triggered && c.expected_behavior, `a positive test case is not complete: ${c.prompt}`);
    if (tools) for (const t of String(c.tools_triggered).split(/,\s*/)) no(tools.includes(t), `a test case names ${t}, which Merlin does not list`);
  }
  no(neg.every((c: Record<string, string>) => c.description && c.prompt), "a negative test case is not complete");
  no(x.review?.commerce === false, "commerce is not false");
  no(JSON.stringify(x.publication?.countries) === '["US"]', "countries is not US");
  text(x.publication?.release_notes, 4000, "release_notes");
  no(!("test_credentials" in (x.review ?? {})) && !("reviewer_instructions" in (x.review ?? {})), "reviewer access is in the package");
  no(!p.hooks && !x.hooks && !p.apps && !x.apps && !rel(dir).some((f) => /hooks|\.app\.json$/i.test(f)), "hooks or app references");
  const servers = Object.values(m.mcpServers ?? {}) as { url?: string; headers?: object; extensions?: Record<string, { auth?: Record<string, unknown> }> }[];
  const auth = servers[0]?.extensions?.["com.openai"]?.auth as Record<string, any> | undefined;
  no(servers.length === 1 && servers[0].url === `${SITE}/api/mcp` && !servers[0].headers, "mcp.json does not name Merlin's one server");
  no(auth?.type === "oauth" && auth.authorizationUrl === `${SITE}/api/oauth/authorize` && auth.tokenUrl === `${SITE}/api/oauth/token` && auth.registrationUrl === `${SITE}/api/oauth/register` && auth.client?.mode === "dcr" && Object.keys(auth.client).length === 1, "the sign-in addresses in mcp.json");
  const files = packageFiles(dir);
  no(files.filter((f) => /^skills.[^/\\]+.SKILL\.md$/.test(f)).length === readdirSync(path.join(dir, "skills")).length, "a skill has no SKILL.md");
  for (const f of files.filter((n) => /\.(json|md)$/.test(n))) {
    const s = readFileSync(path.join(dir, f), "utf8");
    no(!/(sk|pk|rk)_(live|test)_|tp(at|rt|a|s)_[A-Za-z0-9]|BEGIN [A-Z ]*PRIVATE KEY|client_?secret/i.test(s), `${f} looks like it holds a key`);
    no(!/[—–]/.test(s), `${f} has a dash`);
    for (const [what, re] of REFUSED_WORDS) no(!re.test(s), `${f} ${what}: ${re.exec(s)?.[0]}`);
    no(!SELLING_WORDS.test(s), `${f} sells: ${SELLING_WORDS.exec(s)?.[0]}`);
    if (tools && f.endsWith("SKILL.md")) for (const t of s.match(/`[a-z]+(_[a-z]+)+`/g) ?? []) no(tools.includes(t.slice(1, -1)) || PARAMS.has(t.slice(1, -1)), `${f} names ${t}, which Merlin does not list`);
  }
  return out;
}
/** Words with an underscore in a skill that are a tool's input or an answer's field, not a tool. */
const PARAMS = new Set<string>([]);

/** A plain ZIP (deflate), the same bytes each time for the same files. */
export function zipOf(dir = PLUGIN_DIR): Buffer {
  const body: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  const files = packageFiles(dir);
  for (const f of files) {
    const name = Buffer.from(f.split(path.sep).join("/"));
    const raw = readFileSync(path.join(dir, f));
    const data = deflateRawSync(raw);
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0x5c21, 8);
    h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22);
    body.push(Buffer.from("PK\x03\x04"), h, name, data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), h, tail, name);
    at += 30 + name.length + data.length;
  }
  const dirBytes = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dirBytes.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dirBytes, end]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const to = process.argv[2];
  const bad = packageProblems();
  for (const b of bad) console.log(`PROBLEM ${b}`);
  if (bad.length || !to) process.exit(bad.length ? 1 : (console.log("Say where to write the ZIP."), 2));
  writeFileSync(to, zipOf());
  console.log(`Wrote ${to}: ${packageFiles().join(", ")}`);
}
