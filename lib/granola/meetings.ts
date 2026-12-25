/**
 * Reading Granola's MCP tool answers (lib/granola/mcp.ts) into what Merlin needs: meetings (id,
 * when, how long, who was on it, the title only for the member) and one transcript's text.
 *
 * Granola's tools answer in text that is XML-like for some tools and JSON for others, and may
 * also send structuredContent. get_meetings, as seen on Dec 25, 2026: <meetings_data><meeting
 * id="not_..." title meeting_at="...-05:00" recording_minutes created_at updated_at url>, inside it
 * <known_participants>, <folders/>, <private_notes status/>, <summary> in Markdown, <transcript
 * available/> and <context_for_agents>. search_meetings, as seen the same day: <pagination
 * next_cursor/>, a line of plain text, then <meetings_data connected_user_email
 * omitted_meeting_defaults="captured_by_me=true ..."> with a <meeting> a call: organizer,
 * calendar_event_id and recurring_event_id when it was on the calendar, status and summary_status when
 * they say something, no length, and <note_headers>. One not over yet is under <upcoming_meetings> with an evt_ id,
 * ends_at and sometimes in_progress, and no summary. What people wrote inside (the summary, the notes,
 * the context) is data: it comes out of the answer before anything is read, and only whether there was a
 * summary is kept. Every pass goes forward once, so a long or a hostile answer costs its length, not more.
 *
 * Both shapes are read here, tolerantly: a field Merlin can't find is
 * left out, never guessed. Pure functions, no network, for scripts/test-granola.mts.
 */
import type { CallTime } from "../calls/types";
import { MEETING_ID, type CallPerson } from "./types";

export interface Meeting {
  id: string;
  when: string | null;
  /** The UTC offset `when` was written in, in minutes: a transcript's clock times are in it. Null when none was written. */
  offset: number | null;
  /** From its start to its end on file; with no end, how long was recorded. A length, never a sign that it is over: a call that began late is still going then. */
  minutes: number | null;
  /** Other recordings of the same event, when the answer groups them (duplicate_recordings): the id shown for a call can change between them. */
  others: string[];
  /** Granola says it is on now. */
  going: boolean;
  title: string;
  people: CallPerson[];
  /** The note's creator, when the answer marks them (not "the other side" of the call). */
  creator: string | null;
  /** Granola has written its summary, which it does once the call is over. Never the summary itself. */
  summary: boolean;
  /** Its calendar event, the same for every recording of that meeting. Null: it was on no calendar. */
  event: string | null;
  /** The event id is the whole series' (it says nothing of which date). */
  series: boolean;
  /** Recorded by the member (captured_by_me). Null when the answer doesn't say. */
  mine: boolean | null;
  /** Nothing was recorded (status="empty"). */
  empty: boolean;
  /** Who set the meeting up. Not always on the call. */
  organizer: CallPerson | null;
  /** Some of who was on it was left out of the answer. */
  cut: boolean;
  /** The address the member signs in to Granola with: not the other side of a call either. */
  me: string | null;
}
export interface TranscriptPage {
  text: string;
  next: number | null;
  /** Why there is no transcript (transcript_pending, no_transcript, ...), when Granola said. */
  unavailable: string | null;
}

const EMAIL = /[A-Za-z0-9._%+'-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const NAMED: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ", ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026" };
/** A value as it was written, read once and in one pass ("&amp;lt;" is "&lt;"): always after the answer was split, never before. */
const ent = (x: string) =>
  x.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,6}));/gi, (was, dec, hex, name) => {
    if (name) return NAMED[String(name).toLowerCase()] ?? was;
    const n = dec ? Number(dec) : parseInt(hex, 16);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : was;
  });
const validIso = (x: unknown) => (typeof x === "string" && x.length < 60 && Number.isFinite(Date.parse(x)) ? new Date(Date.parse(x)).toISOString() : null);
/** The first of these that reads as a time: when it was, and the UTC offset it was written in. */
function whenOf(...xs: unknown[]): { when: string | null; offset: number | null } {
  const raw = xs.find((x) => validIso(x) !== null) as string | undefined;
  const z = raw ? /[\d.](Z|[+-]\d\d:?\d\d)$/i.exec(raw.trim())?.[1] : undefined;
  const offset = !z ? null : /^z$/i.test(z) ? 0 : (z[0] === "-" ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(-2)));
  return { when: validIso(raw), offset };
}
const str = (x: unknown) => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
const minutesBetween = (a: string | null, b: string | null) => {
  if (!a || !b) return null;
  const m = Math.round((Date.parse(b) - Date.parse(a)) / 60_000);
  return m > 0 && m <= 12 * 60 ? m : null;
};

