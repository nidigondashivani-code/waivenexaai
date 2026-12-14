"use client";

import * as React from "react";
import { Badge, Separator, cn } from "@wavenexa/ui-components";
import { ArrowRight, Building2, Crown, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from "@/lib/auth/demo-accounts";
import { APP_ROLE_LABELS, type AppRole } from "@/lib/auth/roles";

const ICONS: Partial<Record<AppRole, React.ComponentType<{ className?: string }>>> = {
  SUPER_ADMIN: Crown,
  ORG_ADMIN: ShieldCheck,
  MANAGER: UsersRound,
  EMPLOYEE: UserRound,
};

/**
 * Development sign-in: one click per demo role. Only rendered with the mock auth provider
 * (NEXT_PUBLIC_AUTH_PROVIDER=mock), never against a real backend.
 */
export function DemoAccounts({ onPick, disabled }: { onPick: (account: DemoAccount) => void; disabled?: boolean }) {
  return (
    <section aria-labelledby="demo-accounts-title" className="mt-2">
      <Separator label="Demo accounts" className="my-6" />
      <h2 id="demo-accounts-title" className="sr-only">
        Sign in with a demo account
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {DEMO_ACCOUNTS.map((account) => {
          const Icon = ICONS[account.role] ?? Building2;
          return (
            <li key={account.email}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(account)}
                title={account.summary}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-all",
                  "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  "disabled:pointer-events-none disabled:opacity-60",
                )}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-foreground">{APP_ROLE_LABELS[account.role]}</span>
                  <span className="block truncate text-xs text-muted-foreground">{account.email}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <Badge variant="soft">Development</Badge>
        Every demo account uses the password <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{DEMO_PASSWORD}</code>
      </p>
    </section>
  );
}
