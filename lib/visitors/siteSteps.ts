/**
 * How the line gets on a member's website, by what the website is built with: the steps on the card (app/post/ui3/look2/SiteSteps.tsx) and the
 * one prompt for their own Claude or ChatGPT are both made here, so they never say two things. Pure.
 *
 * A builder has `steps`, or `cant`, only once its own help was read: `help` is that page and `read` the day. One without is not on the card,
 * and its part of the prompt sends the assistant to that builder's own help. No menu is ever guessed. To put Webflow, Duda or Drupal on the
 * card, give it its steps here: its place is kept.
 */
export type Group = "builder" | "chat" | "other";
export interface Builder {
  key: string;
  group: Group;
  name: string;
  steps: readonly string[] | null;
  /** It can't put a line on every page: said in place of steps. */
  cant?: string;
  /** More names for it, in the prompt. */
  also?: string;
  /** When custom code needs a plan. */
  plan?: string;
  /** Only for the assistant: what its connection can and can't do there. */
  tool?: string;
  help: string | null;
  read: string | null;
}
const OPEN_ONCE = "Open your website to check it works.";
/** When Merlin says nothing: the line sends nothing for a browser that asks not to be tracked, and else only 3 seconds into a page. */
export const OPEN_LONG = "Open your website for 5 seconds in a browser that allows tracking.";
/** One whose own help has not been read yet. */
const own = (key: string, name: string): Builder => ({ key, group: "builder", name, steps: null, help: null, read: null });
/** One the member builds by chatting: they paste the request there. `press`: what puts the change on the live website, in its own words. */
const chat = (key: string, name: string, press: string, help: string, more: Partial<Builder> = {}): Builder => ({ key, group: "chat", name, steps: ["Copy the request.", `Paste it in ${name}'s chat.`, "Check the change it shows you.", press, OPEN_ONCE], help, read: "2026-12-28", ...more });

