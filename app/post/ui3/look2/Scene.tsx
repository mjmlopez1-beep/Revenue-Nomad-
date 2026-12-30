/**
 * The set-up scene of Who's looking (owner, Dec 30, 2026): one big card, the ask on warm sand on the left, and on the right what they get, over
 * green hills with a sun. On a phone the ask is on top. Every step of adding a website uses it: give it the left half, and a picture when it is
 * not the list of companies.
 */
import { ExampleList } from "./ExampleList";
import "./scene.css";

const Hills = () => (
  <svg className="l2-sc-hills" viewBox="0 0 560 720" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <rect width="560" height="720" fill="#24503a" />
    <circle cx="430" cy="130" r="190" fill="#2f6349" />
    <circle cx="430" cy="130" r="128" fill="#3f7a5b" />
    <circle cx="430" cy="130" r="64" fill="#f2b63a" />
    <path d="M80 58q1.68 10.32 12 12q-10.32 1.68 -12 12q-1.68 -10.32 -12 -12q10.32 -1.68 12 -12Z" fill="#f2b63a" />
    <path d="M200 37q0.98 6.02 7 7q-6.02 0.98 -7 7q-0.98 -6.02 -7 -7q6.02 -0.98 7 -7Z" fill="#f8d27c" />
    <path d="M300 84q0.84 5.16 6 6q-5.16 0.84 -6 6q-0.84 -5.16 -6 -6q5.16 -0.84 6 -6Z" fill="#c9f24d" />
    <path d="M0 560c90-60 190-50 280-10s190 30 280-10v180H0Z" fill="#183f2e" />
    <g fill="#0f2c21">
      <path d="M0 640c110-40 250-34 340-12s160 10 220-6v98H0Z" />
      <g transform="translate(50 640) scale(1.3)"><path d="M0-46 13-20H-13ZM0-32 17-4H-17Z" /><rect x="-2" y="-5" width="4" height="7" /></g>
      <g transform="translate(96 636) scale(0.9)"><path d="M0-46 13-20H-13ZM0-32 17-4H-17Z" /><rect x="-2" y="-5" width="4" height="7" /></g>
      <g transform="translate(512 632) scale(1.4)"><path d="M0-46 13-20H-13ZM0-32 17-4H-17Z" /><rect x="-2" y="-5" width="4" height="7" /></g>
    </g>
  </svg>
);

export const Scene = ({ children, pic }: { children: React.ReactNode; pic?: React.ReactNode }) => (
  <section className="l2-sc" data-look-scene>
    <div className="l2-sc-ask">{children}</div>
    <div className="l2-sc-pic">
      <Hills />
      {pic ?? <ExampleList />}
    </div>
  </section>
);
