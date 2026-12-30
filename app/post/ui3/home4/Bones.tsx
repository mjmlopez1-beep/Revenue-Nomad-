"use client";

/** The new Home while it is on its way: the same four parts, each at its own size, so nothing moves when it lands. */
import "../coCards.css";
import "./home4.css";

export function Home4Bones() {
  return (
    <div className="h4 wait" role="status" aria-busy="true" aria-label="Loading your day" data-day-loading>
      <div className="h4-hero" aria-hidden="true">
        <div className="h4-say">
          <i className="h4-bn a" />
          <i className="h4-bn b" />
          <i className="h4-bn c" />
        </div>
        <div className="h4-art" />
      </div>
      <div aria-hidden="true">
        <div className="h4-head">
          <i className="h4-bn b" />
        </div>
        <ul className="h4-cos">
          {[0, 1, 2, 3, 4].map((k) => (
            <li key={k} className="h4-c" />
          ))}
        </ul>
      </div>
      <div className="h4-two" aria-hidden="true">
        <div className="h4-t trail" />
        <div className="h4-t map" />
      </div>
    </div>
  );
}
