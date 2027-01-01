import type { Metadata } from "next";
import { SelfLine } from "../../SelfLine";
import { notFound } from "next/navigation";
import "../../claim/claim.css";
import "../../data/data.css";
import "../rates.css";
import "../../legal/brand";
import { PUBLIC_BENCH_MIN, publicRates } from "@/lib/table";
import type { PublicBench } from "@/lib/tableTypes";
import { fnOfSlug, rateDescription, ratePath, rateTitle } from "@/lib/publicRates";
import { JoinBlock, RateFigure, RatesShell } from "../RatesShell";

/** Read per request: the figures move as members share rates (publicRates keeps them 10 minutes). */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ fn: string }> };

/** The function's figure, or null: not a function, or below the public floor (then there is no page). */
async function figureFor(slug: string): Promise<PublicBench | null> {
  const fn = fnOfSlug(slug);
  if (!fn) return null;
  try {
    return (await publicRates()).find((b) => b.function === fn) ?? null;
  } catch (e) {
    console.error("rates could not be read", e);
    return null;
  }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const b = await figureFor((await params).fn);
  if (!b) return { title: "Not found · Merlin", robots: { index: false, follow: false } };
  return { title: `${rateTitle(b.function)} · Merlin`, description: rateDescription(b), alternates: { canonical: ratePath(b.function) } };
}

/** /rates/<function>: one function's public range, only while it reaches the floor (PUBLIC_BENCH_MIN contributors). Below it, the page is not there. */
export default async function Page({ params }: Params) {
  const b = await figureFor((await params).fn);
  if (!b) notFound();
  return (
    <RatesShell>
      <h1 className="cl-h">{rateTitle(b.function)}</h1>
      <RateFigure b={b} />
      <JoinBlock min={PUBLIC_BENCH_MIN} />
      <SelfLine page="rates" />
    </RatesShell>
  );
}
