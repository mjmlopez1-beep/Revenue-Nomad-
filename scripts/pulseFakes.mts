/**
 * The made-up week the weekly pulse's suite reads (test-pulse-week.mts), and the three outside services it needs, each a
 * small local server: Granola's REST API, Anthropic's Messages API and Resend. Every name, number and call here is made up.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export const KEY = "grn_pulseweek_good_1234";
const vera = { name: "Vera Tran", email: "vera.pulserig@example.com" };
const marcus = { name: "Marcus Bell", email: "marcus@larkfield.example" };
const renee = { name: "Renee Oduya", email: "renee@larkfield.example" };
const dana = { name: "Dana Whitfield", email: "dana@coppervale.example" };

export interface FakeCall {
  id: string;
  title: string;
  at: number;
  minutes: number;
  with: { name: string; email: string }[];
  notes: string;
  said: [string, string][];
}
/** The week's calls; `at` gives the time of the nth (0 the oldest) from the caller. */
export function weekCalls(at: (n: number) => number, minutes = 30): FakeCall[] {
  return [
    {
      id: "not_syncweek000001",
      title: "Weekly sales sync",
      at: at(1),
      minutes,
      with: [marcus, renee],
      notes: "## Results\n- Vera booked 12 meetings this week, all from phone calls\n- Marcus and the team closed two new deals\n- A 15% discount was given on the smaller deal\n## Plan\n- The new website with videos goes live by Friday\n- Write to marcus@larkfield.example or call (303) 555-0142, notes at https://docs.example.com/plan",
      said: [
        ["Vera Tran", "Good morning both. So I booked 12 meetings this week, all from phone calls."],
        ["", "That is great. And on our side Marcus and the team closed two new deals."],
        ["", "This is the best month we have had, great job on the calls. We are really happy."],
        ["Vera Tran", "Then the new website with videos goes live by Friday."],
        ["", "We did give a 15% discount on the smaller one."],
      ],
    },
    {
      id: "not_newnote0000002",
      title: "New note",
      at: at(2),
      minutes,
      with: [],
      notes: "- Talked through the Larkfield ads with the agency\n- The first ad is running since Tuesday\n- The Larkfield sales playbook is finished",
      said: [
        ["Vera Tran", "The first ad is running since Tuesday, we look at it again next week."],
        ["", "And the sales playbook is finished, it went to everyone."],
      ],
    },
    { id: "not_misheard000003", title: "New note", at: at(3), minutes, with: [], notes: "- Lark Feeld asked for a list of 40 dealers\n- The dealer list is ready", said: [["Vera Tran", "The dealer list is ready, 40 dealers in all."]] },
    { id: "not_copperval00004", title: "Pipeline review", at: at(4), minutes, with: [dana], notes: "- SECRETCOPPER pipeline is at 80 deals\n- Dana likes the Larkfield story", said: [["", "SECRETCOPPER deals are slow."]] },
    { id: "not_oneonone000005", title: "1:1 with Marcus", at: at(5), minutes, with: [marcus], notes: "- SECRETONEONE Marcus is worried about a rep", said: [["", "SECRETONEONE I am worried."]] },
    { id: "not_dentist0000006", title: "New note", at: at(6), minutes, with: [], notes: "- SECRETDENTIST appointment moved", said: [] },
  ];
}
/** A call the week before: never part of this week. */
export const oldCall = (at: number): FakeCall => ({ id: "not_lastweek000007", title: "Weekly sales sync", at, minutes: 30, with: [marcus], notes: "- SECRETLASTWEEK 5 meetings", said: [["Vera Tran", "SECRETLASTWEEK 5 meetings."]] });

/* ---------- what the reader answers ---------- */

