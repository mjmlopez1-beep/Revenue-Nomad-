/**
 * The guided first session's world (RN_SESSION, lib/session.ts): the first day's pictures world with fractionals who worked at two of the
 * first companies, and stand-ins for Google, Slack and the mail service on 127.0.0.1. Every person, company and token is made up.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { ID, type Who } from "./homeLoopWorld.mts";
import { writePictures } from "./firstdayWorld.mts";

const DAY = 86_400_000;
export const FIVE = ["Birchwell Software", "Coppervale Health", "Kestrel Bio", "Dunmere Freight", "Larkfield Energy"];
/** Another of a trial's first five, whose CEO the first day's pictures name. The people are the same in both sets: Marcus Bell decides at Coppervale, Renee Oduya at Alderbrook. */
const SIXTH = "Alderbrook Labs";
const site = (n: string) => `${n.toLowerCase().replace(/[^a-z]+/g, "")}.example`;

export function writeSession(dir: string, { past = true, contact = true }: { past?: boolean; contact?: boolean } = {}): void {
  writePictures(dir);
  const f = path.join(dir, "intel-seed.json");
  const seed = JSON.parse(readFileSync(f, "utf8"));
  const id = (n: string) => seed.companies.find((c: { fields: { name: string } }) => c.fields.name === n).id as string;
  for (const n of [...FIVE, SIXTH]) seed.companies.find((c: { id: string }) => c.id === id(n)).fields.website = site(n);
  const held = (k: string, n: string, operator: string, role: string, fn: string, start: string, end: string) => seed.engagements.push({ id: `e_ss${k}`, companyId: id(n), verified: true, fields: { source: "Published engagement", operator, role, function: fn, type: "Fractional", status: "Ended", start, end } });
  if (!past) seed.engagements = seed.engagements.filter((e: { companyId: string; fields: { operator?: string } }) => !(e.fields.operator && FIVE.map(id).includes(e.companyId)));
  if (past) {
    held("a", "Birchwell Software", "Nina Holtmade", "Fractional CMO", "Marketing", "2024-02", "2025-01");
    held("b", "Larkfield Energy", "Theo Lindmade", "Fractional CFO", "Finance", "2023-05", "2024-06");
  }
  if (!contact) seed.contacts = [];
  writeFileSync(f, JSON.stringify(seed));
  // One Dana in the story.
  for (const x of ["intel.json", "intel-seed.json"].map((n) => path.join(dir, n))) writeFileSync(x, readFileSync(x, "utf8").replaceAll("Dana Whitmade", "Iris Calmade"));
}
export const CLIENT = "Harborline Data";

