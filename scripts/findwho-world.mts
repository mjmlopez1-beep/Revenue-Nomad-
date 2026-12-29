/**
 * The made-up world of "Find who I know" (RN_FINDWHO): Warm paths' own (scripts/warm2-world.mts), more companies that fit, and
 * a Google account full of people. Every person, company and address in it is made up. Shared by scripts/test-findwho.mts and
 * scripts/test-findwho-pages.mts.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import * as X from "./warm2-world.mts";

const DAY = 86_400_000;
const NOW = Date.now();
/** Who opens the page: nothing connected and no files. */
export const ME = "none";
export const MY_EMAIL = "none@viewmade.example";

export const FIRMS: [string, string, "role" | "past" | "fit" | "off"][] = [
  ["quill", "Quillmere Robotics", "role"], ["voss", "Vossbrook Supply", "past"], ["alder", "Alderbrook Labs", "role"], ["birch", "Birchwell Software", "fit"], ["copper", "Coppervale Health", "past"],
  ["dun", "Dunmere Freight", "role"], ["harb", "Harborline Data", "fit"], ["junf", "Juniper Field", "past"], ["kest", "Kestrel Bio", "fit"], ["lark", "Larkfield Energy", "role"],
  ["mill", "Millbrook AI", "fit"], ["norw", "Norwood Dental", "past"], ["pinl", "Pinecrest Labs", "fit"], ["far", "Farholt Mills", "off"], ["gran", "Granwick Foods", "off"],
];
const field = (name: string, id: string, kind: string) => ({ name, website: `${id}.example`, industry: kind === "off" ? "Agriculture" : "SaaS", employees: kind === "off" ? "5,001–10,000" : "51–200", hq: kind === "off" ? "Oslo, Norway" : "Austin, TX" });
export const cid = (k: string) => `c_fw_${k}`;

