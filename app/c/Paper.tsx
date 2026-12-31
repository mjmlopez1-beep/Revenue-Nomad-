/**
 * The two-page case study on screen (RN_CASES): page 1 the result, page 2 the work, drawn from lib/cases/paper.ts paperOf. One
 * component for the page a buyer opens, the member's check, the pictures in the bank and the interview's "Your page so far".
 *
 * A part with nothing in it is left out. `edit`: each line is a button that says which part was tapped (the member's check).
 */
import type { CSSProperties, ReactNode } from "react";
import type { PaperBlockData, PaperChart, PaperDoc, PaperNum } from "@/lib/cases/paper";
import { workAt } from "@/lib/cases/paper";
import { upperStart } from "@/lib/cases/words";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./paper.css";

export type PaperPart = "client" | "does" | "role" | "dates" | "head" | "sit" | "built" | "now" | "quote" | "chart" | "owned" | "steps" | "quote2" | "still" | "source" | `num${number}`;

export const paperVars = (d: Pick<PaperDoc, "colors">): CSSProperties => ({ "--pc": d.colors.c, "--pa": d.colors.a, "--ps": d.colors.soft, "--pi": d.colors.ink }) as CSSProperties;

function Tap({ p, edit, on, children, cls }: { p: PaperPart; edit?: (p: PaperPart) => void; on?: PaperPart | null; children: ReactNode; cls?: string }) {
  if (!edit) return <>{children}</>;
  const go = () => edit(p);
  return (
    <div className={`pp-tap${on === p ? " on" : ""}${cls ? ` ${cls}` : ""}`} role="button" tabIndex={0} data-line={p} onClick={(e) => (e.stopPropagation(), go())} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}>
      {children}
    </div>
  );
}

export function PaperLogo({ d, cls = "pp-cg" }: { d: Pick<PaperDoc, "logo">; cls?: string }) {
  if (!d.logo) return null;
  return (
    <span className={cls}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={d.logo} alt="" />
    </span>
  );
}

function Num({ n }: { n: PaperNum }) {
  return (
    <div className={`pp-nc${(n.change ?? n.after).length > 7 ? " lo" : ""}`}>
      <small>{n.k}</small>
      <b>{n.change ?? n.after}</b>
      {n.when ? <span>{upperStart(n.when)}</span> : null}
      {n.before && !n.change ? <span>{n.was ? `${n.before} ${n.was}` : `${n.before} before`}</span> : null}
    </div>
  );
}
function One({ n }: { n: PaperNum }) {
  const long = Math.max(n.before.length, n.after.length) > 6;
  if (n.change || !n.before)
    return (
      <div className="pp-nc pp-one">
        <small>{n.k}</small>
        <div>
          <span>
            <b>{n.change ?? n.after}</b>
            {n.when ? <em>{upperStart(n.when)}</em> : null}
          </span>
        </div>
      </div>
    );
  return (
    <div className={`pp-nc pp-one${long ? " lo" : ""}`}>
      <small>{n.k}</small>
      <div>
        <span>
          <b className="was">{n.before}</b>
          <em>{n.was ? upperStart(n.was) : "Before"}</em>
        </span>
        <i aria-hidden="true">→</i>
        <span>
          <b>{n.after}</b>
          <em>{n.when ? upperStart(n.when) : "After"}</em>
        </span>
      </div>
    </div>
  );
}
function Chart({ c }: { c: PaperChart }) {
  if (c.kind === "share")
    return (
      <section className="pp-bx">
        <h3>
          {c.title}
          <span className="pp-ky">
            {(c.keys ?? []).map((k, i) => (
              <em key={k}>
                <i className={`k${i}`} />
                {k}
              </em>
            ))}
          </span>
        </h3>
        {c.rows.map((r) => (
          <div className="pp-sp" key={r.l} role="img" aria-label={`${r.l}: ${c.keys?.[0]} ${r.p}%, ${c.keys?.[1]} ${100 - r.p}%`}>
            <b>{r.l}</b>
            <div>
              {r.p > 0 ? <i className="k0" style={{ width: `${r.p}%` }}>{r.p >= 8 ? `${r.p}%` : ""}</i> : null}
              {r.p < 100 ? <i className="k1" style={{ width: `${100 - r.p}%` }}>{r.p <= 92 ? `${Math.round((100 - r.p) * 10) / 10}%` : ""}</i> : null}
            </div>
          </div>
        ))}
      </section>
    );
  const many = c.rows.length > 6;
  return (
    <section className="pp-bx">
      <h3>{c.title}</h3>
      <div className={`pp-yr${many ? " many" : ""}`} role="img" aria-label={c.rows.map((r) => `${r.l} ${r.t}`).join(", ")}>
        {c.rows.map((r, i) => (
          <div key={r.l + i} className={`${r.on ? "on" : ""}${many && i !== 0 && i !== c.rows.length - 1 && i !== c.at ? " q" : ""}`}>
            <b>{r.t}</b>
            <i style={{ "--p": r.p.toFixed(3) } as CSSProperties} />
            <small>{r.l}</small>
          </div>
        ))}
      </div>
      {c.mark && c.at !== undefined ? (
        <p className={`pp-mk${many ? " many" : ""}${c.at === 0 ? " l" : c.at >= c.rows.length - 1 ? " r" : ""}`} style={{ "--n": c.rows.length, "--at": c.at } as CSSProperties}>
          <span>
            ▲<br />
            {c.mark}
          </span>
        </p>
      ) : null}
    </section>
  );
}
function Said({ q }: { q: { text: string; by: string } }) {
  return (
    <blockquote>
      <p>“{q.text}”</p>
      {q.by ? <footer>{q.by}</footer> : null}
    </blockquote>
  );
}

