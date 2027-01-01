/**
 * One SOW, from the file a member picked to a draft on their own Money (POST /api/money/sow):
 *
 *   1. Its words come out on Merlin's own server (open.ts), in a process of their own that is stopped after 10 seconds. A picture, a password, an old Word file: said so.
 *   2. Merlin's rules read them. An invoice, or a file with no client and no pay, stops here: nothing is sent anywhere.
 *   3. Once the member said yes, and while readings are left, Anthropic reads the words too (reading.ts), and every value it
 *      gives has to stand in the file (check.ts). No yes, none left, no answer: the rules alone, and more of it is a question.
 *   4. The terms, their page and the few words they stand in are saved as a draft. The file and its text are let go: they are
 *      never in the state, on the disk or in a log.
 */
import { randomBytes } from "crypto";
import { NEW_CHAT } from "@/app/onboard/connectApps";
import { aside } from "../apart/files";
import { localDay } from "../localDay";
import { appsConnected } from "../mcp/oauth";
import type { SowDraft, SowState } from "../moneyTypes";
import { DRAFT } from "../moneyWords";
import { aiConfigured } from "../proposals/aiConfig";
import { chargeIn, type SowRun } from "../proposals/aiUsage";
import { loadSeed, loadState, memberByToken, tableInternals as T, zoneOf } from "../table";
import { asksLeft, freshDrafts, SOW_DRAFTS_MAX } from "./draft";
import { keyOf } from "./key";
import { No, type Ruled, type SowFile } from "./open";
import { ownNames } from "./own";
import { readWithAnthropic, type SowReading } from "./reading";
import { SOW_READS_MAX, sowState } from "./reads";
import { addDraftsIn, agreeIn, giveBackIn, takeRead } from "./store";
import type { FileText } from "./text";
import { AGREE, APP_SAY, notUsed, USED_UP, type NotUsed, type Refusal } from "./words";

export type SowAnswer = { ok: true; id: string; name: string | null; note?: string } | ({ ok: false; agree?: typeof AGREE } & NotUsed);
const refused = (n: No, file?: string): SowAnswer => ({ ok: false, ...notUsed(n.code, file && fileName(file), n.say) });

/* ---------- the whole of it ---------- */

/** The file's own name as the member has it, for the check card. */
const fileName = (raw: string): string => raw.replace(/^.*[\\/]/, "").replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "").trim().slice(0, 160) || "SOW";