interface Who { name: string; email: string; title?: string; org?: string; met?: number[]; saved?: boolean; other?: boolean }
const at = (firm: string, user: string) => `${user}@${firm}.example`;
/** The ones the pictures show first, by name. */
export const PEOPLE = {
  marcus: { name: "Marcus Oyelaran", email: at("quill", "marcus"), title: "CEO", org: "Quillmere Robotics", met: [17, 80, 150], saved: true },
  dana: { name: "Dana Whitlock", email: at("voss", "dana"), title: "COO", org: "Vossbrook Supply", met: [25], saved: true },
  priya: { name: "Priya Raman", email: at("alder", "priya"), title: "VP Sales", org: "Alderbrook Labs", met: [9, 40, 60, 95, 130], saved: true },
  tom: { name: "Tom Eastwick", email: at("copper", "tom"), title: "Head of Operations", org: "Coppervale Health", other: true },
  renee: { name: "Renee Calder", email: at("dun", "renee"), title: "Founder", org: "Dunmere Freight", saved: true },
  joel: { name: "Joel Farrow", email: at("harb", "joel"), met: [60, 200] },
  amara: { name: "Amara Lindqvist", email: at("lark", "amara"), title: "CFO", org: "Larkfield Energy", met: [44, 90], saved: true },
  /** At a company on Merlin that does not fit. */
  lena: { name: "Lena Voss", email: at("far", "lena"), met: [31, 62] },
  /** At no company on Merlin. */
  sam: { name: "Sam Petrov", email: "sam@northfold.example", met: [12, 50] },
  /** Nobody the member should see: they blocked them. */
  rex: { name: "Rex Blockmade", email: "rex@othermade.example", met: [20, 41] },
  /** On Merlin, and in the directory. */
  priyaM: { name: "Priya Ramade", email: "priya@othermade.example", met: [33] },
  cleo: { name: "Cleo Notmade", email: "cleo@othermade.example", met: [28, 70] },
  me: { name: "Nia Viewmade", email: "nia@quill.example", saved: true },
} satisfies Record<string, Who>;
const FIRST = ["Ada", "Bram", "Cora", "Dev", "Elsa", "Finn", "Greta", "Hugo", "Ines", "Jonas", "Kira", "Leif", "Mina", "Nils", "Orla", "Pavel", "Quinn", "Rosa", "Stig", "Tilda"];
const LAST = ["Ashmade", "Brookmade", "Cliffmade", "Dalemade", "Elmmade", "Fordmade", "Glenmade", "Hallmade"];
const TITLES = ["VP Marketing", "Head of Sales", "Chief of Staff", "Director of Product", "COO"];
const crowd: Who[] = Array.from({ length: 150 }, (_, i) => {
  const name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / FIRST.length)]}`;
  const user = name.toLowerCase().replace(" ", ".");
  // The first twenty are at companies on file, the rest nowhere Merlin knows.
  const firm = i < 20 ? FIRMS[i % 13] : null;
  const email = firm ? at(firm[0], user) : `${user}@away${i % 40}.example`;
  return { name, email, ...(i % 3 === 0 ? { met: [20 + i, 90 + i] } : {}), ...(i % 3 === 1 ? { saved: true, title: TITLES[i % 5], org: firm?.[1] ?? `Elsewhere ${i % 40}` } : {}), ...(i % 3 === 2 ? { other: true } : {}) };
});

const ev = (days: number, who: Who) => ({ status: "confirmed", summary: "Secretqa meeting title", start: { dateTime: new Date(NOW - days * DAY).toISOString() }, attendees: [{ email: MY_EMAIL, self: true, responseStatus: "accepted" }, { email: who.email, displayName: who.name, responseStatus: "accepted" }] });
const card = (w: Who) => ({ names: [{ displayName: w.name }], emailAddresses: [{ value: w.email }], ...(w.title ? { organizations: [{ name: w.org, title: w.title }] } : {}) });
const all: Who[] = [...Object.values(PEOPLE), ...crowd];
/** What Google answers. A check changes it to be someone else's day. */
export const google = {
  events: all.flatMap((w) => (w.met ?? []).map((d) => ev(d, w))) as unknown[],
  connections: all.filter((w) => w.saved).map(card) as unknown[],
  other: all.filter((w) => w.other).map((w) => ({ names: [{ displayName: w.name }], emailAddresses: [{ value: w.email }] })) as unknown[],
  down: false,
  calls: 0,
  scopes: ["calendar.events.readonly", "calendar.calendarlist.readonly", "contacts.readonly", "contacts.other.readonly"],
};
export const meet = (days: number, w: Who) => google.events.push(ev(days, w));

export async function fakeGoogle(): Promise<{ base: string; close: () => void }> {
  const send = (res: ServerResponse, status: number, body: unknown) => (res.writeHead(status, { "content-type": "application/json" }), void res.end(JSON.stringify(body)));
  const srv = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? "/", "http://x");
    let raw = "";
    for await (const ch of req) raw += ch;
    const p = u.pathname;
    // Google's own sign-in page, answered at once with a yes.
    if (p === "/accounts/o/oauth2/v2/auth") return void (res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?code=made-up&state=${encodeURIComponent(u.searchParams.get("state") ?? "")}` }), res.end());
    if (p === "/oauth2/token") {
      const first = new URLSearchParams(raw).get("grant_type") === "authorization_code";
      return send(res, 200, { access_token: "made-up-access", expires_in: 3600, ...(first ? { refresh_token: "made-up-refresh", scope: `openid email ${google.scopes.map((x) => `https://www.googleapis.com/auth/${x}`).join(" ")}`, id_token: `x.${Buffer.from(JSON.stringify({ email: MY_EMAIL, email_verified: true })).toString("base64url")}.y` } : {}) });
    }
    if (p === "/oauth2/revoke") return send(res, 200, {});
    google.calls++;
    if (google.down) return send(res, 503, { error: { status: "UNAVAILABLE" } });
    if (p.endsWith("/users/me/calendarList")) return send(res, 200, { items: [{ id: MY_EMAIL, primary: true, accessRole: "owner" }] });
    if (p.startsWith("/calendar/calendar/v3/calendars/")) return send(res, 200, { items: google.events });
    // Two pages, so the number moves while it reads.
    const paged = (key: string, l: unknown[]) => {
      const from = Number(u.searchParams.get("pageToken") ?? 0);
      const to = Math.max(1, Math.ceil(l.length / 2));
      return send(res, 200, { [key]: l.slice(from, from + to), ...(from + to < l.length ? { nextPageToken: String(from + to) } : {}) });
    };
    if (p === "/people/v1/people/me/connections") return paged("connections", google.connections);
    if (p === "/people/v1/otherContacts") return paged("otherContacts", google.other);
    send(res, 404, { error: "not_found" });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  return { base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close: () => srv.close() };
}

const grant = (k: string, app: string) => ({ id: `g_${k}`, memberId: `mem_${k}`, clientId: "made-up", clientName: app, scope: "merlin", resource: "", createdAt: X.ago(3), lastUsedAt: X.ago(1), access: [{ hash: createHash("sha256").update(`at-${k}`).digest("hex"), exp: X.ago(-1) }], refresh: { hash: "x", exp: X.ago(-30) } });
/** Writes the world. The member and three fractionals wrote to each other on Merlin, so there is a way in before Google. */
export function writeWorld(dir: string): void {
  X.writeWorld(dir);
  const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8"));
  const seed = read("intel-seed.json");
  const s = read("intel.json");
  const ym = (m: number) => new Date(NOW - m * 30.44 * DAY).toISOString().slice(0, 7);
  for (const [k, name, kind] of FIRMS) {
    seed.companies.push({ id: cid(k), fields: field(name, k, kind) });
    if (kind === "role") seed.engagements.push({ id: `e_fw_${k}_r`, companyId: cid(k), fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional" } });
    if (kind === "past") seed.engagements.push({ id: `e_fw_${k}_p`, companyId: cid(k), fields: { source: "Published engagement", function: "Finance", role: "Fractional CFO", operator: "Pastor Heldmade", start: ym(20), end: ym(8), status: "Ended", type: "Fractional" } });
    if (kind !== "off") (s.unlocks[`${cid(k)}.identity`] ??= []).push(`mem_${ME}`);
  }
  for (const k of ["dana", "theo", "vera"])
    s.conversations.push({ id: `cv_fw_${k}`, a: `mem_${ME}`, b: `mem_${k}`, about: { companyId: "", engagementId: "" }, kind: "partners", status: "open", createdAt: X.ago(20), readAt: {}, messages: [{ id: `cv_fw_${k}_0`, by: `mem_${ME}`, at: X.ago(12), text: "Hello" }, { id: `cv_fw_${k}_1`, by: `mem_${k}`, at: X.ago(11), text: "Hello back" }] });
  s.connector.grants.push(grant(ME, "Claude"));
  s.blocks[`mem_${ME}`] = ["mem_rex"];
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  writeFileSync(path.join(dir, "intel.json"), JSON.stringify(s));
}
export { X };
