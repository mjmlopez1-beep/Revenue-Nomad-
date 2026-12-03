"use client";
/**
 * One company, typed the way people type it: a name ("Salesforce"), part of one ("sale"), or a
 * website in any form ("www.salesforce.com", "https://salesforce.com/products"). It suggests as you
 * type, from the companies the member can already see and a bundled directory of well-known ones,
 * and never refuses what was typed: a company it doesn't know is taken as it is (CLAUDE.md).
 * A website it doesn't know is read by our own server for the company's name (GET /api/table/lookup).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CompanyLogo } from "./shared";
import { hostOf, nameFromHost, suggestCompanies } from "@/lib/companyDirectory";
import "./companyField.css";

export interface CompanyValue {
  name: string;
  /** The bare host ("salesforce.com"), when we know it. */
  website: string | null;
}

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

  const options = useMemo<Option[]>(() => {
    const q = text.trim();
    if (q.length < 2) return [];
    const out: Option[] = [];
    const seen = new Set<string>();
    const add = (o: Option) => {
      const k = o.website ?? fold(o.name);
      if (seen.has(k) || seen.has(fold(o.name))) return;
      seen.add(k);
      seen.add(fold(o.name));
      out.push(o);
    };
    const fq = fold(q);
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
  }, [text, known, host, siteName]);

  useEffect(() => setAt(0), [text]);

  const pick = (o: CompanyValue) => {
    onChange({ name: o.name.trim(), website: o.website });
    setText("");
    setOpen(false);
  };
  /** Leaving the field with words in it keeps them: the best match, else what was typed. */
  const settle = () => {
    const q = text.trim();
    if (q.length < 2) return;
    const exact = options.find((o) => fold(o.name) === fold(q) || (host && o.website === host));
    pick(exact ?? (host ? { name: siteName[host] || nameFromHost(host), website: host } : { name: q, website: null }));
  };

  if (value) {
    return (
      <span className="cf-picked">
        <CompanyLogo name={value.name} domain={value.website} /* typed: no id yet */ />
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
        onBlur={() => setTimeout(() => (setOpen(false), settle()), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setOpen(true), setAt((i) => Math.min(i + 1, options.length - 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)));
          else if (e.key === "Enter") {
            e.preventDefault();
            if (options[at]) pick(options[at]);
            else settle();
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
              <CompanyLogo name={o.name} domain={o.website} /* typed: no id yet */ />
              <span className="cf-text">
                <strong>{o.name}</strong>
                <span className="cf-sub">{o.sub}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </span>
  );
}
