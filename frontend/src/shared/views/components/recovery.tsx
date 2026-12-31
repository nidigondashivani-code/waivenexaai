import * as React from "react";
import { Button, toast } from "@wavenexa/ui";
import { reportFailure } from "@/services/api/recovery";
import { ErrorState } from "./states";

export class RecoveryBoundary extends React.Component<React.PropsWithChildren, { failed: boolean; error?: unknown }> {
  override state = { failed: false, error: undefined as unknown };
  static getDerivedStateFromError(error: unknown) { return { failed: true, error }; }
  override componentDidCatch(error: unknown) { reportFailure(error, "render"); }
  override render() {
    return this.state.failed
      ? <ErrorState error={this.state.error} onRetry={() => this.setState({ failed: false, error: undefined })} />
      : this.props.children;
  }
}

export function ConnectionStatus() {
  const [offline, setOffline] = React.useState(() => !navigator.onLine);
  React.useEffect(() => {
    const lost = () => setOffline(true);
    const back = () => {
      setOffline(false);
      toast.success("Connection restored", { id: "network" });
    };
    window.addEventListener("online", back);
    window.addEventListener("offline", lost);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", lost);
    };
  }, []);
  return offline ? <p role="status" className="bg-muted px-4 py-2 text-center text-sm">You’re offline. Displayed data may be outdated. We’ll reconnect automatically.</p> : null;
}

export function StaleNotice({ retry, busy }: { retry: () => unknown; busy?: boolean }) {
  return <div role="status" className="flex items-center gap-3 rounded-xl bg-muted px-4 py-2 text-sm">
    Showing the last available data. Updates are temporarily unavailable.
    <Button variant="outline" size="sm" disabled={busy} onClick={() => void retry()}>Try Again</Button>
  </div>;
}
