"use client";

/**
 * The typing box in Messages: one slim row that grows with the words. On a computer Enter sends and Shift and Enter
 * starts a new line; on a phone the return key starts a new line and Send sends. A reply leaves the box the moment it is
 * sent and shows in the conversation (outbox.ts), so nothing ever comes back over what is typed next.
 *
 * What is typed is this box's own: it is kept as a draft a moment later (drafts.ts), so a key press draws the box and
 * nothing else on the page.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ConversationRec } from "@/lib/tableTypes";
import { atWords } from "@/lib/talk2";
import { draftWords } from "@/lib/messagesDraft";
import { Face } from "./m2/parts2";
import { Ic } from "../ui3/icons";
import { useApp } from "../shell/pages";
import { aiPost, type AiView } from "./ai";
import { setDraft, useDraft, type Draft } from "./drafts";
import { ASKED } from "@/lib/policy/yeses";

export const MAX = 2000;
const TALL = 212;
const KEEP_MS = 300;

export type NamedFace = NonNullable<NonNullable<ConversationRec["pod"]>["people"]>[number];
/** Who "@re" can mean: a name, or a part of one, that starts so. */
const namesFor = (all: readonly NamedFace[], q: string): NamedFace[] => {
  const low = q.toLowerCase();
  return all.filter((p) => ` ${p.name}`.toLowerCase().includes(` ${low}`));
};

