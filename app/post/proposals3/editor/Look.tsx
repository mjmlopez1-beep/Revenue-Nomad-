"use client";

/**
 * The Look panel (RN_P3_BRAND): whose look the page wears, and every part of it changed with a tap. What it shows comes from the
 * server in one answer (BrandView); each tap is one BrandChange sent back (lib/proposals/brand/types.ts). The tapped choice is
 * marked at once and the page follows on the answer. When Merlin is not sure of something, it asks here, with the choices as buttons.
 *
 *   LookPanel   the panel alone: a BrandView in, changes and a logo file out. It knows nothing of the page around it.
 *   Look3       the panel wired to a proposal: one line in the editor
 *   LookSoon    puts a look on the page by itself when a website that was still being read is in
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { WHITE, colorName, con, typedHex } from "@/lib/proposals/brand/color";
import { familyOf } from "@/lib/proposals/brand/fonts";
import { SHOWS_AT, shows } from "@/lib/proposals/brand/look";
import { CORNERS, CORNERS_SAY, LETTERS, LETTERS_SAY, LOGO_FILE_MAX, LOGO_TOO_BIG, type BrandAsk, type BrandChange, type BrandLogo, type BrandView, type FontKey, type Whose } from "@/lib/proposals/brand/types";
import type { View3 } from "@/lib/proposals/p3/server";
import { LookFonts, Lockup, lookVars } from "../../../sign/Look";
import { CompanyField } from "../../../ui/CompanyField";
import { HowThis } from "../../HowThis";
import { api, open3, uploadLogo3, type Res } from "../api";
import "./look-panel.css";

export interface LookPanelProps {
  look: BrandView;
  /** Sends one change. Answers with the sentence to show when it was refused, else null. */
  onChange: (c: BrandChange) => Promise<string | null>;
  onUpload: (f: File) => Promise<string | null>;
  /** The page is fixed: what to do about it. Then the panel only shows. */
  fixed?: string;
}

/** The words of the panel, in one place (scripts/test-brand2-look.mts reads them). */
export const LOOK_SAY = {
  whose: "Whose look?",
  yours: "Yours",
  kept: "Your firm's look is kept for every proposal.",
  noName: "Merlin needs a website. Type its address, like their-site.com.",
  file: "PNG, SVG, JPG or WebP, up to 2 MB.",
  sending: "Sending your logo",
  colors: "Every word stays readable on any color.",
  hex: "Type a color as 6 letters and numbers, like #1f2a44.",
  how: "Merlin opens the company's home page and takes its logo, its colors, its letters and its corners. Many companies' letters are private, so the page uses free ones that feel the same. When Merlin is not sure of a logo or a color, it asks you. What you change on a client's look stays on this proposal.",
} as const;

const wordsOn = (ground: string) => (con(WHITE, ground) >= 4.5 ? WHITE : "#0b1016");
const ACCEPT = "image/png,image/svg+xml,image/jpeg,image/webp,.png,.svg,.jpg,.jpeg,.webp";

/**
 * Changes go one at a time and in order, so a quick second tap is never refused. Taps on the same brand made while one is on
 * its way go together in the next. `want` is what was tapped and has not come back yet.
 */
function useChanges(onChange: LookPanelProps["onChange"], onUpload: LookPanelProps["onUpload"]) {
  const [want, setWant] = useState<BrandChange>({});
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const line = useRef<(BrandChange | File)[]>([]);
  const going = useRef(false);
  const ends = useRef({ onChange, onUpload });
  ends.current = { onChange, onUpload };
  const plain = (c: BrandChange | File | undefined): c is BrandChange => !!c && !(c instanceof File) && c.whose === undefined && c.site === undefined && !c.reset;
  const send = useCallback(async (c: BrandChange | File) => {
    setErr(null);
    if (!(c instanceof File)) setWant((w) => (c.whose || c.site || c.reset ? c : { ...w, ...c }));
    const last = line.current[line.current.length - 1];
    if (plain(c) && plain(last)) line.current[line.current.length - 1] = { ...last, ...c };
    else line.current.push(c);
    if (going.current) return;
    going.current = true;
    setBusy(true);
    for (let next = line.current.shift(); next; next = line.current.shift()) {
      setFile(next instanceof File);
      const bad = await (next instanceof File ? ends.current.onUpload(next) : ends.current.onChange(next));
      if (bad) (setErr(bad), (line.current = []));
    }
    going.current = false;
    setBusy(false);
    setFile(false);
    setWant({});
  }, []);
  return { want, busy, file, err, setErr, send };
}

