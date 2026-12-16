"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, Kbd, Spinner, cn } from "@wavenexa/ui-components";
import { ArrowRight, Building2, CornerDownLeft, FileText, KeyRound, Layers, Network, Search, ShieldCheck, User, UsersRound, Webhook, Plug } from "lucide-react";
import { allNavItems } from "@/config/navigation";
import { liveModules } from "@/config/modules";
import { SiteIcon } from "@/lib/icons";
import { useDebouncedValue } from "@/foundation/shared/hooks/use-debounced-value";
import { useOrg } from "@/foundation/shared/hooks/use-organization";
import { qk } from "@/foundation/shared/services/api";
import { useActiveOrganization } from "../organization-context";
import { QUICK_ACTIONS } from "./quick-actions";

/** Contract of GET /organizations/:id/search?q= */
export interface SearchResult {
  type: "user" | "team" | "department" | "apikey" | "workspace" | "webhook" | "integration" | "file" | "role";
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
}

const TYPE_META: Record<SearchResult["type"], { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  user: { label: "Users", icon: User },
  team: { label: "Teams", icon: UsersRound },
  department: { label: "Departments", icon: Network },
  apikey: { label: "API keys", icon: KeyRound },
  workspace: { label: "Workspaces", icon: Layers },
  webhook: { label: "Webhooks", icon: Webhook },
  integration: { label: "Integrations", icon: Plug },
  file: { label: "Files", icon: FileText },
  role: { label: "Roles", icon: ShieldCheck },
};

interface Entry {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  run: () => void;
}

const matches = (q: string, ...fields: (string | undefined)[]) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
};

/** Global search (Ctrl/⌘ K): pages, settings, quick actions, apps, organizations and records. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const { organizationId, api, permissions } = useOrg();
  const { memberships, switchTo } = useActiveOrganization();
  const [text, setText] = React.useState("");
  const [cursor, setCursor] = React.useState(0);
  const q = useDebouncedValue(text.trim(), 200);
  const listRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (open) {
      setText("");
      setCursor(0);
    }
  }, [open]);

  const remote = useQuery({
    queryKey: qk(organizationId, "search", q),
    queryFn: ({ signal }) => api.get<{ results: SearchResult[] }>("/search", { q }, { signal }),
    enabled: open && q.length >= 2,
    staleTime: 15_000,
  });

  const go = React.useCallback(
    (href: string) => {
      onOpenChange(false);
      router.push(href);
    },
    [onOpenChange, router],
  );

  const entries: Entry[] = React.useMemo(() => {
    const out: Entry[] = [];
    const t = text.trim();
    const seen = new Set<string>();
    for (const item of allNavItems()) {
      // The same page can be in more than one menu (Foundation and a platform); list it once.
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      if (item.permission && !permissions.has(item.permission)) continue;
      if (t && !matches(t, item.label, item.description, ...(item.keywords ?? []))) continue;
      out.push({ id: `nav:${item.href}`, group: "Pages & settings", title: item.label, subtitle: item.description, icon: <SiteIcon name={item.icon} className="size-4" />, run: () => go(item.href) });
    }
    for (const a of QUICK_ACTIONS) {
      if (!permissions.has(a.permission) || (t && !matches(t, a.label))) continue;
      out.push({ id: `qa:${a.label}`, group: "Quick actions", title: a.label, icon: <a.icon className="size-4" />, run: () => go(a.href) });
    }
    if (t) {
      for (const m of liveModules()) {
        if (!matches(t, m.name, m.summary)) continue;
        out.push({ id: `app:${m.id}`, group: "Apps", title: m.name, subtitle: m.summary, icon: <SiteIcon name={m.icon} className="size-4" />, run: () => go(m.dashboardPath!) });
      }
      for (const m of memberships) {
        if (!matches(t, m.organization.name, m.organization.slug)) continue;
        out.push({
          id: `org:${m.organization.id}`,
          group: "Organizations",
          title: `Switch to ${m.organization.name}`,
          icon: <Building2 className="size-4" />,
          run: () => {
            switchTo(m.organization.id);
            onOpenChange(false);
          },
        });
      }
    }
    for (const r of remote.data?.results ?? []) {
      const meta = TYPE_META[r.type];
      const Icon = meta?.icon ?? FileText;
      out.push({ id: `rec:${r.type}:${r.id}`, group: meta?.label ?? "Results", title: r.title, subtitle: r.subtitle ?? undefined, icon: <Icon className="size-4" />, run: () => go(r.href) });
    }
    return out;
  }, [text, permissions, memberships, remote.data, go, switchTo, onOpenChange]);

  React.useEffect(() => setCursor(0), [text]);
  React.useEffect(() => {
    listRef.current?.querySelector(`[data-index="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, entries.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      entries[cursor]?.run();
    }
  };

  let index = -1;
  const groups = [...new Set(entries.map((e) => e.group))];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showClose={false}
          className="top-[12vh] block max-w-xl translate-y-0 gap-0 overflow-hidden p-0 shadow-2xl data-[state=open]:slide-in-from-bottom-0"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search users, teams, API keys, settings…"
              aria-label="Search"
              role="combobox"
              aria-expanded
              aria-controls="command-list"
              aria-activedescendant={entries[cursor] ? `cmd-${cursor}` : undefined}
              className="h-14 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-400"
            />
            {remote.isFetching && <Spinner size="sm" />}
            <Kbd>Esc</Kbd>
          </div>
          <div ref={listRef} id="command-list" role="listbox" className="max-h-[min(60vh,28rem)] overflow-y-auto p-2 scrollbar-thin">
            {entries.length === 0 ? (
              <p className="px-3 py-10 text-center text-sm text-muted-foreground">{q.length >= 2 && remote.isFetching ? "Searching…" : "No results"}</p>
            ) : (
              groups.map((g) => (
                <div key={g} role="group" aria-label={g} className="mb-1">
                  <p className="px-3 pb-1 pt-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</p>
                  {entries
                    .filter((e) => e.group === g)
                    .map((e) => {
                      index++;
                      const i = index;
                      return (
                        <button
                          key={e.id}
                          id={`cmd-${i}`}
                          data-index={i}
                          type="button"
                          role="option"
                          aria-selected={i === cursor}
                          onMouseMove={() => setCursor(i)}
                          onClick={e.run}
                          className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", i === cursor && "bg-primary-soft text-primary-soft-foreground")}
                        >
                          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">{e.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{e.title}</span>
                            {e.subtitle && <span className="block truncate text-xs text-muted-foreground">{e.subtitle}</span>}
                          </span>
                          {i === cursor ? <CornerDownLeft className="size-3.5 opacity-70" aria-hidden /> : <ArrowRight className="size-3.5 opacity-0" aria-hidden />}
                        </button>
                      );
                    })}
                </div>
              ))
            )}
          </div>
        </DialogContent>
    </Dialog>
  );
}
