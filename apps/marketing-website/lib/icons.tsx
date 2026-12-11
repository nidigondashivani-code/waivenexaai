import {
  ArrowRight, AudioLines, BadgeCheck, Bot, BookOpen, Boxes, Brain, ChartNoAxesCombined, CircleCheck, Clock, Database,
  Eye, FileText, Fingerprint, Gauge, GitBranch, Globe, Headphones, KeyRound, Languages, Layers, Lock, MessageCircle,
  Network, PhoneCall, ScrollText, Send, ShieldCheck, SquareMousePointer, Timer, Users, Wand, Webhook, Workflow, Zap,
  type LucideIcon,
} from "lucide-react";

/** Icons referenced by name from `lib/site.ts`, so content stays plain serialisable data. */
export const icons = {
  ArrowRight, AudioLines, BadgeCheck, Bot, BookOpen, Boxes, Brain, ChartNoAxesCombined, CircleCheck, Clock, Database,
  Eye, FileText, Fingerprint, Gauge, GitBranch, Globe, Headphones, KeyRound, Languages, Layers, Lock, MessageCircle,
  Network, PhoneCall, ScrollText, Send, ShieldCheck, SquareMousePointer, Timer, Users, Wand, Webhook, Workflow, Zap,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export function SiteIcon({ name, className }: { name: IconName; className?: string }) {
  const Cmp = icons[name];
  return <Cmp aria-hidden className={className} />;
}
