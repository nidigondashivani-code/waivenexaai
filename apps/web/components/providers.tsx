"use client";

import * as React from "react";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, Toaster, TooltipProvider, toast } from "@wavenexa/ui-components";
import { ApiError } from "@/lib/api/client";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { ConfirmProvider } from "@/foundation/shared/components/confirm-dialog";

/** WaiveNexa is a white-theme product: one light theme everywhere, blue accent. */
const theme = { defaultMode: "light", accent: "blue" } as const;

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
    queryCache: new QueryCache({ onError: handleGlobalError }),
    mutationCache: new MutationCache({ onError: handleGlobalError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Never retry client errors (4xx); retry transient failures twice.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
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
    <ThemeProvider config={theme} forcedTheme="light">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
      <Toaster />
    </ThemeProvider>
  );
}
