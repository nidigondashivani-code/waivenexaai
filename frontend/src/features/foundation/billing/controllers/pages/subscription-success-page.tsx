import * as React from "react";
import { CheckCircle2, Loader2, AlertTriangle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@wavenexa/ui";
import { useRouter, useSearchParams } from "@/shared/controllers/router";
import { request } from "@/services/api/client";
import { useAuth } from "@/controllers/providers/auth-provider";
import { readActiveOrganizationId } from "@/services/auth/active-organization";

interface ConfirmResponse {
  status: "active" | "pending";
  subscription?: { planName?: string; planId?: string };
  credits?: { totalCredits?: number; remainingCredits?: number };
}

export default function SubscriptionSuccessPage() {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const sessionId = params.get("session_id");
  const [state, setState] = React.useState<{ loading: boolean; error: string | null; data: ConfirmResponse | null }>({
    loading: !!sessionId,
    error: null,
    data: null,
  });

  React.useEffect(() => {
    if (!sessionId || auth.status === "loading") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const activeOrgId = readActiveOrganizationId();
    // The API re-reads the session from Stripe; if the payment is still settling, ask again for a few seconds.
    const confirm = (attempt: number) => {
      request<ConfirmResponse>("/subscription/confirm-checkout", {
        method: "POST",
        headers: activeOrgId ? { "X-Organization-Id": activeOrgId } : undefined,
        body: { sessionId },
      })
        .then(async (data) => {
          if (!active) return;
          if (data.status === "pending" && attempt < 6) {
            timer = setTimeout(() => confirm(attempt + 1), 2000);
            return;
          }
          if (data.status === "active") {
            await auth.reload().catch(() => null);
            await queryClient.invalidateQueries();
          }
          if (active) setState({ loading: false, error: null, data });
        })
        .catch((err: Error) => {
          if (active) setState({ loading: false, error: err.message, data: null });
        });
    };
    confirm(0);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, auth.status, auth.reload, queryClient]);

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
      ) : state.error || state.data?.status === "pending" ? (
        <>
          <AlertTriangle className="size-12 text-warning" aria-hidden />
          <h1 className="mt-6 text-2xl font-bold">Payment confirmation pending</h1>
          <p className="mt-2 text-sm text-muted-foreground">{state.error ?? "Stripe is still confirming your payment. Your plan will activate automatically as soon as it is confirmed."}</p>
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