/* ---------- small pieces ---------- */

/** Why a change was not taken: beside what was tapped, and never out of sight. */
function Bad({ say }: { say: string }) {
  const at = useRef<HTMLParagraphElement>(null);
  // In braces: newer browsers answer this with a promise, and an effect may give back nothing but a function.
  useEffect(() => {
    at.current?.scrollIntoView({ block: "nearest" });
  }, [say]);
  return <p ref={at} className="look-bad" role="alert">{say}</p>;
}

function Part({ name, open, onOpen, more, children, change = "Change" }: { name: string; children: ReactNode; open?: boolean; onOpen?: () => void; more?: ReactNode; change?: string }) {
  const id = useId();
  return (
    <section className="look-part">
      <h4>{name}</h4>
      <div className="look-row">
        {children}
        {onOpen ? (
          <button type="button" className="look-soft" aria-expanded={!!open} aria-controls={id} aria-label={`${open ? "Done" : change}: ${name}`} onClick={onOpen}>
            {open ? "Done" : change}
          </button>
        ) : null}
      </div>
      {onOpen ? (
        <div id={id} className="look-more" hidden={!open}>
          {open ? more : null}
        </div>
      ) : null}
    </section>
  );
}

/** A company in a small square of its own color: its logo, or the first letter of its name. */
function Badge({ t }: { t: BrandView["client"] }) {
  const ground = t.strip ? WHITE : t.deep;
  return (
    <span className={`look-badge${t.strip ? " white" : ""}`} style={{ background: ground, color: wordsOn(ground) }}>
      {t.logo ? <img src={t.logo} alt="" /> : (t.name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

function Swatches({ name, colors, on, pick }: { name: string; colors: string[]; on: string; pick: (hex: string) => void }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const wheel = useRef<HTMLInputElement>(null);
  const done = useRef(pick);
  done.current = pick;
  // The browser's own "change" comes once, when the member has settled on a color. React's would come at every move of the hand.
  useEffect(() => {
    const el = wheel.current;
    if (!el) return;
    const settled = () => done.current(el.value.toLowerCase());
    el.addEventListener("change", settled);
    return () => el.removeEventListener("change", settled);
  }, [on]);
  const typed = () => {
    if (!text.trim()) return setBad(false);
    const hex = typedHex(text);
    if (!hex) return setBad(true);
    setBad(false);
    setText("");
    pick(hex);
  };
  return (
    <div className="look-set" role="group" aria-label={name}>
      <b>{name}</b>
      <div className="look-sws">
        {colors.map((hex) => (
          <button key={hex} type="button" className="look-sw" style={{ background: hex, color: wordsOn(hex) }} aria-pressed={hex === on} aria-label={`${name}: ${colorName(hex)}, ${hex}`} title={hex} onClick={() => pick(hex)}>
            {hex === on ? <Tick /> : null}
          </button>
        ))}
        <label className="look-sw look-wheel" title="Any color">
          <input key={on} ref={wheel} type="color" defaultValue={on} aria-label={`${name}: any color`} />
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </label>
        <input className="look-hex" value={text} placeholder={on} aria-label={`${name} as a code`} aria-invalid={bad} spellCheck={false} autoCapitalize="none" maxLength={9} onChange={(e) => (setText(e.target.value), setBad(false))} onBlur={typed} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), typed())} />
      </div>
      {bad ? <Bad say={LOOK_SAY.hex} /> : null}
    </div>
  );
}
const Tick = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
    <path d="M4.5 10.500l3.700 3.700 7.300-8" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "Upload a logo": the button, and the file it opens. A file too big says so before it is sent. */
function Upload({ send, refuse, going }: { send: (f: File) => void; refuse: (why: string) => void; going: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="look-soft" disabled={going} onClick={() => file.current?.click()}>{going ? LOOK_SAY.sending : "Upload a logo"}</button>
      <input
        ref={file}
        type="file"
        hidden
        accept={ACCEPT}
        aria-label="A logo file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) (f.size > LOGO_FILE_MAX ? refuse(LOGO_TOO_BIG) : send(f));
        }}
      />
    </>
  );
}

