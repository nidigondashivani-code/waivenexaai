"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge, Button, IconTile, SearchInput, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@wavenexa/ui-components";
import { ArrowRight, BookOpen, Lightbulb, Sparkles } from "lucide-react";
import { allNavItems, isNavItemActive } from "@/config/navigation";
import { routes } from "@/config/routes";
import { SiteIcon } from "@/lib/icons";
import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { QUICK_ACTIONS } from "./quick-actions";
import { API_DOCS_URL } from "./menus";

/** Page-specific guidance shown in the assistant panel. */
const TIPS: Record<string, string[]> = {
  [routes.dashboard]: ["Widgets update as your modules report usage.", "The security score improves when you require 2FA and set an IP allowlist."],
  [routes.users]: ["Invite people with a role; they join when they accept the email.", "Export the directory as CSV from the table toolbar."],
  [routes.departments]: ["A department head is always a member of their department.", "Deleting a department keeps its people, just unassigned."],
  [routes.teams]: ["Teams can belong to a department and have one manager."],
  [routes.roles]: ["System roles are fixed; create custom roles for anything in between.", "Custom roles add permissions on top of a member's base role."],
  [routes.permissions]: ["Tick cells in the matrix to grant a permission to a custom role."],
  [routes.apiKeys]: ["Keys are shown once. Store them in a secret manager.", "Give each key only the scopes it needs."],
  [routes.webhooks]: ["Verify the X-WaiveNexa-Signature header on every delivery.", "Failed deliveries retry with backoff; you can resend any delivery."],
  [routes.security]: ["Require 2FA for everyone, then check the members who still need to enrol."],
  [routes.billing]: ["Usage resets on the first of each month (UTC)."],
};

/**
 * Right utility panel (Ctrl/⌘ J): what this page does, tips, and the actions you can take from it.
 * The ask box searches the platform; conversational AI arrives with the AI modules.
 */
export function AssistantPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const pathname = usePathname();
  const { permissions } = useOrg();
  const [query, setQuery] = React.useState("");
  const page = allNavItems().find((i) => isNavItemActive(i, pathname));
  const tips = TIPS[page?.href ?? ""] ?? [];
  const actions = QUICK_ACTIONS.filter((a) => permissions.has(a.permission));
  const q = query.trim().toLowerCase();
  const results = q
    ? allNavItems().filter(
        (i) => (!i.permission || permissions.has(i.permission)) && `${i.label} ${i.description ?? ""} ${(i.keywords ?? []).join(" ")}`.toLowerCase().includes(q),
      )
    : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <div className="flex items-center gap-3">
            <IconTile tone="gradient" size="sm">
              <Sparkles />
            </IconTile>
            <div>
              <SheetTitle>Assistant</SheetTitle>
              <SheetDescription>Help for {page?.label ?? "this page"}</SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="How do I…? (e.g. invite, 2FA, webhook)" aria-label="Ask the assistant" autoFocus />
          {q ? (
            <section aria-label="Answers">
              {results.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing matches “{query}”. Try the API reference or contact support from the Help menu.</p>
              ) : (
                <ul className="grid gap-2">
                  {results.map((r) => (
                    <li key={r.href}>
                      <Link href={r.href} onClick={() => onOpenChange(false)} className="flex items-center gap-3 rounded-xl border border-border p-3 transition-colors hover:bg-muted/50">
                        <SiteIcon name={r.icon} className="size-4 text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">{r.label}</span>
                          <span className="block text-xs text-muted-foreground">{r.description}</span>
                        </span>
                        <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <>
              {page && (
                <section className="rounded-2xl bg-primary-soft/50 p-4">
                  <Badge variant="soft" size="sm" className="mb-2">
                    You&apos;re on
                  </Badge>
                  <p className="font-bold">{page.label}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{page.description}</p>
                </section>
              )}
              {tips.length > 0 && (
                <section aria-labelledby="tips-title">
                  <h3 id="tips-title" className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Lightbulb className="size-3.5" aria-hidden /> Tips
                  </h3>
                  <ul className="grid gap-2 text-sm">
                    {tips.map((t) => (
                      <li key={t} className="rounded-xl border border-border p-3">
                        {t}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {actions.length > 0 && (
                <section aria-labelledby="actions-title">
                  <h3 id="actions-title" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Do something
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {actions.map((a) => (
                      <Button key={a.label} asChild variant="outline" size="sm" className="justify-start" leftIcon={<a.icon />}>
                        <Link href={a.href} onClick={() => onOpenChange(false)}>
                          {a.label}
                        </Link>
                      </Button>
                    ))}
                  </div>
                </section>
              )}
              <Button asChild variant="soft" leftIcon={<BookOpen />}>
                <a href={API_DOCS_URL} target="_blank" rel="noreferrer">
                  Open the API reference
                </a>
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
