/**
 * Case studies in a website's menu, by the member's own hand (owner, Dec 29, 2026): every builder a member can name, and the steps for
 * the menu link in that builder's own words. The steps for Merlin's line are lib/visitors/siteSteps.ts's: one list, never two. Pure.
 *
 * A builder has steps here only once its own help was read: `help` is that page, `read` the day. Anyone else gets the plain steps, which
 * name no menu Merlin has not read.
 */
import type { Brand } from "../../app/ui/BrandLogo";
import { BUILDERS, ELSE, GROUPS, OPEN_LONG, type Group } from "../visitors/siteSteps";
import { LINK_WORDS } from "./menuScript";

export { OPEN_LONG };
interface MenuHelp {
  steps: readonly string[];
  help: string;
  read: string;
}
const READ = "2026-12-29";
const MENU: Record<string, MenuHelp> = {
  wordpress: {
    // The classic screen. A theme with the Site Editor has no Menus there: it says so by itself, so both ways in are named.
    steps: ["Open Menus under Appearance.", "Pick your main menu.", "Open Custom Links.", "Paste the address and the title.", "Click Add to Menu.", "Click Save Menu."],
    help: "https://wordpress.com/support/menus/add-links-to-a-menu/",
    read: READ,
  },
  wix: { steps: ["Open Pages & Menu in the editor.", "Click Add Menu Item.", "Click Link.", "Paste the address and click Done.", "Paste the title and click Done.", "Publish your website."], help: "https://support.wix.com/en/article/wix-editor-adding-a-new-item-to-your-site-menu", read: READ },
  squarespace: { steps: ["Open the Pages panel.", "Click + next to Main Navigation.", "Click Link.", "Paste the title and the address.", "Click Save."], help: "https://support.squarespace.com/hc/en-us/articles/205814758-Adding-links-to-your-navigation", read: READ },
  shopify: { steps: ["Open Menus under Content.", "Pick your main menu.", "Click Add menu item.", "Paste the title in Label.", "Paste the address in Link and pick it.", "Click Add and then Save."], help: "https://help.shopify.com/en/manual/online-store/menus-and-links/editing-menus", read: READ },
  hubspot: { steps: ["Click the settings icon.", "Open Navigation menus under Content.", "Pick your main menu.", "Click Add menu item and then Add URL link.", "Paste the title and the address.", "Click Save."], help: "https://knowledge.hubspot.com/website-pages/set-up-your-site-s-navigation-menus", read: READ },
  framer: { steps: ["Open your menu in Framer.", "Copy one of its links and paste it beside the others.", "Rename the copy Case studies.", "Paste the address in its link control.", "Publish your website."], help: "https://www.framer.com/academy/lessons/framer-fundamentals-adding-links", read: READ },
  godaddy: { steps: ["Click Edit Website.", "Click Add and then New External Link.", "Paste the title in Link Title.", "Paste the address in Website URL.", "Turn on Show in Navigation.", "Click Create Link.", "Click Publish."], help: "https://www.godaddy.com/help/add-an-external-link-to-my-websites-header-or-footer-42420", read: READ },
  ghost: { steps: ["Open Navigation in Settings.", "Click Customize.", "Paste the title and the address in a new item.", "Save it."], help: "https://ghost.org/help/updating-navigation/", read: READ },
};
/** No menu of theirs is named. */
const PLAIN = ["Open your website’s menu where you edit it.", "Add one more link.", "Paste the title and the address.", "Publish your website."] as const;

export interface HandBuilder {
  key: string;
  name: string;
  group: Group;
  /** Its logo is in public/brands. Without one it stays a plain name. */
  brand: Brand | null;
}
const BRANDED = new Set<string>(["webflow", "wordpress", "wix", "squarespace", "shopify", "hubspot", "framer", "godaddy", "ghost", "drupal", "lovable", "replit", "v0"]);
const ORDER = ["webflow", "wordpress", "wix", "squarespace", "shopify", "hubspot", "framer", "godaddy", "ghost", "drupal", "duda", "lovable", "replit", "v0", "bolt", "base44", "emergent"];
const named = [...BUILDERS.map(({ key, name, group }) => ({ key, name, group })), { key: "shopify", name: "Shopify", group: "builder" as const }];
export const HAND: readonly HandBuilder[] = ORDER.flatMap((k) => named.filter((b) => b.key === k)).map((b) => ({ ...b, brand: BRANDED.has(b.key) ? (b.key as Brand) : null }));
export const HAND_GROUPS = GROUPS.filter((g) => g.key !== "other");
export const handOf = (key: string | null | undefined): HandBuilder | null => HAND.find((b) => b.key === key) ?? null;
/** The builder a member typed, when it is one of these. */
export const typedAs = (t: string): HandBuilder | null => HAND.find((b) => b.name.toLowerCase() === t.trim().toLowerCase() || b.key === t.trim().toLowerCase()) ?? null;

export interface ByHand {
  menu: { steps: readonly string[]; help: string | null; read: string | null };
  /** Merlin's line. `cant`: this builder takes none. */
  line: { steps: readonly string[]; cant: string | null; plan: string | null };
}
/** The last step of every builder's line is to open the website. "Check my website" does that here. */
const noOpen = (a: readonly string[]) => a.slice(0, -1);
export function byHand(key: string | null): ByHand {
  const m = key ? MENU[key] : undefined;
  const b = BUILDERS.find((x) => x.key === key);
  return {
    menu: { steps: m?.steps ?? PLAIN, help: m?.help ?? null, read: m?.read ?? null },
    line: { steps: noOpen(b?.steps ?? ELSE.steps), cant: b?.cant ?? null, plan: b?.cant ? null : (b?.plan ?? null) },
  };
}
/** What puts a change live in a builder used by chatting, in its own words. */
export const chatPress = (key: string): string => BUILDERS.find((b) => b.key === key)?.steps?.[3] ?? "Publish your website.";

/** The one request for a builder used by chatting. */
export const chatAsk = (o: { url: string; line: string | null }): string =>
  [
    `${o.line ? "Make two changes" : "Make one change"} to my website.`,
    `${o.line ? "1. " : ""}Add a link to the main menu, just before the last button. Copy the look of the other links. Call it ${LINK_WORDS}. It opens ${o.url}`,
    ...(o.line ? [`2. Add this line once, inside the head of every page, exactly as it is:\n${o.line}`] : []),
    `If ${o.line ? "either" : "the link"} is there already, leave it. Change nothing else. Show me the change first, and wait for my yes.`,
  ].join("\n\n");
/** The same two things, for whoever looks after the website. */
export const webPerson = (o: { site: string; url: string; line: string | null }): string => {
  const at = o.site || "my website";
  return `mailto:?subject=${encodeURIComponent(`A menu link for ${at}`)}&body=${encodeURIComponent(
    [`Hi,`, `Please add a link to the main menu of ${at}:`, `${LINK_WORDS}\n${o.url}`, ...(o.line ? [`Please also add this line just before </head> on every page:`, o.line] : []), `Thank you.`].join("\n\n"),
  )}`;
};
