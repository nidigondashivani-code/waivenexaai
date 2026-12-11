/**
 * First-run content for each dashboard module: what the empty module shows before any data exists
 * and the first steps to get value from it. Plain data; rendered by components/dashboard/module-home.tsx.
 */
import type { IconName } from "@/lib/icons";
import type { ModuleId } from "./modules";

export interface ModuleGuide {
  headline: string;
  empty: { icon: IconName; title: string; body: string };
  steps: { icon: IconName; title: string; body: string }[];
}

export const moduleGuides: Record<ModuleId, ModuleGuide> = {
  agents: {
    headline: "Design agents that answer, qualify and act across every channel.",
    empty: { icon: "Bot", title: "No agents yet", body: "Agents you build appear here with their channels, versions and live performance." },
    steps: [
      { icon: "Target", title: "Define the goal", body: "Pick a starting template (support, sales qualification or bookings) and describe what success looks like." },
      { icon: "BookOpen", title: "Ground it in your knowledge", body: "Attach documents and policies so every answer is accurate and cited." },
      { icon: "Rocket", title: "Test, then publish", body: "Simulate real conversations, then publish to voice, WhatsApp or web chat." },
    ],
  },
  voice: {
    headline: "Human-sounding phone agents for inbound support and outbound campaigns.",
    empty: { icon: "PhoneCall", title: "No calls yet", body: "Call recordings, transcripts and outcomes appear here once a number is live." },
    steps: [
      { icon: "Phone", title: "Connect a number", body: "Buy a number or bring your own carrier over SIP, Twilio or Amazon Connect." },
      { icon: "Bot", title: "Assign an agent", body: "Choose the agent, voice and languages that answer this number." },
      { icon: "Headphones", title: "Set the hand-off", body: "Decide when calls transfer to a person, with full context." },
    ],
  },
  whatsapp: {
    headline: "Sell, support and notify on WhatsApp with agents that know your catalogue.",
    empty: { icon: "MessagesSquare", title: "No conversations yet", body: "WhatsApp chats, campaigns and conversions appear here once your number is connected." },
    steps: [
      { icon: "MessageCircle", title: "Connect WhatsApp Business", body: "Link your WhatsApp Business account and verify your sender number." },
      { icon: "ShoppingBag", title: "Sync your catalogue", body: "Import products so agents can recommend items and take orders in chat." },
      { icon: "Send", title: "Approve templates", body: "Submit message templates for order updates, reminders and campaigns." },
    ],
  },
  crm: {
    headline: "Every contact, deal and conversation on one timeline, kept current by your agents.",
    empty: { icon: "Contact", title: "No contacts yet", body: "Contacts are created automatically from calls and chats, or imported from your current CRM." },
    steps: [
      { icon: "Upload", title: "Import contacts", body: "Upload a CSV or sync from Salesforce or HubSpot." },
      { icon: "Kanban", title: "Shape your pipeline", body: "Set the deal stages your team works through." },
      { icon: "UserPlus", title: "Invite your team", body: "Give sales and support access with the right roles." },
    ],
  },
  knowledge: {
    headline: "Answers grounded in your own documents, with citations on every reply.",
    empty: { icon: "FileText", title: "No sources yet", body: "Documents, sites and help centres you connect appear here with their sync status." },
    steps: [
      { icon: "Upload", title: "Add sources", body: "Upload PDFs and docs, or connect Notion, Confluence, Google Drive or a website." },
      { icon: "Repeat", title: "Keep it in sync", body: "Choose how often each source refreshes so answers stay current." },
      { icon: "Search", title: "Test answers", body: "Ask questions and check the cited passages before agents use them." },
    ],
  },
  analytics: {
    headline: "Outcomes, quality and revenue across every conversation and channel.",
    empty: { icon: "ChartNoAxesCombined", title: "No data yet", body: "Dashboards fill in automatically once your agents start handling conversations." },
    steps: [
      { icon: "Target", title: "Pick your goals", body: "Choose the outcomes to track: resolution, bookings, revenue or CSAT." },
      { icon: "ListChecks", title: "Set QA scorecards", body: "Define what a good conversation looks like and score every one." },
      { icon: "Bell", title: "Schedule reports", body: "Send weekly summaries to the people who need them." },
    ],
  },
  workflows: {
    headline: "Connect agents to the systems you already run, with approvals where they matter.",
    empty: { icon: "Workflow", title: "No workflows yet", body: "Automations you build appear here with their run history." },
    steps: [
      { icon: "Zap", title: "Choose a trigger", body: "Start from a conversation event, a schedule or a webhook." },
      { icon: "Plug", title: "Connect your tools", body: "Authorise the apps the workflow reads from and writes to." },
      { icon: "ShieldCheck", title: "Add approvals", body: "Require a person to approve refunds, discounts or other sensitive actions." },
    ],
  },
};
