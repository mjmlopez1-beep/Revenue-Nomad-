"use client";

/** Community's Messages tab: the tabs over it (ui3/ViewBar.tsx) and today's Messages inside the new page. */
import { MessagesPage } from "../../../Messages";
import { useApp } from "../../../shell/pages";
import { Band, WorkMain } from "../parts";

export function MessagesTab() {
  const c = useApp();
  return (
    <WorkMain group="Community" title="Messages" cls="w3-cm w3-cm-messages">
      <Band art="community" title="Messages" sub="Intros, referrals and questions with other fractionals. Their email and phone never show here." />
      <div className="cm3-body">
        <div className="w3-host cm3-msgs">
          <MessagesPage onBack={() => c.openPage("peers")} openCompany={(id) => c.openCompany(id)} />
        </div>
      </div>
    </WorkMain>
  );
}