/** Short labels with a sentence each, as a list. */
function Labels({ xs }: { xs: PaperDoc["list"] }) {
  return (
    <ul className="pp-lb">
      {xs.map((x, i) => (
        <li key={i}>
          <b>{x.name}</b>
          {x.detail ? <span>{x.detail}</span> : null}
        </li>
      ))}
    </ul>
  );
}

function Top({ d, n, t }: { d: PaperDoc; n: 1 | 2; t: (p: PaperPart, x: ReactNode) => ReactNode }) {
  const line = n === 1 ? d.does : d.dates;
  return (
    <header className="pp-bd">
      <div className="pp-tp">
        <span className="pp-mb">
          <span className="pp-fa">
            {d.me.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.me.photo} alt="" />
            ) : (
              <i aria-hidden="true">{d.me.initials}</i>
            )}
          </span>
          <span>
            <b>{d.me.name}</b>
            {d.me.email ? <small>{d.me.email}</small> : null}
          </span>
        </span>
        {d.role ? t("role", <span className="pp-rl">{d.role}</span>) : null}
      </div>
      {t(
        "client",
        <div className="pp-cn">
          <PaperLogo d={d} />
          <strong>{d.client}</strong>
        </div>,
      )}
      {line ? t(n === 1 ? "does" : "dates", <p>{line}</p>) : null}
    </header>
  );
}
function Foot({ d, n }: { d: PaperDoc; n: 1 | 2 }) {
  return (
    <footer className="pp-ft">
      <b>{d.me.name}</b>
      {d.me.email ? <span>{d.me.email}</span> : null}
      <span className="mm">
        <a href="/" rel="noopener">
          Made with Merlin
        </a>
        {d.pages > 1 ? <em>{`${n} of ${d.pages}`}</em> : null}
      </span>
    </footer>
  );
}