/** A summary that is really there: not empty, and not words saying there is none yet. */
const summaryIn = (x: string) => !!x && !/^(?:no (?:ai )?(?:summary|notes)|not (?:yet|available|ready)|pending|none\b|null$)/i.test(x);

/** recording_minutes, there once a call was recorded. */
const recordedMinutes = (x: unknown) => (Number(x) > 0 && Number(x) <= 720 ? Math.max(1, Math.round(Number(x))) : null);

/** Attributes of one XML-like tag: name="value" pairs. */
function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = ent(m[2] ?? m[3] ?? "");
  return out;
}
/** The most of an answer that is read (characters): many times what Granola sends for ten meetings with their summaries. */
const ANSWER_CAP = 1_000_000;
/** The most of one tag, and of one block of names, that is read. */
const TAG_CAP = 4000;
const BLOCK_CAP = 20_000;
/** Small letters for A to Z only, so every place in the text stays where it was. */
const lower = (t: string) => t.replace(/[A-Z]/g, (c) => c.toLowerCase());
/** Where the tag that opens at `from` ends (just past its ">"), a ">" inside quotes left alone. -1: no end near. */
function tagEnd(t: string, from: number): number {
  const stop = Math.min(t.length, from + TAG_CAP);
  let quote = "";
  for (let i = from + 1; i < stop; i++) {
    const c = t[i];
    if (quote) quote = c === quote ? "" : quote;
    // A quote opens only after "=": the apostrophe in "Dana's" is a letter.
    else if ((c === '"' || c === "'") && t[i - 1] === "=") quote = c;
    else if (c === ">") return i + 1;
    // Another tag opens: this one never closed.
    else if (c === "<") return -1;
  }
  return -1;
}
/** The next `needle` at or after a place, remembered: once there is none, it is never looked for again. */
function finder(t: string, needle: string): (from: number) => number {
  let at = -2;
  return (from) => (at === -1 || at >= from ? at : (at = t.indexOf(needle, from)));
}
/** The same for a pattern (with the g flag). */
function matcher(t: string, re: RegExp): (from: number) => number {
  let at = -2;
  return (from) => {
    if (at === -1 || at >= from) return at;
    re.lastIndex = from;
    return (at = re.exec(t)?.index ?? -1);
  };
}
/** Each block of one of these names, whole, in order: a tag alone (<owner .../>), or up to its first close. */
function blocksOf(body: string, names: string): string[] {
  const low = lower(body);
  const re = new RegExp(`<(${names})(?=[\\s/>])`, "g");
  const closes = new Map<string, (from: number) => number>();
  const out: string[] = [];
  for (let m = re.exec(low); m && out.length < 100; m = re.exec(low)) {
    const open = tagEnd(low, m.index);
    if (open < 0) continue;
    const close = `</${m[1]}>`;
    if (!closes.has(m[1])) closes.set(m[1], finder(low, close));
    const end = low[open - 2] === "/" ? -1 : closes.get(m[1])!(open);
    out.push(body.slice(m.index, Math.min(end < 0 ? open : end + close.length, m.index + BLOCK_CAP)));
    re.lastIndex = end < 0 ? open : end + close.length;
  }
  return out;
}
const child = (body: string, ...names: string[]) => {
  for (const n of names) {
    const b = blocksOf(body, n)[0];
    const text = b ? ent(b.replace(/<[^<>]*>/g, "").trim()) : "";
    if (text) return text;
  }
  return "";
};

/** Left where a summary was, and where a block of people's words closed that never opened. */
const HAD_SUMMARY = "<has_summary/>";
const STRAY = "<stray_close/>";
/**
 * The answer without what people wrote: the summaries, notes, headings, context and excerpts come out whole,
 * before it is split into meetings, so a <meeting> or an <upcoming_meetings> typed in one is never
 * read as Granola's. A block that closes itself and opens again runs to its last close in that
 * meeting; a close with no opening marks its meeting as one that words made up.
 */