/** The company's website, by name or address, in the app's own company field. */
function Site({ whose, send, refuse }: { whose: Whose; send: (site: string) => void; refuse: (why: string) => void }) {
  return (
    <CompanyField
      value={null}
      label={whose === "yours" ? "Your firm's website" : "The client's website"}
      placeholder={whose === "yours" ? "Your firm's website" : "Their website"}
      onChange={(v) => (v ? (v.website ? send(v.website) : refuse(LOOK_SAY.noName)) : undefined)}
    />
  );
}

/** One question, with its choices as buttons. The page has a safe look until it is answered. */
function Question({ q, why, whose, send, upload, going, refuse, onColors, bad }: { q: BrandAsk; why?: string; whose: Whose; send: (c: BrandChange) => void; upload: (f: File) => void; going: boolean; refuse: (why: string) => void; onColors: () => void; bad: ReactNode }) {
  return (
    <section className="look-ask" data-ask={q.what} aria-label={q.say}>
      <h4>{q.say}</h4>
      {why ? <p>{why}</p> : null}
      {q.choices.length ? (
        <div className={`look-choices ${q.what}`}>
          {q.choices.map((c) => (
            <button key={c.label} type="button" className="look-choice" onClick={() => send(c.pick)}>
              {c.src ? <span className="look-pic" style={{ background: c.ground === "dark" ? "#17201d" : WHITE }}><img src={c.src} alt="" /></span> : null}
              {c.hex ? <i style={{ background: c.hex }} /> : null}
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {q.what === "company" ? <Site whose={whose} send={(site) => send({ site })} refuse={refuse} /> : null}
      {/* A company with no website is told apart by its logo: the page takes its colors from that. */}
      {q.what === "logo" || (q.what === "company" && !q.choices.length) ? (
        <div className="look-btns">
          <Upload send={upload} refuse={refuse} going={going} />
          {q.what === "logo" ? <button type="button" className="look-soft" onClick={() => send({ logo: "none" })}>Use the name</button> : null}
        </div>
      ) : null}
      {q.what === "color" ? <div className="look-btns"><button type="button" className="look-soft" onClick={onColors}>Another color</button></div> : null}
      {bad}
    </section>
  );
}

/* ---------- the panel ---------- */

export function LookPanel({ look, onChange, onUpload, fixed }: LookPanelProps) {
  const { page } = look;
  const { want, busy, file, err, setErr, send } = useChanges(onChange, onUpload);
  const [open, setOpen] = useState<null | "site" | "colors" | "logo">(null);
  const toggle = (k: "site" | "colors" | "logo") => () => (setErr(null), setOpen(open === k ? null : k));
  const change = (c: BrandChange) => void send(c);
  const whose = want.whose ?? look.whose;
  const letters = want.letters ?? look.letters;
  const corners = want.corners ?? look.corners;
  const logo = want.logo ?? look.logo ?? "none";
  const site = look[look.whose].site;
  // A website just given is being read from the tap on, whatever the server says first.
  const reading = want.site ?? look.reading;
  const q = reading ? undefined : look.ask[0];
  const bad = (at: typeof open) => (err && open === at ? <Bad say={err} /> : null);
  // The company's own plain letters stand for "Modern" when the page has them.
  const modern: FontKey = page.fonts.find((f) => f !== "fraunces" && f !== "archivo") ?? "jakarta";
  const faces: Record<(typeof LETTERS)[number], CSSProperties> = {
    modern: { fontFamily: familyOf(modern) },
    classic: { fontFamily: familyOf("fraunces") },
    bold: { fontFamily: familyOf("archivo"), fontStretch: "72%", fontWeight: 800 },
  };
  const colors = look.colors.map((c) => c.hex);
  const list = (on: string) => (colors.includes(on) ? colors : [on, ...colors]);
  const main = want.main ?? look.main;
  const second = want.second ?? look.second;
  const cover = page.theme.cover;
  const groundOf = (l: BrandLogo) => (shows(l, cover) >= SHOWS_AT ? cover : WHITE);
  const chip = (
    <span className={`look-chip${page.strip ? " white" : ""}`} style={{ background: page.strip ? WHITE : cover, color: page.strip ? page.theme.ink : page.theme.on }}>
      <Lockup page={page} k={0.75} />
    </span>
  );
  const swatches = [...new Set([page.theme.cover, page.theme.acc, WHITE])].map((c) => <i key={c} className="look-sw" style={{ background: c }} title={c} />);

  if (fixed)
    return (
      <div className="look" style={lookVars(page)} data-look="fixed">
        <LookFonts fonts={page.fonts} />
        <div className="look-row look-still">{chip}{swatches}</div>
        <p className="look-note">{fixed}</p>
      </div>
    );
  return (
    <div className="look" style={lookVars(page)} aria-busy={busy} data-look={look.whose}>
      <LookFonts fonts={[...new Set<FontKey>([...page.fonts, modern, "fraunces", "archivo"])]} />
      <section className="look-part">
        <h3>{LOOK_SAY.whose}</h3>
        <div className="look-two" role="group" aria-label={LOOK_SAY.whose}>
          {(["client", "yours"] as const).map((w) => (
            <button key={w} type="button" className="look-tile" aria-pressed={whose === w} onClick={() => whose !== w && (setOpen(null), change({ whose: w }))}>
              <Badge t={look[w]} />
              <span>{w === "client" ? look.client.name || "The client" : LOOK_SAY.yours}</span>
            </button>
          ))}
        </div>
        {whose === "yours" ? <p className="look-note">{LOOK_SAY.kept}</p> : null}
      </section>

      {q ? null : bad(null)}
      {reading ? <p className="look-reading" role="status"><i aria-hidden="true" />Reading {reading}</p> : null}
      {q ? <Question key={q.say} q={q} why={look.why} whose={look.whose} send={(c) => (setOpen(null), change(c))} upload={(f) => (setOpen(null), void send(f))} going={file} refuse={(w) => (setOpen(null), setErr(w))} onColors={() => setOpen("colors")} bad={bad(null)} /> : null}

      {q?.what === "company" && !site ? null : (
        <Part name="Website" open={open === "site"} onOpen={toggle("site")} more={
          <>
            <Site whose={look.whose} send={(s) => (setOpen(null), change({ site: s }))} refuse={setErr} />
            {bad("site")}
            {/* Not while Merlin asks if this website is the one: sending it is the yes. */}
            {site && !q?.choices.some((c) => c.pick.site === site) ? <button type="button" className="look-soft" onClick={() => (setOpen(null), change({ site }))}>Read again</button> : null}
          </>
        }>
          <span className="look-site">{want.site ?? site ?? "None yet"}</span>
        </Part>
      )}
      {!q && look.why && !reading ? <p className="look-note">{look.why}</p> : null}

      <Part name="Colors" open={open === "colors"} onOpen={toggle("colors")} more={
        <>
          <Swatches name="Main color" colors={list(main)} on={main} pick={(hex) => change({ main: hex })} />
          <Swatches name="Second color" colors={list(second)} on={second} pick={(hex) => change({ second: hex })} />
          {bad("colors")}
          <p className="look-note">{LOOK_SAY.colors}</p>
        </>
      }>
        {swatches}
      </Part>

      <Part name="Logo" open={open === "logo"} onOpen={toggle("logo")} more={
        <>
          <div className="look-logos" role="group" aria-label="Logo">
            {look.logos.map((l, i) => (
              <button key={l.id} type="button" className="look-logo" aria-pressed={logo === l.id} aria-label={l.from === "upload" ? "Your upload" : `Logo ${i + 1}`} style={{ background: groundOf(l) }} onClick={() => change({ logo: l.id })}>
                <img src={l.src} alt="" />
              </button>
            ))}
            <button type="button" className="look-logo name" aria-pressed={logo === "none"} style={{ background: cover, color: page.theme.on }} onClick={() => change({ logo: "none" })}>
              <span>{page.name}</span>
            </button>
          </div>
          <div className="look-btns"><Upload send={(f) => void send(f)} refuse={setErr} going={file} /></div>
          {bad("logo")}
          <p className="look-note">{LOOK_SAY.file}</p>
        </>
      }>
        {chip}
      </Part>

      <section className="look-part">
        <h4>Letters</h4>
        <div className="look-three" role="group" aria-label="Letters">
          {LETTERS.map((l) => <button key={l} type="button" aria-pressed={letters === l} style={faces[l]} onClick={() => change({ letters: l })}>{LETTERS_SAY[l]}</button>)}
        </div>
      </section>
      <section className="look-part">
        <h4>Corners</h4>
        <div className="look-three corners" role="group" aria-label="Corners">
          {CORNERS.map((c) => <button key={c} type="button" className={c} aria-pressed={corners === c} onClick={() => change({ corners: c })}>{CORNERS_SAY[c]}</button>)}
        </div>
      </section>
      {look.changed.length ? <button type="button" className="look-soft look-undo" onClick={() => (setOpen(null), change({ reset: true }))}>Undo my look changes</button> : null}
      <HowThis>{LOOK_SAY.how}</HowThis>
    </div>
  );
}

/* ---------- wired to a proposal ---------- */

/** Why the look can't change now, and what to do. Only a draft's can. */
const fixedWhy = (v: View3): string | undefined => (v.p3.accepted ? "An accepted proposal keeps the look it was agreed in." : v.state === "draft" ? undefined : "Move this proposal back to draft to change its look.");

export function Look3({ v, take }: { v: View3; take: (r: Res<View3>) => unknown }) {
  const id = v.proposal.id;
  const got = useRef(take);
  got.current = take;
  const done = useCallback((r: Res<View3>) => (r.error ? r.error : (got.current(r), null)), []);
  const fixed = fixedWhy(v);
  const frozen = v.preview.brand.page;
  if (!v.brand) return null;
  return <LookPanel look={fixed && frozen ? { ...v.brand, page: frozen } : v.brand} fixed={fixed} onChange={async (c) => done(await api({ op: "brand", id, ...c }))} onUpload={async (f) => done(await uploadLogo3(id, f))} />;
}

/** How often a look still being read is asked for, and how many times before Merlin waits for the next visit. */
const SOON_MS = 2_500;
const SOON_TIMES = 24;
/** Draws nothing. While a website is being read, asks for the proposal again and puts on its new look, and only that. */
export function LookSoon({ v, setV }: { v: View3; setV: (v: View3) => void }) {
  const now = useRef({ v, setV });
  now.current = { v, setV };
  const id = v.proposal.id;
  const reading = !!(v.brand?.reading || v.brand?.soon);
  useEffect(() => {
    if (!reading) return;
    let on = true;
    let n = 0;
    let t = 0;
    const ask = async () => {
      const r = await open3(id);
      if (!on) return;
      const was = now.current.v;
      if (!r.error && r.brand && was.proposal.id === id) {
        now.current.setV({ ...was, brand: r.brand, ready: r.ready, p3: { ...was.p3, brand: r.p3.brand }, preview: { ...was.preview, brand: r.preview.brand } });
        if (!r.brand.reading && !r.brand.soon) return;
      }
      if (++n < SOON_TIMES) t = window.setTimeout(() => void ask(), SOON_MS);
    };
    t = window.setTimeout(() => void ask(), SOON_MS);
    return () => ((on = false), window.clearTimeout(t));
  }, [id, reading]);
  return null;
}