export const BUILDERS: readonly Builder[] = [
  {
    key: "wordpress",
    group: "builder",
    name: "WordPress",
    steps: ["Install and activate the free Insert Headers and Footers plugin by WPCode.", "Open Header & Footer in Code Snippets.", "Paste the line in the Header box.", "Click Save Changes.", OPEN_ONCE],
    plan: "WordPress.com needs a paid plan for this.",
    tool: "If this plugin or another one for header code is there already, use that one.",
    help: "https://wordpress.com/support/adding-code-to-headers/",
    read: "2026-12-28",
  },
  {
    // Its help site shows Merlin a check for robots, so its menus are not read: only its own pages for developers are.
    ...own("webflow", "Webflow"),
    tool: "Webflow's connection can do this with its scripts tool. Look at the scripts and the head code that are there first (get_site_scripts, get_site_freeform_code). Then register the first line as an inline script (register_inline_script, up to 2,000 characters), and apply it to the site in the header (add_site_script). Don't use set_site_scripts or set_site_freeform_code: they replace what is there. Don't use the plain line: a hosted script needs a fixed fingerprint, and Merlin's file can change. Then publish.",
    help: "https://developers.webflow.com/mcp/reference/data/custom-code",
    read: "2026-12-28",
  },
  {
    key: "hubspot",
    group: "builder",
    name: "HubSpot",
    steps: ["Click the settings icon.", "Open Pages under Content.", "Choose the website's domain at the top.", "Paste the line at the end of Site header HTML.", "Click Save.", OPEN_ONCE],
    plan: "HubSpot needs at least Content Hub Starter or Marketing Hub Professional.",
    help: "https://knowledge.hubspot.com/website-and-landing-pages/add-the-google-tag-manager-code-to-hubspot-content",
    read: "2026-12-28",
  },
  {
    key: "framer",
    group: "builder",
    name: "Framer",
    // Once: the line itself notices when a visitor opens another page.
    steps: ["Open Custom Code in Project Settings.", "Click Add Script.", "Name the script and paste the line.", "Don't pick single pages.", "Choose Once.", "Publish your website.", OPEN_ONCE],
    // Its page names no place for the code. The line waits for the page to load by itself, so each one does.
    plan: "Any place works in Framer.",
    help: "https://www.framer.com/help/articles/how-to-add-custom-code/", // publishing: /help/articles/how-to-set-up-google-analytics/
    read: "2026-12-29",
  },
  {
    key: "squarespace",
    group: "builder",
    name: "Squarespace",
    steps: ["Open the Code Injection panel.", "Paste the line in the Header field.", "Click Save.", OPEN_ONCE],
    plan: "Squarespace allows this on Core, Plus, Advanced and some older plans.",
    help: "https://support.squarespace.com/hc/en-us/articles/205815908-Using-code-injection",
    read: "2026-12-28",
  },
  {
    key: "wix",
    group: "builder",
    name: "Wix",
    steps: ["Open Custom Code in your site's Settings.", "Click Add Custom Code and paste the line.", "Choose All pages, each page opened and Head.", "Click Apply.", OPEN_ONCE],
    plan: "Wix asks for a published website with its own domain first.",
    help: "https://support.wix.com/en/article/embedding-custom-code-on-your-site",
    read: "2026-12-28",
  },
  {
    key: "godaddy",
    group: "builder",
    name: "GoDaddy",
    steps: null,
    cant: "GoDaddy's Websites + Marketing can't add a line to every page.",
    tool: "Tell me so, and add nothing. If the website is WordPress hosted at GoDaddy, follow the WordPress part.",
    help: "https://www.godaddy.com/help/can-i-customize-my-websites-marketing-site-42419",
    read: "2026-12-28",
  },
  own("duda", "Duda"),
  {
    key: "ghost",
    group: "builder",
    name: "Ghost",
    steps: ["Open Code Injection in Settings.", "Paste the line at the end of the Site Header box.", "Save it.", OPEN_ONCE],
    help: "https://ghost.org/tutorials/use-code-injection-in-ghost/",
    read: "2026-12-28",
  },
  own("drupal", "Drupal"),
  chat("lovable", "Lovable", "Click Publish and then Publish changes.", "https://docs.lovable.dev/features/publish"),
  chat("replit", "Replit", "Click Republish.", "https://docs.replit.com/build/publish-your-app"),
  chat("bolt", "Bolt", "Click Publish and then Update.", "https://support.bolt.new/bolt-cloud/hosting/publish"),
  chat("v0", "v0", "Click Publish and then Publish Changes.", "https://v0.app/docs/deployments", { tool: "A new website there is a Next.js one: the line belongs in the root layout (app/layout.tsx)." }),
  chat("base44", "Base44", "Click Publish.", "https://docs.base44.com/documentation/performance-and-seo/app-analytics", { tool: "The line belongs in the head of index.html. Some websites there have no index.html: then it is the root layout. If visitor tracking is Off in Base44, it may block the line, so tell me." }),
  chat("emergent", "Emergent", "Click Re-publish.", "https://help.emergent.sh/put-your-app-live"),
  {
    key: "code",
    group: "other",
    name: "Built with code",
    also: "Next.js, React, plain HTML and the like",
    steps: ["Open the root layout or the file every page shares.", "Paste the line just before </head>.", "Publish your website.", OPEN_ONCE],
    tool: "Put the line in the one file every page shares, as a script in the page itself. In Next.js that is the root layout. In a React app with one index.html, it is the head of that file. In plain HTML, it is the shared head, or the head of each page when there is none. Then publish the way this website is always published.",
    help: "https://nextjs.org/docs/app/guides/scripts",
    read: "2026-12-28",
  },
];
/** Any other website, on the card and in the prompt. */
export const ELSE = {
  key: "else",
  group: "other",
  name: "Something else",
  steps: ["Find where your website takes code for every page.", "Paste the line just before </head>.", "Publish your website.", OPEN_ONCE],
} as const;
type OnCard = Pick<Builder, "key" | "group" | "name" | "steps" | "cant" | "plan">;
/** What "What is your website built with?" opens: every one, in its group. */
export const CARD_BUILDERS: readonly OnCard[] = [...BUILDERS.filter((b) => b.steps || b.cant), ELSE];
export const GROUPS: readonly { key: Group; name: string }[] = [
  { key: "builder", name: "Website builders" },
  { key: "chat", name: "Built by chatting" },
  { key: "other", name: "Anything else" },
];