/** `agree`: they tapped "Yes, read them". `rules`: they tapped "No, read without it", this time. `opened`: told once the file itself is needed no more. */
export async function readSow(token: string | null, file: SowFile, o: { agree?: boolean; rules?: boolean; opened?: () => void; /** From the member's Google Drive (lib/gdrive). */ drive?: true } = {}, nowMs = Date.now()): Promise<SowAnswer> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return refused(new No("signin"));
  let f: FileText;
  let rules: Ruled;
  const by = { today: localDay(nowMs, zoneOf(s, me.id)), own: ownNames(s, me) };
  // Its words and the rules that read them, in a process of their own (lib/apart): a file made to never end is stopped there.
  const no = { late: () => new No("slow"), full: () => new No("busy"), yours: () => new No("wait"), who: me.id };
  try {
    const got = await aside("firstRead", [file, by], no);
    if (got.no) return refused(new No(got.no.code, got.no.say), file.name);
    ({ f, ...rules } = got);
    file = { name: file.name, buf: Buffer.alloc(0) };
    o.opened?.();
  } catch (e) {
    if (e instanceof No) return refused(e, file.name);
    throw e;
  }
  // Asked once, and only for a file that can be read. Until the yes, nothing has left Merlin.
  const agreed = !!s.money?.[me.id]?.agreedAt;
  if (aiConfigured() && !agreed && !o.rules) {
    if (!o.agree) return { ...refused(new No("agree")), agree: AGREE } as SowAnswer;
    await T.mutate((d) => agreeIn(d, me.id, nowMs));
  }
  const may = aiConfigured() && !o.rules;
  const had = freshDrafts({ drafts: s.money?.[me.id]?.drafts }, nowMs);
  // The very same file is waiting to be checked already, read at least as well as it would be now.
  const same = had.find((d) => d.key?.slice(1) === keyOf("a", f.text).slice(1));
  if (same && (!may || same.key?.[0] === "a")) return { ok: true, id: same.id, name: same.name };
  if (!same && had.length >= SOW_DRAFTS_MAX) return refused(new No("full"));

  let built = rules;
  let got: SowReading | null = null;
  let back = false;
  let run: SowRun | undefined;
  let note: string | undefined;
  if (may) {
    if (await takeRead(me.id, nowMs)) {
      got = await readWithAnthropic(f.text);
      back = !got;
      // Stopped there: the rules' own answer stands, and more of it is a question.
      const two = got && (await aside("secondRead", [f, file.name, by, got.reading], no).catch(() => null));
      if (two?.draft) built = { draft: two.draft, site: two.site };
      // What this reading took, in numbers, for Health's cost line (admin): nothing of the file, the client or the member.
      if (got && two) run = { letters: f.text.length, secs: got.secs, stated: built.draft.rows.length, asked: asksLeft({ ...built.draft, at: new Date(nowMs).toISOString() }), refused: two.refused };
    } else if (sowState(await loadState(), me.id, nowMs).left === 0) note = USED_UP(SOW_READS_MAX, sowState(s, me.id, nowMs).resets);
  }
  const { draft: d, site } = built;
  const draft: SowDraft = { id: `sd_${randomBytes(6).toString("hex")}`, at: new Date(nowMs).toISOString(), from: "sow", file: fileName(file.name), key: keyOf(got ? "a" : "r", f.text), ...(site ? { site } : {}), ...(o.drive ? { drive: true as const } : {}), ...d };
  const kept = await T.mutate((x, sd) => {
    if (got) chargeIn(x, me.id, nowMs, { inTok: got.inTok, outTok: got.outTok, sow: run });
    if (back) giveBackIn(x, me.id, nowMs);
    // Signed out or closed while it was read: nothing is kept.
    if (memberByToken(sd, token, x)?.id !== me.id) return "signin" as const;
    return addDraftsIn(x, me.id, [draft], nowMs).length ? ("full" as const) : null;
  });
  if (kept) return refused(new No(kept));
  return { ok: true, id: draft.id, name: draft.name, ...(note ? { note } : {}) };
}

/* ---------- the upload screen ---------- */

export interface SowPage extends SowState {
  on: true;
  /** The one question before the first file, while it is still to be asked. */
  agree: typeof AGREE | null;
  /** Clients waiting to be checked, and the line that says so. */
  drafts: number;
  found: string | null;
  /** What to say to Claude or ChatGPT, where, and whether Merlin is connected there. */
  say: Record<"claude" | "chatgpt", { words: string; open: string; connected: boolean }>;
}
/** Asked every few seconds while the member is in Claude or ChatGPT, so it reads only what is in memory. Null: signed out. */
export async function sowPage(token: string | null, nowMs = Date.now()): Promise<SowPage | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const me = memberByToken(seed, token, s);
  if (!me) return null;
  const n = freshDrafts({ drafts: s.money?.[me.id]?.drafts }, nowMs).length;
  const on = await appsConnected(me.id);
  const state = sowState(s, me.id, nowMs);
  return {
    on: true,
    ...state,
    agree: aiConfigured() && !state.agreed ? AGREE : null,
    drafts: n,
    found: n ? DRAFT.found(n) : null,
    say: { claude: { words: APP_SAY, open: NEW_CHAT.claude, connected: on.claude }, chatgpt: { words: APP_SAY, open: NEW_CHAT.chatgpt, connected: on.chatgpt } },
  };
}
