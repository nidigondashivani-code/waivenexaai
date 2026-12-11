"use client";

import * as React from "react";
import { Button, Separator, SimpleTooltip, TooltipProvider } from "@wavenexa/ui-components";
import { authApi } from "@/lib/api/auth";
import { oauthUrl } from "@/lib/api/client";
import type { OAuthProvider } from "@/lib/api/types";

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

function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
    </svg>
  );
}

const PROVIDERS: { id: OAuthProvider; label: string; mark: React.ReactNode }[] = [
  { id: "google", label: "Google", mark: <GoogleMark /> },
  { id: "microsoft", label: "Microsoft", mark: <MicrosoftMark /> },
  { id: "github", label: "GitHub", mark: <GitHubMark /> },
];

/** Sign-in buttons for Google, Microsoft and GitHub. Providers the API hasn't configured are disabled. */
export function OAuthButtons({ label = "or continue with" }: { label?: string }) {
  const [enabled, setEnabled] = React.useState<OAuthProvider[] | null>(null);
  const [pending, setPending] = React.useState<OAuthProvider | null>(null);

  React.useEffect(() => {
    authApi
      .oauthProviders()
      .then((r) => setEnabled(r.providers))
      .catch(() => setEnabled([]));
  }, []);

  return (
    <TooltipProvider>
      <Separator label={label} className="my-6" />
      <div className="grid grid-cols-3 gap-2.5">
        {PROVIDERS.map((p) => {
          const available = enabled === null || enabled.includes(p.id);
          const button = (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={!available || pending !== null}
              loading={pending === p.id}
              leftIcon={p.mark}
              aria-label={`Continue with ${p.label}`}
              onClick={() => {
                setPending(p.id);
                window.location.assign(oauthUrl(p.id));
              }}
            >
              <span className="hidden sm:inline">{p.label}</span>
            </Button>
          );
          return available ? (
            <React.Fragment key={p.id}>{button}</React.Fragment>
          ) : (
            <SimpleTooltip key={p.id} content={`${p.label} sign-in isn't configured`}>
              <span tabIndex={0}>{button}</span>
            </SimpleTooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