/* ---------- one step on each screen (RN_LOOK_SITE, app/post/ui3/look2/site) ---------- */
export interface GuideStep {
  /** "test": the last one, whose button opens their website. */
  is: "copy" | "do" | "paste" | "test";
  h: string;
  p?: string;
  /** The words to look for there, lit up in the picture. */
  at: string;
  /** The button. */
  go: string;
}
const COPY: GuideStep = { is: "copy", h: "Copy your visitor code.", p: "The code shows Merlin which companies visit your website.", at: "", go: "Copy code" };
const TESTS = "Your website opens in a new tab for the test.";
const find = (h: string, at: string, p?: string): GuideStep => ({ is: "do", h, at, ...(p ? { p } : {}), go: "I found it" });
const paste = (h: string, at: string, p?: string): GuideStep => ({ is: "paste", h, at, ...(p ? { p } : {}), go: "I pasted it" });
const test = (h: string, at: string): GuideStep => ({ is: "test", h, p: TESTS, at, go: "Test connection" });
/** Where each step above is on a screen of its own: the same menus, from the same help pages. */
const GUIDES: Record<string, readonly GuideStep[]> = {
  wordpress: [{ is: "do", h: "Add the WPCode plugin to WordPress.", p: "Install and activate Insert Headers and Footers.", at: "Insert Headers and Footers", go: "I added it" }, COPY, find("Open Header & Footer in Code Snippets.", "Header & Footer"), paste("Paste the code in the Header box.", "Header"), test("Click Save Changes in WordPress.", "Save Changes")],
  // Its help page on custom code in head and body tags, read through search results on 2026-12-30: the site refuses automated reads.
  webflow: [COPY, find("Open Custom code in Webflow's Site settings.", "Custom code"), paste("Paste the code in the Head code box.", "Head code", "Then click Save changes."), test("Publish your website in Webflow.", "Publish")],
  hubspot: [COPY, find("Open Pages in HubSpot's settings.", "Pages", "Pages is under Content. Choose your website's domain there."), paste("Paste the code in Site header HTML.", "Site header HTML", "Put the code at the end of that box."), test("Click Save in HubSpot.", "Save")],
  framer: [COPY, find("Open Custom Code in Project Settings.", "Custom Code", "Click Add Script there."), paste("Paste the code in the new script.", "Script", "Choose Once and leave single pages alone."), test("Publish your website in Framer.", "Publish")],
  squarespace: [COPY, find("Find Code Injection in Squarespace.", "Code Injection", "Type it in the search box of your settings."), paste("Paste the code in the Header box.", "Header"), test("Click Save in Squarespace.", "Save")],
  wix: [COPY, find("Open Custom Code in Wix.", "Custom Code", "Custom Code is in your site's Settings."), paste("Click Add Custom Code and paste.", "Add Custom Code", "Choose All pages, each page opened and Head."), test("Click Apply in Wix.", "Apply")],
  ghost: [COPY, find("Open Code Injection in Ghost.", "Code Injection", "Code Injection is in Settings."), paste("Paste the code in the Site Header box.", "Site Header"), test("Save the change in Ghost.", "Save")],
  code: [COPY, find("Open the file every page shares.", "layout", "In Next.js that file is the root layout."), paste("Paste the code just before </head>.", "</head>"), test("Publish your website.", "Publish")],
  else: [COPY, find("Find where your website takes code.", "Header code", "Look for header code, custom code or code injection."), paste("Paste the code just before </head>.", "</head>"), test("Publish your website.", "Publish")],
};
/** A website built by chatting: the request goes in that chat. */
const chatGuide = (name: string, press: string): readonly GuideStep[] => [
  { is: "copy", h: `Copy the request for ${name}.`, p: `${name} puts Merlin on every page for you.`, at: "", go: "Copy request" },
  paste(`Paste the request in ${name}'s chat.`, `Message ${name}`, "Check the change it shows you."),
  test(press.replace(/\.$/, ` in ${name}.`), /Click ((?:Re-?)?[Pp]ublish)/.exec(press)?.[1] ?? "Publish"),
];
/** The steps by hand on this builder, or null where its own help says it can't be done. */
export function guideOf(key: string | null): readonly GuideStep[] | null {
  const b = BUILDERS.find((x) => x.key === key);
  if (b?.cant) return null;
  return b?.group === "chat" ? chatGuide(b.name, b.steps![3]) : (GUIDES[key ?? "else"] ?? GUIDES.else);
}
/** What it is called on a screen: "Your website is built with WordPress." */
export const builtName = (key: string | null): string | null => (key && key !== "code" && key !== "else" ? (BUILDERS.find((b) => b.key === key)?.name ?? null) : null);
/** The request that opens in the member's own Claude or ChatGPT, short enough to travel in a link. */
export const askRequest = (p: { website: string; line: string; notice: string }): string => `Please put the code below on every page of ${p.website}, just before </head>. It shows me which companies visit my website.

${p.line}

First check if you can change my website from here. If you can, show me the change and wait for my yes. Then add this to my privacy page: "${p.notice}"

If you can't change it, tell me in one sentence and give me the steps by hand.`;

