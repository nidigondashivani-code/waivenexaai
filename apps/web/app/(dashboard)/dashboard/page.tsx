"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
  IconTile,
  PageHeader,
  Progress,
  Skeleton,
  Stagger,
  StaggerItem,
  cn,
} from "@wavenexa/ui-components";
import { ArrowRight, ArrowUpRight, Check, PartyPopper, ShieldCheck, X } from "lucide-react";
import { useActiveOrganization } from "@/components/dashboard/organization-context";
import { modulePath, modules } from "@/config/modules";
import { routes } from "@/config/routes";
import { orgApi } from "@/lib/api/auth";
import type { Workspace } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { SiteIcon, type IconName } from "@/lib/icons";

function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function useWorkspaces(organizationId: string) {
  const [workspaces, setWorkspaces] = React.useState<Workspace[] | null>(null);
  React.useEffect(() => {
    let active = true;
    setWorkspaces(null);
    orgApi
      .listWorkspaces(organizationId)
      .then((r) => active && setWorkspaces(r.workspaces))
      .catch(() => active && setWorkspaces([]));
    return () => {
      active = false;
    };
  }, [organizationId]);
  return workspaces;
}

/** Shown once, right after the setup wizard, then dismissed by clearing `?welcome=1`. */
function WelcomeBanner({ organization }: { organization: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const show = params.get("welcome") === "1";

  return (
    <AnimatePresence initial>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          className="mb-6 overflow-hidden"
        >
          <div role="status" className="relative overflow-hidden rounded-2xl bg-brand-gradient p-6 text-white shadow-glow sm:p-7">
            <div aria-hidden className="absolute -right-10 -top-16 size-56 rounded-full bg-white/15 blur-2xl" />
            <div className="relative flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/20">
                <PartyPopper className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">{organization} is live</h2>
                <p className="mt-1 max-w-2xl text-sm text-white/85">
                  Your organization and first workspace are ready. Work through the checklist below to launch your first AI agent.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.replace(routes.dashboard, { scroll: false })}
                className="rounded-lg p-1.5 text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-white/50"
                aria-label="Dismiss welcome message"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ChecklistItem {
  title: string;
  body: string;
  done: boolean;
  href?: string;
  icon: IconName;
}

function GettingStarted({ items }: { items: ChecklistItem[] }) {
  const done = items.filter((i) => i.done).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting started</CardTitle>
        <CardDescription>
          {done} of {items.length} complete
        </CardDescription>
        <CardAction>
          <span className="font-mono text-sm font-semibold text-primary">{Math.round((done / items.length) * 100)}%</span>
        </CardAction>
      </CardHeader>
      <Progress value={(done / items.length) * 100} aria-label="Setup progress" />
      <ol className="-mx-2 grid">
        {items.map((item) => {
          const content = (
            <>
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full border",
                  item.done ? "border-success bg-success text-success-foreground" : "border-border bg-muted/50 text-muted-foreground",
                )}
              >
                {item.done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <SiteIcon name={item.icon} className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm font-semibold", item.done && "text-muted-foreground line-through decoration-muted-foreground/40")}>{item.title}</span>
                <span className="block text-xs text-muted-foreground">{item.body}</span>
              </span>
              <span className="sr-only">{item.done ? "Done" : "To do"}</span>
              {!item.done && item.href && (
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
              )}
            </>
          );
          return (
            <li key={item.title}>
              {!item.done && item.href ? (
                <Link
                  href={item.href}
                  className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-2 py-2.5">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function ModuleLauncher() {
  return (
    <section aria-labelledby="modules-title">
      <h2 id="modules-title" className="mb-3 text-sm font-semibold text-muted-foreground">
        Your modules
      </h2>
      <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map((m) => (
          <StaggerItem key={m.id}>
            <Link
              href={modulePath(m.id)}
              className="group flex h-full items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 motion-reduce:hover:translate-y-0"
            >
              <IconTile size="sm">
                <SiteIcon name={m.icon} />
              </IconTile>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm font-bold">
                  {m.name}
                  <ArrowUpRight aria-hidden className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{m.summary}</span>
              </span>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

function FoundationDashboard() {
  const { user } = useAuth();
  const { active } = useActiveOrganization();
  const workspaces = useWorkspaces(active.organization.id);
  const firstName = user?.name.split(" ")[0] ?? "there";

  const checklist: ChecklistItem[] = [
    { title: "Create your account", body: "Verified and signed in.", done: true, icon: "UserPlus" },
    { title: "Set up your organization", body: `${active.organization.name} is your tenant.`, done: true, icon: "Building2" },
    { title: "Create a workspace", body: "A home for each team's agents and contacts.", done: !!workspaces?.length, icon: "LayoutDashboard" },
    { title: "Build your first AI agent", body: "Start from a template in AI Agents.", done: false, icon: "Bot", href: modulePath("agents") },
    { title: "Connect a channel", body: "Add a phone number or WhatsApp Business.", done: false, icon: "PhoneCall", href: modulePath("voice") },
    { title: "Add knowledge", body: "Upload the documents agents answer from.", done: false, icon: "BookOpen", href: modulePath("knowledge") },
    { title: "Invite your team", body: "Bring in admins, agents and analysts.", done: false, icon: "Users", href: `${routes.users}?action=invite` },
  ];

  return (
    <>
      <WelcomeBanner organization={active.organization.name} />
      <PageHeader
        eyebrow={
          <span className="font-mono text-2xs uppercase tracking-[0.14em] text-muted-foreground">
            {new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date())}
          </span>
        }
        title={`${greeting()}, ${firstName}`}
        description={`Your Foundation Dashboard for ${active.organization.name}: set up the platform, then open any module from here or the sidebar.`}
        actions={
          <Button asChild rightIcon={<ArrowRight />}>
            <Link href={modulePath("agents")}>Build an agent</Link>
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          <GettingStarted items={checklist} />
          <ModuleLauncher />
        </div>

        <aside className="grid content-start gap-6" aria-label="Organization and account">
          <Card>
            <CardHeader>
              <CardTitle>Organization</CardTitle>
              <CardAction>
                <Badge variant={active.role === "OWNER" ? "default" : "secondary"} size="sm" className="capitalize">
                  {active.role.toLowerCase()}
                </Badge>
              </CardAction>
            </CardHeader>
            <div className="flex items-center gap-3">
              <Avatar name={active.organization.name} shape="square" />
              <div className="min-w-0">
                <div className="truncate font-semibold">{active.organization.name}</div>
                <div className="truncate font-mono text-2xs text-muted-foreground">{active.organization.slug}.wavenexa.ai</div>
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Workspaces</h3>
              {workspaces === null ? (
                <div className="grid gap-2">
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                </div>
              ) : workspaces.length === 0 ? (
                <p className="text-sm text-muted-foreground">No workspaces yet.</p>
              ) : (
                <ul className="grid gap-1.5">
                  {workspaces.map((w) => (
                    <li key={w.id} className="flex items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-2 text-sm">
                      <span aria-hidden className="size-2 rounded-full bg-primary" />
                      <span className="min-w-0 flex-1 truncate font-medium">{w.name}</span>
                      <span className="font-mono text-2xs text-muted-foreground">/{w.slug}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account security</CardTitle>
            </CardHeader>
            <div className="flex items-center gap-3 text-sm">
              <IconTile size="sm" tone="success">
                <ShieldCheck />
              </IconTile>
              <div className="min-w-0">
                <div className="truncate font-semibold">{user?.email}</div>
                <div className="text-xs text-muted-foreground">{user?.emailVerified ? "Email verified" : "Email not verified"}</div>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" fullWidth>
              <Link href={routes.account}>Manage sessions</Link>
            </Button>
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function DashboardHomePage() {
  return (
    <React.Suspense>
      <FoundationDashboard />
    </React.Suspense>
  );
}
