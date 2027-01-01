import { cookies } from "next/headers";
import type { SelfPage } from "@/lib/visitors/core";
import { selfOn } from "@/lib/visitors/env";
import { selfScript } from "@/lib/visitors/script";

/** On a public page: which company opened it, for the owner alone (RN_VISITORS_SELF, lib/visitors/store.ts noteSelf). Nothing while it is off, or for a browser that is signed in. */
export async function SelfLine({ page }: { page: SelfPage }) {
  if (!selfOn() || (await cookies()).has("rn_table")) return null;
  return <script dangerouslySetInnerHTML={{ __html: selfScript(page) }} />;
}
