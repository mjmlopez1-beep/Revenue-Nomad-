/** What Merlin shows once companies look: the picture in Scene.tsx. Every company here is made up. */
const Mark = ({ bg, children }: { bg: string; children: React.ReactNode }) => (
  <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden="true">
    <rect width="48" height="48" rx="12" fill={bg} />
    {children}
  </svg>
);
export const Tick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.500 4.500 4.500L19 7.500" />
  </svg>
);
const ROWS = [
  { name: "Birchwell Software", page: "Pricing page", day: "Today", fits: true, mark: <Mark bg="#1f8a5b"><path d="M24 8C12 16 11 29 24 40c13-11 12-24 0-32Z" fill="#fff" /><path d="M24 16v24M24 24l-6-5M24 30l7-6" stroke="#1f8a5b" strokeWidth="2.6" strokeLinecap="round" fill="none" /></Mark> },
  { name: "Larkfield Energy", page: "About page", day: "Today", mark: <Mark bg="#e9992b"><path d="M26 7 13 27h9l-3 14 16-21H25Z" fill="#fff" /></Mark> },
  { name: "Coppervale Health", page: "Pricing page", day: "Yesterday", mark: <Mark bg="#c0562f"><path d="M20 9h8v11h11v8H28v11h-8V28H9v-8h11Z" fill="#fff" /></Mark> },
  { name: "Harborline Data", page: "Home page", day: "Monday", mark: <Mark bg="#1d6a7a"><path d="M9 29q5-5 10 0t10 0 10 0M9 37q5-5 10 0t10 0 10 0" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" /><path d="M24 9v13M24 9l8 9h-8" stroke="#f8d27c" strokeWidth="3" fill="#f8d27c" strokeLinejoin="round" /></Mark> },
  { name: "Kestrel Bio", page: "About page", day: "Monday", mark: <Mark bg="#3b3f9c"><path d="M8 30c9-1 13-6 16-15 3 9 7 14 16 15-7 3-12 3-16 9-4-6-9-6-16-9Z" fill="#fff" /></Mark> },
];
export const ExampleList = () => (
  <figure className="l2-ex" data-look-example aria-label="What Merlin shows you">
    <figcaption>What Merlin shows you</figcaption>
    <ul>
      {ROWS.map((r) => (
        <li key={r.name} className={r.fits ? "top" : undefined}>
          {r.mark}
          <div>
            <b>{r.name}</b>
            <small>{r.page}</small>
            {r.fits ? <em><Tick /> Fits your ideal client</em> : null}
          </div>
          <time>{r.day}</time>
        </li>
      ))}
    </ul>
  </figure>
);
