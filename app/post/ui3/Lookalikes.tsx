"use client";

import { PageShell } from "./frames";

/**
 * Lookalikes in the new design ("Repeat your success", find-design/v5): pick one of your past
 * clients (the companies of your own seats), see its profile (the traits on file: industry, who it sells to, revenue,
 * size, region, the functions it hired, repeat hiring; turn one off to widen the list), the top match
 * compared trait by trait with its demand, way in and why it fits, and more companies like it with
 * how many traits they share. Every match is Find's own lookalike logic (find/lookalikes.ts): never
 * a past client and never one already in the pipeline. Counts are traits shared of the traits on
 * file, never a percentage.
 *
 * It is Crystal Ball's view since 2026-12-15 (owner: Find retired, Lookalikes moved), with a company box
 * (LikeSearch.tsx) so any company the member has in mind can be the one to match; past clients stay the default.
 */
import { useMemo, useState, type ReactNode } from "react";
import { usePlace, usePlaceSet } from "../../ui/place";
import type { Crumb } from "../shell/Header";
import { LikeSearch } from "./LikeSearch";
import type { RadarRow } from "@/lib/radar/types";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { LIKE_TRAITS, applyFilters, likeParts, raisedTest, regionOf, repeatHirer, rowsFor, sellsToOf, shown, type CoInfo, type LikeTrait } from "../model";
import { defaultSeeds, likeFilters, profileOf, rankLike, thenFact, withoutTrait, type LikeRow } from "../find/lookalikes";
import { kindLabel, sigShown } from "../crystal/crystalModel";
import { leaderOfRec } from "@/lib/read/leaderStatus";
import { tuneGroupOf } from "@/lib/radar/tune";
import { useUi3Head } from "./head";
import { takeLikeSeed } from "./crystalView";
import { isWarm, pipeAddedToast, setWarmFocus, useCoActs, useTargets } from "./data";
import { Art } from "./illustrations";
import { Ic, type IconName } from "./icons";
import { Band, Chip, CoLogo, FitRing, RowMenu, Traits, Wait } from "./parts";
import { coLine, coName, plural, routeTypeWord } from "./model";
import { hasWayIn } from "./targetsModel";
import { oppTitle } from "./Home";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS } from "./coActs";
import { YOUR_CLIENT, clientOf, dealOf, dealWord } from "./dealState";
import { usePipeline } from "../pipelineStore";
import { CoLink } from "../CoLink";
import { openSeatView } from "../seatsPage/seatEdit";

const TRAIT: Record<LikeTrait, { l: string; ic: IconName }> = {
  industry: { l: "Industry", ic: "building" },
  sellsTo: { l: "Sells to", ic: "target" },
  revenue: { l: "Revenue", ic: "pipe" },
  employees: { l: "Size", ic: "network" },
  region: { l: "Region", ic: "pin" },
  fns: { l: "Fractional hiring", ic: "user" },
  repeat: { l: "Repeat hirer", ic: "loop" },
};
const valOf = (i: CoInfo, k: LikeTrait): string =>
  (k === "industry" ? shown(i.c.cells.industry) : k === "sellsTo" ? sellsToOf(i.c).join(", ") || null : k === "employees" ? thenFact(i, "employees") : k === "revenue" ? thenFact(i, "revenue") : k === "region" ? regionOf(i.c) : k === "fns" ? (i.fnState.hired.length ? `Hired ${i.fnState.hired.join(", ")}` : null) : repeatHirer(i) ? "Yes" : "Not yet") ??
  "Not on file";
const bandOf = (same: number, of: number) => (same >= of && of > 0 ? "Same on every trait" : same >= Math.max(2, of - 1) ? "Strong match" : same >= Math.ceil(of / 2) ? "Good match" : "Some overlap");

/** With the new rule (LikeRow.share) the word follows what the shared traits weigh, so a company with little on file never reads as the best. */
const bandFor = (r: LikeRow, of: number) =>
  r.share === undefined ? bandOf(r.shared.length, of) : r.shared.length >= of && of > 0 ? "Same on every trait" : r.share >= 0.7 ? "Strong match" : r.share >= 0.4 ? "Good match" : "Some overlap";

