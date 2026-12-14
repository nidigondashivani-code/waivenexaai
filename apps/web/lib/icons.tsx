import {
  Activity, Code2, CreditCard, HardDrive, ShieldHalf, UsersRound,
  ArrowRight, AudioLines, BadgeCheck, Bell, BookOpen, Bot, Boxes, Brain, Building2, CalendarClock, ChartNoAxesCombined,
  CircleCheck, Clock, Contact, Database, Eye, FileText, Fingerprint, Gauge, GitBranch, Globe, Handshake, Headphones,
  Kanban, KeyRound, Languages, Layers, LayoutDashboard, ListChecks, Lock, Mail, MessageCircle, MessagesSquare, Network,
  Phone, PhoneCall, Play, Plug, Repeat, Rocket, Route, ScrollText, Search, Send, Settings, ShieldCheck, ShoppingBag,
  Smile, Sparkles, SquareMousePointer, Target, Timer, TrendingUp, Upload, UserPlus, Users, Wand, Webhook, Workflow,
  LogOut, UserRound, Zap,
  Library, SlidersHorizontal, Mic, WandSparkles, PhoneIncoming, Disc3, Server, ArrowLeft,
  type LucideIcon,
} from "lucide-react";

/** Icons referenced by name from content and config files, so those stay plain serialisable data. */
export const icons = {
  Activity, Code2, CreditCard, HardDrive, ShieldHalf, UsersRound,
  ArrowRight, AudioLines, BadgeCheck, Bell, BookOpen, Bot, Boxes, Brain, Building2, CalendarClock, ChartNoAxesCombined,
  CircleCheck, Clock, Contact, Database, Eye, FileText, Fingerprint, Gauge, GitBranch, Globe, Handshake, Headphones,
  Kanban, KeyRound, Languages, Layers, LayoutDashboard, ListChecks, Lock, Mail, MessageCircle, MessagesSquare, Network,
  Phone, PhoneCall, Play, Plug, Repeat, Rocket, Route, ScrollText, Search, Send, Settings, ShieldCheck, ShoppingBag,
  Smile, Sparkles, SquareMousePointer, Target, Timer, TrendingUp, Upload, UserPlus, Users, Wand, Webhook, Workflow,
  LogOut, UserRound, Zap,
  Library, SlidersHorizontal, Mic, WandSparkles, PhoneIncoming, Disc3, Server, ArrowLeft,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export function SiteIcon({ name, className }: { name: IconName; className?: string }) {
  const Cmp = icons[name];
  return <Cmp aria-hidden className={className} />;
}
