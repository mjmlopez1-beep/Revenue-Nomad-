import { ServiceIcon } from "./ServiceIcon";

/** What a button that connects Slack reads, everywhere (owner, Dec 30, 2026): Slack's logo, then "Connect". The button says "Connect Slack" to a screen reader itself. */
export const SLACK_CONNECT = "Connect";
export const SlackConnect = ({ size = 18 }: { size?: number }) => (
  <>
    <ServiceIcon service="slack" size={size} />
    {SLACK_CONNECT}
  </>
);
