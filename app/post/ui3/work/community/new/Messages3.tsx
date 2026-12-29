"use client";

/** Messages in the look of Dec 28, 2026 (RN_COMM3): the same conversations, sends and drafts (messages/Messages2.tsx), under the page's name and who wrote. */
import { Messages2 } from "../../../../messages/Messages2";
import { useApp } from "../../../../shell/pages";
import { WorkMain } from "../../parts";
import { Ground, Head } from "./pieces3";
import { messagesLine } from "./words3";
import "../../../../messages/messages2.css";
import "../../../../workbench/workbench.css";
import "../community.css";
import "../../pipeline/new/pipe2.css";
import "../../pipeline/bi/bi.css";
import "./community3.css";
import "./messages3.css";

export function Messages3() {
  const { me } = useApp();
  return (
    <WorkMain group="Community" title="Messages" cls="w3-cm w3-cm-messages cx3m">
      <Ground cls={me.msg2 ? "cx3-msg m2" : "cx3-msg"}>
        <Messages2
          head={({ all, onNew }) => (
            <Head title="Messages" line={all ? messagesLine(all) : undefined}>
              <button type="button" className="bi-btn lime" data-new-message onClick={onNew}>
                + New message
              </button>
            </Head>
          )}
        />
      </Ground>
    </WorkMain>
  );
}
