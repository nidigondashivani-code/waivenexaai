import * as React from "react";
import { CheckCircle2, Loader2, AlertTriangle } from "lucide-react";
import { Button } from "@wavenexa/ui";
import { useRouter, useSearchParams } from "@/shared/controllers/router";
import { request } from "@/services/api/client";

interface ConfirmResponse {
  status: "active" | "pending";
  subscription?: { planName?: string; planId?: string };
  credits?: { totalCredits?: number; remainingCredits?: number };
}

export default function SubscriptionSuccessPage() {
  const params = useSearchParams();
  const router = useRouter();
  const sessionId = params.get("session_id");
  const [state, setState] = React.useState<{ loading: boolean; error: string | null; data: ConfirmResponse | null }>({
    loading: !!sessionId,
    error: null,
    data: null,
  });

  React.useEffect(() => {
    if (!sessionId) return;
    let active = true;
    request<ConfirmResponse>("/subscription/confirm-checkout", {
      method: "POST",
      body: { sessionId },
    })
      .then((data) => {
        if (active) setState({ loading: false, error: null, data });
      })
      .catch((err: Error) => {
        if (active) setState({ loading: false, error: err.message, data: null });
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  React.useEffect(() => {
    if (!state.loading && state.data?.status === "active") {
      const timer = setTimeout(() => router.replace("/dashboard"), 4000);
      return () => clearTimeout(timer);
    }
  }, [state.loading, state.data, router]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 py-16 text-center">
      {state.loading ? (
        <>
          <Loader2 className="size-12 animate-spin text-primary" aria-hidden />
          <h1 className="mt-6 text-2xl font-bold">Confirming your subscription…</h1>
          <p className="mt-2 text-sm text-muted-foreground">Please wait while we activate your plan and allocate your AI credits.</p>
        </>
      ) : state.error ? (
        <>
          <AlertTriangle className="size-12 text-warning" aria-hidden />
          <h1 className="mt-6 text-2xl font-bold">Payment confirmation pending</h1>
          <p className="mt-2 text-sm text-muted-foreground">{state.error}</p>
          <Button className="mt-6" onClick={() => router.push("/dashboard/billing")}>
            Go to Billing
          </Button>
        </>
      ) : (
        <>
          <CheckCircle2 className="size-14 text-success" aria-hidden />
          <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Payment Successful</h1>
          <p className="mt-2 text-muted-foreground">
            Your <span className="font-semibold text-foreground">{state.data?.subscription?.planName ?? "paid"}</span> plan is now active.
          </p>
          {state.data?.credits?.totalCredits !== undefined && (
            <div className="mt-5 rounded-2xl border border-border bg-primary-soft/50 px-6 py-4 text-sm font-semibold text-primary">
              {state.data.credits.totalCredits.toLocaleString("en-IN")} AI credits have been added to your wallet.
            </div>
          )}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" onClick={() => router.replace("/dashboard")}>
              Go to Dashboard
            </Button>
            <Button variant="outline" size="lg" onClick={() => router.push("/dashboard/billing")}>
              View Billing
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