export function Paper({ d, only, edit, on, foot }: { d: PaperDoc; /** One page alone. */ only?: 1 | 2; edit?: (p: PaperPart) => void; /** The line being changed. */ on?: PaperPart | null; /** Under the last page: Talk to. */ foot?: ReactNode }) {
  const t = (p: PaperPart, x: ReactNode) => (
    <Tap p={p} edit={edit} on={on}>
      {x}
    </Tap>
  );
  const n = d.nums.length;
  const few = !n && !d.quote && !d.chart;
  const two = d.pages === 2 && only !== 1;
  return (
    <div className={`pp-doc pp-${d.look}${edit ? " edit" : ""}`} style={paperVars(d)}>
      {only === 2 ? null : (
        <article className={`pp-sheet${few ? " few" : ""}${two ? " nxt" : ""}${n === 1 && !d.chart ? " mid" : ""}`}>
          <div data-sec="top">
            <Top d={d} n={1} t={t} />
          </div>
          <div className="pp-in">
            {t("head", <h1>{d.head}</h1>)}
            {n || d.swap || d.chart ? (
              <div className="pp-res" data-sec="results">
                {n === 1 ? t("num0", <One n={d.nums[0]} />) : n ? (
                  <div className="pp-ns" style={{ "--n": n } as CSSProperties}>
                    {d.nums.map((x, i) => (
                      <Tap key={i} p={`num${i}`} edit={edit} on={on}>
                        <Num n={x} />
                      </Tap>
                    ))}
                  </div>
                ) : null}
                {d.swap ? t("now", (
                  <div className="pp-sw">
                    <div>
                      <small>Before</small>
                      <b>{d.swap[0]}</b>
                    </div>
                    <i aria-hidden="true">→</i>
                    <div className="on">
                      <small>After</small>
                      <b>{d.swap[1]}</b>
                    </div>
                  </div>
                )) : null}
                {d.chart ? t("chart", <Chart c={d.chart} />) : null}
              </div>
            ) : null}
            {d.sit || d.built ? (
              <div className={`pp-tw${d.sit && d.built ? "" : " one"}`}>
                {d.sit ? (
                  <section data-sec="problem">
                    <h3>The situation</h3>
                    {t("sit", <p>{d.sit}</p>)}
                  </section>
                ) : null}
                {d.built ? (
                  <section data-sec="did">
                    <h3>What {d.me.first} built</h3>
                    {t("built", d.list.length ? <Labels xs={d.list} /> : <p>{d.built}</p>)}
                  </section>
                ) : null}
              </div>
            ) : null}
            {d.quote ? <div data-sec="quote">{t("quote", <Said q={d.quote} />)}</div> : null}
            {d.src ? <p className="pp-sr">{d.src}</p> : null}
          </div>
          <Foot d={d} n={1} />
        </article>
      )}
      {!two ? null : (
        <article className="pp-sheet two" data-sec="did">
          <Top d={d} n={2} t={t} />
          <div className="pp-in">
            <h1>{workAt(d)}</h1>
            {d.more.length ? t("built", (
              <section className="pp-bx">
                <h3>More of what {d.me.first} built</h3>
                <Labels xs={d.more} />
              </section>
            )) : null}
            {d.owned.length ? t("owned", (
              <section className="pp-bx">
                <h3>What {d.me.first} owned</h3>
                <ul className="pp-ow">
                  {d.owned.map((x) => (
                    <li key={x.name}>
                      <b>{x.name}</b>
                      {x.detail ? <span>{x.detail}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>
            )) : null}
            {d.steps.length ? t("steps", (
              <section className="pp-bx rule">
                <h3>By date</h3>
                <dl>
                  {d.steps.map((x, i) => (
                    <div key={i}>
                      <dt>{x.d}</dt>
                      <dd>{x.what}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )) : null}
            {d.quote2 ? t("quote2", <Said q={d.quote2} />) : null}
            {d.still.length ? t("still", (
              <section className="pp-st">
                <h3>Still running today</h3>
                <ul>
                  {d.still.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </section>
            )) : null}
          </div>
          <Foot d={d} n={2} />
        </article>
      )}
      {foot}
    </div>
  );
}

/** The same case as one block, in a proposal. */
export function PaperBlock({ d, href }: { d: PaperBlockData; href?: string }) {
  return (
    <section className="pp-blk" style={paperVars(d)} data-case-block>
      <header>
        <PaperLogo d={d} />
        <strong>{d.client}</strong>
        {d.role ? <span>{d.role}</span> : null}
      </header>
      <div>
        <h3>{d.head}</h3>
        {d.nums.length ? (
          <div className="pp-ns" style={{ "--n": d.nums.length } as CSSProperties}>
            {d.nums.map((x, i) => (
              <Num key={i} n={x} />
            ))}
          </div>
        ) : null}
        {d.quote ? (
          <p className="pp-bq">
            “{d.quote.text}”{d.quote.by ? <small>{d.quote.by}</small> : null}
          </p>
        ) : null}
        {href ? (
          <a href={href} target="_blank" rel="noopener">
            Read the full case study ›
          </a>
        ) : null}
      </div>
    </section>
  );
}