/** What the member's Google shows: Marcus at Coppervale met three times, Dana at Dunmere and Renee at Alderbrook. `none`: nobody there. */
export type Mode = { google: "ok" | "denied" | "none"; slack: "ok" | "denied" | "shared"; hook: boolean };
export async function fakes(): Promise<{ base: string; mode: Mode; posts: string[]; mails: string[]; close: () => void; env: Record<string, string> }> {
  const mode: Mode = { google: "ok", slack: "ok", hook: true };
  const posts: string[] = [];
  const mails: string[] = [];
  const at = (d: number) => ({ dateTime: new Date(Date.now() - d * DAY).toISOString() });
  const met = (name: string, co: string, days: number[]) => days.map((d) => ({ status: "confirmed", start: at(d), attendees: [{ email: "vera@verafractional.example", self: true, responseStatus: "accepted" }, { email: `${name.split(" ")[0].toLowerCase()}@${site(co)}`, displayName: name }] }));
  const person = (name: string, co: string, title: string) => ({ names: [{ displayName: name }], emailAddresses: [{ value: `${name.split(" ")[0].toLowerCase()}@${site(co)}` }], organizations: [{ name: co, title }] });
  const events = () => (mode.google === "none" ? [] : [...met("Marcus Bell", FIVE[1], [20, 60, 100]), ...met("Dana Whitfield", FIVE[3], [30, 45]), ...met("Renee Oduya", SIXTH, [200, 230])]);
  const people = () => (mode.google === "none" ? [] : [person("Marcus Bell", FIVE[1], "CEO"), person("Dana Whitfield", FIVE[3], "VP Marketing"), person("Renee Oduya", SIXTH, "CEO")]);
  const GRANT = "openid email https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/contacts.other.readonly";
  const send = (res: ServerResponse, status: number, body: unknown) => (res.writeHead(status, { "content-type": "application/json" }), void res.end(JSON.stringify(body)));
  const sv = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? "/", "http://x");
    let raw = "";
    for await (const ch of req) raw += ch;
    const p = u.pathname;
    const back = (q: Record<string, string>) => (res.writeHead(302, { location: `${u.searchParams.get("redirect_uri")}?${new URLSearchParams({ state: u.searchParams.get("state") ?? "", ...q })}` }), void res.end());
    if (p.startsWith("/accounts/")) return back(mode.google === "denied" ? { error: "access_denied" } : { code: "code-vera", scope: GRANT });
    if (p === "/oauth/v2/authorize") return back(mode.slack === "denied" ? { error: "access_denied" } : { code: "code-good-1234567890" });
    if (p === "/api/oauth.v2.access") return send(res, 200, { ok: true, access_token: "made-up", token_type: "bot", scope: "incoming-webhook", team: { id: "T0MADE", name: "Vera Fractional" }, incoming_webhook: { channel: mode.slack === "shared" ? "#team" : "@vera", channel_id: mode.slack === "shared" ? "C0MADE" : "D0MADE", url: "https://hooks.slack.com/services/" + "T0MADEUP1/B0MADEUP1/madeupmadeupmadeupmade" } });
    if (p.startsWith("/hooks/")) return posts.push(raw), mode.hook ? (res.writeHead(200), void res.end("ok")) : send(res, 500, {});
    if (p === "/emails") return mails.push(raw), send(res, 200, { id: "made-up" });
    if (p === "/oauth2/token") return send(res, 200, { access_token: "ACCESS", expires_in: 3600, ...(raw.includes("authorization_code") ? { refresh_token: "REFRESH", scope: GRANT, id_token: `x.${Buffer.from(JSON.stringify({ email: "vera@verafractional.example", email_verified: true })).toString("base64url")}.y` } : {}) });
    if (p.endsWith("/calendarList")) return send(res, 200, { items: [{ id: "vera@verafractional.example", primary: true, accessRole: "owner" }] });
    if (p.startsWith("/calendar/")) return send(res, 200, { items: decodeURIComponent(p.split("/")[5]) === "primary" ? events() : [] });
    if (p.endsWith("/connections")) return send(res, 200, { connections: people() });
    if (p.endsWith("/otherContacts")) return send(res, 200, { otherContacts: [] });
    return send(res, 404, {});
  });
  await new Promise<void>((r) => sv.listen(0, "127.0.0.1", () => r()));
  const base = `http://127.0.0.1:${(sv.address() as AddressInfo).port}`;
  // Slack posts go to hooks.slack.com alone, so the server's own fetch hands that one host to the stand-in.
  const patch = `const f=globalThis.fetch;globalThis.fetch=(u,i)=>f(String(u?.url??u).startsWith("https://hooks.slack.com/")?"${base}/hooks/x":u,i)`;
  return {
    base, mode, posts, mails, close: () => sv.close(),
    env: {
      RN_GOOGLE_API_TEST: base, GOOGLE_CLIENT_ID: "made-up.apps.example", GOOGLE_CLIENT_SECRET: "made-up", RN_GOOGLE_SYNC_SLOW_MS: "1500",
      RN_SLACK_API_TEST: base, SLACK_CLIENT_ID: "made.up", SLACK_CLIENT_SECRET: "made-up", RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "post@example.com", RN_EMAIL_API_URL: `${base}/emails`,
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(patch)}`,
    },
  };
}
/** LinkedIn's Connections.csv for people at the first companies, as LinkedIn writes it. */
export const CSV = `Notes:\n"When exporting your connection data, you may notice that some of the email addresses are missing."\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nMarcus,Bell,https://www.linkedin.com/in/marcus-made-up,,${FIVE[1]},CEO,12 Mar 2023\nDana,Whitfield,https://www.linkedin.com/in/dana-made-up,,${FIVE[3]},VP Marketing,12 Mar 2021\nRenee,Oduya,https://www.linkedin.com/in/renee-made-up,,${SIXTH},CEO,04 May 2022\n`;
/** Change what is on disk between two servers. */
export function editState(dir: string, k: Who, f: (profile: Record<string, any>, s: any) => void): void {
  const file = path.join(dir, "intel.json");
  const s = JSON.parse(readFileSync(file, "utf8"));
  f(s.profiles[ID[k]], s);
  writeFileSync(file, JSON.stringify(s));
}
