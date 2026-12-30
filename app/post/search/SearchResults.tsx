"use client";

/**
 * Every match for the top bar's search, the page Enter opens (?q=): Companies, People and Seats,
 * read from everything the member can see (searchModel.ts searchAll). The ideal client is off
 * here, and the page says so, with a switch that turns it on for this search ("Only my ideal
 * client") and back off. A company found by its exact name or website comes first. A locked
 * company is described by its free facts, never named. Nothing found: "Add it to Merlin", big (owner,
 * Dec 12, 2026; it adds the company, then asks about a seat there); a refused lookup in the server's
 * words; text that is no company at all (a page word, a state, a number) says how to find one.
 */
import { useMemo } from "react";
import type { Me } from "@/lib/tableTypes";
import { FIND_HINT } from "@/lib/tableFields";
import type { Lookup } from "./GlobalSearch";
import { notACompany } from "./pages";
import { useMore, usePlace } from "../../ui/place";
import { CompanyLogo } from "../../ui/shared";
import { icpEmpty, type CoInfo, type Row } from "../model";
import { ownMatches, ownSub, type OwnName } from "./own";
import { addTarget, companyLabel, companySub, exactCompany, exactOwn, personLine, searchAll, seatLine } from "./searchModel";
import "./search.css";

const PAGE = 20;
const NO_OWN: OwnName[] = [];

