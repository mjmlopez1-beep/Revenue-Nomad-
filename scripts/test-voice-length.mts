/**
 * A drafted note never has more sentences than the member chose (production audit 16): short is up to 3, medium up to 5,
 * counted between the greeting and the sign-off as a reader counts them. Every kind of note Merlin drafts, in every tone,
 * opener, phrase, sign-off and exclamation choice. The ask always stays. With no voice saved nothing is cut.
 *
 *   npx tsx scripts/test-voice-length.mts      (no server, made-up people)
 */
import { draftNote, plainNote, type NoteFacts } from "../lib/moveNote";
import { draftFollowUp } from "../lib/pipelineNote";
import { draftMessage } from "../lib/messagesDraft";
import { contractMessage } from "../lib/documents/smart";
import { planNote } from "../lib/moneyWords";
import { sampleNote } from "../app/post/settings/model";
import { NEUTRAL_VOICE, VOICE_EXCLAMATIONS, VOICE_FORMALITY, VOICE_LENGTHS, VOICE_OPENERS, VOICE_SIGNOFFS, sentencesOf, type VoiceStyle } from "../lib/voice";

let ok = 0;
let bad = 0;
const check = (name: string, pass: boolean, got?: unknown) => {
  if (pass) (ok++, console.log(`PASS ${name}`));
  else (bad++, console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got).slice(0, 900)));
};
const MOST = { short: 3, medium: 5 } as const;
/** Counted here on its own, not with the code under test: what ends in . ! or ?, the greeting, the sign-off and a claim link aside. */
const count = (body: string, v: VoiceStyle): string[] => {
  let t = body;
  if (v.greeting !== "none") t = t.replace(/^(Hi|Hey|Hello|Dear)?[^,]{0,30},\s+/, "");
  t = t.replace(/\n\n[^\n]*\n?https?:\/\/\S+/, "");
  const paras = t.split("\n\n");
  // The block with the member's name, or a one-word thanks over it, is the sign-off.
  if (/(^|\n)Vera( Tran)?$/.test(paras[paras.length - 1])) paras.pop();
  return paras.join(" ").split(/(?<=[.!?])\s+(?=[A-Z])/).filter((x) => /[A-Za-z]/.test(x));
};
const voices: VoiceStyle[] = [];
for (const length of VOICE_LENGTHS)
  for (const formality of VOICE_FORMALITY)
    for (const opener of VOICE_OPENERS)
      for (const exclamations of VOICE_EXCLAMATIONS)
        for (const signoff of VOICE_SIGNOFFS)
          for (const phrases of [[], ["No rush at all"], ["Hope the week is kind to you", "Talk soon"]])
            for (const contractions of [true, false]) voices.push({ ...NEUTRAL_VOICE, length, formality, opener, exclamations, signoff, phrases, contractions, greeting: "Hi {first},", emoji: phrases.length === 1 });

const me = { first: "Vera", name: "Vera Tran", as: "a fractional CRO", fn: "Sales", clients: "SaaS companies" };
const to = { name: "Marcus Bell", email: null, from: null };
const base = { company: "Alderbrook Labs", to, since: "March", saw: null, me, seat: null, role: null, link: null };
const story = (o: object) => ({ company: { name: "Alderbrook Labs", locked: false, industry: "SaaS", size: "51-200", revenue: null, region: null, shape: null, triggers: [{ id: "t:role:1", kind: "role" as const, fn: "Sales", title: "VP Sales", day: "2026-11-20", from_label: "An open role", field: "seat:1" }] }, proof: null, tie: null, ...o });
const proof = { cases: [], seats: [{ fn: "Sales", industry: "SaaS", size: "51-200" }, { fn: "Sales", industry: "SaaS", size: "51-200" }] };
const known = { kind: "known" as const, lines: ["It's been a while since we last spoke, back in May.", "I think you were at Birchwell Software then."], via: "Marcus is someone you know" };
const F = (x: object) => ({ ...base, ...x }) as unknown as NoteFacts;
const peer = (now: boolean, tie: string, undated = false) => ({ now, undated, fn: "Marketing", tie, onMerlin: false });
const notes: Record<string, NoteFacts> = {
  "a buyer": F({ kind: "buyer", story: story({}) }),
  "someone they know": F({ kind: "know", story: story({ tie: known }) }),
  "someone they know, with their seats": F({ kind: "know", story: story({ tie: known, proof }) }),
  "an introduction made": F({ kind: "know", story: story({ tie: { kind: "introMade", name: "Renee Oduya", via: "Renee introduced you" }, proof }) }),
  "asking for an introduction": F({ kind: "intro", story: story({ tie: known, proof }) }),
  "an open role": F({ kind: "roleCold", role: "VP Sales", story: story({ proof }) }),
  "a posted fractional role": F({ kind: "roleCold", role: "Fractional CRO", story: story({ proof, company: { ...story({}).company, triggers: [{ ...story({}).company.triggers[0], title: "Fractional CRO", whom: "Coppervale Health" }] } }) }),
  "general ask": F({ kind: "ask", via: "investor" }),
  "general ask, a fractional": F({ kind: "ask", via: "fractional" }),
  "an ask with names": F({ kind: "introAsk", intro: { lines: [{ company: "Alderbrook Labs", you: "You worked with Renee Oduya at Birchwell Software. Renee is now at Alderbrook Labs as their COO.", now: "just raised a round", to: "Renee Oduya" }, { company: "Dunmere Freight", you: "You know Dana Whitfield there.", now: null, to: "Dana Whitfield" }], locked: 0 } }),
  "Invite to connect": F({ kind: "peerInvite", link: "https://merlin.example/i/abc" }),
};
for (const [now, undated, when] of [[true, false, "in the seat"], [false, false, "a past seat"], [false, true, "a seat with no dates"]] as const) for (const tie of ["well", "quiet", "never"]) for (const kind of ["knowHolder", "holderInvite"]) notes[`${kind}, ${when}, ${tie}`] = F({ kind, peer: peer(now, tie, undated), link: kind === "holderInvite" ? "https://merlin.example/s/abc" : null });

