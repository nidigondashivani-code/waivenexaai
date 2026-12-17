import * as React from "react";
import { useRouter, useSearchParams } from "@/shared/controllers/router";
import { Spinner } from "@wavenexa/ui";
import { authApi } from "@/services/api/auth";
import { refreshSession, tokenStore } from "@/services/api/client";
import { useAuth } from "@/controllers/providers/auth-provider";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

/**
 * OAuth landing page. The API has already set the refresh cookie; no tokens are in the URL.
 * We exchange the cookie for an access token and route the user on.
 */
function Callback() {
  const router = useRouter();
  const params = useSearchParams();
  const { establish, routeAfterAuth } = useAuth();
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (params.get("status") !== "success") {
      router.replace(`/login?error=${encodeURIComponent(params.get("error") ?? "OAUTH_FAILED")}`);
      return;
    }
    (async () => {
      const auth = tokenStore.get() ? null : await refreshSession();
      if (!auth && !tokenStore.get()) return router.replace("/login?error=OAUTH_FAILED");
      const me = auth ? await establish(auth) : await authApi.me();
      router.replace(routeAfterAuth(me));
    })().catch(() => router.replace("/login?error=OAUTH_FAILED"));
  }, [params, router, establish, routeAfterAuth]);

  return (
    <div className="flex flex-col items-center gap-4 py-10 text-center">
      <Spinner size="lg" className="text-primary" />
      <p className="text-sm text-muted-foreground">Signing you in with {params.get("provider") ?? "your provider"}…</p>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={0} />}>
      <Callback />
    </React.Suspense>
  );
}
