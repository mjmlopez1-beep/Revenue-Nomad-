"use client";

/**
 * Every member, for admins (Pilot metrics, below the Members card): who signed up, who is active, who went quiet,
 * who churned (lib/adminMembers.ts, app/api/admin/members). Filter chips with counts, a name or email search,
 * newest joined first, 25 at a time with Show more. A short card each on a phone, a table on a wider screen.
 * Closed accounts show the close date only. No export.
 */
import { useEffect, useMemo, useState } from "react";
import type { MemberRow, MemberStatus, MembersList } from "@/lib/adminMembers";
import { Avatar } from "../ui/Avatar";

const API = "/api/admin/members";
export const MEMBERS_PAGE = 25;

type Filter = MemberStatus | "all" | "pro" | "trial" | "free" | "never";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "active", label: "Active" },
  { key: "quiet", label: "Quiet" },
  { key: "inactive", label: "Inactive" },
  { key: "churned", label: "Churned" },
  { key: "closed", label: "Closed" },
];
/** The admin portal's chips (app/post/admin2): by plan, and members who never opened a company (the portal's flags). */
const MORE: { key: Filter; label: string; ok: (r: MemberRow, flags?: Flags) => boolean }[] = [
  { key: "pro", label: "Pro", ok: (r) => r.plan === "Pro" || r.plan === "Ultra" },
  { key: "trial", label: "Trial", ok: (r) => r.plan === "Trial" },
  { key: "free", label: "Free", ok: (r) => r.plan === "Free" || r.plan === "Paused" },
  { key: "never", label: "Never opened a company", ok: (r, f) => r.status !== "closed" && !!f && f[r.id]?.opened === false },
];
type Flags = Record<string, { opened: boolean }>;
const STATUS_WORD: Record<MemberStatus, string> = { new: "New", active: "Active", quiet: "Quiet", inactive: "Inactive", churned: "Churned", closed: "Closed" };

const n0 = (n: number) => n.toLocaleString("en-US");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const joinedWord = (r: MemberRow) => (r.joined ? day(r.joined) : "First list");
const lastWord = (r: MemberRow) => (r.lastActive ? day(r.lastActive) : "Never");
const norm = (x: string) => x.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();

function Status({ s }: { s: MemberStatus }) {
  return <span className={`chip tp-mb-st tp-mb-st-${s}`}>{STATUS_WORD[s]}</span>;
}

