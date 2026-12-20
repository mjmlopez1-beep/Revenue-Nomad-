import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Feed from "./Feed";
export const dynamic = "force-dynamic";
export default async function OpenRoles() {
  if (process.env.RN_HIRING_FEED !== "1" || !(await cookies()).get("rn_table")?.value) redirect("/");
  return <><script dangerouslySetInnerHTML={{__html:'window.__roleFeed=fetch("/api/table?feed=1",{cache:"no-store",signal:AbortSignal.timeout(12000)}).catch(()=>null)'}}/><Feed /></>;
}