/** A finger and an on-screen keyboard: its return key makes a new line. */
function useTouch(): boolean {
  const [on, set] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(hover: none) and (pointer: coarse)");
    const f = () => set(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return on;
}

export function Composer({
  k, label, to, canSend, ai, setAi, conversationId, template, onSend, sendText, instant, focus, share, hint, names,
}: {
  /** The draft's key: a conversation id, or "new". */
  k: string;
  label: string;
  to: string;
  canSend: boolean;
  ai: AiView | null;
  setAi: (v: AiView) => void;
  /** Merlin drafts only a reply in a conversation. */
  conversationId: string | null;
  template: (short: boolean) => string;
  /** null when sent, else the words to show ("" for a quiet stop, such as No to the spend question). */
  onSend: (text: string) => Promise<string | null>;
  /** Sending opens something first: the button says so, and Enter only moves to the button. */
  sendText?: string;
  /** A reply: the note goes to the conversation at once and the box is free for the next one. */
  instant?: boolean;
  /** The new Messages: the words over a row with Share a company, Draft it and Send, and no hint under it. "none": the first message to someone, which has nothing to share in yet. */
  share?: { open: boolean; toggle: () => void } | "none";
  /** The new Messages: the words in the empty box, for a reply ("Reply to Renee"). It has no Draft it. */
  hint?: string;
  /** The new Messages: who can be named here with @, the others in the pod. */
  names?: readonly NamedFace[];
  /** Start in the box (a computer, a conversation just opened). */
  focus?: boolean;
}) {
  const app = useApp();
  const id = useId();
  const member = app.me.id;
  const touch = useTouch();
  const kept = useDraft(member, k);
  const [text, setText] = useState(kept?.text ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  // "Use the template" once: this box drafts from the template until the page opens again.
  const [noAi, setNoAi] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Typed here and not kept yet.
  const loose = useRef<{ text: string; merlin: Draft["merlin"]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const keep = useRef(() => {});
  keep.current = () => {
    const l = loose.current;
    if (!l) return;
    clearTimeout(l.timer);
    loose.current = null;
    setDraft(member, k, l.text ? { text: l.text, merlin: l.merlin } : null);
  };
  const forget = () => {
    if (loose.current) clearTimeout(loose.current.timer);
    loose.current = null;
  };
  // The draft changed outside the box (a reason picked, a first note sent): the box follows, never over words being typed.
  useEffect(() => {
    if (!loose.current) setText(kept?.text ?? "");
  }, [kept]);
  useEffect(() => {
    const now = () => keep.current();
    window.addEventListener("pagehide", now);
    return () => {
      window.removeEventListener("pagehide", now);
      now();
    };
  }, []);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    const full = el.scrollHeight;
    el.style.height = `${Math.min(TALL, full)}px`;
    el.style.overflowY = full > TALL ? "auto" : "hidden";
  }, [text]);
  useEffect(() => {
    if (focus && !window.matchMedia("(hover: none) and (pointer: coarse)").matches) area.current?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const len = [...text].length;
  const left = MAX - len;
  const ok = canSend && !!text.trim() && left >= 0 && !busy;
  const aiOn = !!conversationId && ai?.ai === "on" && !ai.usedUp && !noAi;
  const merlin = loose.current ? loose.current.merlin : kept?.merlin ?? null;
  const typed = (t: string) => {
    forget();
    // Emptied by hand: the next words are the member's own.
    loose.current = { text: t, merlin: t.trim() ? merlin : null, timer: setTimeout(() => keep.current(), KEEP_MS) };
    setText(t);
    if (err) setErr(null);
  };
  /** Words that are not typed: a draft from Merlin. */
  const put = (t: string, by: "template" | "ai") => {
    forget();
    setText(t);
    setDraft(member, k, { text: t, merlin: by, auto: true });
  };
  const clear = () => {
    forget();
    setText("");
    setDraft(member, k, null);
  };
  const viaAi = async (short: boolean, agree = false) => {
    const before = text;
    setBusy("ai");
    setErr(null);
    const r = await aiPost({ op: "draft", conversationId, short, ...(agree ? { agree: ASKED.messages } : {}) });
    setBusy(null);
    if (r.ai) setAi(r.ai);
    if (r.status === 428) return setConsent(true);
    if (r.error) return setErr(r.error);
    setConsent(false);
    // Typed on while the draft was made: the member's words stay.
    if (r.text && (area.current?.value ?? before) === before) put(r.text, "ai");
  };
  const draft = (short: boolean) => {
    setErr(null);
    if (aiOn && ai?.agreed) return void viaAi(short);
    if (aiOn && !ai?.agreed) return setConsent(true);
    put(template(short), "template");
  };
  const submit = async () => {
    if (!ok) return;
    const words = text.trim();
    if (instant) {
      // Out of the box before anything is awaited: a second press finds it empty, never a double send.
      clear();
      setErr(null);
      area.current?.focus({ preventScroll: true });
      void onSend(words);
      return;
    }
    keep.current();
    setBusy("send");
    setErr(null);
    const r = await onSend(words);
    setBusy(null);
    if (r === null) clear();
    else if (r) setErr(r);
  };
  const drafting = busy === "ai";
  /* ----- @ names someone in the pod (lib/talk2.ts) ----- */
  const [naming, setNaming] = useState<{ from: number; q: string; at: number } | null>(null);
  const found = naming ? namesFor(names ?? [], naming.q) : [];
  const nameAt = Math.min(naming?.at ?? 0, Math.max(0, found.length - 1));
  /** The names stay away for this @: Escape, until the caret leaves it; or a name was picked, for as long as it stands there. */
  const putAway = useRef<{ at: number; words?: string } | null>(null);
  /** Where the caret goes once the box has its new words. */
  const caret = useRef<number | null>(null);
  /** What is being typed at the caret names someone, or no longer does. */
  const lookAt = (el: HTMLTextAreaElement) => {
    // New words are on their way into the box: what stands there now is the old text.
    if (!names?.length || caret.current !== null) return;
    const typedNow = /(?:^|[\s(])@([^\s@]*(?: [^\s@]+)?)$/u.exec(el.selectionStart === el.selectionEnd ? el.value.slice(0, el.selectionStart) : "");
    const q = typedNow?.[1] ?? null;
    const away = putAway.current;
    if (away && (away.words ? !el.value.startsWith(away.words, away.at) : q === null)) putAway.current = null;
    const from = el.selectionStart - (q?.length ?? 0) - 1;
    const few = q === null || putAway.current?.at === from ? [] : namesFor(names, q);
    // A name that stands there whole has nothing left to offer: Enter sends.
    const offer = few.length > 1 || (few.length === 1 && atWords(few[0]!, names).toLowerCase() !== `@${q!.toLowerCase()}`);
    setNaming((n) => (offer ? { from, q: q!, at: n?.q === q ? n!.at : 0 } : null));
  };
  const put2 = (from: number, to: number, words: string) => {
    const el = area.current!;
    const next = text.slice(0, from) + words + text.slice(to);
    if ([...next].length > MAX) return false;
    typed(next);
    el.focus({ preventScroll: true });
    caret.current = from + words.length;
    return true;
  };
  // The caret goes after the new words as they land in the box, before the next key can: never a frame later.
  useLayoutEffect(() => {
    const at = caret.current;
    if (at === null) return;
    caret.current = null;
    area.current?.setSelectionRange(at, at);
  });
  const nameThem = (p: NamedFace) => {
    if (!naming) return;
    const end = naming.from + 1 + naming.q.length;
    const words = atWords(p, names!);
    // In the middle of a sentence the caret goes past the space that is there; before a comma no space is added.
    const next = text[end] ?? "";
    if (put2(naming.from, end + (next === " " ? 1 : 0), /[,.;:!?)]/.test(next) ? words : `${words} `)) putAway.current = { at: naming.from, words };
    setNaming(null);
  };
  const askName = () => {
    if (naming) return setNaming(null);
    putAway.current = null;
    const el = area.current!;
    const at = document.activeElement === el ? el.selectionStart : text.length;
    const gap = at > 0 && !/[\s(]/.test(text[at - 1]!) ? " " : "";
    // Open with the tap itself, so an Escape right behind it closes the names.
    if (put2(at, at, `${gap}@`)) setNaming({ from: at + gap.length, q: "", at: 0 });
  };
  const count = left < 200 ? `${left} characters left` : "";
  return (
    <form
      className="ms2-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {consent && aiOn && (
        <div className="ms2-drafted" role="group" aria-label="Draft with Merlin">
          <span className="ms2-drafted-t">{ai?.consent}</span>
          <button type="button" className="m-btn m-btn-secondary" disabled={!!busy} onClick={() => void viaAi(false, true)}>
            Agree and draft
          </button>
          <button type="button" className="m-btn m-btn-ghost" disabled={!!busy} onClick={() => (setConsent(false), setNoAi(true), put(template(false), "template"))}>
            Use the template
          </button>
        </div>
      )}
      {!consent && merlin && !!text && (
        <div className="ms2-drafted">
          <span className="ms2-drafted-t">
            <strong>{app.me.voice ? "Drafted by Merlin, in your voice." : "Drafted by Merlin."}</strong> {draftWords({ ai: merlin === "ai", voiced: !!app.me.voice })}
          </span>
          <button type="button" className="m-btn m-btn-ghost" disabled={!!busy} onClick={() => draft(true)}>
            Shorter
          </button>
          <button type="button" className="m-btn m-btn-ghost" disabled={!!busy} onClick={clear}>
            Start over
          </button>
          <button type="button" className="m-btn m-btn-ghost" onClick={() => app.openProfile()}>
            Edit your voice
          </button>
        </div>
      )}
      {ai?.usedUp && conversationId && ai.ai === "on" && (
        <p className="ms2-small ms2-muted">
          {ai.usedUp.words} Drafts use the template until then.{" "}
          <a href={ai.usedUp.link} className="ms2-link">
            Add proposals
          </a>
        </p>
      )}
      {err && (
        <p className="ms2-err" id={`${id}-e`} role="alert">
          {err}
        </p>
      )}
      {naming && found.length > 0 && (
        <ul className="m2-pop m2-names" role="listbox" id={`${id}-w`} aria-label="People in the pod" onMouseDown={(e) => e.preventDefault()}>
          {found.map((p, i) => (
            <li key={p.id} role="option" id={`${id}-w${i}`} aria-selected={i === nameAt} onPointerMove={() => i !== nameAt && setNaming({ ...naming, at: i })} onClick={() => nameThem(p)}>
              <Face p={p} s={32} />
              <span>
                <b>{p.name}</b>
                {(p.fn || p.title) && <small>{p.fn || p.title}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* A tap on a button never takes the focus from the box first: on a phone the keyboard would close, the page jump, and the tap miss. */}
      <div className={share ? "m2-bx" : "ms2-cx"} onMouseDown={(e) => (e.target as HTMLElement).closest("button") && document.activeElement === area.current && e.preventDefault()}>
        <textarea
          ref={area}
          id={`${id}-t`}
          className={share ? undefined : "ms2-input"}
          rows={1}
          value={text}
          readOnly={busy === "send"}
          enterKeyHint={touch ? "enter" : "send"}
          aria-label={label}
          placeholder={hint ?? (to ? `Write to ${to === "Your pod" ? "your pod" : to}` : "Write your message")}
          maxLength={MAX}
          onChange={(e) => (typed(e.target.value), names && lookAt(e.target))}
          onBlur={() => (keep.current(), setNaming(null))}
          onSelect={(e) => names && lookAt(e.currentTarget)}
          {...(names ? { "aria-autocomplete": "list" as const, "aria-controls": naming ? `${id}-w` : undefined, "aria-activedescendant": naming && found.length ? `${id}-w${nameAt}` : undefined, "data-own-escape": naming ? "" : undefined } : {})}
          onKeyDown={(e) => {
            if (naming && found.length && !e.nativeEvent.isComposing) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                return setNaming({ ...naming, at: (nameAt + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length });
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                return nameThem(found[nameAt]!);
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                putAway.current = { at: naming.from };
                return setNaming(null);
              }
            }
            // Enter that picks a word from an input method is not a send.
            if (e.key !== "Enter" || e.shiftKey || e.altKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (touch && !e.metaKey && !e.ctrlKey) return;
            e.preventDefault();
            // What this send opens is said on the button: Enter goes there, and the member presses it.
            if (sendText && ok) button.current?.focus();
            else void submit();
          }}
          aria-invalid={!!err || left < 0}
          aria-describedby={`${id}-n${err ? ` ${id}-e` : ""}`}
        />
        {share ? (
          <div className="m2-bx-r">
            {!!names?.length && (
              <button type="button" className="m2-t" aria-label="Name someone" title="Name someone" aria-expanded={!!naming} aria-haspopup="listbox" onClick={askName}>
                <Ic n="at" size={18} />
              </button>
            )}
            {share !== "none" && <button type="button" className="m2-t" data-share-co aria-expanded={share.open} aria-haspopup="dialog" aria-label="Share a company" title="Share a company" onClick={share.toggle}>
              <Ic n="building" size={18} />
              <span>Share a company</span>
            </button>}
            <i id={`${id}-n`}>{count}</i>
            {!hint && !(touch && !sendText) && (
              <button type="button" className="m2-t" disabled={!!busy} aria-busy={drafting} onClick={() => draft(false)}>
                {drafting ? "Drafting" : "Draft it"}
              </button>
            )}
            <button ref={button} type="submit" className="m2-btn" aria-disabled={!ok} disabled={busy === "send"} aria-busy={busy === "send"}>
              {busy === "send" ? "Sending" : sendText ?? "Send"}
            </button>
          </div>
        ) : (
        <>
        <button type="button" className="ms2-merlin m-btn m-btn-ghost" disabled={!!busy} aria-busy={drafting} onClick={() => draft(false)}>
          {drafting ? "Drafting" : "Draft it"}
        </button>
        <button ref={button} type="submit" className={`ms2-send m-btn m-btn-primary${sendText ? " wide" : ""}`} aria-disabled={!ok} disabled={busy === "send"} aria-busy={busy === "send"}>
          {busy === "send" ? "Sending" : sendText ?? "Send"}
        </button>
        </>
        )}
      </div>
      {!share && <p className={`ms2-hint${left < 200 ? " left" : text ? "" : " tip"}`} id={`${id}-n`}>
        {left < 200 ? `${left} characters left` : touch || sendText ? "" : "Enter sends. Shift and Enter starts a new line."}
      </p>}
    </form>
  );
}
