import type { Metadata } from "next";
import { headers } from "next/headers";
import "../../legal/brand";
import "../case.css";
import { clientIp, limited } from "@/lib/rateLimit";
import { casePage } from "@/lib/caseShare/store";
import { NO_LONGER, TOLD_BY, VIEW_NOTE, isPageKey, type CasePage } from "@/lib/caseShare/types";
import { withUnit } from "@/lib/evidence/types";
import { CaseDoc } from "../CaseDoc";
import { Paper } from "../Paper";
import { KitTracker, TalkButton, TalkLink } from "../KitTracker";
import { TalkForm } from "../TalkForm";
import { CaseTracker } from "../Tracker";

export const dynamic = "force-dynamic";
/** A case study shared with one prospect: never in a search index. */
export const metadata: Metadata = { title: "Case study", robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }, referrer: "no-referrer" };

function Foot() {
  return (
    <footer className="cs-foot">
      <a href="/" rel="noopener">
        Made with Merlin
      </a>
    </footer>
  );
}

function Plain({ title, line }: { title: string; line?: string }) {
  return (
    <div className="cs">
      <main className="cs-main cs-plain" data-case-off>
        <h1 className="cs-h1">{title}</h1>
        {line ? <p className="cs-p">{line}</p> : null}
      </main>
      <Foot />
    </div>
  );
}

/**
 * A case study a member shared with one prospect, /c/<token>, or /c/<client>-<buyer>-<random> with RN_PULSE_CASE (lib/caseShare/store.ts casePage).
 * Signed out. Only the case (the client named unless the member hid it) and who sent it, by name and
 * title: never their email (a two-page case study, RN_CASES, shows it), never anything else of Merlin's. Each link is one prospect's. The page
 * says the sender sees when it is opened, and reports opens, seconds on screen and sections reached
 * to Merlin itself (./Tracker.tsx): no third-party script. 60 opens a minute from one address.
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPageKey(token)) return <Plain title={NO_LONGER} />;
  const ip = clientIp(new Request("http://case.local/", { headers: await headers() }));
  if (limited(`cs-open:${ip}`, 60, 60_000) || limited(`cs-tok:${token}`, 600, 3_600_000)) return <Plain title="This page couldn't open just now" line="Try again in a few minutes." />;
  let p: CasePage = { status: "off" };
  try {
    p = await casePage(token);
  } catch (e) {
    console.error("case page could not be read", e);
    return <Plain title="This page couldn't open just now" line="Try again in a few minutes." />;
  }
  // Made with RN_CASES: the two-page case study.
  if (p.status === "ok" && p.paper && p.from)
    return (
      <main className="ppw">
        <Paper
          d={p.paper}
          foot={
            p.talk || p.form ? (
              <div className="pp-nx">
                <b>{[p.from.name, p.paper.role].filter(Boolean).join(", ")}</b>
                {p.form ? <TalkForm token={token} me={{ first: p.from.first, initials: p.from.initials, photo: p.paper.me.photo ?? "" }} form={p.form} /> : <TalkLink first={p.from.first} href={p.talk ?? ""} />}
              </div>
            ) : null
          }
        />
        <p className="ppw-note" data-view-note>
          {TOLD_BY(p.from.first)[0]}
          <br />
          {TOLD_BY(p.from.first)[1]}
        </p>
        <KitTracker token={token} />
      </main>
    );
  if (p.status !== "ok" || !p.case || !p.from) return <Plain title={NO_LONGER} />;
  const c = p.case;
  const f = p.from;
  // The new page (RN_PULSE_CASE): the same case, read top to bottom, with who sent it on top and one button.
  if (c.kit)
    return (
      <div className="cs">
        <CaseDoc c={c} f={f} talk={<TalkButton first={f.first} />} />
        <Foot />
        <KitTracker token={token} />
      </div>
    );
  const meta = [c.role, c.dates].filter(Boolean).join(" · ");
  return (
    <div className="cs">
      <main className="cs-main">
        <header className="cs-hero" data-sec="top">
          <p className="cs-eyebrow">Case study</p>
          <h1 className="cs-h1">{c.title || c.client}</h1>
          <p className="cs-client" data-client={c.named ? "named" : "hidden"}>
            <b>{c.client}</b>
          </p>
          {meta ? <p className="cs-meta">{meta}</p> : null}
          {c.workType.length ? (
            <ul className="cs-tags" aria-label="Type of work">
              {c.workType.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
        </header>

        {c.outcomes.length || c.numbers || c.took ? (
          <section className="cs-sec cs-results" data-sec="results" aria-labelledby="cs-r">
            <h2 className="cs-h2" id="cs-r">
              The results
            </h2>
            {c.outcomes.length ? (
              <ul className="cs-nums">
                {c.outcomes.map((o) => (
                  <li key={o.k} className="cs-num">
                    <span className="cs-num-k">{o.k}</span>
                    <span className="cs-num-v">
                      {o.before ? <s aria-label={`from ${withUnit(o.before, o.unit)}`}>{withUnit(o.before, o.unit)}</s> : null}
                      {o.before && o.after ? <span aria-hidden="true"> → </span> : null}
                      <b>{withUnit(o.after || o.before, o.unit)}</b>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {c.numbers ? <p className="cs-p cs-big">{c.numbers}</p> : null}
            {c.took ? <p className="cs-took">Results in {c.took}</p> : null}
          </section>
        ) : null}

        <section className="cs-sec" data-sec="problem" aria-labelledby="cs-pb">
          <h2 className="cs-h2" id="cs-pb">
            The problem
          </h2>
          <p className="cs-p">{c.problem}</p>
        </section>

        <section className="cs-sec" data-sec="did" aria-labelledby="cs-d">
          <h2 className="cs-h2" id="cs-d">
            What {f.first} did
          </h2>
          <p className="cs-p">{c.did}</p>
        </section>

        {c.quote ? (
          <section className="cs-sec cs-quote" data-sec="quote" aria-label="In their words">
            <blockquote>
              <p>&ldquo;{c.quote.text.replace(/^["“]|["”]$/g, "")}&rdquo;</p>
              {c.quote.by ? <footer>{c.quote.by}</footer> : null}
            </blockquote>
          </section>
        ) : null}

        <section className="cs-sec cs-from" data-sec="end" aria-label="Who sent this">
          <span className="cs-av" aria-hidden="true">
            {f.initials}
          </span>
          <div>
            <b className="cs-from-n">{f.name}</b>
            {f.title ? <span className="cs-from-t">{f.title}</span> : null}
          </div>
        </section>
        <p className="cs-note" data-view-note>
          {VIEW_NOTE(f.first)}
        </p>
      </main>
      <Foot />
      <CaseTracker token={token} />
    </div>
  );
}
