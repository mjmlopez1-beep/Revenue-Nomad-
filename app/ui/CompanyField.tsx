"use client";
/**
 * One company, typed the way people type it: a name ("Salesforce"), part of one ("sale"), or a
 * website in any form ("www.salesforce.com", "https://salesforce.com/products"). It suggests as you
 * type, from the companies the member can already see and a bundled directory of well-known ones,
 * and never refuses what was typed: a company it doesn't know is taken as it is (CLAUDE.md).
 * A website it doesn't know is read by our own server for the company's name (GET /api/table/lookup).
 * A part of a name meets the companies already on Merlin first (GET /api/table/lookup?name=, lib/table.ts
 * companyMatches), so "quill" is Quill Analytics on file, never a second company: one the member can see is named,
 * a locked one is described by its free facts ("A software company · 51 to 200 people"), never named.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CompanyLogo, IconLock } from "./shared";
import { hostOf, nameFromHost, suggestCompanies } from "@/lib/companyDirectory";
import { PICK_ONE_SAY, lockedWords, settleOnFile, type OnFile } from "./companyMatch";
import "./companyField.css";

export { PICK_ONE_SAY, lockedWords, settleOnFile, type OnFile };

export interface CompanyValue {
  name: string;
  /** The bare host ("salesforce.com"), when we know it. */
  website: string | null;
  /** The company on Merlin it is (its public id), when the member picked one on file. */
  id?: string;
  /** That company is locked for the member: `name` is how it reads without its name. */
  locked?: boolean;
}

const peopleWords = (e: string | null) => (e ? `${e.replace(/[–-]/g, " to ")} people` : null);

interface Option extends CompanyValue {
  key: string;
  /** What the second line says. */
  sub: string;
}

/** The companies the member can already see, as the field reads them. */
export interface KnownCompany {
  name: string;
  domain: string | null;
  hidden?: boolean;
}

