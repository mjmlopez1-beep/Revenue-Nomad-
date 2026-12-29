import { Fragment } from "react";

/** Pay in a column named "Earned monthly": "$8,500". On a phone the column has no name to read, so its " a month" shows (bi.css). */
export const PayCell = ({ pays }: { pays: string }) =>
  pays.split(/ a month\b/).map((t, i) => (
    <Fragment key={i}>
      {i > 0 && <span className="bi-per"> a month</span>}
      {t}
    </Fragment>
  ));
