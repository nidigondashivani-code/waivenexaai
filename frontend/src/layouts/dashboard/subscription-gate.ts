import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@wavenexa/ui";
import { isAllowedWhileLocked, routes } from "@/config/routes";
import { onPaymentRequired } from "@/services/api/client";
import { setSubscriptionLocked } from "@/services/auth/subscription-lock";
import { usePathname, useRouter } from "@/shared/controllers/router";
import { subscriptionLockRedirect } from "@/shared/controllers/router/guards";
import { qk } from "@/shared/services/api";
import { useAppRole } from "@/shared/services/hooks/use-app-role";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { useSubscriptionLock } from "@/features/foundation/billing/services/api";

/**
 * Whether the active organization is locked out of the dashboard. Platform administrators are never
 * locked (they run the platform, not a subscription); for everyone else it is what the API reported,
 * and "unknown" (not loaded, 403 for an employee, request failed) counts as not locked.
 */
export function useDashboardLock() {
  const role = useAppRole();
  const { locked, checking } = useSubscriptionLock();
  const exempt = role === "SUPER_ADMIN";
  return { locked: locked && !exempt, checking: checking && !exempt };
}

/**
 * The dashboard's subscription lock, run once by the shell:
 *
 * - keeps the route guard's flag in step with the API, so typed URLs are redirected before they load;
 * - returns where the current page must go instead (null to render it), for the first load and for a
 *   lock that starts while the dashboard is open;
 * - listens for 402 answers from any request: `SUBSCRIPTION_REQUIRED` shows the server's message and
 *   opens the Subscription Required page, `INSUFFICIENT_CREDITS` shows the server's message.
 *
 * All of it is presentation: the API refuses premium calls on a locked organization by itself.
 */
export function useSubscriptionGate(): { redirectTo: string | null; checking: boolean } {
  const pathname = usePathname();
  const router = useRouter();
  const client = useQueryClient();
  const { organizationId } = useOrg();
  const { locked, checking } = useDashboardLock();
  const redirectTo = subscriptionLockRedirect(pathname, locked);

  React.useEffect(() => {
    setSubscriptionLocked(locked);
    return () => setSubscriptionLocked(false);
  }, [locked]);

  React.useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  const path = React.useRef(pathname);
  path.current = pathname;
  React.useEffect(
    () =>
      onPaymentRequired((error) => {
        if (error.code === "INSUFFICIENT_CREDITS") {
          toast.error(error.message, { id: error.code });
          return;
        }
        if (error.code !== "SUBSCRIPTION_REQUIRED") return;
        // The plan stopped being usable since it was last read (the trial just ran out, say).
        void client.invalidateQueries({ queryKey: qk(organizationId, "billing", "subscription-current") });
        // Billing, the account page and the upgrade page stay open; a background request there is not news.
        if (isAllowedWhileLocked(path.current)) return;
        toast.error(error.message, { id: error.code });
        router.replace(routes.subscriptionRequired);
      }),
    [client, organizationId, router],
  );

  return { redirectTo, checking };
}
