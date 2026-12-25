/**
 * GET /api/integrations from the app, read one way everywhere: the answer is { view } (app/api/integrations/route.ts),
 * so a caller that read the body as the view itself saw no Slack at all (the alert sheet said "Slack is not connected
 * yet" while Settings > Connections said Connected, owner Dec 12, 2026). Null when signed out or unreachable.
 */
import type { IntegrationsView } from "@/lib/notify/types";

export async function fetchIntegrations(): Promise<IntegrationsView | null> {
  try {
    const r = await fetch("/api/integrations", { cache: "no-store" });
    if (!r.ok) return null;
    const j = (await r.json()) as { view?: IntegrationsView };
    return j?.view ?? null;
  } catch {
    return null;
  }
}
