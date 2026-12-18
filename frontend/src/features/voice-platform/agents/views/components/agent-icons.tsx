import * as React from "react";
import { SimpleTooltip, cn } from "@wavenexa/ui";
import {
  BellRing,
  Bot,
  Building2,
  CalendarCheck,
  Code2,
  ConciergeBell,
  Globe,
  Hash,
  Headphones,
  Landmark,
  MessageCircle,
  MessagesSquare,
  Phone,
  Sparkles,
  Stethoscope,
  TrendingUp,
  UserSearch,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { DEPLOYMENT_CHANNELS } from "@/features/voice-platform/shared/models/constants";
import type { AgentTemplate, DeploymentChannel } from "@/features/voice-platform/shared/models/types";

export const TEMPLATE_ICONS: Record<AgentTemplate, LucideIcon> = {
  receptionist: ConciergeBell,
  sales: TrendingUp,
  support: Headphones,
  recruiter: UserSearch,
  interviewer: MessagesSquare,
  appointments: CalendarCheck,
  collections: Wallet,
  reminders: BellRing,
  healthcare: Stethoscope,
  banking: Landmark,
  custom: Sparkles,
};

export const CHANNEL_ICONS: Record<DeploymentChannel, LucideIcon> = {
  website: Globe,
  phone: Phone,
  whatsapp: MessageCircle,
  crm: Building2,
  slack: Hash,
  teams: Users,
  api: Code2,
};

export const channelLabel = (c: DeploymentChannel) => DEPLOYMENT_CHANNELS.find((x) => x.value === c)?.label ?? c;

export function TemplateIcon({ template, className }: { template: AgentTemplate; className?: string }) {
  const Icon = TEMPLATE_ICONS[template] ?? Bot;
  return <Icon className={className} aria-hidden />;
}

/** Row of small channel icons with tooltips. */
export function ChannelIcons({ channels, className }: { channels: DeploymentChannel[]; className?: string }) {
  if (!channels.length) return <span className={cn("text-xs text-muted-foreground", className)}>No channels yet</span>;
  return (
    <ul className={cn("flex flex-wrap items-center gap-1.5", className)} aria-label="Deployment channels">
      {channels.map((c) => {
        const Icon = CHANNEL_ICONS[c];
        return (
          <li key={c}>
            <SimpleTooltip content={channelLabel(c)}>
              <span tabIndex={0} className="grid size-7 place-items-center rounded-lg border border-border bg-muted/40 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30">
                <Icon className="size-3.5" aria-hidden />
                <span className="sr-only">{channelLabel(c)}</span>
              </span>
            </SimpleTooltip>
          </li>
        );
      })}
    </ul>
  );
}
