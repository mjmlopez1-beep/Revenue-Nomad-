"use client";

/** The pictures on Home's step cards: what each step gets the member, with made-up companies, people and numbers. */
import type { ReactNode } from "react";
import { NomadSvg } from "../../../ui/Avatar";
import { ServiceIcon, SlackMark, type Service } from "../../../ui/ServiceIcon";
import { FITS_WORDS } from "@/lib/visitors/words";
import type { PathKey } from "../../stepAsks";
import { Ic } from "../icons";

/** Each mark: its ground, its line and the line's color. */
const MARKS = {
  "Birchwell Software": ["#1c3faa", "M9 6.5v11h4.2a3 3 0 0 0 0-6H9", "#fff"],
  "Alderbrook Labs": ["#3e5b1e", "M7 17.5l5-11 5 11M9 14h6", "#fff"],
  "Harborline Data": ["#2a1b5c", "M6 9c3-3 6 3 12 0M6 15c3-3 6 3 12 0", "#c7b3ff"],
  "Coppervale Health": ["#6b2a14", "M16 8.5a5 5 0 1 0 0 7", "#ffb38a"],
  "Norwood Dental": ["#0b4f55", "M8 17V7l8 10V7", "#7fe3dc"],
  "Kestrel Bio": ["#7a1743", "M6 17l12-10M9 8l8-1-1 8", "#ff9ec4"],
  "Pinecrest Labs": ["#7a2a00", "M12 6l6 11H6z", "#ffa873"],
  "Juniper Field": ["#8a3b12", "M14.5 6.5v7.5a3.5 3.5 0 0 1-7 0", "#fff"],
  "Dunmere Freight": ["#12263f", "M5.5 15.5h13M8 11.5h8M10.5 7.5h3", "#ffd23f"],
} as const;
export type MadeUp = keyof typeof MARKS;
export function Mark({ n, s = 40 }: { n: MadeUp; s?: number }) {
  const [bg, d, ink] = MARKS[n];
  return (
    <svg className="stp-mark" viewBox="1.5 1.5 21 21" width={s} height={s} aria-hidden focusable="false">
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill={bg} />
      <path d={d} fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
const FACE = { Renee: 0, Marcus: 9, Priya: 14, Dana: 23 } as const;
const Face = ({ n, s = 40 }: { n: keyof typeof FACE; s?: number }) => (
  <span className="stp-face" style={{ width: s, height: s }}>
    <NomadSvg n={FACE[n]} px={s} />
  </span>
);
const Fits = () => (
  <small className="stp-fits">
    <Ic n="check" />
    {FITS_WORDS}
  </small>
);
const Row = ({ pic, a, z, end }: { pic: ReactNode; a: string; z: ReactNode; end?: string }) => (
  <div className="stp-row">
    {pic}
    <span>
      <b>{a}</b>
      {typeof z === "string" ? <small>{z}</small> : z}
    </span>
    {end ? <em>{end}</em> : null}
  </div>
);

function Start() {
  const src: [ReactNode, string][] = [
    [<ServiceIcon key="l" service={"linkedin" as Service} size={24} />, "LinkedIn contacts"],
    [<ServiceIcon key="g" service={"google" as Service} size={24} />, "Google Contacts"],
    [<Ic key="p" n="brief" />, "Past clients"],
  ];
  const fit: [MadeUp, keyof typeof FACE][] = [["Birchwell Software", "Renee"], ["Alderbrook Labs", "Marcus"], ["Harborline Data", "Priya"]];
  return (
    <div className="stp-start">
      <div className="stp-src">
        {src.map(([i, t]) => (
          <span key={t} className="stp-card">
            {i}
            {t}
          </span>
        ))}
      </div>
      <svg viewBox="0 0 60 200" preserveAspectRatio="none" className="stp-in">
        <path d="M2 32C34 32 26 100 58 100M2 100H58M2 168C34 168 26 100 58 100" />
      </svg>
      <div className="stp-card stp-fit">
        <b>Companies that fit you</b>
        {fit.map(([n, who]) => (
          <span key={n}>
            <Mark n={n} s={36} />
            <span>
              <b>{n.split(" ")[0]}</b>
              <small>
                <Face n={who} s={20} />
                You know {who}
              </small>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
const Work = () => (
  <div className="stp-stack">
    <div className="stp-card stp-pad">
      <small>Clients you worked with</small>
      <div className="stp-chips">
        {(["Coppervale Health", "Norwood Dental", "Kestrel Bio"] as const).map((n) => (
          <span key={n} className="stp-chip">
            <Mark n={n} s={24} />
            {n.split(" ")[0]}
          </span>
        ))}
      </div>
    </div>
    <b className="stp-h">Companies like them</b>
    <div className="stp-card">
      <Row pic={<Mark n="Pinecrest Labs" />} a="Pinecrest Labs" z={<Fits />} end="Hiring now" />
      <Row pic={<Mark n="Alderbrook Labs" />} a="Alderbrook Labs" z={<Fits />} end="Raised $12M" />
    </div>
  </div>
);
const Check = () => (
  <div className="stp-card stp-pad stp-icp">
    <b>Your ideal client</b>
    {[["Industry", "Software", "Health care"], ["Size", "50 to 200 people"], ["Sells to", "Mid-market"], ["Based in", "United States"]].map(([k, ...v]) => (
      <div key={k}>
        <small>{k}</small>
        <span className="stp-chips">
          {v.map((x) => (
            <span key={x} className="stp-chip">
              {x}
            </span>
          ))}
        </span>
        <Ic n="check" />
      </div>
    ))}
  </div>
);
const Slack = () => (
  <div className="stp-card">
    <div className="stp-pad stp-slack">
      <span>
        <SlackMark size={30} />
        <span>
          <b>Merlin in Slack</b>
          <small>Today, 8:00 AM</small>
        </span>
      </span>
      <b>3 companies to target today.</b>
    </div>
    <Row pic={<Mark n="Pinecrest Labs" />} a="Pinecrest Labs is hiring a Head of Sales." z="You know Renee there" />
    <Row pic={<Mark n="Alderbrook Labs" />} a="Alderbrook Labs raised $12M." z={<Fits />} />
    <Row pic={<Mark n="Juniper Field" />} a="Juniper Field lost its VP Sales." z={<Fits />} />
  </div>
);
/** Places are parts of the picture's width, so the lines meet the faces at any size. */
function Network() {
  const ways: [keyof typeof FACE, string, number][] = [["Renee", "You worked together", 32], ["Marcus", "You met last month", 146], ["Priya", "You email every week", 260]];
  return (
    <div className="stp-map">
      <span className="stp-rings">
        <i />
        <i />
        <i />
      </span>
      <svg viewBox="0 0 100 334" preserveAspectRatio="none">
        {ways.map(([n, , y]) => (
          <g key={n}>
            <path className="to" d={`M9 146C26 146 24 ${y} 42 ${y}`} />
            <path className="in" d={`M42 ${y}C60 ${y} 61 146 79 146`} />
          </g>
        ))}
      </svg>
      <span className="stp-you" style={{ left: "9%", top: 146 }}>
        You
      </span>
      {ways.map(([n, how, y]) => (
        <span key={n} className="stp-way" style={{ left: "42%", top: y }}>
          <Face n={n} s={56} />
          <b>{n}</b>
          <small>{how}</small>
        </span>
      ))}
      <span className="stp-goal" style={{ left: "79%", top: 146 }}>
        <Mark n="Birchwell Software" s={76} />
        <b>Birchwell Software</b>
        <small>3 people you know</small>
      </span>
    </div>
  );
}
const Invite = () => (
  <div className="stp-map stp-inv">
    <svg viewBox="0 0 100 300" preserveAspectRatio="none">
      <path className="to" d="M9 150H39" />
      {[42, 150, 258].map((y) => (
        <path key={y} className="in" d={`M39 150C57 150 53 ${y} 68 ${y}`} />
      ))}
    </svg>
    <span className="stp-you" style={{ left: "9%", top: 150 }}>
      You
    </span>
    <span className="stp-way big" style={{ left: "39%", top: 150 }}>
      <Face n="Marcus" s={76} />
      <b>Marcus Bell</b>
      <small>Fractional CFO</small>
    </span>
    {(["Dunmere Freight", "Kestrel Bio", "Harborline Data"] as const).map((n, i) => (
      <span key={n} className="stp-cli" style={{ left: "68%", top: 42 + i * 108 }}>
        <Mark n={n} s={48} />
        <b>{n}</b>
      </span>
    ))}
  </div>
);
const Explore = () => (
  <div className="stp-stack">
    <div className="stp-card">
      <Row pic={<Mark n="Birchwell Software" s={48} />} a="Birchwell Software" z={<Fits />} />
    </div>
    <div className="stp-card">
      <Row pic={<span className="stp-why"><Ic n="spark" /></span>} a="Hiring a Head of Sales" z="Posted this week" end="Why now" />
      <Row pic={<Face n="Renee" />} a="Renee worked with you" z="Works there now" end="Someone you know" />
      <Row pic={<Face n="Dana" />} a="Dana Whitfield" z="COO" end="Who decides" />
    </div>
  </div>
);
const Pipe = () => (
  <div className="stp-pipe">
    {([["Target", "Birchwell Software"], ["Sent", "Dunmere Freight", "Kestrel Bio"], ["Replied", "Pinecrest Labs"], ["Won", "Norwood Dental"]] as [string, ...MadeUp[]][]).map(([t, ...cos], k) => (
      <div key={t} className={k ? undefined : "on"}>
        <b>{t}</b>
        {cos.map((n) => (
          <span key={n}>
            <Mark n={n} s={28} />
            <i>{n.split(" ")[0]}</i>
          </span>
        ))}
      </div>
    ))}
  </div>
);
const Email = () => (
  <div className="stp-card stp-pad stp-email">
    <Row
      pic={<Face n="Dana" s={60} />}
      a="Dana Whitfield"
      z={
        <small>
          <Mark n="Birchwell Software" s={20} />
          COO, Birchwell Software
        </small>
      }
    />
    <span className="stp-addr">
      <Ic n="mail" />
      dana@birchwell.example
      <Ic n="check" />
    </span>
  </div>
);
const Note = ({ out = false }: { out?: boolean }) => (
  <div className="stp-card stp-note">
    <Row pic={<Face n="Dana" />} a="Dana Whitfield" z="COO, Birchwell Software" end={out ? "Sent" : undefined} />
    <span>
      Hi Dana,
      <br />
      Renee and I worked together at Coppervale Health. <mark>I saw you are hiring a Head of Sales.</mark> I built that team there in 90 days.{out ? "" : " Open to a short call this week?"}
    </span>
  </div>
);
const Sent = () => (
  <div className="stp-stack">
    <Note out />
    <div className="stp-card stp-back">
      <Row pic={<Face n="Dana" />} a="Dana replied" z="Thursday works. Send me a time." />
    </div>
  </div>
);

export const STEP_PIC: Record<PathKey, () => ReactNode> = { start: Start, work: Work, check: Check, slack: Slack, network: Network, invite: Invite, explore: Explore, pipeline: Pipe, unlock: Email, draft: () => <Note />, sent: Sent };
