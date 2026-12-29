/**
 * The case study page itself (RN_PULSE_CASE): who sent it, the result in one headline, its numbers, what was wrong, what they
 * did, and the client's own words. Used by the public page and by the member's preview, so both are one page.
 *
 * Every number is the member's, and the page says so. "Reviewed by" shows only over a review from Revenue Nomad.
 */
import type { ReactNode } from "react";
import { TOLD_BY, reviewedLine, type CasePage } from "@/lib/caseShare/types";
import "./caseDoc.css";

/** Words past this many characters start folded, at the end of a sentence. */
const FOLD = 420;
function Words({ t }: { t: string }) {
  if (t.length <= FOLD + 120) return <p>{t}</p>;
  const head = t.slice(0, FOLD);
  const cut = Math.max(head.lastIndexOf(". "), head.lastIndexOf(".\n"), head.lastIndexOf("! "));
  const at = cut > 160 ? cut + 1 : head.lastIndexOf(" ");
  return (
    <>
      <p>{t.slice(0, at)}</p>
      <details>
        <summary>Read more</summary>
        <p>{t.slice(at).trim()}</p>
      </details>
    </>
  );
}

export function CaseDoc({ c, f, talk }: { c: NonNullable<CasePage["case"]>; f: NonNullable<CasePage["from"]>; talk: ReactNode }) {
  const kit = c.kit!;
  const wins = kit.wins ?? [];
  const long = kit.big.some((b) => b.n.length > 7);
  const by = kit.review ? reviewedLine(kit.review) : (c.quote?.by ?? "");
  return (
    <main className="cd">
      <header className="cd-top" data-sec="top">
        <div className="cd-who">
          {f.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.photo} alt="" width={52} height={52} />
          ) : (
            <span aria-hidden="true">{f.initials}</span>
          )}
          <div>
            <b>{f.name}</b>
            {f.title ? <small>{f.title}</small> : null}
          </div>
        </div>
        <h1>{c.title || c.client}</h1>
        {kit.lead ? <p className="cd-lead">{kit.lead}</p> : null}
        <p className="cd-client" data-client={c.named ? "named" : "hidden"}>
          {[c.client, c.dates].filter(Boolean).join(" · ")}
        </p>
        {kit.big.length ? (
          <ul className={`cd-nums${long || kit.big.length === 1 ? " wide" : ""}`} data-sec="results">
            {kit.big.map((b) => (
              <li key={`${b.n} ${b.k}`}>
                <b>{b.n}</b>
                {b.k}
                {b.d ? <small>{b.d}</small> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </header>
      <div className="cd-body">
        {kit.words || c.took ? (
          <section data-sec="results">
            <h2>Results</h2>
            {kit.words ? <Words t={kit.words} /> : null}
            {c.took ? <p>Results in {c.took}</p> : null}
          </section>
        ) : null}
        {c.problem ? (
          <section data-sec="problem">
            <h2>Before</h2>
            <Words t={c.problem} />
          </section>
        ) : null}
        {c.did || wins.length ? (
          <section data-sec="did">
            <h2>What {f.first} did</h2>
            {c.did ? <Words t={c.did} /> : null}
            {wins.length ? (
              <ul className="cd-wins">
                {wins.map((w) => (
                  <li key={w.what}>
                    <b>{w.what}</b>
                    {w.detail ? <small>{w.detail}</small> : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
        {c.quote ? (
          <section className="cd-rev" data-sec="quote" data-reviewed={kit.review ? "" : undefined}>
            <blockquote>&ldquo;{c.quote.text.replace(/^["“]|["”]$/g, "")}&rdquo;</blockquote>
            {by ? <p>{by}</p> : null}
            {kit.review?.again ? <p className="cd-again">Would hire {f.first} again</p> : null}
          </section>
        ) : null}
        <div data-sec="end">
          {talk}
          <p className="cd-foot" data-view-note>
            {TOLD_BY(f.first)[0]}
            <br />
            {TOLD_BY(f.first)[1]}
          </p>
        </div>
      </div>
    </main>
  );
}
