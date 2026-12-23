import type { ClaimedSeat } from "@/lib/tableTypes";
import { Ic } from "../post/ui3/icons";

/** Set-up's done row for the seat a new member claimed on the way in (Me.claimed): its company, its title, and Done or Being checked. */
export function ClaimedSeats({ seats }: { seats: ClaimedSeat[] }) {
  return (
    <ul className="as-claimed" aria-label={seats.length === 1 ? "Your claimed seat" : "Your claimed seats"}>
      {seats.map((x) => (
        <li key={x.id} data-claimed={x.checking ? "checking" : "done"}>
          <span className="as-claimed-ic" aria-hidden>
            <Ic n={x.checking ? "eye" : "check"} />
          </span>
          <span className="as-claimed-t">
            <strong>{x.company ?? (x.facts ? `A ${x.facts.split(" · ")[0]} company` : "Your seat")}</strong>
            <span>{x.role ?? (x.fn ? `Fractional ${x.fn}` : "Fractional seat")}</span>
          </span>
          <span className={`m-chip sm ${x.checking ? "gold" : "forest"}`}>{x.checking ? "Being checked" : "Claimed"}</span>
        </li>
      ))}
    </ul>
  );
}
