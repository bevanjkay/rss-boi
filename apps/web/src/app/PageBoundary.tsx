import { Component } from "react";
import { Button } from "@/components/ui/button";
import { StatusNotice } from "./common";

/** Keeps the rest of the app usable when a page can't be downloaded or breaks. Key it by path, so leaving clears it. */
export class PageBoundary extends Component<{ children: React.ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    if (!this.state.hasFailed)
      return this.props.children;

    return (
      <StatusNotice
        action={<Button onClick={() => window.location.reload()} size="sm" variant="outline">Reload</Button>}
        body="Check your connection, then reload to try again."
        role="alert"
        title="Couldn't open this page"
      />
    );
  }
}