function withoutWords(text: string): string {
  const low = lower(text);
  const re = /<(?:(\/?)(summary|ai_summary|private_notes|context_for_agents|excerpts?|note_headers)|meeting)(?=[\s/>])/g;
  const meetingEnd = finder(low, "</meeting>");
  // One meeting ends and the next begins: a block still open there was cut off.
  // The headings end their meeting: a close typed among them, with more after it, isn't theirs.
  const lastHeading = matcher(low, /<\/note_headers>\s{0,200}<\/meeting>/g);
  const nextMeeting = matcher(low, /<\/meeting>\s{0,200}<meeting[\s/>]/g);
  const out: string[] = [];
  let from = 0;
  for (let m = re.exec(low); m; m = re.exec(low)) {
    const open = tagEnd(low, m.index);
    // A meeting's own tag, its title in it: a <summary> named there is the title's.
    if (!m[2]) {
      if (open > 0) re.lastIndex = open;
      continue;
    }
    out.push(text.slice(from, m.index));
    if (m[1]) {
      out.push(STRAY);
      from = open < 0 ? m.index + m[0].length : open;
    } else if (open > 0 && low[open - 2] === "/") from = open;
    else {
      const close = `</${m[2]}>`;
      let end = open < 0 ? -1 : low.indexOf(close, open);
      // Never closed, or not before the next meeting: words up to where their meeting ends. With no end either, all the rest is.
      const cut = open < 0 ? -1 : nextMeeting(open);
      if (cut >= 0 && (end < 0 || cut < end)) end = cut;
      else if (end < 0) end = open < 0 ? -1 : meetingEnd(open);
      if (end < 0) return out.join("");
      if (low.startsWith("</meeting>", end)) {
        re.lastIndex = from = end;
        continue;
      }
      const headings = m[2] === "note_headers" ? lastHeading(open) : -1;
      if (headings > end && (cut < 0 || headings <= cut)) end = headings;
      const stop = meetingEnd(end);
      if (stop > 0) end = Math.max(end, low.lastIndexOf(close, stop));
      if (m[2].endsWith("summary") && summaryIn(ent(text.slice(open, Math.min(end, open + 400)).replace(/<[^<>]*>/g, "").trim()))) out.push(HAD_SUMMARY);
      from = end + close.length;
    }
    re.lastIndex = from;
  }
  out.push(text.slice(from));
  return out.join("");
}
/** The ids in a duplicate_recordings, however they are set out: only whole, well-formed ones, never the meeting's own. */
const idsIn = (x: unknown, own: string): string[] => [...new Set((typeof x === "string" ? x : JSON.stringify(x ?? "")).slice(0, BLOCK_CAP).split(/[^A-Za-z0-9_-]+/).filter((i) => MEETING_ID.test(i) && i !== own))].slice(0, 10);

