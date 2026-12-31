"use client";
/** The member's own company, asked once and shown on every public page: read from its website, checked and changed here. */
import { useRef, useState } from "react";
import { barOf, ownColors } from "@/lib/proof/colors";
import { LETTERS, PROOF_LIMITS, type Letters } from "@/lib/proof/types";
import { FONTS } from "@/lib/proof/style";
import { docOf } from "../cases/model";
import type { CaseRow, CasesView } from "../cases/api";
import { EXAMPLE } from "../cases/example";
import { Field } from "../cases/Fields";
import { Switch } from "../../parts";
import * as api from "./api";

type Draft = Omit<api.Company, "at">;
const NONE: Draft = { name: "", site: "", logo: null, dark: null, c: "", a: "", letters: "modern" };
/** A file as a data link no taller than a page needs, so a phone's photo goes through. */
async function pictureOf(f: File): Promise<api.Mark | null> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 150];
    const k = Math.min(1, 320 / h, 1200 / w);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return { src: c.toDataURL("image/png"), ...(w / h >= 2.2 ? { wide: true as const } : {}) };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** The logo with the name beside it, or the name alone. */
export function Brand({ c, dark }: { c: Pick<Draft, "name" | "logo" | "dark" | "letters">; dark?: boolean }) {
  const m = dark ? (c.dark ?? c.logo) : c.logo;
  return (
    <span className="prf-brand" style={{ fontFamily: `"${FONTS[c.letters].family}", system-ui, sans-serif` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {m ? <img src={m.src} alt="" className={dark && !c.dark ? "on" : ""} /> : null}
      {m?.wide ? <span className="cst-sr">{c.name}</span> : <b>{c.name}</b>}
    </span>
  );
}

export function CompanyCard({ v, cases, me, onSaved, onLater }: { v: api.ProofView; cases: CaseRow[]; me: CasesView["me"]; onSaved: (v: api.ProofView) => void; onLater: () => void }) {
  const [d, setD] = useState<Draft>(() => (v.company ? { ...NONE, ...v.company } : { ...NONE, site: v.guess }));
  const [busy, setBusy] = useState<"" | "read" | "save">("");
  const [err, setErr] = useState("");
  const asked = useRef(v.company?.site ?? "");
  const files = useRef<HTMLInputElement>(null);
  const which = useRef<"logo" | "dark">("logo");
  const put = (x: Partial<Draft>) => setD((y) => ({ ...y, ...x }));
  const site = d.site.trim();
  const look = async () => {
    if (!site || site === asked.current || busy) return;
    asked.current = site;
    setBusy("read");
    const r = await api.read(site);
    setBusy("");
    if (api.failed(r)) return setErr(r.error);
    setErr("");
    asked.current = r.site;
    // What the member typed or picked stays.
    setD((y) => ({ ...y, site: r.site, logo: y.logo ?? r.logo, c: y.c || r.c, a: y.a || r.a }));
  };
  const save = async () => {
    setBusy("save");
    const r = await api.company({ ...d, site, solo: d.solo });
    setBusy("");
    if (api.failed(r)) return setErr(r.error);
    onSaved(r);
  };
  const own = ownColors(d);
  const name = d.name.trim() || "Your company";
  const first = me.name.trim().split(/\s+/)[0];
  const row = cases.find((x) => x.at === "ready" && x.c.outcomes.some((o) => o.before && o.after)) ?? null;
  const p = row ? docOf(row.c, me) : EXAMPLE;
  const n = row?.c.outcomes.find((o) => o.before && o.after);
  const mark = (dark: boolean) => (
    <div className={`prf-mark${dark ? " dk" : ""}`} style={dark ? { background: own.c } : { color: own.c }}>
      <Brand c={{ ...d, name }} dark={dark} />
      <span>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => ((which.current = dark ? "dark" : "logo"), files.current?.click())}>
          {(dark ? d.dark : d.logo) ? "Change" : "Add a logo"}
          <span className="cst-sr">{dark ? " for a dark background" : " for a white background"}</span>
        </button>
        {(dark ? d.dark : d.logo) ? (
          <button type="button" className="cst-lk gr" onClick={() => put(dark ? { dark: null } : { logo: null })}>
            Take it off
          </button>
        ) : null}
      </span>
    </div>
  );
  const color = (k: "c" | "a", t: string, none: string) => (
    <label className="prf-color">
      <input type="color" value={d[k] || none} aria-label={t} onChange={(e) => put({ [k]: e.target.value })} />
      <span>{(d[k] || none).toUpperCase()}</span>
    </label>
  );
  return (
    <div className="prf-two" data-company>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <style>{LETTERS.map((l) => `@font-face{font-family:"${FONTS[l.k].family}";src:url("/fonts/proof/${FONTS[l.k].file}") format("woff2");font-weight:${FONTS[l.k].range};font-display:swap}`).join("")}</style>
        <h1>Your company on every case study</h1>
        {d.solo ? null : (
          <>
            <div className="cst-2">
              <Field label="Your company’s website">
                <span className="cst-inb">
                  <input className="cst-in" value={d.site} inputMode="url" autoComplete="off" placeholder="yourcompany.com" onChange={(e) => put({ site: e.target.value })} onBlur={() => void look()} />
                </span>
              </Field>
              <Field label="Name">
                <input className="cst-in" value={d.name} maxLength={PROOF_LIMITS.name} autoComplete="organization" placeholder="Your company" onChange={(e) => put({ name: e.target.value })} />
              </Field>
            </div>
            {site && site !== asked.current ? (
              <button type="button" className="cst-lk" onClick={() => void look()}>
                Get my logo and colors
              </button>
            ) : null}
            {busy === "read" ? (
              <p className="cst-wait" role="status">
                <i aria-hidden="true" /> Reading {site}
              </p>
            ) : null}
            <h3 className="cst-h3">Logo</h3>
            <div className="prf-marks">
              {mark(false)}
              {mark(true)}
            </div>
            <input ref={files} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Your logo (PNG or JPG)" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              const m = f ? await pictureOf(f) : null;
              if (f && !m) return setErr("That picture can’t be read. Try a PNG or a JPG.");
              setErr("");
              if (m) put({ [which.current]: m });
            }} />
          </>
        )}
        <div className="cst-2 prf-cl">
          {d.solo ? null : (
            <div>
              <h3 className="cst-h3">Colors</h3>
              <div className="prf-colors">
                {color("c", "Main color", "#10261f")}
                {color("a", "Second color", "#ffffff")}
              </div>
            </div>
          )}
          <div>
            <h3 className="cst-h3">Letters</h3>
            <div className="prf-letters" role="radiogroup" aria-label="Letters">
              {LETTERS.map((l) => (
                <button key={l.k} type="button" role="radio" aria-checked={d.letters === l.k} className={d.letters === l.k ? "on" : ""} onClick={() => put({ letters: l.k as Letters })}>
                  <b style={{ fontFamily: `"${FONTS[l.k].family}"`, fontWeight: FONTS[l.k].weight }}>Ag</b>
                  {l.t}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="cst-row prf-solo">
          <b>I work under my own name</b>
          <Switch on={!!d.solo} set={(on) => put({ solo: on || undefined })} label="I work under my own name" />
        </div>
        {err ? (
          <p className="cst-err" role="alert">
            {err}
          </p>
        ) : null}
        <div className="cst-acts">
          <button type="submit" className="m-btn m-btn-primary cst-b1" disabled={!!busy || (!d.solo && !d.name.trim())}>
            {d.solo ? "Save" : "Save my company"}
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onLater}>
            Not now
          </button>
        </div>
      </form>
      <aside>
        <p>Your pages will look like this</p>
        <div className="prf-hold" aria-hidden="true" style={{ fontFamily: `"${FONTS[d.letters].family}", system-ui, sans-serif` }}>
          <div className="h" style={{ color: own.c }}>
            {d.solo ? <b>{me.name}</b> : <Brand c={{ ...d, name }} />}
            {v.talk === true ? <i style={{ background: own.c, color: own.onC }}>Talk to {first}</i> : null}
          </div>
          <div className="m">
            <p>{p.client}</p>
            <b>{p.head}</b>
          </div>
          <div className="s">
            <span style={{ background: own.dim, color: own.dimNum }}>{n?.before ?? EXAMPLE.nums[0].before}</span>
            <span style={{ background: barOf(own).bg, color: barOf(own).fg }}>{n?.after ?? EXAMPLE.nums[0].after}</span>
          </div>
          <div className="f" style={{ background: own.c, color: own.onC }}>
            {d.solo ? <b>{me.name}</b> : <Brand c={{ ...d, name }} dark />}
            {v.talk === true || (site && !d.solo) ? <i style={{ background: own.a, color: own.onA }}>{v.talk === true ? `Talk to ${first}` : `Visit ${site.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "")}`}</i> : null}
          </div>
        </div>
      </aside>
    </div>
  );
}