type L = { kind: string; state: string; what: string; detail: string; said: string; who: string; person: string; due: string; private: string };
const l = (what: string, said: string, more: Partial<L> = {}): L => ({ kind: "other", state: "done", what, detail: "", said, who: "unknown", person: "", due: "", private: "no", ...more });
/** By a word of the call's own notes. */
const LINES: [string, L[]][] = [
  [
    "Vera booked 12 meetings",
    [
      l("12 meetings booked", "Vera booked 12 meetings this week, all from phone calls", { kind: "goal", who: "me", detail: "All from phone calls" }),
      l("Two new deals closed", "Marcus and the team closed two new deals", { who: "team" }),
      l("15% discount on the smaller deal", "A 15% discount was given on the smaller deal", { private: "no" }),
      l("New website with videos", "The new website with videos goes live by Friday", { kind: "next", state: "going", due: "by Friday" }),
      // Not on the call: an invented line, and a number nobody said.
      l("New logo approved", "The new logo was approved by the board"),
      l("14 meetings booked in all", "Vera booked 12 meetings this week, all from phone calls"),
    ],
  ],
  ["The first ad is running", [l("First ad running", "The first ad is running since Tuesday", { kind: "goal", state: "going" }), l("Sales playbook finished", "The Larkfield sales playbook is finished")]],
  ["The dealer list is ready", [l("Dealer list ready", "The dealer list is ready", { who: "me" })]],
];
const PROOF: Record<string, [string, string]> = {
  "12 meetings booked": ["I booked 12 meetings this week, all from phone calls", "me"],
  "Two new deals closed": ["on our side Marcus and the team closed two new deals", "team"],
  "New website with videos": ["the new website with videos goes live by Friday", "unknown"],
  "First ad running": ["The first ad is running since Tuesday", "unknown"],
  "Sales playbook finished": ["the sales playbook is finished", "unknown"],
  "Dealer list ready": ["The dealer list is ready, 40 dealers in all", "me"],
};
const PRAISE = "This is the best month we have had, great job on the calls.";