/** `onOpen`: a member's name opens their page in the admin portal. `flags`: the portal's per-member flags (Never opened a company). */
export function MembersListCard({ onOpen, flags }: { onOpen?: (memberId: string) => void; flags?: Flags } = {}) {
  const [data, setData] = useState<MembersList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(MEMBERS_PAGE);

  useEffect(() => {
    let live = true;
    void (async () => {
      const r = await fetch(API, { headers: { accept: "application/json" } }).catch(() => null);
      const j = (await r?.json().catch(() => null)) as (MembersList & { error?: string }) | null;
      if (!live) return;
      if (!r?.ok || !j?.rows) setError(j?.error ?? "The list didn't load. Refresh the page.");
      else setData(j);
    })();
    return () => {
      live = false;
    };
  }, []);

  const want = norm(q);
  const rows = useMemo(() => {
    if (!data) return [];
    const more = MORE.find((m) => m.key === filter);
    return data.rows.filter((r) => (filter === "all" || (more ? more.ok(r, flags) : r.status === filter)) && (!want || (r.name !== null && (norm(r.name).includes(want) || norm(r.email ?? "").includes(want)))));
  }, [data, filter, want, flags]);
  const moreCount = (k: Filter) => (data ? data.rows.filter((r) => MORE.find((m) => m.key === k)!.ok(r, flags)).length : 0);
  const nameOf = (r: MemberRow) =>
    onOpen ? (
      <button type="button" className="tp-mb-name tp-mb-open" title={r.name ?? undefined} onClick={() => onOpen(r.id)} data-members-open>
        {r.name}
      </button>
    ) : (
      <span className="tp-mb-name">{r.name}</span>
    );
  const page = rows.slice(0, shown);
  const pick = (f: Filter) => {
    setFilter(f);
    setShown(MEMBERS_PAGE);
  };

  return (
    <section className="tp-card tp-pm-card tp-pm-span6 tp-mb" data-members-list>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">Every member</h2>
      </div>
      {error && (
        <p className="tp-small muted" role="status">
          {error}
        </p>
      )}
      {data && (
        <>
          <div className="tp-mb-chips" role="group" aria-label="Show members">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`chip tp-chipbtn tp-mb-chip${filter === f.key ? " chip-on" : ""}`}
                aria-pressed={filter === f.key}
                onClick={() => pick(f.key)}
                data-members-chip={f.key}
              >
                {f.label} <span className="num tp-mb-chip-n">{n0(data.counts[f.key as MemberStatus | "all"])}</span>
              </button>
            ))}
            {onOpen
              ? MORE.filter((m) => m.key !== "never" || !!flags).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`chip tp-chipbtn tp-mb-chip${filter === f.key ? " chip-on" : ""}`}
                    aria-pressed={filter === f.key}
                    onClick={() => pick(f.key)}
                    data-members-chip={f.key}
                  >
                    {f.label} <span className="num tp-mb-chip-n">{n0(moreCount(f.key))}</span>
                  </button>
                ))
              : null}
          </div>
          <label className="tp-tm-field tp-mb-find">
            <span className="tp-small">Name or email</span>
            <input
              className="input"
              type="search"
              value={q}
              placeholder="Ana Ruiz or ana@example.com"
              autoComplete="off"
              maxLength={120}
              onChange={(e) => {
                setQ(e.target.value);
                setShown(MEMBERS_PAGE);
              }}
              data-members-search
            />
          </label>
          {rows.length === 0 ? (
            <p className="tp-small muted tp-mb-empty">{want ? `No member matches "${q.trim()}".` : "No members here yet."}</p>
          ) : (
            <>
              <ul className="tp-mb-cards" aria-label="Members">
                {page.map((r) =>
                  r.status === "closed" ? (
                    <li key={r.id} className="tp-mb-card tp-mb-closed">
                      <div className="tp-mb-card-top">
                        <span className="tp-mb-name">Closed account</span>
                        <Status s="closed" />
                      </div>
                      <span className="tp-mb-line">Closed {day(r.closedAt!)}</span>
                    </li>
                  ) : (
                    <li key={r.id} className="tp-mb-card">
                      <div className="tp-mb-card-top">
                        <Avatar name={r.name!} id={r.id} s={36} label="" />
                        <div className="tp-mb-who">
                          {nameOf(r)}
                          <span className="tp-mb-line" title={r.email ?? undefined}>
                                  {r.email}
                                </span>
                        </div>
                        <Status s={r.status} />
                      </div>
                      <span className="tp-mb-line">
                        {r.plan}
                        {r.joined ? ` · Joined ${day(r.joined)}` : ""} · Last seen {lastWord(r)}
                      </span>
                      <span className="tp-mb-line">
                        {r.via} · {r.onboarded ? "Onboarded" : "Not onboarded"}
                      </span>
                    </li>
                  ),
                )}
              </ul>
              <div className="tp-mb-tablewrap">
                <table className="tp-mb-table">
                  <thead>
                    <tr>
                      <th scope="col">Member</th>
                      <th scope="col">Status</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Joined</th>
                      <th scope="col">How they joined</th>
                      <th scope="col">Onboarded</th>
                      <th scope="col">Last seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((r) =>
                      r.status === "closed" ? (
                        <tr key={r.id} className="tp-mb-closed">
                          <td>
                            <span className="tp-mb-name">Closed account</span>
                          </td>
                          <td>
                            <Status s="closed" />
                          </td>
                          <td colSpan={5} className="muted">
                            Closed {day(r.closedAt!)}
                          </td>
                        </tr>
                      ) : (
                        <tr key={r.id}>
                          <td>
                            <div className="tp-mb-member">
                              <Avatar name={r.name!} id={r.id} s={32} label="" />
                              <div className="tp-mb-who">
                                {nameOf(r)}
                                <span className="tp-mb-line" title={r.email ?? undefined}>
                                  {r.email}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <Status s={r.status} />
                          </td>
                          <td>{r.plan}</td>
                          <td className="num">{joinedWord(r)}</td>
                          <td>{r.via}</td>
                          <td>{r.onboarded ? "Yes" : "No"}</td>
                          <td className="num">{lastWord(r)}</td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              <div className="tp-mb-more">
                <span className="tp-small muted" data-members-showing>
                  Showing {n0(page.length)} of {n0(rows.length)}
                </span>
                {page.length < rows.length && (
                  <button type="button" className="btn btn-sm" onClick={() => setShown((n) => n + MEMBERS_PAGE)} data-members-more>
                    Show more
                  </button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
