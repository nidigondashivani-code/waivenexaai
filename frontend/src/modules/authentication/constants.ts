import { branding } from "@/config/branding";
import { BarChart3, BookOpen, Bot, Building2, Contact, MessageCircle, Mic, Workflow } from "lucide-react";
import type { Feature, Stat } from "./types";

/** Copy of the authentication screens. */
export const BRAND_NAME = branding.name;
/** The second half is set in the brand gradient. */
export const HEADLINE = ["Voice Intelligence", "Platform"] as const;


export const FEATURES: readonly Feature[] = [
  { label: "Voice Agents", icon: Mic },
  { label: "Voice Studio", icon: Bot },
  { label: "AI Workflows", icon: Workflow },
  { label: "Knowledge Intelligence", icon: BookOpen },
  { label: "CRM Automation", icon: Contact },
  { label: "WhatsApp AI", icon: MessageCircle },
  { label: "Conversation Intelligence", icon: BarChart3 },
  { label: "Enterprise AI Solutions", icon: Building2 },
];

/** Example figures from the design brief: replace them with verified ones before launch. */
export const STATS: readonly Stat[] = [
  { value: "100+", label: "AI Employees" },
  { value: "20+", label: "Business Modules" },
  { value: "99.9%", label: "Platform Availability" },
];
