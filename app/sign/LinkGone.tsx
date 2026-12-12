"use client";

/** The words every signing page uses when a link is wrong or out of date (lib/proposals/store.ts, lib/documents/store.ts GONE). */
const GONE = /^This link doesn't work\./;

/**
 * A signing link that didn't open: what happened, what to do, and one button. A link that is gone says to open it again
 * from the email or ask the sender for a new one; anything else (a slow connection, too many tries) says what it was.
 */
export function LinkGone({ message }: { message: string }) {
  const gone = GONE.test(message);
  return (
    <div className="sg-gone" data-link-gone>
      <h1 className="sg-h">This link didn&#39;t work</h1>
      <p className="sg-p">
        {gone ? "It may be out of date, or only part of it was copied. Open it again from the email it came in. If it still doesn't open, ask the person who sent it for a new link." : message}
      </p>
      <div className="sg-gone-a">
        <button type="button" className="btn btn-pine" onClick={() => window.location.reload()}>
          Try the link again
        </button>
      </div>
    </div>
  );
}
