/**
 * The look the public Privacy Policy (app/privacy) and Terms of Service (app/terms) share: the
 * claim and data pages' top bar and card (app/claim/claim.css, app/data/data.css), a line with the
 * effective date and version, a short contents list, and links to the other public pages. Phone
 * first. Not a route: app/legal has no page. Its styles are imported by each page.tsx (app/legal/styles.ts),
 * so the checks can import this file.
 */
import type { ReactNode } from "react";
import { POLICY } from "@/lib/policy/core";
import { Brand } from "../ui/shared";

/**
 * The day a document took effect (ISO) and how it reads. Bump the versions with any change. A Privacy Policy that covers only
 * people who join from its day on (lib/policy/core.ts) has a day of its own, and PRIVACY_BEFORE stays readable at /privacy?v=.
 */
export const LEGAL_EFFECTIVE = "2026-12-15";
export const LEGAL_EFFECTIVE_WORDS = "December 15, 2026";
export const PRIVACY_VERSION = POLICY.version;
export const PRIVACY_BEFORE = POLICY.before.version;
/** The day Privacy 1.7 last had a line added that names something Merlin already does: shown beside its effective date. The version, what members agreed to, stays. */
export const PRIVACY_UPDATED = "2026-12-24";
export const PRIVACY_UPDATED_WORDS = "December 24, 2026";
/**
 * The Terms change on their own day: 1.6, what a member shares or publishes of a case study is theirs to answer for, and how a new
 * version is posted. It starts with Privacy 1.12.
 */
export const TERMS_EFFECTIVE = "2027-01-01";
export const TERMS_EFFECTIVE_WORDS = new Date(`${TERMS_EFFECTIVE}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
export const TERMS_VERSION = "1.6";

/** Where people write to Revenue Nomad: RN_SUPPORT_EMAIL, read when the page is served. Null when it isn't set. */
export function supportAddress(): string | null {
  const v = String(process.env.RN_SUPPORT_EMAIL ?? "").trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v) ? v : null;
}

/** "Write to us at support@..." or, with no address set, the way the data page says it. */
export function ContactLine({ support, subject }: { support: string | null; subject: string }) {
  return support ? (
    <>
      Write to us at <a href={`mailto:${support}?subject=${encodeURIComponent(subject)}`}>{support}</a>.
    </>
  ) : (
    <>
      Write to us from <a href="https://revenuenomad.com">revenuenomad.com</a>.
    </>
  );
}

export type Part = { id: string; title: string; body: ReactNode };

export function LegalShell({ title, version, effective, updated, note, intro, parts, other }: { title: string; version: string; /** Its day, if not LEGAL_EFFECTIVE. */ effective?: { day: string; words: string; /** Still to come: "Starts", not "Effective". */ soon?: boolean }; /** The day a line was last added, after the effective date. */ updated?: { day: string; words: string }; /** One line under the date. */ note?: ReactNode; intro: ReactNode; parts: Part[]; other: { href: string; label: string } }) {
  const { day, words, soon = false } = effective ?? { day: LEGAL_EFFECTIVE, words: LEGAL_EFFECTIVE_WORDS };
  return (
    <div className="cl">
      <header className="cl-top">
        <a className="cl-brand" href="/" aria-label="Merlin, by Revenue Nomad">
          <Brand dark size={36} />
        </a>
      </header>
      <main className="cl-main df-main">
        <article className="cl-card df-card lg-card">
          <h1 className="cl-h">{title}</h1>
          <p className="lg-meta">
            {soon ? "Starts" : "Effective"} <time dateTime={day}>{words}</time> · Version {version}
            {updated ? (
              <>
                {" "}
                · Updated <time dateTime={updated.day}>{updated.words}</time>
              </>
            ) : null}
          </p>
          {note ? <p className="cl-p lg-note">{note}</p> : null}
          {intro}
          <nav className="lg-toc" aria-label="On this page">
            <ol>
              {parts.map((p) => (
                <li key={p.id}>
                  <a href={`#${p.id}`}>{p.title}</a>
                </li>
              ))}
            </ol>
          </nav>
          {parts.map((p) => (
            <section key={p.id} className="df-sec lg-sec" id={p.id} aria-labelledby={`${p.id}-h`}>
              <h2 className="df-h" id={`${p.id}-h`}>
                {p.title}
              </h2>
              {p.body}
            </section>
          ))}
          <nav className="lg-foot" aria-label="Merlin's public pages">
            <a href={other.href}>{other.label}</a>
            <a href="/data">Where your data goes</a>
            <a href="/remove">Remove my name</a>
            <a href="/">Open Merlin</a>
          </nav>
        </article>
      </main>
    </div>
  );
}
