"use client";

/**
 * "Their website": asked for a company Merlin has no website for, right where it was typed. It can be skipped. Companies it may be
 * are offered under it, each with its logo, name and website: by the name at first, then by what is typed. None is ever filled in
 * by itself: another company's logo is worse than a letter.
 */
import { useEffect, useId, useState } from "react";
import { hostOf, likelySite, suggestCompanies } from "@/lib/companyDirectory";
import { looksLikePerson, sharedName, theirSite } from "@/lib/clientNames";
import { namedOnFile, type OnFile } from "./companyMatch";
import { CompanyLogo } from "./shared";
import { OWN_SITE } from "@/lib/siteNeeded";
import "./siteAsk.css";

export const SITE_ASK = "Website";
/** Asked of a client who was typed as a person: their company comes from it. */
const THEIR_SITE = "What's their website?";
export const SITE_SHAPE = "Type a website, like company.com.";
const SHOWS = 3;
interface Offer {
  id?: string;
  name: string;
  site: string;
}
const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Whether a company on file may be the one that was typed: one name starts with every word of the other. */
const mayBe = (typed: string, name: string) => ((a, b) => a === b || b.startsWith(`${a} `) || a.startsWith(`${b} `))(fold(typed), fold(name));

/** The companies with a website that a name, or what is typed in the box, may be. Asked a moment after the typing stops. */
function useOffers(name: string, t: string): Offer[] {
  const q = (t.trim().length >= 2 ? t : name).trim();
  const [file, setFile] = useState<{ q: string; list: OnFile[] } | null>(null);
  useEffect(() => {
    if (q.length < 3) return;
    let on = true;
    const timer = setTimeout(
      () =>
        void fetch(`/api/table/lookup?name=${encodeURIComponent(hostOf(q) ?? q.toLowerCase())}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { matches?: OnFile[] } | null) => on && setFile({ q, list: Array.isArray(j?.matches) ? j.matches : [] }))
          .catch(() => {}),
      250,
    );
    return () => ((on = false), clearTimeout(timer));
  }, [q]);
  const own = !t.trim();
  const known = own ? ((site) => (site ? suggestCompanies(site, 1) : []))(likelySite(name)) : suggestCompanies(t, SHOWS);
  const seen = new Set<string>();
  return [
    ...namedOnFile(file?.q === q ? file.list : []).flatMap((m): Offer[] => ((site) => (site && (!own || mayBe(name, m.name!)) ? [{ id: m.id, name: m.name!, site }] : []))(hostOf(m.website ?? ""))),
    ...known.map((c): Offer => ({ name: c.name, site: c.domain })),
  ]
    .filter((o) => !seen.has(o.site) && !!seen.add(o.site))
    .slice(0, SHOWS);
}

/** `onSave` answers with a sentence when it was refused. `onDraft`: what is in the box, for a form that saves with its own button. */
export function SiteAsk({ name, onSave, onSkip, onDraft, autoFocus }: { name: string; onSave: (site: string) => Promise<string | null | void> | void; onSkip?: () => void; onDraft?: (t: string) => void; autoFocus?: boolean }) {
  const id = useId();
  const [t, setT] = useState("");
  const [say, setSay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const offers = useOffers(name, t);
  const save = async (raw: string) => {
    if (busy) return;
    const host = hostOf(raw);
    if (!host) return setSay(SITE_SHAPE);
    if (!theirSite(name, host) || !sharedName(name, host)) return setSay(OWN_SITE);
    setBusy(true);
    const no = await onSave(host);
    setBusy(false);
    if (no) setSay(no);
  };
  return (
    <div className="site-ask" role="group" aria-label={`Website of ${name}`}>
      <label htmlFor={id}>{looksLikePerson(name) ? THEIR_SITE : SITE_ASK}</label>
      <span>
        <input
          id={id}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={200}
          placeholder="company.com"
          value={t}
          autoFocus={autoFocus}
          aria-invalid={!!say}
          aria-describedby={say ? `${id}e` : undefined}
          onChange={(e) => (setT(e.target.value), setSay(null), onDraft?.(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void save(t))}
        />
        {!onDraft && (
          <button type="button" className="go" disabled={busy} onClick={() => void save(t)}>
            Save
          </button>
        )}
        {onSkip && (
          <button type="button" onClick={onSkip}>
            Skip
          </button>
        )}
      </span>
      {offers.length > 0 && (
        <ul aria-label="Websites it may be">
          {offers.map((o) => (
            <li key={o.site}>
              <button type="button" className="likely" disabled={busy} aria-label={`Use ${o.site}, ${o.name}`} onClick={() => void save(o.site)}>
                <CompanyLogo name={o.name} domain={o.site} seed={o.id} bySite letters={1} />
                <b>{o.name}</b>
                <small>{o.site}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {say && (
        <small role="alert" id={`${id}e`}>
          {say}
        </small>
      )}
    </div>
  );
}
