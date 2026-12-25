"use client";

/**
 * After "Add it to Merlin" from the search (owner, Dec 12, 2026): the company is on Merlin, and the next step is
 * one tap. "Did you work with them? Add your seat" opens the seat form at that company (AddModal, mine). Merlin is
 * made by its members, so a company new here never ends in a dead end. The logo comes from the company's own site
 * only (CompanyLogo).
 */
import { CompanyLogo, IconCheck } from "../../ui/shared";
import { Sheet } from "../ui";

export type AddedCo = {
  /** The company's public id, when the answer gave one (a company the member can open). */
  id: string | null;
  name: string;
  website: string | null;
  /** True when this tap made it; false when it was on Merlin already. */
  isNew: boolean;
  /** The server's words, when they say more than the heading (a locked company already on file). */
  note: string | null;
};

export function AddedCompany({ co, onSeat, onOpen, onClose }: { co: AddedCo; onSeat: () => void; onOpen: (() => void) | null; onClose: () => void }) {
  return (
    <Sheet title={co.isNew ? "Added to Merlin" : "Already on Merlin"} onClose={onClose} dialog className="ac-added" history={false}>
      <div className="ac-added-b" data-added-company>
        <div className="ac-added-co">
          <CompanyLogo name={co.name} domain={co.website} seed={co.id ?? co.name} size="lg" />
          <div className="ac-added-t">
            <strong>{co.name}</strong>
            <span>
              <IconCheck size={14} /> {co.isNew ? "Now on Merlin" : "On Merlin already"}
            </span>
          </div>
        </div>
        {co.note ? <p className="ac-added-note">{co.note}</p> : null}
        <h3 className="ac-added-q">Did you work with them?</h3>
        <div className="ac-added-acts">
          <button type="button" className="btn btn-lg btn-pine" onClick={onSeat} data-add-seat>
            Add your seat
          </button>
          {onOpen ? (
            <button type="button" className="btn btn-lg" onClick={onOpen}>
              Open {co.name.length > 24 ? "the company" : co.name}
            </button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
