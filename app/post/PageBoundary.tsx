"use client";

/**
 * A page that broke while it drew stays inside the app (release review 2026-12-11: one filter change on Crystal Ball
 * replaced the whole signed-in workspace, sidebar and all, with the error screen). This catches a render error in the
 * page area only: the sidebar, the top bar and search keep working, so the member can go anywhere else at once.
 * Try again draws that page fresh. Moving to another page (`resetKey` changes) clears it too.
 */
import { Component, Fragment, type ReactNode } from "react";
import { Problem } from "../ui/Problem";

export const PAGE_BROKE_TITLE = "This page hit a problem";
export const PAGE_BROKE_LINE = "Merlin couldn't draw this page. What you added is saved. Try again, or pick another page.";

interface Props {
  /** The page on screen: a new value (another page, a record) starts clean. */
  resetKey: string;
  children: ReactNode;
}
interface State {
  failed: { key: string } | null;
  tries: number;
}

export class PageBoundary extends Component<Props, State> {
  state: State = { failed: null, tries: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: { key: "" } };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (!state.failed) return null;
    // Caught on this page: remember which. Another page since: start clean.
    if (!state.failed.key) return { failed: { key: props.resetKey } };
    return state.failed.key !== props.resetKey ? { failed: null } : null;
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    // Keyed by Try again's count alone, so an ordinary update never redraws the page from the start.
    if (!this.state.failed) return <Fragment key={this.state.tries}>{this.props.children}</Fragment>;
    return (
      <main className="tp-main tp-main-page" id="tp-page" data-page-broke>
        <Problem title={PAGE_BROKE_TITLE} onRetry={() => this.setState((s) => ({ failed: null, tries: s.tries + 1 }))} reload>
          {PAGE_BROKE_LINE}
        </Problem>
      </main>
    );
  }
}
