import type { Metadata } from "next";
import { SelfLine } from "./SelfLine";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Root from "./Root";
import ServerLanding from "./landing/skin/ServerLanding";
import { rootLook, rootStart, type SearchParams } from "@/lib/rootStart";
import { closeHiddenOn, soonList } from "@/lib/soon";
import { inviteFace } from "@/lib/grow";
import { leadFace } from "@/lib/peers";
import { realCompany } from "@/lib/table";
import { ownerTags, searchData } from "@/lib/searchData";

/** The canonical address (lib/site.ts gives the host), and the site's owner codes, read as the page is asked for. */
export const generateMetadata = (): Metadata => ({ alternates: { canonical: "/" }, verification: ownerTags() });

/**
 * Merlin is the product at the root: landing page, onboarding and the app. The server draws the
 * landing page itself for a visitor (lib/rootStart.ts) and the app's frame for a member.
 */
export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const jar = await cookies();
  const sp = await searchParams;
  const start = rootStart(sp, (n) => jar.get(n)?.value);
  // The query, for a member's frame: it waits in the shape of the page the address names (app/post/boneOf.ts).
  const where = start === "member" ? `?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString()}` : "";
  // An old link to a second row of a company opens the company (lib/notCompanies.ts), wherever else the address points.
  const real = start === "member" && typeof sp.c === "string" ? await realCompany(sp.c).catch(() => null) : null;
  if (real) redirect(`/?${new URLSearchParams([...new URLSearchParams(where)].map(([k, v]) => [k, k === "c" ? real : v])).toString()}`);
  // An invite's (RN_LANDING) or a referred lead's link (RN_LANDING_LEAD): who it is from, over the homepage's own hero, in the server's own HTML.
  const face = start !== "landing" ? null : sp.iv ? await inviteFace(sp.iv).catch(() => null) : sp.ld ? await leadFace(sp.ld).catch(() => null) : null;
  const invite = face ? { name: face.name, title: face.title, cta: face.cta } : null;
  const root = <Root start={start} look={start === "member" ? rootLook() : null} where={where} landing={start === "landing" ? <ServerLanding plans={{ closeHidden: closeHiddenOn(), soon: soonList() }} invite={invite} /> : undefined} />;
  if (start !== "landing") return root;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: searchData() }} />
      {root}
      <SelfLine page="home" />
    </>
  );
}
