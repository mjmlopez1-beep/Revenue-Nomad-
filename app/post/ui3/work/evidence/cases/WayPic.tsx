/** What each way makes, beside its words on the start screen (./Bank.tsx): the finished pages, or one question and its page. Only a picture. */
import { EXAMPLE } from "./example";
import { Shot } from "./Shot";

const LOOKS = ["light", "classic", "full"] as const;

export function WayPic({ of }: { of: "pages" | "questions" }) {
  return (
    <div className={`cst-wp ${of}`} aria-hidden="true">
      <div>
        {of === "pages" ? (
          LOOKS.map((look) => <Shot key={look} d={{ ...EXAMPLE, look }} h={1.36} cls={look} />)
        ) : (
          <>
            <Shot d={EXAMPLE} h={1.36} />
            <div className="cst-wq">
              <b>What did you do?</b>
              <span className="on">✓ Wrote the sales process</span>
              <span className="on">✓ Hired reps</span>
              <span>Set a weekly forecast</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
