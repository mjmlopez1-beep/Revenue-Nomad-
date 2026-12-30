/** The pictures beside each step: the member's builder with the one thing to find lit up, and their own website. Drawn, never a photograph of an app. */
import { BrandLogo, isBrand } from "../../../../ui/BrandLogo";
import { Tick } from "../ExampleList";
import type { GuideStep } from "@/lib/visitors/siteSteps";

export const Spin = () => (
  <svg className="sl-spin" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" opacity=".22" />
    <path d="M12 3a9 9 0 0 1 9 9" />
  </svg>
);
export const Globe = ({ s = 20 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
    <path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16" />
  </svg>
);
export const BuilderLogo = ({ k, s = 22 }: { k: string | null; s?: number }) => (k && isBrand(k) ? <BrandLogo brand={k} size={s} named /> : <Globe s={s} />);

const Win = ({ k, name, children }: { k?: string | null; name: string; children: React.ReactNode }) => (
  <div className="sl-win" aria-hidden="true">
    <div className="sl-bar">
      <i /><i /><i />
      <span>
        {k && isBrand(k) ? <BrandLogo brand={k} size={16} named /> : null}
        {name}
      </span>
    </div>
    {children}
  </div>
);
const Say = ({ children, mid }: { children: React.ReactNode; mid?: boolean }) => <span className={`sl-say${mid ? " mid" : ""}`}>{children}</span>;

export function StepPic({ step, k, name, code }: { step: GuideStep; k: string | null; name: string; code: string }) {
  if (step.is === "do")
    return (
      <Win k={k} name={name}>
        <div className="sl-app">
          <div className="sl-opt"><s style={{ width: "46%" }} /></div>
          <div className="sl-opt hot">
            {step.at}
            <Say>Open this</Say>
          </div>
          <div className="sl-opt"><s style={{ width: "60%" }} /></div>
          <div className="sl-opt"><s style={{ width: "38%" }} /></div>
        </div>
      </Win>
    );
  const save = step.is === "test";
  return (
    <Win k={k} name={name}>
      <div className="sl-app">
        {save ? (
          <div className="sl-save">
            <span className="hot">
              {step.at}
              <Say>Click here</Say>
            </span>
          </div>
        ) : (
          <b>{step.at}</b>
        )}
        <div className={`sl-box${save ? "" : " hot"}`}>{save ? code : <Say mid>Paste here</Say>}</div>
      </div>
    </Win>
  );
}
export function SitePic({ host, who, what, heard }: { host: string; who: string; what: string | null; heard: boolean }) {
  return (
    <Win name={host}>
      <div className="sl-own">
        <b>{who}</b>
        {what ? <p>{what}</p> : null}
        <s style={{ width: "72%" }} />
        <s style={{ width: "54%" }} />
      </div>
      <div className={`sl-sig${heard ? "" : " wait"}`}>
        {heard ? <Tick /> : <Spin />}
        {heard ? "Merlin's code is working." : "Waiting for your website."}
      </div>
    </Win>
  );
}