const run = (name: string, draft: (v: VoiceStyle) => string, asks: RegExp) => {
  const over: { most: number; n: string[]; v: object }[] = [];
  const lost: string[] = [];
  for (const v of voices) {
    const body = draft(v);
    const n = count(body, v);
    if (!body || n.length > MOST[v.length]) over.push({ most: MOST[v.length], n, v: { l: v.length, t: v.formality, o: v.opener, e: v.exclamations, p: v.phrases } });
    if (!asks.test(body)) lost.push(body);
  }
  check(`${name}: never over the length they chose (${voices.length} voices)`, !over.length, { over: over.length, first: over[0] });
  check(`${name}: the ask stays`, !lost.length, lost[0]);
};
for (const [name, f] of Object.entries(notes)) run(name, (v) => draftNote(f, v).body, /\?|set up a call|introduction\.|love an intro\./);
for (const [name, f] of Object.entries(notes)) for (const x of draftNote(f, voices[0]).variants?.slice(1) ?? []) check(`${name}: the other angle holds it too`, count(x.body, voices[0]).length <= 3, x.body);
for (const ask of ["same", "raise", "hours", "retainer"] as const) {
  const n = planNote({ ask, from: "2027-02-01", ends: "2027-01-31", months: 6, pays: "$9,000 a month", now: "$8,000 a month", moreHours: 10, today: "2026-12-30" } as never);
  run(`a renewal (${ask})`, (v) => plainNote({ to, me, ...n }, v).body, /I suggest/);
}
const follow = { to: "Marcus Bell", company: "Alderbrook Labs", channel: "email" as const, days: 8, follow: 0, me: { first: "Vera", name: "Vera Tran", fn: "Sales" } };
for (const stage of ["replied", "meeting", "proposal"] as const) run(`a follow-up (${stage})`, (v) => draftFollowUp({ ...follow, stage }, v).body, /\?/);
run("a follow-up (a yes to sign)", (v) => draftFollowUp({ ...follow, stage: "proposal", step: "signed" as never }, v).body, /signed/);
run("a follow-up (nothing new)", (v) => draftFollowUp({ ...follow, stage: "sent", nudge: true }, v).body, /Either answer/);
for (const reason of ["intro", "q", "lead", "peer"] as const) run(`a message (${reason})`, (v) => draftMessage({ reason, to: "Marcus", me: { first: "Vera", name: "Vera Tran", title: "Fractional CRO", clients: "SaaS companies" }, seat: "the fractional CMO seat", company: "Alderbrook Labs" } as never, v), /\?/);
run("an agreement to sign", (v) => contractMessage(v, "Marcus Bell", "agreement", "Vera Tran"), /agreement/);
run("the sample in Settings", (v) => sampleNote(v, { name: "Vera Tran", fn: "Sales" }), /call next week\?/);