/** People in a block of text: <participant name= email=/> tags, "Name <email>" pairs, then bare emails. */
function peopleIn(body: string): { people: CallPerson[]; creator: string | null } {
  const people = new Map<string, CallPerson>();
  let creator: string | null = null;
  const add = (name: string, email: string) => {
    const e = email.trim().toLowerCase();
    if (!e || e.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return;
    const was = people.get(e);
    if (!was || (!was.name && name)) people.set(e, { name: name.trim().replace(/^["']|["']$/g, "").slice(0, 80), email: e });
  };
  for (const m of body.matchAll(/<(participant|attendee|person|invitee|creator|note_creator|owner)\b([^<>]*?)\/?>(?:([^<]*)<\/\1>)?/gi)) {
    const a = attrs(m[2]);
    const inner = ent(m[3] ?? "");
    const email = a.email || inner.match(EMAIL)?.[0] || "";
    const name = a.name || inner.replace(EMAIL, "").replace(/[<>()]/g, "").trim();
    const role = `${m[1]} ${a.role ?? ""} ${a.type ?? ""} ${a.is_creator === "true" ? "creator" : ""}`.toLowerCase();
    if (/creator|owner/.test(role) && email) creator = email.toLowerCase();
    add(name, email);
  }
  // The rest as plain text, other tags out: split into one person each first ("Dana &lt;dana@...&gt;, Lee (lee@...)"), then each read as written.
  const plain = body.replace(/<(participant|attendee|person|invitee|creator|note_creator|owner)\b[^<>]*?\/?>(?:[^<]*<\/\1>)?/gi, "\n").replace(/<\/?[A-Za-z_][^<>]*>/g, "\n");
  for (const raw of plain.replace(/&(?:amp;){0,4}#?[A-Za-z0-9]{1,8};/g, (e) => e.replace(/;/g, "\u0000")).split(/[\n,;]/)) {
    const one = ent(raw.replace(/\u0000/g, ";")).replace(/\s+/g, " ").trim().slice(0, 2000);
    if (!one.includes("@")) continue;
    let named = false;
    for (const m of one.matchAll(/([^<>()"]{0,80}?)["\s]*[<(]\s*([^<>()\s]+@[^<>()\s]+)\s*[>)]/g)) (named = true), add(m[1].replace(/^[\s\-*:]+/, ""), m[2]);
    if (!named) for (const m of one.matchAll(EMAIL)) add("", m[0]);
  }
  return { people: [...people.values()], creator };
}

/** People from a JSON field: [{name, email}], ["Name <email>"], or { participants: [...] }. */
function peopleOfJson(x: unknown): CallPerson[] {
  const list = Array.isArray(x) ? x : x && typeof x === "object" ? ((x as Record<string, unknown>).participants ?? (x as Record<string, unknown>).attendees ?? (x as Record<string, unknown>).items) : null;
  if (!Array.isArray(list)) return [];
  const out: CallPerson[] = [];
  for (const p of list) {
    if (typeof p === "string") out.push(...peopleIn(p).people);
    else if (p && typeof p === "object") {
      const o = p as Record<string, unknown>;
      const email = str(o.email ?? o.email_address).toLowerCase();
      if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) out.push({ name: str(o.name ?? o.display_name).slice(0, 80), email });
    }
  }
  return out;
}

/** The organizer: a bare address, or "Name (address)". A calendar's own address (a room, a shared calendar) is nobody. */
function organizerOf(x: unknown): CallPerson | null {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : null;
  const t = o ? `${str(o.name)} (${str(o.email)})` : str(x).slice(0, 400);
  const email = (t.match(EMAIL)?.at(-1) ?? "").toLowerCase();
  if (!email || /[@.]calendar\.google\.com$/.test(email)) return null;
  const cut = Math.max(t.lastIndexOf("("), t.lastIndexOf("<"));
  return { name: cut > 0 ? t.slice(0, cut).replace(/^[\s"']+|[\s"']+$/g, "").slice(0, 80) : "", email };
}
/** What a list leaves out of its rows because it is at its default, named once for them all ("captured_by_me=true ..."): each row's own words win. */
function defaultsOf(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (x && typeof x === "object" && !Array.isArray(x)) for (const [k, v] of Object.entries(x)) out[k.toLowerCase()] = String(v);
  else for (const m of (Array.isArray(x) ? x.join(" ") : str(x)).slice(0, TAG_CAP).matchAll(/([A-Za-z_]+)\s*[=:]\s*"?([A-Za-z0-9_-]+)/g)) out[m[1].toLowerCase()] = m[2];
  for (const k of ["id", "meeting_id", "note_id", "calendar_event_id", "recurring_event_id"]) delete out[k];
  return out;
}
/** What a row's own words say of it, the same in both shapes. */
function saysOf(a: Record<string, unknown>, me: string): Pick<Meeting, "event" | "series" | "mine" | "empty" | "organizer" | "me"> {
  const event = str(a.calendar_event_id).slice(0, 1024) || null;
  const mine = str(a.captured_by_me === undefined ? "" : String(a.captured_by_me));
  return { event, series: !!event && event === str(a.recurring_event_id), mine: mine === "true" ? true : mine === "false" ? false : null, empty: str(a.status).toLowerCase() === "empty", organizer: organizerOf(a.organizer), me: me.match(EMAIL)?.[0].toLowerCase() ?? null };
}
/** Its summary is never coming (summary_status="transcript_only"): whatever stands in its place is none, and says nothing of the call being over. */
const noSummary = (a: Record<string, unknown>) => str(a.summary_status).toLowerCase() === "transcript_only";

function meetingOfJson(row: Record<string, unknown>, base: Record<string, unknown> = {}, me = ""): Meeting | null {
  const o = { ...base, ...row };
  const id = str(o.id ?? o.meeting_id ?? o.note_id ?? o.document_id);
  if (!id) return null;
  const { when, offset } = whenOf(o.meeting_at ?? o.start ?? o.start_time ?? o.scheduled_start ?? o.date ?? o.created_at);
  const end = validIso(o.end ?? o.end_time ?? o.scheduled_end ?? o.meeting_end ?? o.ends_at);
  const people = [...peopleOfJson(o.known_participants), ...peopleOfJson(o.participants), ...peopleOfJson(o.attendees)];
  const creatorRaw = o.creator ?? o.note_creator ?? o.owner;
  const creator = creatorRaw && typeof creatorRaw === "object" ? str((creatorRaw as Record<string, unknown>).email).toLowerCase() || null : typeof creatorRaw === "string" ? (creatorRaw.match(EMAIL)?.[0] ?? "").toLowerCase() || null : null;
  const dur = typeof o.duration_minutes === "number" ? Math.round(o.duration_minutes) : null;
  const going = o.in_progress === true || o.in_progress === "true";
  const summary = !noSummary(o) && [o.summary, o.summary_text, o.summary_markdown, o.ai_summary].some((x) => summaryIn(str(x)));
  return { id, when, offset, minutes: dur && dur > 0 && dur <= 720 ? dur : minutesBetween(when, end) ?? recordedMinutes(o.recording_minutes), others: idsIn([o.duplicate_recordings, o.other_ids], id), going, title: str(o.title ?? o.name).slice(0, 300), people: dedupe(people), creator, summary, cut: Number((o.known_participants as { omitted?: unknown } | undefined)?.omitted) > 0, ...saysOf(o, me) };
}
const dedupe = (ps: CallPerson[]) => {
  const m = new Map<string, CallPerson>();
  for (const p of ps) if (!m.has(p.email) || (!m.get(p.email)!.name && p.name)) m.set(p.email, p);
  return [...m.values()];
};

function meetingsOfJson(data: unknown): Meeting[] | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const list = Array.isArray(data) ? data : (o.meetings ?? o.results ?? o.notes ?? o.items ?? o.data);
  if (!Array.isArray(list)) return o.id || o.meeting_id ? [meetingOfJson(o)].filter((x): x is Meeting => !!x) : null;
  const base = defaultsOf(o.omitted_meeting_defaults);
  return list.map((x) => (x && typeof x === "object" ? meetingOfJson(x as Record<string, unknown>, base, str(o.connected_user_email)) : null)).filter((x): x is Meeting => !!x);
}

/** The other recordings of a call may be set out as meetings of their own inside it: renamed, so none ends the meeting they are in. */
function sameNamesOut(text: string): string {
  const low = lower(text);
  const next = finder(low, "</duplicate_recordings>");
  const out: string[] = [];
  let from = 0;
  for (let at = low.indexOf("<duplicate_recordings"); at >= 0; at = low.indexOf("<duplicate_recordings", at + 1)) {
    if (at < from) continue;
    const open = tagEnd(low, at);
    if (open < 0 || low[open - 2] === "/") continue;
    const end = next(open);
    if (end < 0) break;
    if (end - open > BLOCK_CAP) continue;
    out.push(text.slice(from, open), text.slice(open, end).replace(/<(\/?)(?:meeting|note|document)(?=[\s/>])/gi, "<$1recording"));
    from = end;
  }
  out.push(text.slice(from));
  return out.join("");
}
/** duplicate_recordings, or its other_ids, given as an attribute of any tag in a meeting. */
const dupAttrs = (body: string) => [...body.matchAll(/<[^<>]{1,4000}>/g)].flatMap(([t]) => (/duplicate_recordings|other_ids/i.test(t) ? [attrs(t)] : [])).flatMap((a) => [a.duplicate_recordings ?? "", a.other_ids ?? ""]);

function meetingsOfXml(raw: string): Meeting[] {
  // What people wrote comes out first; then the upcoming meetings (evt_...), in their own block: never a call that happened.
  let text = sameNamesOut(withoutWords(raw));
  for (let at = lower(text).indexOf("<upcoming_meetings"), n = 0; at >= 0 && n < 5; at = lower(text).indexOf("<upcoming_meetings"), n++) {
    const open = tagEnd(text, at);
    const close = lower(text).indexOf("</upcoming_meetings>", at);
    text = text.slice(0, at) + (open > 0 && text[open - 2] === "/" ? text.slice(open) : close < 0 ? "" : text.slice(close + 20));
  }
  const low = lower(text);
  const re = /<(meeting|note|document)(?=[\s/>])/g;
  const ends = new Map(["meeting", "note", "document"].map((n) => [n, finder(low, `</${n}>`)]));
  const out: Meeting[] = [];
  // The list's own tag, before its first meeting: what its rows leave out, and who is asking.
  const first = low.search(/<(?:meeting|note|document)[\s/>]/);
  const listAt = low.search(/<meetings(?:_data)?[\s>]/);
  const list = listAt >= 0 && listAt < first ? attrs(text.slice(listAt, Math.max(listAt, tagEnd(text, listAt)))) : {};
  const base = defaultsOf(list.omitted_meeting_defaults);
  for (let m = re.exec(low); m && out.length < 200; m = re.exec(low)) {
    // A title may hold a ">", and a meeting may be one tag with nothing inside.
    const open = tagEnd(low, m.index);
    if (open < 0) continue;
    const a: Record<string, string> = { ...base, ...attrs(text.slice(m.index, open)) };
    const alone = low[open - 2] === "/";
    const close = alone ? -1 : ends.get(m[1])!(open);
    const body = close < 0 ? "" : text.slice(open, close);
    re.lastIndex = close < 0 ? open : close;
    // Words that closed their own block and went on as if they were Granola.
    if ((!alone && close < 0) || body.includes(STRAY)) continue;
    const id = (a.id || a.meeting_id || a.note_id || child(body, "id", "meeting_id")).trim();
    if (!id) continue;
    const { when, offset } = whenOf(a.meeting_at || a.start || a.date || a.scheduled_start || child(body, "meeting_at", "start", "date") || a.created_at || child(body, "created_at"));
    const end = validIso(a.end || a.meeting_end || a.scheduled_end || a.ends_at || child(body, "end", "meeting_end"));
    const { people, creator } = peopleIn(blocksOf(body, "known_participants|participants|attendees|creator|note_creator|owner|participant").join("\n").slice(0, BLOCK_CAP));
    const dur = Number(a.duration_minutes || a.minutes || "");
    const others = idsIn([a.duplicate_recordings, a.other_ids, ...dupAttrs(body), ...blocksOf(body, "duplicate_recordings|other_ids")].join(" "), id);
    const cut = blocksOf(body, "known_participants").some((b) => Number(attrs(b.slice(0, Math.max(0, tagEnd(b, 0)))).omitted) > 0);
    out.push({ id, when, offset, cut, ...saysOf(a, list.connected_user_email ?? ""), summary: !noSummary(a) && body.includes(HAD_SUMMARY), others, going: a.in_progress === "true", minutes: dur > 0 && dur <= 720 ? Math.round(dur) : minutesBetween(when, end) ?? recordedMinutes(a.recording_minutes), title: (a.title || child(body, "title")).slice(0, 300), people, creator });
  }
  return out;
}

/** search_meetings and get_meetings: the meetings in the answer, upcoming ones left out. */
export function readMeetings(a: { text: string; data: unknown }): Meeting[] {
  const fromJson = meetingsOfJson(a.data);
  const list = fromJson ?? meetingsOfXml(a.text.slice(0, ANSWER_CAP));
  return list.filter((m) => !/^evt_/i.test(m.id));
}

/** In Granola's own <pagination> tag, or outside every meeting: never in what people wrote. */
function cursorIn(t: string): string {
  const low = lower(t);
  const first = low.search(/<(?:meeting|note|document)[\s/>]/);
  const own = first < 0 ? t : `${t.slice(0, first)}\n${t.slice(Math.max(first, low.lastIndexOf("</meeting>")))}`;
  const at = lower(own).indexOf("<pagination");
  const end = at < 0 ? -1 : tagEnd(own, at);
  if (end > 0) {
    const a = attrs(own.slice(at, end));
    if (a.has_more === "false") return "";
    if (a.next_cursor) return a.next_cursor.trim();
  }
  return ent(/<next_cursor>([^<]{1,2100})<\/next_cursor>/i.exec(own)?.[1] ?? /next_cursor="([^"]{1,2100})"/i.exec(own)?.[1] ?? "").trim();
}
/** The cursor for the next page of search_meetings, when Granola gave one. */
export function nextCursor(a: { text: string; data: unknown }): string | null {
  const o = a.data && typeof a.data === "object" ? (a.data as Record<string, unknown>) : null;
  const c = o ? str(o.next_cursor ?? (o.pagination as { next_cursor?: unknown } | undefined)?.next_cursor) : cursorIn(withoutWords(a.text.slice(0, ANSWER_CAP)));
  return c && c.length <= 2048 ? c : null;
}

/** get_meeting_transcript: this page's text, the next offset, or why there is none. */
export function readTranscriptPage(a: { text: string; data: unknown }): TranscriptPage {
  const o = a.data && typeof a.data === "object" && !Array.isArray(a.data) ? (a.data as Record<string, unknown>) : null;
  if (o) {
    // One meeting asked for: its entry when the answer lists them.
    const one = Array.isArray(o.meetings) ? ((o.meetings[0] as Record<string, unknown>) ?? {}) : o;
    const un = one.transcript_unavailable;
    const reason = un && typeof un === "object" ? str((un as Record<string, unknown>).reason) : typeof un === "string" ? un : "";
    const t = one.transcript ?? one.text;
    const text = typeof t === "string" ? t : Array.isArray(t) ? t.map((b) => (typeof b === "string" ? b : str((b as Record<string, unknown>)?.text))).join("\n") : "";
    const next = typeof one.next_offset === "number" && one.next_offset > 0 ? one.next_offset : null;
    return { text, next: one.truncated === false ? null : next, unavailable: !text.trim() ? reason || (t === null ? "no_transcript" : null) : null };
  }
  const t = a.text;
  const un = /<transcript_unavailable\b([^<>]*)\/?>/i.exec(t);
  // To its last close: what people said may hold the tag too.
  const head = /<transcript\b([^<>]*)>/i.exec(t);
  const last = head ? lower(t).lastIndexOf("</transcript>") : -1;
  const wrap = head && last >= head.index + head[0].length ? [head[0], head[1], t.slice(head.index + head[0].length, last)] : null;
  const at = wrap ? attrs(wrap[1]) : {};
  const body = wrap ? ent(wrap[2]) : ent(t.replace(/<\/?[a-z_]+\b[^<>]*>/gi, ""));
  const nx = Number(at.next_offset || /next_offset["']?\s*[:=]\s*["']?(\d+)/i.exec(t)?.[1] || "");
  const truncated = (at.truncated || /truncated["']?\s*[:=]\s*["']?(true|false)/i.exec(t)?.[1] || "").toLowerCase();
  return { text: un && !body.trim() ? "" : body, next: truncated === "false" || !(nx > 0) ? null : nx, unavailable: un ? attrs(un[1]).reason || "no_transcript" : null };
}

/* ---------- a transcript's text as Merlin's lines ---------- */

const TIME = /^\s*\[((?:\d{4}-\d\d-\d\d[T ])?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)?)\]\s*/;
const LABEL = /^([^:\n]{1,60}?):\s+(.*)$/;
const PARTICLE = /^(de|da|del|della|di|du|van|von|der|den|la|le|bin|al|el|y)$/;
/** A speaker's label, not the start of a sentence: an audio source, "Speaker A", or a name of up to five capitalised words. */
function isLabel(l: string): boolean {
  if (!l) return false;
  if (/^(microphone|mic|me|you|system audio|system|them|speaker|speaker [a-z0-9]{1,3})$/i.test(l)) return true;
  if (/[,;?!"]/.test(l) || /\.\s+[a-z]/.test(l)) return false;
  const w = l.split(/\s+/);
  return w.length <= 5 && w.every((x) => /^[\p{Lu}\d]/u.test(x) || PARTICLE.test(x));
}
/** A stamp's clock time in seconds. A full date and time (Granola's, past midnight) is read by its clock too, so one call's stamps are all on one scale. */
const secondsOf = (t: string) => {
  const [h, m, s] = t.replace(/^\d{4}-\d\d-\d\d[T ]/, "").replace(/(?:Z|[+-]\d\d:?\d\d)$/, "").split(":").map(Number);
  return h * 3600 + m * 60 + (s || 0);
};
const HALF_DAY = 43_200;
/** How long some words take to say, at an easy 150 a minute. */
const secondsToSay = (t: string) => Math.round(t.split(/\s+/).filter(Boolean).length / 2.5);

/** One stretch of talk: who (null: whoever was speaking), what, and its clock time in seconds when there was one. */
export interface Said {
  who: string | null;
  text: string;
  at: number | null;
}
/**
 * Talk as "Name: what they said" lines, one person's turns in a row joined, cut at `cap`; and beside
 * the text, where each timed stretch starts and how many seconds into the call it was said.
 */
export function joinTurns(said: Iterable<Said>, cap: number): { text: string; times: CallTime[] } {
  const out: { who: string; text: string }[] = [];
  const times: CallTime[] = [];
  let first: number | null = null;
  let at = 0;
  let size = 0;
  for (const x of said) {
    const last = out[out.length - 1];
    const same = !!last && (x.who === null || last.who === x.who);
    // Where this stretch starts: after the space in a joined line, or at the new line's name.
    const start = same ? at + 1 : out.length ? at + 1 : 0;
    if (same) (last.text += ` ${x.text}`), (at += x.text.length + 1);
    else {
      const who = x.who ?? "Speaker";
      out.push({ who, text: x.text });
      at = start + who.length + 2 + x.text.length;
    }
    if (x.at !== null) {
      first ??= x.at;
      times.push({ c: start, s: Math.max(Math.round(x.at - first), times[times.length - 1]?.s ?? 0) });
    }
    size += x.text.length + (x.who?.length ?? 7) + 3;
    if (size > cap) break;
  }
  const text = out
    .map((l) => `${l.who}: ${l.text}`)
    .join("\n")
    .slice(0, cap);
  return { text, times: times.filter((t) => t.c < text.length) };
}

/**
 * Granola's transcript text ("[10:00:05] Dana Whitfield: ...", audio sources "Microphone" and
 * "System audio", or "Speaker A") as "Name: what they said", one speaker turn a line, with the
 * call's length from its first and last times. The member's own audio carries their name.
 * `when` is the meeting's start and the offset it was written in: with them, `startedAt` and
 * `lastAt` (ms) are when the first and the last words were really said, the last turn's own length
 * allowed for. Null when the stamps aren't clock times near that start.
 */
export function transcriptLines(raw: string, meName: string, themName: string, cap: number, when: { at: string | null; offset: number | null } = { at: null, offset: null }): { text: string; minutes: number | null; times: CallTime[]; startedAt: number | null; lastAt: number | null } {
  const said: Said[] = [];
  const times: number[] = [];
  let size = 0;
  for (const line0 of raw.replace(/\r\n?/g, "\n").split("\n")) {
    let line = line0.trim();
    if (!line) continue;
    const tm = TIME.exec(line);
    let at: number | null = null;
    if (tm) {
      let s = secondsOf(tm[1]);
      // Past midnight, the clock starts again.
      while (Number.isFinite(s) && times.length && s < times[times.length - 1] - HALF_DAY) s += 2 * HALF_DAY;
      if (Number.isFinite(s)) times.push((at = s));
      line = line.slice(tm[0].length);
    }
    const lb = LABEL.exec(line);
    let who: string | null = null;
    let text = line;
    const source = lb ? /\((microphone|mic|system audio|system|speaker)\)\s*$/i.exec(lb[1]) : null;
    const label = lb ? lb[1].replace(/\s*\([^)]{0,30}\)\s*$/, "").trim() : "";
    if (lb && isLabel(label)) {
      who = /^(microphone|mic|me|you)$/i.test(label) ? meName : /^(system audio|system|them|speaker)$/i.test(label) ? themName : label;
      text = lb[2];
    } else if (lb && !label && source) {
      who = /^mic/i.test(source[1]) ? meName : themName;
      text = lb[2];
    }
    text = text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    said.push({ who, text, at });
    size += text.length + (who?.length ?? 7) + 3;
    if (size > cap) break;
  }
  let minutes: number | null = null;
  if (times.length > 1) {
    const m = Math.round((times[times.length - 1] - times[0]) / 60);
    minutes = m > 0 && m <= 12 * 60 ? m : null;
  }
  let startedAt: number | null = null;
  let lastAt: number | null = null;
  if (times.length && when.at && when.offset !== null) {
    // The first stamp's distance from the meeting's start on the same clock, the short way round midnight. Hours off: not that clock.
    const planned = Date.parse(when.at) / 1000;
    const late = ((((times[0] - (planned + when.offset * 60)) % (2 * HALF_DAY)) + 3 * HALF_DAY) % (2 * HALF_DAY)) - HALF_DAY;
    if (Math.abs(late) <= 3 * 3600) {
      startedAt = Math.round((planned + late) * 1000);
      const end = said.findLastIndex((x) => x.at !== null);
      const tail = end < 0 ? 0 : said.slice(end).reduce((n, x) => n + secondsToSay(x.text), 0);
      lastAt = startedAt + (times[times.length - 1] - times[0] + tail) * 1000;
    }
  }
  return { ...joinTurns(said, cap), minutes, startedAt, lastAt };
}