export function Ui3Lookalikes({ onBack, head, crumbs }: { onBack: () => void; /** Drawn first (Crystal Ball's view switch). */ head?: ReactNode; crumbs?: Crumb[] }) {
  const c = useApp();
  const me = c.me;
  useUi3Head(crumbs ?? [{ label: "Crystal Ball", href: "#", go: onBack }], "Lookalikes");
  const toast = useToast();
  const acts = useCoActs();
  const pipe = usePipeline(false).view;
  const t = useTargets();
  const seeds = useMemo(() => defaultSeeds(c.infos, me).map((id) => c.byId.get(id)).filter((i): i is CoInfo => !!i && !i.c.hidden), [c.infos, c.byId, me]);
  const [seedId, setSeedId] = usePlace<string | null>("like.seed", takeLikeSeed, { home: null });
  // A past client by default; any company the member picks in the box (LikeSearch) once they pick one.
  const seed = seeds.find((s) => s.c.id === seedId) ?? (seedId ? c.byId.get(seedId) ?? null : null) ?? seeds[0] ?? null;
  const past = !!seed && seeds.includes(seed);
  const pick = (id: string) => (setSeedId(id), setFeat(null), setOff(new Set()));
  const [off, setOff] = usePlaceSet<LikeTrait>("like.off");
  const [profOpen, setProfOpen] = usePlace<boolean>("like.profile", true);
  const [feat, setFeat] = usePlace<string | null>("like.top", null);
  const [referOf, setReferOf] = useState<string | null>(null);
  const [cmp, setCmp] = usePlace<"compare" | "opp">("like.tab", "compare");
  const [lq, setLq] = usePlace<"hire" | "warm" | "most" | "raised12" | "raised36" | null>("like.filter", null);

  // The learned profile's own rules: a client's revenue and size as of when the member worked there, and never a value they dropped.
  const dropped = me.ideal?.dropped;
  const tokens0 = useMemo(() => (seed ? profileOf([seed], dropped, !!me.like2) : []), [seed, dropped, me.like2]);
  const traits0 = useMemo(() => likeParts(tokens0).traits, [tokens0]);
  const tokens = useMemo(() => [...off].reduce((acc, k) => withoutTrait(acc, k), tokens0), [tokens0, off]);
  const of = likeParts(tokens).traits.length;
  const ranked: LikeRow[] = useMemo(() => {
    if (!seed || !of) return [];
    const rows = applyFilters(rowsFor("companies", c.infos), likeFilters(tokens), "all", "", me, true).rows;
    const hidden = new Set(me.ui3Hidden ?? []);
    return rankLike(rows, tokens, [seed], !!me.like2).filter((r) => !hidden.has(r.row.i.c.id));
  }, [seed, of, tokens, c.infos, me]);
  const byT = useMemo(() => new Map(t.rows.map((r) => [r.i.c.id, r])), [t.rows]);
  const radarOf = useMemo(() => {
    const m = new Map<string, RadarRow>();
    for (const r of [...(c.legacy.homeProps.data?.rows ?? []), ...(c.shell.radar.data?.rows ?? [])]) m.set(r.id, r);
    return m;
  }, [c.legacy.homeProps.data, c.shell.radar.data]);

  const top = ranked.find((r) => r.row.i.c.id === feat) ?? ranked[0] ?? null;
  const others = ranked.filter((r) => r !== top);
  const LQ = [
    { k: "hire" as const, l: "Hiring now", ic: "brief" as IconName, f: (r: LikeRow) => !!byT.get(r.row.i.c.id)?.role },
    { k: "warm" as const, l: "Ways in", ic: "route" as IconName, f: (r: LikeRow) => hasWayIn(byT.get(r.row.i.c.id)) },
    { k: "most" as const, l: `${Math.max(1, of - 1)}+ traits`, ic: "diamond" as IconName, f: (r: LikeRow) => r.shared.length >= Math.max(1, of - 1) },
    // Raises from SEC filings (CompanyRec.funding): a public-source fact, free.
    { k: "raised12" as const, l: "Raised in 12 months", ic: "coin" as IconName, f: (r: LikeRow) => raisedTest(12)(r.row) },
    { k: "raised36" as const, l: "Raised in 3 years", ic: "coin" as IconName, f: (r: LikeRow) => raisedTest(36)(r.row) },
  ];
  const lqf = LQ.find((x) => x.k === lq);
  const shownOthers = lqf ? others.filter(lqf.f) : others;
  const fn = me.function && me.function !== "Other" ? me.function : null;
  const seat = seed ? seed.engs.find((e) => e.yours) : null;
  const seatLine = seat ? [shown(seat.cells.role) ?? (shown(seat.cells.function) ? `Fractional ${shown(seat.cells.function)}` : "Your seat"), [shown(seat.cells.start)?.slice(0, 4), ((e) => (e && /^\d{4}/.test(e) ? e.slice(0, 4) : e || shown(seat.cells.status) === "Active" ? "now" : null))(shown(seat.cells.end))].filter((x, n, all) => !!x && all.indexOf(x) === n).join(" to ")].filter(Boolean).join(", ") : null;

  const addPipe = async (id: string) => {
    const res = await acts.addPipe(id);
    pipeAddedToast(toast, res, { id, openCompany: c.openCompany });
  };

  if (c.waiting && !c.infos.length) return <Wait line="Loading lookalikes" shape="cards" />;

  return (
    <PageShell template="list">
      <div className="u3-wrap">
        {head}
        <Band
          title={seed ? `Lookalikes of ${coName(seed)}` : "Lookalikes"}
          lede="Companies like your past clients, or any company you pick."
        />

        <div className="lk-past">
          <span className="m-sub">Your past clients</span>
          {seeds.map((s) => (
            <button key={s.c.id} type="button" className="lk-pp" aria-pressed={seed?.c.id === s.c.id} onClick={() => (setSeedId(s.c.id), setFeat(null), setOff(new Set()))}>
              <CoLogo i={s} s={28} />
              {s.c.name}
            </button>
          ))}
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => c.openSeats()}>
            <Ic n="plus" />
            Add client
          </button>
        </div>
        <LikeSearch onPick={pick} />

        {!seed ? (
          <section className="m-panel">
            <div className="empty">
              <b>Pick a company above, or add a seat you held.</b>
              <span className="m-sub">Merlin finds companies like it: same industry, size, revenue and region.</span>
              <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => c.openSeats()}>
                Add your seats
              </button>
            </div>
          </section>
        ) : (
          <div className="lk-grid">
            <div className="lk-left">
              <section className="m-panel m-tabbed deep fc">
                <p className="m-eyebrow tab">
                  <Ic n="flag" />
                  {past ? "Former client" : "Your pick"}
                </p>
                {/* The former client is one tap to its page (CoLink), and the member's seat there one tap to its editor. */}
                <CoLink id={seed.c.id} className="fc-top" label={`Open ${seed.c.name}`}>
                  <CoLogo i={seed} s={52} />
                  <div>
                    <h2 className="m-h2" style={{ color: "#fff" }}>
                      {seed.c.name}
                    </h2>
                    <p className="m-small">{coLine(seed)}</p>
                  </div>
                </CoLink>
                {seatLine && seat && (
                  <div className="fc-case">
                    <Ic n="check2" />
                    <span>
                      <b>Your seat</b>
                      <small>{seatLine}</small>
                    </span>
                    <button type="button" className="m-btn m-btn-secondary m-btn-sm fc-edit" data-edit-seat={seat.id} onClick={() => openSeatView(c.openSeats, seat.id)}>
                      Edit seat
                    </button>
                  </div>
                )}
                <Art name="harbor" className="fc-art" />
              </section>
              <section className="m-panel prof">
                <button type="button" className="prof-h" aria-expanded={profOpen} onClick={() => setProfOpen((x) => !x)}>
                  <h3 className="m-h3">The {seed.c.name} profile</h3>
                  <Ic n="down" />
                </button>
                {profOpen && (
                  <>
                    <ul className="prof-l">
                      {LIKE_TRAITS.filter((k) => traits0.includes(k)).map((k) => (
                        <li key={k}>
                          <button
                            type="button"
                            aria-pressed={!off.has(k)}
                            title={off.has(k) ? "Turn back on" : "Turn off to widen the list"}
                            onClick={() => (setOff((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; }), setFeat(null))}
                          >
                            <Ic n={TRAIT[k].ic} />
                            <span>{TRAIT[k].l}</span>
                            <b>{valOf(seed, k)}</b>
                            <i>
                              <Ic n="check" />
                            </i>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="m-small prof-n">{traits0.length ? "Turn a trait off to widen the list." : "Nothing on file at this company to match yet. Add its industry, size or revenue on its record."}</p>
                  </>
                )}
              </section>
            </div>

            <div className="lk-right">
              {!top ? (
                <section className="m-panel">
                  <div className="empty">
                    <b>No close matches.</b>
                    <span className="m-sub">{off.size ? "Turn a trait back on, or another off, in the profile." : "Turn a trait off in the profile to widen the list."}</span>
                  </div>
                </section>
              ) : (
                <TopMatch
                  r={top}
                  seed={seed}
                  of={of}
                  off={off}
                  cmp={cmp}
                  setCmp={setCmp}
                  past={past}
                  radar={radarOf.get(top.row.i.c.id) ?? null}
                  fn={fn}
                  t={byT.get(top.row.i.c.id) ?? null}
                />
              )}
              {others.length > 0 && (
                <section className="m-panel others">
                  <div className="m-panel-h">
                    <h3 className="m-h3">More companies like {seed.c.name}</h3>
                    <span className="m-small">{plural(others.length, "company", "companies")}</span>
                  </div>
                  <div className="m-panel-b" style={{ paddingBottom: 4 }}>
                    <div className="m-fchips" role="group" aria-label="Quick filters">
                      {LQ.map((x) => {
                        const n = others.filter(x.f).length;
                        return (
                          <button key={x.k} type="button" className="m-fchip" aria-pressed={lq === x.k} disabled={!n && lq !== x.k} onClick={() => setLq(lq === x.k ? null : x.k)}>
                            <Ic n={x.ic} />
                            {x.l} ({n})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <ul>
                    {shownOthers.slice(0, 30).map((r) => {
                      const i = r.row.i;
                      const tr = byT.get(i.c.id);
                      const warm = isWarm(tr?.warm);
                      return (
                        <li key={i.c.id} className="ot-li">
                          <div className="ot-row">
                            {/* The logo and name open the company's page (CoLink); the traits beside them compare it up top. */}
                            <CoLink id={i.c.id} className="ot-co" label={i.c.hidden ? "Open this company" : `Open ${coName(i)}`}>
                              <CoLogo i={i} s={40} />
                              <span className="ot-n">
                                <b>{coName(i)}</b>
                                <small>{coLine(i)}</small>
                              </span>
                            </CoLink>
                            <button type="button" className="ot-cmp" aria-label={`Compare ${coName(i)} trait by trait`} onClick={() => (setFeat(i.c.id), window.scrollTo?.({ top: 0 }), document.getElementById("tp-page")?.scrollTo({ top: 0, behavior: "smooth" }))}>
                            <span className="ot-t">
                              <Traits n={r.shared.length} of={r.of ?? of} />
                              <small>
                                {r.shared.length} of {r.of ?? of} traits match
                              </small>
                            </span>
                            <span className="m-chips m-ph-hide">
                              {tr?.role ? (
                                <Chip kind="gold" sm icon="brief">
                                  Hiring now
                                </Chip>
                              ) : warm ? (
                                <Chip kind="cobalt" sm icon="network">
                                  {routeTypeWord(tr!.warm!)}
                                </Chip>
                              ) : radarOf.get(i.c.id) ? (
                                <Chip kind="am" sm icon="trend">
                                  Emerging demand
                                </Chip>
                              ) : (
                                <Chip kind="soft" sm icon="target">
                                  No signal yet
                                </Chip>
                              )}
                            </span>
                            </button>
                          </div>
                          <div className="m-rowact">
                            {/* The one action set, in its one order (coActs.ts). */}
                            {clientOf(c.me, i.c.id) ? (
                              <span className="m-btn m-btn-done" data-co-act="pipeline">
                                <Ic n="check" />
                                {YOUR_CLIENT}
                              </span>
                            ) : tr?.inPipe ? (
                              <span className="m-btn m-btn-done" data-co-act="pipeline">
                                <Ic n="check" />
                                {dealWord(dealOf(pipe?.entries, i.c.id))}
                              </span>
                            ) : (
                              <button type="button" className="m-btn m-btn-primary" data-co-act="pipeline" disabled={acts.busy === i.c.id} onClick={() => void addPipe(i.c.id)}>
                                {CO_ACT_WORDS.pipeline}
                              </button>
                            )}
                            {/* One main button per row: Refer it opens from the three-dot menu. */}
                            {!i.c.hidden && (
                              <span data-co-act="refer">
                                <PassButton company={i.c.id} from="record" open={referOf === i.c.id} onClose={() => setReferOf(null)} />
                              </span>
                            )}
                            <RowMenu
                              label={`More for ${coName(i)}`}
                              title={coName(i)}
                              items={[
                                { icon: "team" as const, label: "Refer it to a fractional", sub: "Not your fit?", onClick: () => setReferOf(i.c.id) },
                                { icon: "layers", label: "View match details", sub: "Compare it trait by trait", onClick: () => setFeat(i.c.id) },
                                { icon: "building", label: "Explore company", sub: "Fit, need, who you know, how you get in", onClick: () => c.openCompany(i.c.id) },
                                { icon: "eye", label: i.c.following ? "Watching" : "Watch", sub: "Tell me when it moves", onClick: () => void acts.follow(i.c.id, !i.c.following) },
                              ]}
                            />
                          </div>
                        </li>
                      );
                    })}
                    {!shownOthers.length && (
                      <li className="ot-li">
                        <span className="m-sub" style={{ padding: 12 }}>
                          Nothing else with that filter.
                        </span>
                      </li>
                    )}
                  </ul>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

function TopMatch({ r, seed, of, off, cmp, setCmp, radar, fn, t, past = true }: { r: LikeRow; seed: CoInfo; of: number; off: Set<LikeTrait>; cmp: "compare" | "opp"; setCmp: (x: "compare" | "opp") => void; radar: RadarRow | null; fn: string | null; t: ReturnType<typeof useTargets>["rows"][number] | null; past?: boolean }) {
  const c = useApp();
  const i = r.row.i;
  const same = r.shared.length;
  const warm = isWarm(t?.warm) ? t!.warm : null;
  const role = t?.role ?? null;
  const grow = radar?.sigs?.find((g) => tuneGroupOf(g.kind) === "grow");
  const band = bandFor(r, of);
  // The new rule leaves out what is not on file here.
  const known = r.of ?? of;
  const lead = leaderOfRec(i.c, fn);
  const facts: { ic: IconName; b: string; s: string }[] = [
    { ic: "brief", b: role ? "Hiring now" : "Demand", s: role ? role.title : radar ? oppTitle(radar, fn, lead) : "No signal yet" },
    { ic: "team", b: warm ? routeTypeWord(warm) : "Way in", s: warm ? warm.via ?? "A way in" : t?.ways?.n ? plural(t.ways.n, "way in", "ways in") : "No path yet" },
    { ic: "trend", b: "Growth signal", s: grow ? grow.line.split(" · ")[0] : "None on file" },
    { ic: "layers", b: "Why it's a fit", s: r.why || "Shares the profile" },
  ];
  const move = `${coName(i)} ${same >= of ? "matches" : "closely matches"} ${seed.c.name}${role ? ", is hiring" : radar ? ", shows an early signal" : ""}${warm ? ", and you have a warm way in." : ". Start with a note to who decides."}`;
  return (
    <section className="m-panel tm">
      <div className="tm-h">
        <Chip kind="am" sm icon="sparkle">
          Top match
        </Chip>
        <Chip kind={same >= of - 1 ? "gold" : "soft"} sm dot>
          {band}
        </Chip>
      </div>
      <div className="tm-top">
        <CoLink id={i.c.id} className="m-co" label={i.c.hidden ? "Open this company" : `Open ${coName(i)}`}>
          <CoLogo i={i} s={56} />
          <div>
            <span className="m-name tm-name">
              <span>{coName(i)}</span>
            </span>
            <small>{coLine(i)}</small>
          </div>
        </CoLink>
        <div className="tm-fit">
          <FitRing lg am fit={{ n: same, of: known, band, what: "traits", traits: LIKE_TRAITS.filter((k) => !off.has(k) && likeParts(profileOf([seed])).traits.includes(k)).map((k) => ({ label: TRAIT[k].l, on: r.shared.includes(k), value: valOf(i, k) })) }} />
          <div>
            <b className="m-h3">
              {same} of {known} traits match
            </b>
            <span className="m-sub">
              {same >= of ? "Highly similar to " : "Similar to "}
              {seed.c.name}
            </span>
          </div>
        </div>
      </div>
      <ul className="tm-facts">
        {facts.map((f) => (
          <li key={f.b}>
            <Ic n={f.ic} />
            <span>
              <b>{f.b}</b>
              <small>{f.s}</small>
            </span>
          </li>
        ))}
      </ul>
      <div className="tm-body">
        <div className="tm-cmp">
          <div className="m-tabs" role="tablist">
            <button type="button" className="m-tab" role="tab" aria-selected={cmp === "compare"} onClick={() => setCmp("compare")}>
              How they compare
            </button>
            <button type="button" className="m-tab" role="tab" aria-selected={cmp === "opp"} onClick={() => setCmp("opp")}>
              Opportunity details
            </button>
          </div>
          {cmp === "compare" ? (
            <table className="m-compare">
              <thead>
                <tr>
                  <th>Trait</th>
                  <th>
                    <CoLink id={seed.c.id} className="th-co" label={`Open ${seed.c.name}`}>
                      <CoLogo i={seed} s={22} />
                      <span>
                        <b>{seed.c.name}</b>
                        <small>{past ? "Your former client" : "Your pick"}</small>
                      </span>
                    </CoLink>
                  </th>
                  <th>
                    <CoLink id={i.c.id} className="th-co" label={i.c.hidden ? "Open this company" : `Open ${coName(i)}`}>
                      <CoLogo i={i} s={22} />
                      <span>
                        <b>{coName(i)}</b>
                        <small>Lookalike</small>
                      </span>
                    </CoLink>
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {LIKE_TRAITS.filter((k) => likeParts(profileOf([seed])).traits.includes(k)).map((k) => {
                  const hit = r.shared.includes(k);
                  return (
                    <tr key={k} className={off.has(k) ? "off" : ""}>
                      <td>
                        <Ic n={TRAIT[k].ic} />
                        {TRAIT[k].l}
                      </td>
                      <td>{valOf(seed, k)}</td>
                      <td>{valOf(i, k)}</td>
                      <td>
                        {/* With the new rule, not on file is no miss: no mark. */}
                        {r.share !== undefined && !hit && valOf(i, k) === "Not on file" ? null : (
                          <span className={`m-check${hit ? "" : " no"}`}>
                            <Ic n={hit ? "check" : "x"} />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <ul className="sigs">
              {role && (
                <li className={role.fresh ? "new" : ""}>
                  <i />
                  <span>
                    <b>{role.title}</b>
                    <small>{[role.dated, role.rate].filter(Boolean).join(" · ")}</small>
                  </span>
                </li>
              )}
              {(radar?.sigs ?? []).map((g, k) => (
                <li key={k}>
                  <i />
                  <span>
                    <b>{sigShown(g, fn, lead).split(" · ")[0]}</b>
                    <small>{kindLabel(g.kind, fn, lead)}</small>
                  </span>
                </li>
              ))}
              {!role && !radar?.sigs?.length && (
                <li className="quiet">
                  <i />
                  <span>
                    <b>No signals yet</b>
                    <small>Watch it and Merlin tells you when it moves.</small>
                  </span>
                </li>
              )}
            </ul>
          )}
        </div>
        <aside className="m-panel m-tabbed am move">
          <p className="m-eyebrow tab am">
            <Ic n="sparkle" />
            Your move
          </p>
          <p className="mv-t">{move}</p>
          <button type="button" className="m-btn m-btn-primary" onClick={() => (warm ? (setWarmFocus(i.c.id, true), c.openPage("warm")) : c.openCompany(i.c.id))}>
            <Ic n="send" />
            {warm ? "Ask for an intro" : "See the company"}
            <Ic n="arrow" />
          </button>
        </aside>
      </div>
    </section>
  );
}
