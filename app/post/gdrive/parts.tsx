"use client";

/**
 * What every page with "Analyze Google Drive" is made of: the button (the Drive logo and "Connect", then "Pick files"), "Upload
 * files" beside it, the one question, and a file on its way. The words are lib/gdrive/words.ts.
 */
import { useId } from "react";
import type { DriveFrom } from "@/lib/gdrive/types";
import { DRIVE_UI, OFFER, READ_ASK } from "@/lib/gdrive/words";
import { BrandLogo } from "../../ui/BrandLogo";
import { HowThis } from "../HowThis";
import { CoTile } from "../ui3/work/CoTile";
import { answer, drop, retry, startDrive, upload, UPLOADS, type DriveView, type FoundClient, type Item, type SignedPay, type Word } from "./store";
import "./gdrive.css";

export { signedWithout } from "@/lib/gdrive/signed";

export const Drive = ({ size = 34 }: { size?: number }) => <BrandLogo brand="google-drive" size={size} named className="gd-logo" />;

/** The one button. `named`: what a screen reader says, "Connect" alone names nothing. */
export function DriveButton({ view, from, back, cls = "gd-b lime", go }: { view: DriveView | null; from: DriveFrom; back?: string; cls?: string; /** What the page keeps before Google opens. */ go?: () => void }) {
  const on = !!view?.connected;
  return (
    <button type="button" className={cls} data-drive={on ? "pick" : "connect"} aria-label={on ? "Pick files in Google Drive" : "Connect Google Drive"} onClick={() => (go?.(), startDrive(from, back))}>
      <span className="gd-w">
        <Drive size={18} />
      </span>
      {on ? OFFER.pick : OFFER.connect}
    </button>
  );
}
export function UploadButton({ cls = "gd-b", onFiles }: { cls?: string; onFiles?: () => void }) {
  const id = useId();
  return (
    <label className={cls} htmlFor={id} data-upload>
      {OFFER.upload}
      <input
        id={id}
        type="file"
        className="gd-file"
        accept={UPLOADS}
        multiple
        onChange={(e) => {
          const got = [...(e.target.files ?? [])];
          e.target.value = "";
          if (got.length) upload(got), onFiles?.();
        }}
      />
    </label>
  );
}
/** The offer's headline: what it is, or what happened at Google. `line`: only with the offer itself. */
export function offerSays(view: DriveView | null, word: Word | null): { title: string; line: string | null } {
  if (word === "none") return { title: OFFER.none, line: null };
  if (word === "failed") return { title: OFFER.failed, line: null };
  if (word === "denied") return { title: OFFER.off, line: null };
  if (view?.again) return { title: OFFER.again, line: null };
  return { title: OFFER.title, line: OFFER.line };
}

export function AskCard({ more, h: H = "h2" }: { more: string; h?: "h1" | "h2" }) {
  return (
    <section className="gd-c main" data-drive-ask>
      <span className="gd-tag">{READ_ASK.tab}</span>
      <H className="gd-h">{READ_ASK.title}</H>
      <p className="gd-l">{READ_ASK.line}</p>
      <div className="gd-a">
        <button type="button" className="gd-b lime" onClick={() => answer(true)}>
          {READ_ASK.yes}
        </button>
        <button type="button" className="gd-b" onClick={() => answer(false)}>
          {READ_ASK.no}
        </button>
      </div>
      {more ? <HowThis>{more}</HowThis> : null}
    </section>
  );
}

/** One file: what it is, or the client it became, or why it is not used and the way on. */
export function FileRow({ x, found, onType, still }: { x: Item; found?: FoundClient; onType?: () => void; /** Only what it is: nothing is read yet. */ still?: boolean }) {
  if (x.state === "found" && found)
    return (
      <li className="gd-r" data-file="found">
        <CoTile name={found.name ?? "?"} site={found.site} s={44} />
        <div>
          <b>{found.name ?? x.name}</b>
          {found.role ? <small>{found.role}</small> : null}
        </div>
        {found.pays ? <b className="gd-pay">{found.pays}</b> : null}
        <span className="gd-ok" role="img" aria-label="Read">
          ✓
        </span>
      </li>
    );
  return (
    <li className={`gd-r${x.state === "no" ? " no" : ""}`} data-file={x.state} role={x.state === "no" ? "alert" : undefined}>
      <span className="gd-k" aria-hidden="true">
        {DRIVE_UI.ext[x.kind]}
      </span>
      <div>
        <b>{x.name}</b>
        <small>{x.state === "no" ? (x.why?.short ?? x.why?.title) : still ? DRIVE_UI.kind[x.kind] : x.state === "reading" ? "Reading" : x.state === "found" ? "Read" : "Waiting"}</small>
      </div>
      {x.state === "reading" ? <span className="gd-spin" aria-hidden="true" /> : null}
      {x.state === "no" ? (
        <span className="gd-a in">
          {(x.type || x.why?.type) && onType ? (
            <button type="button" className="gd-b" onClick={() => (drop(x.id), onType())}>
              Type it in
            </button>
          ) : null}
          {x.again ? (
            <button type="button" className="gd-b" aria-label={`Try ${x.name} again`} onClick={() => retry(x.id)}>
              Try again
            </button>
          ) : null}
          <button type="button" className="gd-lk" aria-label={`Remove ${x.name}`} onClick={() => drop(x.id)}>
            Remove
          </button>
        </span>
      ) : null}
    </li>
  );
}

/** "$10.5K", over the first bar of each new amount. */
const inK = (cents: number) => (cents >= 100_000 ? `$${Number((cents / 100_000).toFixed(1))}K` : `$${Math.round(cents / 100)}`);
/** What is signed, month by month. A month with nothing signed is marked, never empty. */
export function SignedBars({ s, h = 110, head = true }: { s: SignedPay; h?: number; head?: boolean }) {
  const top = Math.max(...s.months.map((m) => m.cents), 1);
  return (
    <div className="gd-sign" data-signed={s.total}>
      {head ? (
        <>
          <small>{DRIVE_UI.signed}</small>
          <strong>{s.total}</strong>
        </>
      ) : null}
      <div className={head ? "gd-bars said" : "gd-bars"} style={{ height: h }} role="img" aria-label={`${DRIVE_UI.signed}: ${s.total}`}>
        {s.months.map((m, i) => (
          <i key={i} className={m.cents ? undefined : "no"} style={{ height: m.cents ? `${Math.max(6, (m.cents / top) * 100)}%` : "62%" }}>
            {head && m.cents !== s.months[i - 1]?.cents ? <b>{inK(m.cents)}</b> : null}
          </i>
        ))}
      </div>
      <div className="gd-mo" aria-hidden="true">
        {s.months.map((m, i) => (
          <span key={i}>{i % 3 === 0 || i === 11 ? m.short : ""}</span>
        ))}
      </div>
    </div>
  );
}
/** Months for an example: never a member's own. */
export const EXAMPLE_PAY = [10.5, 10.5, 10.5, 6.5, 6.5, 6.5, 6.5, 0, 0, 0, 0, 0];
export function exampleSigned(at = new Date()): SignedPay {
  const months = EXAMPLE_PAY.map((v, i) => {
    const d = new Date(Date.UTC(at.getFullYear(), at.getMonth() + i, 1));
    return { short: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), name: d.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }), cents: v * 100_000 };
  });
  return { total: "$57,500", months, drop: null };
}
