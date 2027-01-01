"use client";

/** Community's Messages tab: the tabs over it (ui3/ViewBar.tsx), then the conversations fill the screen. */
import { MessagesPage } from "../../../Messages";
import { useApp } from "../../../shell/pages";
import { WorkMain } from "../parts";

export function MessagesTab() {
  const c = useApp();
  return (
    <WorkMain group="Community" title="Messages" cls="w3-cm w3-cm-messages">
      <MessagesPage onBack={() => c.openPage("peers")} openCompany={(id) => c.openCompany(id)} />
    </WorkMain>
  );
}