// A name or a title with a stop in it is never cut there, however short the note.
const put = <T,>(x: T, swap: [string, string][]): T => JSON.parse(swap.reduce((t, [a, b]) => t.split(a).join(b), JSON.stringify(x))) as T;
const NAMED: Record<string, { swap: [string, string][]; whole: string[] }> = {
  "Alder Bros. Holdings": { swap: [["Alderbrook Labs", "Alder Bros. Holdings"]], whole: ["Alder Bros. Holdings"] },
  "Pinecrest Bros.": { swap: [["Alderbrook Labs", "Pinecrest Bros."]], whole: ["Pinecrest Bros."] },
  "Yes! Millbrook": { swap: [["Alderbrook Labs", "Yes! Millbrook"]], whole: ["Yes! Millbrook"] },
  "Mt. Alder": { swap: [["Alderbrook Labs", "Mt. Alder"], ["Birchwell Software", "St. Birch Co. Partners"]], whole: ["Mt. Alder", "St. Birch Co. Partners"] },
  "Why? Millbrook AI": { swap: [["Alderbrook Labs", "Why? Millbrook AI"]], whole: ["Why? Millbrook AI"] },
  "a Sr. Director": { swap: [["a fractional CRO", "a Sr. Director of Sales"], ["Fractional CRO", "Sr. Director of Sales"], ["VP Sales", "Sr. VP Sales"], ["SaaS companies", "U.S. Health companies"]], whole: ["Sr. Director of Sales", "Sr. VP Sales", "U.S. Health companies"] },
};
for (const [label, { swap, whole }] of Object.entries(NAMED)) {
  const cut: string[] = [];
  const long: object[] = [];
  const say = (body: string, v: VoiceStyle, what: string) => {
    // With every whole name taken out, no first half of one is left.
    const rest = whole.reduce((t, w) => t.split(w).join(""), body);
    if (whole.some((w) => /[.!?] /.test(w) && rest.includes(w.split(" ").find((x) => /[.!?]$/.test(x))!))) cut.push(`${what}: ${body}`);
    const n = count(whole.reduce((t, w) => t.split(w).join(/[.!?]$/.test(w) ? "Plainname." : "Plainname"), body).replace(/Plainname\.(?= [a-z])/g, "Plainname"), v);
    if (n.length > MOST[v.length]) long.push({ what, n });
  };
  for (const v of voices) {
    for (const [what, f] of Object.entries(notes)) say(draftNote(put(f, swap), v).body, v, what);
    for (const stage of ["replied", "meeting", "proposal"] as const) say(draftFollowUp(put({ to: "Marcus Bell", company: "Alderbrook Labs", channel: "email" as const, days: 8, follow: 0, me: { first: "Vera", name: "Vera Tran", fn: "Sales" }, stage }, swap), v).body, v, `a follow-up (${stage})`);
    for (const reason of ["intro", "q", "lead", "peer"] as const) say(draftMessage(put({ reason, to: "Marcus", me: { first: "Vera", name: "Vera Tran", title: "Fractional CRO", clients: "SaaS companies" }, seat: "the fractional CMO seat", company: "Alderbrook Labs" }, swap), v), v, `a message (${reason})`);
  }
  check(`${label}: said whole in every note`, !cut.length, { cut: cut.length, first: cut[0] });
  check(`${label}: and still never over the length they chose`, !long.length, { long: long.length, first: long[0] });
}
check("a sentence that ends in such a name ends there", JSON.stringify(sentencesOf("I saw Pinecrest Bros. I'd love to help. Open to a call?", ["Pinecrest Bros."])) === JSON.stringify(["I saw Pinecrest Bros.", "I'd love to help.", "Open to a call?"]), sentencesOf("I saw Pinecrest Bros. I'd love to help. Open to a call?", ["Pinecrest Bros."]));

// What they chose is kept where it fits, and with no voice saved nothing is cut.
const s = { ...NEUTRAL_VOICE, length: "short" as const, opener: "smalltalk" as const };
check("small talk they asked for stays in a short note, and the reason with it", /^Hi Marcus,\n\nHope you're well\. .*VP Sales/.test(draftNote(notes["an open role"], s).body), draftNote(notes["an open role"], s).body);
check("a short note to someone they know keeps how they know each other, the reason and the ask", /It's been a while since we last spoke/.test(draftNote(notes["someone they know, with their seats"], { ...s, opener: "direct" }).body) && /VP Sales/.test(draftNote(notes["someone they know, with their seats"], { ...s, opener: "direct" }).body));
check("a phrase of theirs stays in a five-sentence note, before a line of Merlin's", /No rush at all\./.test(draftNote(notes["an open role"], { ...NEUTRAL_VOICE, phrases: ["No rush at all"], opener: "smalltalk" }).body));
check("no voice saved: the whole note, as before", count(draftNote(notes["knowHolder, in the seat, never"], null).body, NEUTRAL_VOICE).length === 6);

console.log(`\n${bad ? "FAILED" : "ok"}: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