const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function CompanyField({
  value,
  onChange,
  known = [],
  label,
  placeholder = "Start typing a company or its website",
  autoFocus,
}: {
  value: CompanyValue | null;
  onChange: (v: CompanyValue | null) => void;
  known?: KnownCompany[];
  /** Read by screen readers; the visible label is the caller's. */
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [siteName, setSiteName] = useState<Record<string, string>>({});
  /** Companies on Merlin for each partial name asked (null while asking). */
  const [onFile, setOnFile] = useState<Record<string, OnFile[] | null>>({});
  /** The same answers, read when the member leaves the field (settle runs after the render that asked). */
  const fileRef = useRef<Record<string, OnFile[] | Promise<OnFile[]>>>({});
  /** A typed name that could be more than one company on file: the field asks, and keeps what was typed. */
  const [ask, setAsk] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const host = hostOf(text);

  // A website nobody lists: our own server reads the site for its name (debounced, once per host).
  useEffect(() => {
    if (!host || siteName[host] !== undefined || suggestCompanies(host).length) return;
    const t = setTimeout(() => {
      void fetch(`/api/table/lookup?url=${encodeURIComponent(host)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { name?: string | null } | null) => {
          const n = j?.name?.trim();
          setSiteName((m) => ({ ...m, [host]: n && n.length <= 60 ? n : "" }));
        })
        .catch(() => setSiteName((m) => ({ ...m, [host]: "" })));
    }, 400);
    return () => clearTimeout(t);
  }, [host, siteName]);

  // A part of a name: the companies on Merlin it could be, asked once per text after a short pause.
  const nameQ = !host ? text.trim().toLowerCase() : "";
  /** The companies on file for a partial name: asked once, shared by the suggestions and by leaving the field. */
  const askFile = (q: string): Promise<OnFile[]> => {
    const had = fileRef.current[q];
    if (had) return Promise.resolve(had);
    setOnFile((m) => (m[q] !== undefined ? m : { ...m, [q]: null }));
    const p = fetch(`/api/table/lookup?name=${encodeURIComponent(q)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { matches?: OnFile[] } | null) => (Array.isArray(j?.matches) ? j!.matches!.slice(0, 3) : []))
      .catch(() => [] as OnFile[])
      .then((list) => {
        fileRef.current[q] = list;
        setOnFile((m) => ({ ...m, [q]: list }));
        return list;
      });
    fileRef.current[q] = p;
    return p;
  };
  useEffect(() => {
    if (nameQ.length < 3 || fileRef.current[nameQ]) return;
    const t = setTimeout(() => void askFile(nameQ), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameQ]);

  const options = useMemo<Option[]>(() => {
    const q = text.trim();
    if (q.length < 2) return [];
    const out: Option[] = [];
    const seen = new Set<string>();
    const add = (o: Option) => {
      // A locked company reads by its facts, so two of them may read alike: each is its own by its id.
      const keys = [o.id ? `id:${o.id}` : null, o.website, o.locked ? null : fold(o.name)].filter((x): x is string => !!x);
      if (keys.some((k) => seen.has(k))) return;
      for (const k of keys) seen.add(k);
      out.push(o);
    };
    const fq = fold(q);
    // On Merlin already: first, so a past client is the company on file (named where the member can see it, else described).
    for (const m of (nameQ && onFile[nameQ]) || []) {
      if (m.name) add({ key: `m:${m.id}`, id: m.id, name: m.name, website: m.website, sub: m.website ? `${m.website} · on Merlin` : "On Merlin" });
      else add({ key: `m:${m.id}`, id: m.id, locked: true, name: lockedWords(m), website: null, sub: ["On Merlin, locked", peopleWords(m.employees)].filter(Boolean).join(" · ") });
    }
    for (const c of known) {
      if (c.hidden || !c.name) continue;
      if (fold(c.name).includes(fq) || (host && c.domain === host)) add({ key: `k:${c.name}`, name: c.name, website: c.domain, sub: c.domain ? `${c.domain} · on Merlin` : "On Merlin" });
      if (out.length >= 3) break;
    }
    for (const c of suggestCompanies(q)) add({ key: `d:${c.domain}`, name: c.name, website: c.domain, sub: c.domain });
    if (host && !out.length) {
      const n = siteName[host] || nameFromHost(host);
      add({ key: `h:${host}`, name: n, website: host, sub: `${host} · add it` });
    }
    if (!host && !out.some((o) => fold(o.name) === fq)) add({ key: `t:${q}`, name: q, website: null, sub: "Add it as you typed it" });
    return out.slice(0, 7);
  }, [text, known, host, siteName, nameQ, onFile]);

  useEffect(() => (setAt(0), setAsk(false)), [text]);

  const pick = (o: CompanyValue) => {
    onChange({ name: o.name.trim(), website: o.website, ...(o.id ? { id: o.id } : {}), ...(o.locked ? { locked: true } : {}) });
    setText("");
    setOpen(false);
    setAsk(false);
  };
  /** A company on file as the field picks it: named where the member can see it, else described with a lock. */
  const fromFile = (m: OnFile): CompanyValue => (m.name ? { id: m.id, name: m.name, website: m.website } : { id: m.id, locked: true, name: lockedWords(m), website: null });
  /**
   * Leaving the field with words in it keeps them: the company on file it is (its exact name or website, any case, with
   * or without www, or the one company whose name starts with it, "quill" for Quill Analytics), else what was typed.
   * It waits for Merlin's answer when that is still on its way, so a quick Tab or Enter never makes a second company.
   */
  const settle = async () => {
    const q = text.trim();
    if (q.length < 2) return;
    // The typed name is a company on file the member can see, or its website: that company, never a second one.
    const exact = options.find((o) => (!o.locked && fold(o.name) === fold(q)) || (host && o.website === host));
    if (exact) return pick(exact);
    if (host) return pick({ name: siteName[host] || nameFromHost(host), website: host });
    const nq = q.toLowerCase();
    if (nq.length >= 3) {
      const on = settleOnFile(await askFile(nq));
      if (on && "pick" in on) return pick(fromFile(on.pick));
      if (on) return (setAsk(true), setOpen(true));
    }
    pick({ name: q, website: null });
  };

  if (value) {
    return (
      <span className="cf-picked">
        {value.locked ? (
          <span className="cf-lock" aria-hidden>
            <IconLock size={14} />
          </span>
        ) : (
          <CompanyLogo name={value.name} domain={value.website} /* typed: no id yet */ />
        )}
        <span className="cf-text">
          <strong>{value.name}</strong>
          {value.website ? <span className="cf-sub">{value.website}</span> : null}
        </span>
        <button
          type="button"
          className="cf-change"
          onClick={() => {
            onChange(null);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
        >
          Change
        </button>
      </span>
    );
  }

  const listId = `${id}-list`;
  const show = open && options.length > 0;
  return (
    <span className="cf">
      <input
        ref={inputRef}
        className="cf-input"
        type="text"
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={listId}
        aria-activedescendant={show ? `${id}-o${at}` : undefined}
        value={text}
        maxLength={120}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => (setOpen(false), void settle()), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setOpen(true), setAt((i) => Math.min(i + 1, options.length - 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)));
          else if (e.key === "Enter") {
            e.preventDefault();
            // Merlin's answer for this name is still on its way: wait for it, so Enter never adds a second copy of a company on file.
            if (nameQ.length >= 3 && !Array.isArray(fileRef.current[nameQ])) void settle();
            else if (options[at]) pick(options[at]);
            else void settle();
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {show ? (
        <ul className="cf-list" role="listbox" id={listId} aria-label={`Suggestions for ${label}`}>
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${id}-o${i}`}
              role="option"
              aria-selected={i === at}
              className={`cf-opt${i === at ? " on" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAt(i)}
              onClick={() => pick(o)}
            >
              {o.locked ? (
                /* A locked company has no name to draw letters from: a lock, never letters made from its description. */
                <span className="cf-lock" aria-hidden>
                  <IconLock size={14} />
                </span>
              ) : (
                <CompanyLogo name={o.name} domain={o.website} /* typed: no id yet */ />
              )}
              <span className="cf-text">
                <strong>{o.name}</strong>
                <span className="cf-sub">{o.sub}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {ask ? (
        <span className="cf-ask" role="status">
          {PICK_ONE_SAY}
        </span>
      ) : null}
    </span>
  );
}
