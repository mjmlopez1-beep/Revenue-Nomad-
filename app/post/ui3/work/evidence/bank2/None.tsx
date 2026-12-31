"use client";

/** Evidence Bank before the first case study, and "Add a case study" after it (RN_EVBANK): one of their own clients, the ways in, and what comes back. */
import { useState, type ReactNode } from "react";
import { BrandLogo } from "../../../../../ui/BrandLogo";
import { CONNECT_WORDS } from "@/lib/visitors/words";
import { RN_SIGNUP } from "@/lib/rnlink/model";
import type { App } from "../../../../../onboard/connectApps";
import { DriveButton, UploadButton } from "../../../../gdrive/parts";
import type { useBankDrive } from "../../../../gdrive/BankDrive";
import { seenWord } from "../../../../gdrive/store";
import { openPlans } from "../../../../Billing";
import { useAppMaybe } from "../../../../shell/pages";
import { WIc } from "../../icons";
import type * as cases from "../cases/api";
import { EXAMPLE } from "../cases/example";
import type { Seed } from "../cases/Flow";
import { Shot } from "../cases/Shot";
import { CoPic, DocMark, StarMark } from "./art";
import { Example, Hero } from "./Bits";
import "./bank2.css";

export function None({ v, gd, ask, build, fromRn, reading, noRn, onBack }: { v: cases.CasesView; gd: ReturnType<typeof useBankDrive>; ask: (seed?: Seed) => void; build: (a: App) => void; fromRn: () => void; reading: boolean; noRn: boolean; onBack?: () => void }) {
  const [apps, setApps] = useState(false);
  const known = !!useAppMaybe()?.me.rnKnown;
  const free = v.can === "one";
  const left = v.clients.filter((x) => !x.caseId);
  const cl = left[0];
  const way = (k: string, tone: string, pic: ReactNode, h: string, p: string, b: ReactNode) => (
    <li key={k} className={`evb-wy ${tone}`} data-way={k}>
      {pic}
      <h3>{h}</h3>
      <p>{p}</p>
      {b}
    </li>
  );
  const n = v.rn?.reviews ?? null;
  return (
    <div className="evb-page" data-evbank="none">
      {onBack ? (
        <button type="button" className="cst-lk cst-back" onClick={onBack}>
          <WIc n="back" /> Evidence Bank
        </button>
      ) : null}
      <Hero
        kind="start"
        say={
          <>
            {cl ? (
              <div className="evb-co">
                <CoPic co={{ id: cl.co, name: cl.name }} s={44} />
                <b>{cl.name}</b>
              </div>
            ) : null}
            <h1>{cl ? `Turn your work at ${cl.name} into a case study.` : v.cases.length ? "Turn your next client into a case study." : "Turn your best client into a case study."}</h1>
            <p>Answer 6 questions. Merlin designs the page.</p>
            <div className="evb-acts">
              <button type="button" className="evb-go" onClick={() => ask(cl ? { seatId: cl.seatId } : undefined)} data-questions>
                Start the questions
              </button>
              {cl ? (
                <button type="button" className="evb-ln" onClick={() => ask()} data-another>
                  Pick another client
                </button>
              ) : null}
            </div>
          </>
        }
        art={
          <>
            <span className="evb-tag abs">Example</span>
            <div className="evb-tilt">
              <Shot d={EXAMPLE} h={1.2} label="An example case study" />
            </div>
          </>
        }
      />
      <section className="evb-sec">
        <div className="evb-sh">
          <h2>Or start from what you have</h2>
        </div>
        <ul className="evb-g3 ways">
          {way(
            "app",
            "lime",
            <span className="evb-duo">
              <BrandLogo brand="claude" size={40} />
              <BrandLogo brand="chatgpt" size={40} />
            </span>,
            "Your past work",
            free ? "On Pro, Claude or ChatGPT finds your client stories." : "Claude or ChatGPT finds your client stories.",
            free ? (
              <button type="button" className="evb-b" onClick={() => openPlans("claude")} data-way-plans>
                See the plans
              </button>
            ) : apps ? (
              <div className="evb-two">
                <button type="button" className="evb-b" onClick={() => build("claude")} data-build="claude">
                  Use Claude
                </button>
                <button type="button" className="evb-b" onClick={() => build("chatgpt")} data-build="chatgpt">
                  Use ChatGPT
                </button>
              </div>
            ) : (
              <button type="button" className="evb-b" onClick={() => setApps(true)}>
                Use Claude or ChatGPT
              </button>
            ),
          )}
          {noRn
            ? way(
                "no-profile",
                "gold",
                <StarMark />,
                known ? CONNECT_WORDS.other : "No Revenue Nomad profile uses this email",
                known ? CONNECT_WORDS.same(v.signIn).replace(", then connect.", ", then try again.") : v.signIn,
                <a className="evb-b" href={known ? "https://www.revenuenomad.com" : RN_SIGNUP} target="_blank" rel="noopener noreferrer">
                  {known ? CONNECT_WORDS.open : "Create a profile"}
                </a>,
              )
            : v.rn
              ? way(
                  "reviews",
                  "gold",
                  <StarMark />,
                  n ? `${n} client ${n === 1 ? "review" : "reviews"}` : n === null ? "Your client reviews" : "Your profile",
                  "From your Revenue Nomad profile",
                  <button type="button" className="evb-b" disabled={reading} onClick={fromRn} data-reviews>
                    {reading ? "Reading your profile" : n === 0 ? "Use my profile" : "Use my reviews"}
                  </button>,
                )
              : null}
          {gd.on
            ? way(
                "files",
                "peach",
                <DocMark />,
                "Files in Google Drive",
                "Merlin reads only the files you pick.",
                <div className="evb-two">
                  <DriveButton view={gd.view} from="evidence" back="/?p=evidence" go={seenWord} cls="evb-b" />
                  <UploadButton cls="evb-b wh" />
                </div>,
              )
            : null}
        </ul>
      </section>
      {v.cases.length ? null : <Example h="See which companies are interested." />}
    </div>
  );
}
