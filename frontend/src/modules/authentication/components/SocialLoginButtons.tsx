import * as React from "react";
import { Button, Separator, toast } from "@wavenexa/ui";
import { authApi } from "@/services/api/auth";
import { oauthUrl } from "@/services/api/client";
import type { OAuthProvider } from "@/services/api/types";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.43.34-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}

function MicrosoftMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
      <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
      <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
      <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
    </svg>
  );
}

const PROVIDERS: { id: OAuthProvider; label: string; mark: React.ReactNode }[] = [
  { id: "google", label: "Google", mark: <GoogleMark /> },
  { id: "microsoft", label: "Microsoft", mark: <MicrosoftMark /> },
];

// Both faces of the flip card show these buttons: ask the API once per page load.
let providersRequest: Promise<OAuthProvider[]> | null = null;
function loadProviders(): Promise<OAuthProvider[]> {
  providersRequest ??= authApi
    .oauthProviders()
    .then((r) => r.providers)
    .catch(() => {
      providersRequest = null;
      return [];
    });
  return providersRequest;
}

/**
 * "Continue with Google / Microsoft". Each button sends the browser to the API, which redirects to the
 * provider's own sign-in page and back. A provider only works once its credentials are configured on the
 * API (GOOGLE_CLIENT_ID/SECRET, MICROSOFT_CLIENT_ID/SECRET); until then pressing it explains that instead.
 */
export function SocialLoginButtons({ label = "or continue with" }: { label?: string }) {
  const [enabled, setEnabled] = React.useState<OAuthProvider[]>([]);
  const [pending, setPending] = React.useState<OAuthProvider | null>(null);

  React.useEffect(() => {
    let active = true;
    void loadProviders().then((providers) => active && setEnabled(providers));
    // Coming back with the browser's Back button restores this page from cache: make the buttons usable again.
    const reset = (e: PageTransitionEvent) => e.persisted && setPending(null);
    window.addEventListener("pageshow", reset);
    return () => {
      active = false;
      window.removeEventListener("pageshow", reset);
    };
  }, []);

  async function start(provider: (typeof PROVIDERS)[number]) {
    if (pending) return;
    setPending(provider.id);
    let available = enabled.includes(provider.id);
    if (!available) {
      // The list may have been fetched before the API was ready: ask again before giving up.
      providersRequest = null;
      const providers = await loadProviders();
      setEnabled(providers);
      available = providers.includes(provider.id);
    }
    if (!available) {
      setPending(null);
      toast.error(`${provider.label} sign-in is not available`, {
        id: "oauth-unavailable",
        description: `${provider.label} sign-in hasn't been set up for this workspace yet. Please use your email instead.`,
      });
      return;
    }
    window.location.assign(oauthUrl(provider.id));
  }

  return (
    <>
      <Separator label={label} className="my-3.5" />
      <div className="grid grid-cols-2 gap-2.5">
        {PROVIDERS.map((p) => (
          <Button
            key={p.id}
            type="button"
            variant="outline"
            fullWidth
            className="min-w-0 gap-2 bg-white/80 hover:bg-white motion-safe:hover:-translate-y-px"
            aria-label={`Continue with ${p.label}`}
            disabled={pending !== null && pending !== p.id}
            loading={pending === p.id}
            leftIcon={p.mark}
            onClick={() => void start(p)}
          >
            {p.label}
          </Button>
        ))}
      </div>
    </>
  );
}