export function SearchResults({
  q,
  infos,
  me,
  found,
  finding,
  holdAdd = false,
  lookup,
  onRetry,
  own = NO_OWN,
  onOwn,
  onOpen,
  onAdd,
  onClear,
}: {
  q: string;
  infos: CoInfo[];
  me: Me;
  /** Companies found by their exact name or website for this search. */
  found: CoInfo[];
  finding?: boolean;
  /** That look-up may still find the company: no Add yet (app/ui/find.ts useAddHold). */
  holdAdd?: boolean;
  /** What the exact lookup for this search came to (nothing until one was asked). */
  lookup?: Lookup | null;
  /** Ask the lookup again (after a failure). */
  onRetry?: () => void;
  /** The companies the member typed themselves (own.ts), and the way to one that has no page. */
  own?: readonly OwnName[];
  onOwn?: (o: OwnName) => void;
  onOpen: (companyId: string, key?: string) => void;
  onAdd: (text: string) => void;
  onClear: () => void;
}) {
  const text = q.trim();
  const short = text.length > 40 ? `${text.slice(0, 40)}…` : text;
  const hasIcp = !icpEmpty(me.icp);
  const [icpOnly, setIcpOnly] = usePlace<boolean>("search.icp", false);
  const ofList = `${text}|${icpOnly}`;
  const rows = { companies: useMore("search.companies", ofList, PAGE), people: useMore("search.people", ofList, PAGE), seats: useMore("search.seats", ofList, PAGE) };
  const g = useMemo(() => searchAll(infos, text, me, icpOnly), [infos, text, me, icpOnly]);
  const everyone = useMemo(() => (icpOnly ? searchAll(infos, text, me, false) : g), [icpOnly, infos, text, me, g]);
  const extra = icpOnly ? [] : found.filter((i) => !g.companies.some((r) => r.i.c.id === i.c.id));
  const mine = icpOnly ? [] : ownMatches(own, text);
  const mineOn = mine.flatMap((o) => infos.filter((i) => i.c.id === o.company && !i.c.hidden && ![...extra, ...g.companies.map((r) => r.i)].some((x) => x.c.id === i.c.id)));
  const mineOff = mine.filter((o) => !infos.some((i) => i.c.id === o.company && !i.c.hidden));
  const companies: ({ i: CoInfo; o?: undefined; found?: boolean } | { i?: undefined; o: OwnName; found?: undefined })[] = [...extra.map((i) => ({ i, found: true })), ...mineOn.map((i) => ({ i })), ...mineOff.map((o) => ({ o })), ...g.companies.map((r) => ({ i: r.i }))];
  const n = companies.length + g.people.length + g.seats.length;
  const nAll = everyone.companies.length + extra.length + mineOn.length + mineOff.length + everyone.people.length + everyone.seats.length;
  // No company the member can see has exactly this name or website: offer to add it (searchModel.ts addTarget).
  const target = !holdAdd && !notACompany(text) && !exactCompany([...found, ...infos], text) && !exactOwn(own, text) ? addTarget(text) : null;

  const section = <T,>(key: "companies" | "people" | "seats", title: string, list: T[], row: (x: T) => React.ReactNode, keyOf: (x: T) => string) =>
    list.length ? (
      <section className="sr-sec" aria-labelledby={`sr-${key}`}>
        <h2 id={`sr-${key}`}>
          {title} <span className="num">{list.length}</span>
        </h2>
        <ul className="sr-list">
          {list.slice(0, rows[key][0]).map((x) => (
            <li key={keyOf(x)}>{row(x)}</li>
          ))}
        </ul>
        {list.length > rows[key][0] && (
          <button type="button" className="btn btn-sm btn-outline sr-more" onClick={() => rows[key][1]((n) => n + PAGE * 2)}>
            Show more {title.toLowerCase()}
          </button>
        )}
      </section>
    ) : null;
  const line = (r: Row, l: { title: string; sub: string }) => (
    <button type="button" className="sr-row" onClick={() => onOpen(r.i.c.id, r.key)}>
      <span className="gs-t">
        <span className="gs-n">{l.title}</span>
        {l.sub && <span className="gs-s">{l.sub}</span>}
      </span>
    </button>
  );

  return (
    <main className="tp-main tp-main-page sr" id="tp-page">
      <h1 className="sr-h" id="tp-h1" tabIndex={-1}>
        Results for &ldquo;{text}&rdquo;
      </h1>
      <div className="sr-scope" role="status">
        {icpOnly ? (
          <span>
            Only companies that fit your ideal client: {n} of {nAll} {nAll === 1 ? "match" : "matches"}.
          </span>
        ) : (
          <span>
            Searching every company, person and seat you can see. Your ideal client filter is off for this search.
          </span>
        )}
        {hasIcp && (
          <button type="button" className="btn btn-sm btn-outline sr-icp" aria-pressed={icpOnly} onClick={() => setIcpOnly((x) => !x)}>
            {icpOnly ? "Show everything" : "Only my ideal client"}
          </button>
        )}
      </div>
      {n === 0 ? (
        <div className="sr-none">
          {finding ? (
            <p>Looking for a company named &ldquo;{short}&rdquo;&hellip;</p>
          ) : icpOnly && nAll > 0 ? (
            <p>{`Nothing that fits your ideal client matches "${short}". ${nAll} ${nAll === 1 ? "match is" : "matches are"} outside it.`}</p>
          ) : lookup?.error ? (
            <p role="alert">{lookup.error}</p>
          ) : target ? null : (
            <p>{FIND_HINT}</p>
          )}
          <div className="sr-acts">
            {icpOnly && nAll > 0 ? (
              <button type="button" className="btn btn-sm btn-pine" onClick={() => setIcpOnly(false)}>
                Show everything
              </button>
            ) : target ? (
              <button type="button" className="btn btn-lg btn-pine sr-add" onClick={() => onAdd(text)}>
                Add {target.company.length > 40 ? `${target.company.slice(0, 40)}…` : target.company} to Merlin
              </button>
            ) : null}
            {/* The look-up failed: it can be asked again, and the company can still be added. */}
            {!(icpOnly && nAll > 0) && lookup?.retry && onRetry ? (
              <button type="button" className="btn btn-sm btn-outline" onClick={onRetry}>
                Try again
              </button>
            ) : null}
            <button type="button" className="btn btn-sm btn-outline" onClick={onClear}>
              Clear search
            </button>
          </div>
        </div>
      ) : (
        <>
          {section(
            "companies",
            "Companies",
            companies,
            (x) =>
              x.i ? (
                <button type="button" className="sr-row" onClick={() => onOpen(x.i.c.id)}>
                  <CompanyLogo name={x.i.c.hidden ? "" : x.i.c.name} domain={x.i.c.hidden ? null : (x.i.c.iconDomain ?? x.i.domain)} hidden={!!x.i.c.hidden} seed={x.i.c.id} />
                  <span className="gs-t">
                    <span className="gs-n">{companyLabel(x.i)}</span>
                    <span className="gs-s">{x.found ? `Found by its exact name. ${companySub(x.i)}` : companySub(x.i)}</span>
                  </span>
                </button>
              ) : (
                <button type="button" className="sr-row" onClick={() => onOwn?.(x.o)}>
                  <CompanyLogo name={x.o.name} domain={x.o.site ?? null} seed={x.o.company} bySite />
                  <span className="gs-t">
                    <span className="gs-n">{x.o.name}</span>
                    <span className="gs-s">{ownSub(x.o)}</span>
                  </span>
                </button>
              ),
            (x) => x.i?.c.id ?? `own:${x.o?.client ?? x.o?.case}`,
          )}
          {section("people", "People", g.people, (r) => line(r, personLine(r)), (r) => r.key)}
          {section("seats", "Seats", g.seats, (r) => line(r, seatLine(r)), (r) => r.key)}
        </>
      )}
    </main>
  );
}
