"use client";
/**
 * One company, typed the way people type it: a name ("Salesforce"), part of one ("sale"), or a
 * website in any form ("www.salesforce.com", "https://salesforce.com/products"). It suggests as you
 * type, from the companies the member can already see and a bundled directory of well-known ones,
 * and never refuses what was typed: a company it doesn't know is taken as it is (CLAUDE.md).
 * A website it doesn't know is read by our own server for the company's name (GET /api/table/lookup).
 * A part of a name meets the companies already on Merlin first (GET /api/table/lookup?name=, lib/table.ts
 * companyMatches), so "quill" is Quill Analytics on file, never a second company. Every suggestion is a company by
 * name: one still locked for the member is never a row here (it could only read "A company on Merlin", which nobody
 * can tell is theirs). Its whole name or its website still finds it by name, the way a lookup does.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { tileColor } from "../post/ui3/work/tileColor";
import { CompanyLogo, IconLock } from "./shared";
import { hostOf, nameFromHost, suggestCompanies } from "@/lib/companyDirectory";
import { PICK_ONE_SAY, fieldOptions, lockedWords, namedOnFile, settleOnFile, type FieldOption, type OnFile } from "./companyMatch";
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

type Option = FieldOption;
/** The words as typed, a company of their own. */
const isTyped = (o: Option) => o.key.startsWith("t:");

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
  draft,
  onDraft,
  wall = false,
}: {
  /**
   * Set-up's first question (onboard/Questions.tsx): what the field finds stands under it for as long as there are words in it, three at
   * most and what was typed last, each with Add. Leaving the field adds nothing: Next takes the words.
   */
  wall?: boolean;
  value: CompanyValue | null;
  onChange: (v: CompanyValue | null) => void;
  known?: KnownCompany[];
  /** Read by screen readers; the visible label is the caller's. */
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Words the member typed here before and never settled (a reload brings them back): the field starts with them. */
  draft?: string;
  /** Told the words in the box as they change ("" once a company is picked), so the caller can keep them. */
  onDraft?: (text: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState(draft ?? "");
  const tell = useRef(onDraft);
  tell.current = onDraft;
  useEffect(() => tell.current?.(text), [text]);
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

  // A part of a name: the companies on Merlin it could be, asked once per text after a short pause. A website asks too:
  // the company on file at that website.
  const nameQ = !host ? text.trim().toLowerCase() : "";
  const fileQ = host ?? nameQ;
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
    if (fileQ.length < 3 || fileRef.current[fileQ]) return;
    const t = setTimeout(() => void askFile(fileQ), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileQ]);

  // Still asking Merlin (the companies on file, or a website's own name): the "add it" row waits for the answer.
  const waiting = (fileQ.length >= 3 && !Array.isArray(onFile[fileQ])) || (!!host && siteName[host] === undefined && !suggestCompanies(host).length);
  const options = useMemo<Option[]>(() => {
    const all = fieldOptions({ text, host, onFile: fileQ ? onFile[fileQ] : null, known, directory: suggestCompanies(text.trim()), siteName: host ? siteName[host] || nameFromHost(host) : null, waiting });
    return wall ? [...all.filter((o) => !isTyped(o)).slice(0, 3), ...all.filter(isTyped)] : all;
  }, [text, known, host, siteName, fileQ, onFile, waiting, wall]);

  useEffect(() => (setAt(0), setAsk(false)), [text]);

  const pick = (o: CompanyValue) => {
    onChange({ name: o.name.trim(), website: o.website, ...(o.id ? { id: o.id } : {}) });
    setText("");
    setOpen(false);
    setAsk(false);
  };
  /**
   * Leaving the field with words in it keeps them: the company on file it is (its exact name or website, any case, with
   * or without www; a name that only starts one the member can see is asked about, never guessed), else what was typed.
   * It waits for Merlin's answer when that is still on its way, so a quick Tab or Enter never makes a second company.
   * A locked company is never picked for them: their own words stand, and its whole name finds it by name on the server.
   */
  const settle = async () => {
    const q = text.trim();
    if (q.length < 2) return;
    // The typed name is a company on file the member can see, or its website: that company, never a second one.
    const exact = options.find((o) => fold(o.name) === fold(q) || (host && o.website === host));
    if (exact) return pick(exact);
    if (host) {
      // The company on file at that website, once Merlin answers, never a second one.
      const at = namedOnFile(await askFile(host))[0];
      if (at) return pick({ id: at.id, name: at.name!, website: at.website ?? host });
      return pick({ name: siteName[host] || nameFromHost(host), website: host });
    }
    const nq = q.toLowerCase();
    if (nq.length >= 3) {
      const on = settleOnFile(namedOnFile(await askFile(nq)));
      if (on && "pick" in on) return pick({ id: on.pick.id, name: on.pick.name!, website: on.pick.website });
      if (on) return (setAsk(true), setOpen(true));
    }
    pick({ name: q, website: null });
  };

  /**
   * Enter before Merlin answered: the same pick Enter makes once it has, the best company by name for what was typed
   * (on Merlin first), else the words themselves. Never a row the member could not have read.
   */
  const enterLate = async () => {
    const q = text;
    const list = await askFile(nameQ);
    const best = fieldOptions({ text: q, host: null, onFile: list, known, directory: suggestCompanies(q.trim()) })[0];
    if (best) pick(best);
  };

  if (value) {
    return (
      <span className="cf-picked">
        {value.locked ? (
          <span className="cf-lock" aria-hidden>
            <IconLock size={14} />
          </span>
        ) : (
          <CompanyLogo name={value.name} domain={value.website} seed={value.id} bySite />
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
  const show = (open || wall) && options.length > 0;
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
        onBlur={() => setTimeout(() => (setOpen(false), wall ? undefined : void settle()), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), setOpen(true), setAt((i) => Math.min(i + 1, options.length - 1)));
          else if (e.key === "ArrowUp") (e.preventDefault(), setAt((i) => Math.max(i - 1, 0)));
          else if (e.key === "Enter") {
            e.preventDefault();
            // Merlin's answer for this name is still on its way: wait for it, so Enter never adds a second copy of a company on file.
            if (nameQ.length >= 3 && !Array.isArray(fileRef.current[nameQ])) void enterLate();
            else if (host && !Array.isArray(fileRef.current[host])) void settle();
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
              className={`cf-opt${i === at ? " on" : ""}${wall && isTyped(o) ? " own" : ""}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setAt(i)}
              onClick={() => pick(o)}
            >
              {wall && isTyped(o) ? (
                <>
                  <span className="cf-plus" aria-hidden="true">
                    +
                  </span>
                  <span className="cf-text">
                    <strong>Add “{o.name}”</strong>
                    <span className="cf-sub">{options.length > 1 ? "Not in the list? Add it yourself." : "Add it yourself."}</span>
                  </span>
                </>
              ) : (
                <>
                  <CompanyLogo name={o.name} domain={o.website} seed={o.id} bySite {...(wall ? { letters: 1, tint: { background: tileColor(o.name, 48), color: "#fff" } } : {})} />
                  <span className="cf-text">
                    <strong>{o.name}</strong>
                    <span className="cf-sub">{o.sub}</span>
                  </span>
                  {wall ? (
                    <span className="cf-add" aria-hidden="true">
                      Add
                    </span>
                  ) : null}
                </>
              )}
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
