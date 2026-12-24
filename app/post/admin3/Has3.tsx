"use client";

/**
 * What one person has on Merlin, in the new admin (lib/admin3.ts): the apps and files they connected, the members they are
 * connected with, and who they invited. Read from what Merlin has saved, so it holds for people who joined before any step
 * was recorded. The first two show only while Merlin may show their steps by name; invites are Admin's "Every invite".
 */
import type { ReactNode } from "react";
import type { AppOn, Person, PersonPage } from "@/lib/admin3";
import { day } from "@/lib/nyTime";
import { BrandLogo } from "../../ui/BrandLogo";
import { ServiceIcon } from "../../ui/ServiceIcon";
import { Line, PersonRow, Tab, What, plural } from "./Portal3";

const NAMES: Record<AppOn["key"], string> = { google: "Google", linkedin: "LinkedIn", csv: "Contacts file", slack: "Slack", granola: "Granola", clay: "Clay", agent: "Claude or ChatGPT" };
const FILES: ReadonlySet<AppOn["key"]> = new Set(["linkedin", "csv"]);
const brandsOf = (x: AppOn) => x.brands ?? (["claude", "chatgpt"] as const);
const nameOf = (x: AppOn) => (x.key === "agent" && x.brands ? x.brands.map((b) => (b === "claude" ? "Claude" : "ChatGPT")).join(" and ") : NAMES[x.key]);
const logo = (x: AppOn): ReactNode =>
  x.key === "csv" ? <ServiceIcon service="csv" size={20} /> : x.key === "agent" ? <span className="a3-two">{brandsOf(x).map((b) => <BrandLogo key={b} brand={b} size={x.brands?.length === 1 ? 20 : 16} named />)}</span> : <BrandLogo brand={x.key} size={20} named />;
const says = (x: AppOn) => (x.broken ? `Stopped working${x.at ? `, connected ${day(x.at)}` : ""}` : !x.on ? (FILES.has(x.key) ? "Not added" : "Not connected") : `${FILES.has(x.key) ? "File added" : "Connected"}${x.at ? ` ${day(x.at)}` : ""}`);

export function AppsCard({ apps }: { apps: AppOn[] | null }) {
  if (!apps) return null;
  const list = [...apps].sort((a, b) => Number(b.on) - Number(a.on) || Number(!!b.broken) - Number(!!a.broken));
  return (
    <article className="a3-card" data-a3-apps>
      <Tab tone="moss">Connected</Tab>
      <h2>{`${apps.filter((x) => x.on).length} of ${apps.length} connected.`}</h2>
      <ul className="a3-list">
        {list.map((x) => (
          <Line key={x.key} mark={logo(x)} title={nameOf(x)} sub={says(x)} />
        ))}
      </ul>
      <What>From what Merlin has saved now. The day is the latest time they connected it or added the file. What is inside is never shown here.</What>
    </article>
  );
}

const SHOW = 5;
/** The first few, and the rest one tap away. */
function Few({ rows }: { rows: ReactNode[] }) {
  return (
    <>
      <ul className="a3-list a3-people">{rows.slice(0, SHOW)}</ul>
      {rows.length > SHOW ? (
        <details className="a3-what">
          <summary>{`${rows.length - SHOW} more`}</summary>
          <ul className="a3-list a3-people">{rows.slice(SHOW)}</ul>
        </details>
      ) : null}
    </>
  );
}
export function LinksCard({ p, by, now }: { p: PersonPage; by: Map<string, Person>; now: number }) {
  if (!p.links) return null;
  const n = p.links.named.length + p.links.more;
  const rows = p.links.named.flatMap((x) => ((q) => (q ? [<PersonRow key={x.id} p={q} now={now} line={`Connected ${day(x.at)}`} right={null} />] : []))(by.get(x.id)));
  return (
    <article className="a3-card" data-a3-links>
      <Tab tone="moss">Connected with</Tab>
      <h2>{n ? `Connected with ${plural(n, "fractional")} on Merlin.` : "Not connected with anyone on Merlin yet."}</h2>
      {rows.length ? <Few rows={rows} /> : null}
      {p.links.more ? <p className="a3-mut">{`${p.links.more} of them can't be named yet.`}</p> : null}
      <What>Members who said yes to Connect, or joined from an invite. Google and LinkedIn contacts are never here.</What>
    </article>
  );
}
export function InvitedCard({ p, by, now }: { p: PersonPage; by: Map<string, Person>; now: number }) {
  const joined = p.invites.filter((x) => x.joined).length;
  const rows = p.invites.map((x, i) => {
    const q = x.joined ? by.get(x.joined) : undefined;
    const line = `${x.status}, ${x.how.charAt(0).toLowerCase()}${x.how.slice(1)}, ${day(x.at)}`;
    return q ? <PersonRow key={i} p={q} now={now} line={line} right={null} /> : <Line key={i} icon="mail" title={x.to} sub={line} />;
  });
  return (
    <article className="a3-card" data-a3-invited>
      <Tab tone="moss">Invited</Tab>
      <h2>{rows.length ? `Invited ${rows.length}, ${joined || "none"} joined.` : "No one invited yet."}</h2>
      {rows.length ? <Few rows={rows} /> : null}
    </article>
  );
}
