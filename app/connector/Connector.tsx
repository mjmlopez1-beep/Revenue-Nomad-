/**
 * The connector's public page (/connector): how a member adds Merlin to their own Claude or ChatGPT,
 * what they can ask, what each kind of tool does, how to switch it off, and where to get help. The
 * directories (Claude's and ChatGPT's) link here as the documentation and support page, and the
 * discovery documents (lib/mcp/metadata.ts) name it. The legal pages' look (app/legal), no date line.
 * Plain words, short sentences, no em dash, Merlin speaking (never "we").
 */
import { openaiUnlock } from "@/lib/mcp/apps";
import { Brand } from "../ui/shared";
import { CHATGPT, CLAUDE } from "@/lib/externalSteps";
import { soonList } from "@/lib/soon";

export const CONNECTOR_PROMPTS = [
  "Find companies that hired a fractional Finance leader in the last 6 months and have no fractional Sales leader yet.",
  "What fractional Marketing roles opened this week?",
  "What does a fractional VP Sales get paid at a company with 50 to 200 people?",
  "Prep me for my call with a company I'm meeting tomorrow.",
  "Show my pipeline and what is due this week.",
];

export function ConnectorView({ mcpAddress, support }: { mcpAddress: string; support: string }) {
  // Proposals and Contracts "Coming soon" (lib/soon.ts, owner 2026-12-15): the page never sells drafting or sending one.
  const paper = !(soonList().includes("proposals") && soonList().includes("contracts"));
  const parts: { id: string; title: string; body: React.ReactNode }[] = [
    {
      id: "need",
      title: "What you need",
      body: (
        <ul className="df-bullets">
          <li>A Merlin account on Pro or Ultra. The trial counts. Agent access is not on Free.</li>
          <li>Claude or ChatGPT, on a plan that lets you add apps.</li>
        </ul>
      ),
    },
    {
      id: "connect",
      title: "Connect Merlin",
      body: (
        <>
          <h3 className="df-h3">In Claude</h3>
          <ol className="df-list">
            {CLAUDE.directorySteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3 className="df-h3">In ChatGPT</h3>
          <ol className="df-list">
            {CHATGPT.directorySteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3 className="df-h3">Merlin&apos;s address, for any other app</h3>
          <p className="lg-key">
            <code>{mcpAddress}</code>
          </p>
          <p className="cl-p">Claude Code, Cursor and other apps that take a connector address use the same one. Each signs in the same way.</p>
        </>
      ),
    },
    {
      id: "ask",
      title: "What to ask",
      body: (
        <ul className="df-bullets">
          {CONNECTOR_PROMPTS.map((p) => (
            <li key={p}>&ldquo;{p}&rdquo;</li>
          ))}
        </ul>
      ),
    },
    {
      id: "tools",
      title: "What it can do",
      body: (
        <>
          <p className="cl-p">Your assistant works as you. It sees what you see in Merlin, with the same locks and credits.</p>
          <ul className="df-bullets">
            <li>
              <strong>Read.</strong> Search companies, open roles, rate benchmarks, a company&apos;s seats and people, your pipeline, your moves today. Reading changes
              nothing.
            </li>
            <li>
              <strong>Add.</strong> Facts about a company, a person, your own seat, a pipeline note{paper ? ", a proposal draft" : ""}. Adding a missing fact earns a credit.
            </li>
            <li>
              <strong>Spend.</strong> Open a locked fact with your credits. Merlin first says what it costs and what it opens, and spends nothing until you say yes.{openaiUnlock() ? "" : " ChatGPT can't spend credits: there you open the fact in Merlin."}
            </li>
            <li>
              <strong>Send.</strong> {paper ? "Send a proposal or a contract for signature, or refer a company to a peer." : "Refer a company to a peer."} Merlin first says who it goes to, and sends nothing until
              you say yes.
            </li>
          </ul>
          <p className="cl-p">A note your assistant drafts never goes out from a chat. You send it yourself.</p>
        </>
      ),
    },
    {
      id: "off",
      title: "Switch it off",
      body: (
        <ul className="df-bullets">
          <li>Agent access, in Merlin, turns each tool on or off and lists every call your assistant made.</li>
          <li>Settings, under Your agents, disconnects an app at once.</li>
          <li>You can also remove Merlin in Claude or ChatGPT.</li>
        </ul>
      ),
    },
    {
      id: "data",
      title: "Your data",
      body: (
        <p className="cl-p">
          Merlin never reads your chats. Your assistant gets only what Merlin&apos;s tools return to you. Sign-in tokens are stored only as one-way hashes and last an
          hour. The full details are in the <a href="/privacy#assistant">Privacy Policy</a>.
        </p>
      ),
    },
    {
      id: "help",
      title: "Get help",
      body: (
        <p className="cl-p">
          Email <a href={`mailto:${support}?subject=${encodeURIComponent("Merlin connector")}`}>{support}</a> with what you asked and what came back. A person reads every
          email.
        </p>
      ),
    },
  ];
  return (
    <div className="cl">
      <header className="cl-top">
        <a className="cl-brand" href="/" aria-label="Merlin, by Revenue Nomad">
          <Brand dark size={36} />
        </a>
      </header>
      <main className="cl-main df-main">
        <article className="cl-card df-card lg-card">
          <h1 className="cl-h">Use Merlin in Claude or ChatGPT</h1>
          <p className="cl-p">
            Ask your own Claude or ChatGPT which companies hire fractionals, what seats paid and which roles are open now. It answers from Merlin, as you.
          </p>
          <nav className="lg-toc" aria-label="On this page">
            <ol>
              {parts.map((p) => (
                <li key={p.id}>
                  <a href={`#${p.id}`}>{p.title}</a>
                </li>
              ))}
            </ol>
          </nav>
          {parts.map((p) => (
            <section key={p.id} className="df-sec lg-sec" id={p.id} aria-labelledby={`${p.id}-h`}>
              <h2 className="df-h" id={`${p.id}-h`}>
                {p.title}
              </h2>
              {p.body}
            </section>
          ))}
          <nav className="lg-foot" aria-label="Merlin's public pages">
            <a href="/privacy">Privacy Policy</a>
            <a href="/terms">Terms of Service</a>
            <a href="/data">Where your data goes</a>
            <a href="/">Open Merlin</a>
          </nav>
        </article>
      </main>
    </div>
  );
}