/** They don't know what it is built with: the same request, and that question first. */
export const askWhat = (p: { website: string; line: string; notice: string }): string => `Please open ${p.website} and tell me in one sentence what it is built with.\n\n${askRequest(p)}`;

/** What the member pastes in the chat of the builder that made their website: one text for all of them. */
export const chatRequest = (line: string): string => `Add this line once, inside the head of every page, exactly as it is. Put it in the one file every page shares, such as index.html or the root layout. If it is there already, add nothing. Change nothing else. Show me the change first, and wait for my yes.

${line}`;

/** The steps by hand, in the prompt: opening the website once is every builder's last step, so the prompt says it once, at its end. */
const numbered = (steps: readonly string[]): string => steps.filter((s) => s !== OPEN_ONCE).map((s, n) => `${n + 1}. ${s}`).join("\n");
const partOf = (b: Builder): string =>
  [
    `## ${b.name}${b.also ? ` (${b.also})` : ""}`,
    b.cant ?? null,
    b.tool ?? null,
    b.steps ? `By hand:\n${numbered(b.steps)}` : null,
    !b.steps && (b.key === "webflow" || !b.help) ? `By hand: open ${b.name}'s own current help page on adding code to the head of every page, and follow it. Don't guess a menu.` : null,
    b.plan ?? null,
  ]
    .filter(Boolean)
    .join("\n");

/**
 * The one prompt, for every builder. It holds the website and its two lines, which anyone can read on that website, and nothing else of the
 * member's. `notice`: the statement for the privacy page (words.ts NOTICE), at the end.
 */
export const sitePrompt = (p: { website: string; line: string; plain: string; notice: string }): string => `Add one line to every page of ${p.website}, just before </head>, once.

The line, exactly as it is:

${p.line}

Only if the website refuses scripts written in its pages, use this plain line in its place:

${p.plain}

Rules:
- Look first whether either line is on the website already. If it is, add nothing and say so.
- Change nothing else but my privacy page, at the end.
- Show me each change, and wait for my yes before you save or publish it.
- If you can't reach the website, or your connection has no tool for code on every page, say so and give me the steps by hand.

Find out what the website is built with, then follow only that part:

${BUILDERS.filter((b) => b.group === "builder").map(partOf).join("\n\n")}

For a website built by chatting, the request is this, with the line above in it:

${chatRequest("[the line]")}

If you are connected to that builder, send it the request. Then follow its part:

${BUILDERS.filter((b) => b.group !== "builder").map(partOf).join("\n\n")}

## ${ELSE.name}
Open that builder's own current help page on adding code to the head of every page, and follow it. Don't guess a menu.
By hand:
${numbered(ELSE.steps)}

At the end:
- Open ${p.website} and check that the line is on the page, once.
- Then tell me: "${OPEN_ONCE}"
- If Merlin still waits for the line, tell me: "${OPEN_LONG}"
- Last, add this statement to my privacy page. If you can't find that page or change it, give me the statement to add myself:

${p.notice}`;
