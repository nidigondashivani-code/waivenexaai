import { reportFailure, retryRead, retryDelay, transient } from "@/services/api/recovery";
import { RecoveryBoundary, ConnectionStatus } from "@/shared/views/components/recovery";
import { CurrencyProvider } from "@/currency";
import * as React from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { Toaster, toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { AuthProvider } from "@/controllers/providers/auth-provider";


/** Errors that mean "you can't be here" are explained once, globally, instead of per screen. */
function handleGlobalError(error: unknown) {
  if (!(error instanceof ApiError)) return;
  if (error.code === "MFA_REQUIRED") {
    toast.error("Two-factor authentication required", { id: "mfa-required", description: error.message });
  } else if (error.code === "IP_NOT_ALLOWED" || error.code === "IP_BLOCKED") {
    toast.error("Access restricted", { id: "ip-policy", description: error.message });
  }
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: (error, query) => {
      reportFailure(error, "query");
      handleGlobalError(error);
      if (query.state.data !== undefined && transient(error)) toast.error("Updates paused. Displayed data may be outdated.", { id: "stale-data" });
    } }),
    mutationCache: new MutationCache({ onError: error => { reportFailure(error, "mutation"); handleGlobalError(error); } }),
    defaultOptions: {
      mutations: { retry: false, networkMode: "always" },
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: retryRead,
        retryDelay,
        refetchOnReconnect: true,
      },
    },
  });
}

/**
 * App-wide providers shared by the marketing site, auth flow and dashboard:
 * light theme, React Query, session, tooltips, confirmation modal and toasts.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(makeQueryClient);
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <ConnectionStatus />
        <RecoveryBoundary>
          <CurrencyProvider><AuthProvider>{children}</AuthProvider></CurrencyProvider>
        </RecoveryBoundary>
      </QueryClientProvider>
      <Toaster theme="light" />
    </MotionConfig>
  );
}
