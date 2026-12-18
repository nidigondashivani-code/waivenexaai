import * as React from "react";
import { useRouter, useSearchParams } from "@/shared/controllers/router";
import { Spinner, toast } from "@wavenexa/ui";
import { PROVIDER_NAMES, TOASTS } from "@/modules/authentication/constants";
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
    const provider = PROVIDER_NAMES[params.get("provider") ?? ""] ? params.get("provider")! : "";
    const fail = (code: string) =>
      router.replace(`/login?error=${encodeURIComponent(code)}${provider ? `&provider=${provider}` : ""}`);
    if (params.get("status") !== "success") return fail(params.get("error") ?? "OAUTH_FAILED");
    (async () => {
      const auth = tokenStore.get() ? null : await refreshSession();
      if (!auth && !tokenStore.get()) return fail("OAUTH_FAILED");
      const me = auth ? await establish(auth) : await authApi.me();
      if (provider) toast.success(TOASTS.providerSuccess(PROVIDER_NAMES[provider]!));
      router.replace(routeAfterAuth(me));
    })().catch(() => fail("OAUTH_FAILED"));
  }, [params, router, establish, routeAfterAuth]);

  return (
    <div className="flex flex-col items-center gap-4 py-10 text-center">
      <Spinner size="lg" className="text-primary" />
      <p className="text-sm text-muted-foreground">Signing you in with {PROVIDER_NAMES[params.get("provider") ?? ""] ?? "your provider"}…</p>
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