export interface Fakes {
  env: Record<string, string>;
  calls: FakeCall[];
  /** The bodies sent to the reader, as text. */
  asked: string[];
  /** Transcripts asked of Granola, by call. */
  transcripts: string[];
  mails: { to: string; from: string; reply: string; subject: string; text: string; html: string; headers: Record<string, string>; once: string }[];
  /** Fail the next answers. */
  break: { reader: boolean; mail: boolean };
  /** Runs while the reader is thinking. */
  during: (() => Promise<unknown>) | null;
  stop: () => void;
}
const bodyOf = async (req: IncomingMessage) => {
  let raw = "";
  for await (const ch of req) raw += ch;
  return raw;
};
const listen = (s: Server) => new Promise<string>((r) => s.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

export async function startFakes(calls: FakeCall[]): Promise<Fakes> {
  const f = { calls, asked: [], transcripts: [], mails: [], break: { reader: false, mail: false }, during: null } as unknown as Fakes;
  const iso = (ms: number) => new Date(ms).toISOString();
  const granola = createServer(async (req, res) => {
    const send = (status: number, b: unknown) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(b)));
    await bodyOf(req);
    if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { code: "INVALID_API_KEY", message: "x" });
    const u = new URL(req.url ?? "/", "http://x");
    const ref = (n: FakeCall) => ({ id: n.id, object: "note", title: n.title, owner: vera, created_at: iso(n.at), updated_at: iso(n.at), deleted_at: null });
    if (u.pathname === "/v1/notes") {
      const after = Date.parse(u.searchParams.get("created_after") ?? "") || 0;
      return send(200, { notes: f.calls.filter((n) => n.at > after).sort((a, b) => b.at - a.at).map(ref), hasMore: false, cursor: null });
    }
    const m = /^\/v1\/notes\/(not_[A-Za-z0-9]{14})(\/transcript)?$/.exec(u.pathname);
    const n = f.calls.find((x) => x.id === m?.[1]);
    if (!n) return send(404, { code: "NOTE_NOT_FOUND", message: "x" });
    const items = n.said.map(([name, text], i) => ({ speaker: { source: name ? "microphone" : "speaker", attribution: name ? "me" : "them", ...(name ? { name } : {}) }, text, start_time: iso(n.at + i * 1000), end_time: iso(n.at + i * 1000 + 900) }));
    const withT = u.searchParams.get("include") === "transcript";
    if (withT || m![2]) f.transcripts.push(n.id);
    if (m![2]) return send(200, { transcript: items, hasMore: false, cursor: null });
    send(200, { ...ref(n), calendar_event: n.with.length ? { event_title: n.title, invitees: n.with.map((a) => ({ email: a.email })), organiser: vera.email, scheduled_start_time: iso(n.at), scheduled_end_time: iso(n.at + n.minutes * 60_000) } : null, attendees: [vera, ...n.with], summary_text: n.notes, summary_markdown: n.notes, private_notes_text: "SECRETPRIVATE", private_notes_markdown: "SECRETPRIVATE", transcript: withT ? items : null });
  });
  const reader = createServer(async (req, res) => {
    const raw = await bodyOf(req);
    f.asked.push(raw);
    if (f.during) await f.during();
    if (f.break.reader) return res.writeHead(400, { "content-type": "application/json" }), void res.end('{"type":"error","error":{"type":"invalid_request_error","message":"x"}}');
    const text = String((JSON.parse(raw) as { messages: { content: string }[] }).messages[0].content);
    let out: unknown;
    if (text.includes("<claims>")) {
      const claims = [...text.matchAll(/<claim id="(\d+)">("(?:[^"\\]|\\.)*")/g)].map((m) => ({ id: Number(m[1]), what: (JSON.parse(m[2]) as string).split(". ")[0] }));
      const passages = [...text.matchAll(/<passage id="(\d+)">([^<]*)</g)];
      out = { lines: claims.map((c) => ({ id: c.id, said: !!PROOF[c.what], quote: PROOF[c.what]?.[0] ?? "", who: PROOF[c.what]?.[1] ?? "unknown" })), praise: passages.map((p) => ({ id: Number(p[1]), quote: p[2].includes(PRAISE) ? PRAISE : "" })) };
    } else {
      const parts = [...text.matchAll(/<call n="(\d+)"[^>]*>\n([\s\S]*?)\n<\/call>/g)];
      out = { lines: parts.flatMap((p) => LINES.filter(([w]) => p[2].includes(w)).flatMap(([, ls]) => ls.map((x) => ({ call: Number(p[1]), goal: 0, ...x })))) };
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "msg_x", type: "message", role: "assistant", model: "made-up", content: [{ type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: Math.ceil(raw.length / 4), output_tokens: Math.ceil(JSON.stringify(out).length / 4) } }));
  });
  const mail = createServer(async (req, res) => {
    const b = JSON.parse((await bodyOf(req)) || "{}") as Record<string, unknown>;
    res.writeHead(f.break.mail ? 422 : 200, { "content-type": "application/json" });
    if (!f.break.mail) f.mails.push({ to: String((b.to as string[])?.[0]), from: String(b.from), reply: String(b.reply_to ?? ""), subject: String(b.subject), text: String(b.text), html: String(b.html), headers: (b.headers ?? {}) as Record<string, string>, once: String(req.headers["idempotency-key"] ?? "") });
    res.end(f.break.mail ? "{}" : `{"id":"mail_${f.mails.length}"}`);
  });
  const [g, a, r] = await Promise.all([listen(granola), listen(reader), listen(mail)]);
  f.env = { RN_GRANOLA: "1", RN_GRANOLA_API_TEST: g, RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "sk-made-up", RN_AI_MODEL: "made-up", RN_AI_TEST_BASE_URL: a, RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: r };
  f.stop = () => [granola, reader, mail].forEach((s) => (s.closeAllConnections(), s.close()));
  return f;
}
