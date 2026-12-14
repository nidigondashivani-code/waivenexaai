/**
 * Site-wide configuration and marketing copy.
 *
 * Sections are presentational: everything a marketer would change (copy, prices, FAQs,
 * customer names) lives here. The customer names, testimonials and headline figures are
 * sample content: replace them with verified ones before launch.
 */
import { featurePath, getModule, modules, type ModuleId } from "@/config/modules";
import { routes } from "@/config/routes";

export const siteConfig = {
  name: "WaveNexa AI",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  /** Sales inbox used by "Talk to sales" (confirm before launch). */
  salesEmail: "sales@wavenexa.ai",
  title: "WaveNexa AI · The AI customer engagement platform for enterprise teams",
  description:
    "Build AI agents that talk, chat and act. WaveNexa AI unifies voice agents, WhatsApp automation, knowledge-grounded answers and workflow automation in one secure, enterprise-ready platform.",
  keywords: [
    "AI agents",
    "voice AI",
    "WhatsApp automation",
    "RAG",
    "conversational AI",
    "AI CRM",
    "workflow automation",
    "enterprise AI platform",
  ],
} as const;

/** Calls to action. Sign-in and sign-up are routes in this same app. */
export const appLinks = {
  signIn: routes.login,
  signUp: routes.register,
  dashboard: routes.dashboard,
  demo: "/#contact",
  sales: "mailto:sales@wavenexa.ai?subject=WaveNexa%20AI%20demo%20request",
};

export const navLinks = [
  { label: "Platform", href: "/#platform" },
  { label: "Products", href: "/#products" },
  { label: "Integrations", href: "/#integrations" },
  { label: "Security", href: "/#security" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/#faq" },
] as const;

/* ------------------------------------------------------------------ Hero */

export const heroStats = [
  { value: "120M+", label: "conversations handled" },
  { value: "38%", label: "lower cost per contact" },
  { value: "<600ms", label: "voice response latency" },
] as const;

/* ------------------------------------------------------------- Trusted by */

export const customers = [
  "Northwind",
  "Helios Bank",
  "Lumen Health",
  "Atlas Logistics",
  "Vertex Retail",
  "Orbit Telecom",
  "Kestrel Insurance",
  "Meridian Travel",
] as const;

/* ------------------------------------------------------- Platform overview */

export const platformPillars = [
  {
    icon: "Brain",
    title: "One intelligence layer",
    body: "Every agent shares the same customer memory, knowledge and guardrails, whether it answers a call or a WhatsApp message.",
  },
  {
    icon: "Layers",
    title: "Every channel, one inbox",
    body: "Voice, WhatsApp, web chat and email flow into one timeline, with seamless hand-off to your human team.",
  },
  {
    icon: "Workflow",
    title: "Actions, not just answers",
    body: "Agents book meetings, update your CRM, issue refunds and trigger workflows through governed tool calls.",
  },
  {
    icon: "ShieldCheck",
    title: "Enterprise by default",
    body: "SSO, granular roles, audit trails, PII redaction and regional data residency, from day one.",
  },
] as const;

export const platformMetrics = [
  { value: "70+", label: "languages & dialects" },
  { value: "99.95%", label: "uptime SLA" },
  { value: "250+", label: "native integrations" },
  { value: "24/7", label: "always-on agents" },
] as const;

/* ------------------------------------------------------- Product ecosystem */

export const products = [
  {
    id: "agents",
    icon: "Bot",
    name: "Agent Builder",
    tagline: "Design agents visually, ship them in hours.",
    tags: ["Visual canvas", "Prompt versioning", "Simulation", "One-click publish"],
    href: featurePath(getModule("agents")),
  },
  {
    id: "voice",
    icon: "AudioLines",
    name: "Voice AI",
    tagline: "Human-sounding calls, inbound and outbound.",
    tags: ["Inbound", "Outbound", "70+ languages"],
    href: featurePath(getModule("voice")),
  },
  {
    id: "whatsapp",
    icon: "MessageCircle",
    name: "WhatsApp AI",
    tagline: "Conversational commerce on the world's favourite app.",
    tags: ["Campaigns", "Catalogues", "Payments"],
    href: featurePath(getModule("whatsapp")),
  },
  {
    id: "knowledge",
    icon: "BookOpen",
    name: "Knowledge AI",
    tagline: "Answers grounded in your own documents.",
    tags: ["Citations", "Hybrid search", "Auto-sync"],
    href: featurePath(getModule("knowledge")),
  },
  {
    id: "workflows",
    icon: "Workflow",
    name: "Workflow Automation",
    tagline: "Connect agents to every system you run.",
    tags: ["Triggers", "Approvals", "Any API"],
    href: featurePath(getModule("workflows")),
  },
  {
    id: "analytics",
    icon: "ChartNoAxesCombined",
    name: "Analytics",
    tagline: "See every conversation, measure every outcome.",
    tags: ["Real-time dashboards", "QA scorecards", "Revenue attribution", "BI export"],
    href: featurePath(getModule("analytics")),
  },
  {
    id: "crm",
    icon: "Contact",
    name: "AI CRM",
    tagline: "Every contact, deal and conversation, updated by your agents.",
    tags: ["Unified timeline", "Auto-logging", "Pipelines"],
    href: featurePath(getModule("crm")),
  },
] as const satisfies readonly { id: ModuleId; [key: string]: unknown }[];

/* ------------------------------------------------------- Feature sections */

export const featureSections = {
  agentBuilder: {
    eyebrow: "AI Agent Builder",
    title: "Design production agents",
    highlight: "without writing code.",
    body: "Compose goals, knowledge, tools and guardrails on a visual canvas. Test against real transcripts, then publish to any channel with one click.",
    points: [
      { icon: "SquareMousePointer", title: "Visual canvas", body: "Drag in intents, tools and hand-off rules." },
      { icon: "Wand", title: "Prompt studio", body: "Versioned prompts with A/B testing built in." },
      { icon: "GitBranch", title: "Safe releases", body: "Staging, approvals and instant rollback." },
      { icon: "Gauge", title: "Simulation", body: "Replay thousands of conversations before go-live." },
    ],
  },
  voice: {
    eyebrow: "Voice AI",
    title: "Phone calls that sound",
    highlight: "genuinely human.",
    body: "Ultra-low-latency voice agents that listen, interrupt naturally and resolve the request, across inbound support and outbound campaigns.",
    points: [
      { icon: "Timer", title: "Sub-second turn-taking", body: "Natural barge-in and back-channelling." },
      { icon: "Languages", title: "70+ languages", body: "Accent-aware speech recognition and voices." },
      { icon: "PhoneCall", title: "Bring your telephony", body: "SIP, Twilio, Genesys, Amazon Connect." },
      { icon: "Headphones", title: "Live call assist", body: "Real-time coaching and warm transfer to humans." },
    ],
  },
  whatsapp: {
    eyebrow: "WhatsApp AI",
    title: "Sell, support and notify",
    highlight: "where customers already are.",
    body: "Official WhatsApp Business API with AI agents that answer questions, recommend products, take payments and follow up automatically.",
    points: [
      { icon: "BadgeCheck", title: "Verified business profile", body: "Green tick onboarding handled for you." },
      { icon: "Send", title: "Template campaigns", body: "Approved broadcasts with smart segmentation." },
      { icon: "Boxes", title: "Rich catalogues", body: "Carousels, buttons, lists and in-chat checkout." },
      { icon: "Users", title: "Shared team inbox", body: "AI drafts, humans approve when it matters." },
    ],
  },
  knowledge: {
    eyebrow: "Knowledge AI (RAG)",
    title: "Answers you can trust,",
    highlight: "with sources attached.",
    body: "Connect your help centre, PDFs, Notion, Confluence and databases. Retrieval-augmented generation keeps every answer grounded and cited.",
    points: [
      { icon: "Database", title: "Hybrid retrieval", body: "Semantic + keyword search with re-ranking." },
      { icon: "FileText", title: "Citations on every answer", body: "Customers and auditors see the source." },
      { icon: "Clock", title: "Always in sync", body: "Incremental re-indexing as content changes." },
      { icon: "Eye", title: "Permission-aware", body: "Agents only see what each audience may see." },
    ],
  },
  workflows: {
    eyebrow: "Workflow Automation",
    title: "From conversation",
    highlight: "to completed task.",
    body: "Trigger multi-step workflows from any conversation: create tickets, update deals, schedule visits or call any API, with human approval steps where you need them.",
    points: [
      { icon: "Zap", title: "Event triggers", body: "Intents, keywords, schedules or webhooks." },
      { icon: "Webhook", title: "Any API", body: "REST, GraphQL and webhooks with secrets vault." },
      { icon: "CircleCheck", title: "Approvals", body: "Pause for a human on high-value actions." },
      { icon: "Network", title: "Branching logic", body: "Conditions, loops, retries and timeouts." },
    ],
  },
} as const;

/* -------------------------------------------------------------- Analytics */

export const analyticsSeries = [
  { month: "Jan", resolved: 18400, escalated: 4200 },
  { month: "Feb", resolved: 21900, escalated: 4100 },
  { month: "Mar", resolved: 26800, escalated: 3800 },
  { month: "Apr", resolved: 31200, escalated: 3500 },
  { month: "May", resolved: 36500, escalated: 3300 },
  { month: "Jun", resolved: 42800, escalated: 2900 },
  { month: "Jul", resolved: 48100, escalated: 2700 },
  { month: "Aug", resolved: 55300, escalated: 2500 },
];

export const analyticsKpis = [
  { label: "Automated resolution", value: "82.4%", delta: "+6.1 pts" },
  { label: "Avg. handle time", value: "1m 48s", delta: "-41%" },
  { label: "CSAT", value: "4.7/5", delta: "+0.4" },
  { label: "Revenue influenced", value: "$2.4M", delta: "+28%" },
] as const;

export const analyticsHighlights = [
  "Conversation intelligence: sentiment, intent and topic trends",
  "Agent scorecards with QA auto-review of every interaction",
  "Funnel and revenue attribution across voice and WhatsApp",
  "Export to Snowflake, BigQuery or your BI tool",
] as const;

/* ------------------------------------------------------------ Integrations */

export const integrationGroups = [
  { name: "CRM", items: ["Salesforce", "HubSpot", "Zoho CRM", "Dynamics 365", "Pipedrive"] },
  { name: "Support", items: ["Zendesk", "Freshdesk", "Intercom", "ServiceNow", "Jira"] },
  { name: "Telephony", items: ["Twilio", "Genesys", "Amazon Connect", "Vonage", "SIP"] },
  { name: "Knowledge", items: ["Notion", "Confluence", "Google Drive", "SharePoint", "Dropbox"] },
  { name: "Commerce", items: ["Shopify", "Stripe", "Razorpay", "WooCommerce", "Magento"] },
  { name: "Productivity", items: ["Slack", "Microsoft Teams", "Google Calendar", "Outlook", "Zapier"] },
] as const;

/* --------------------------------------------------------------- Security */

export const securityFeatures = [
  { icon: "Lock", title: "Encryption everywhere", body: "AES-256 at rest, TLS 1.3 in transit, customer-managed keys on Enterprise." },
  { icon: "Fingerprint", title: "SSO & SCIM", body: "SAML, OIDC and automated user provisioning with your identity provider." },
  { icon: "KeyRound", title: "Granular RBAC", body: "Roles and permissions down to each agent, workspace and data source." },
  { icon: "ScrollText", title: "Immutable audit logs", body: "Every change and every agent action is recorded and exportable." },
  { icon: "Eye", title: "PII redaction", body: "Automatic masking of cards, IDs and health data in transcripts and logs." },
  { icon: "Globe", title: "Data residency", body: "Host in the US, EU or India, and keep data in region." },
] as const;

export const complianceBadges = ["SOC 2 Type II", "ISO 27001", "GDPR", "HIPAA", "PCI DSS", "DPDP Act"] as const;

/* ---------------------------------------------------------------- Pricing */

export type PricingTier = {
  name: string;
  description: string;
  /** Monthly price in USD; null = contact sales. */
  monthly: number | null;
  annual: number | null;
  unit?: string;
  cta: string;
  href: string;
  featured?: boolean;
  features: string[];
};

export const pricingTiers: PricingTier[] = [
  {
    name: "Starter",
    description: "For teams launching their first AI agent.",
    monthly: 99,
    annual: 79,
    unit: "per workspace / month",
    cta: "Start free trial",
    href: appLinks.signUp,
    features: ["2 AI agents", "1,000 voice minutes", "5,000 WhatsApp conversations", "Knowledge base up to 500 docs", "Email support"],
  },
  {
    name: "Growth",
    description: "For scaling support and sales operations.",
    monthly: 499,
    annual: 399,
    unit: "per workspace / month",
    cta: "Start free trial",
    href: appLinks.signUp,
    featured: true,
    features: [
      "Unlimited AI agents",
      "10,000 voice minutes",
      "50,000 WhatsApp conversations",
      "Workflow automation & approvals",
      "Advanced analytics & QA",
      "Priority support",
    ],
  },
  {
    name: "Enterprise",
    description: "For regulated, global organisations.",
    monthly: null,
    annual: null,
    cta: "Talk to sales",
    href: "mailto:sales@wavenexa.ai?subject=WaveNexa%20AI%20Enterprise",
    features: [
      "Custom volumes & committed-use pricing",
      "SSO, SCIM & audit log export",
      "Data residency & customer-managed keys",
      "99.95% uptime SLA",
      "Dedicated success & solutions team",
    ],
  },
];

/* ----------------------------------------------------------- Testimonials */

export const testimonials = [
  {
    quote:
      "We moved 70% of our inbound calls to WaveNexa voice agents in six weeks. Customers stopped waiting on hold, and our team finally works on the cases that need a human.",
    name: "Priya Raman",
    role: "VP Customer Experience",
    company: "Helios Bank",
  },
  {
    quote:
      "WhatsApp went from a support cost to our fastest-growing sales channel. The agent recommends, takes payment and follows up, all in one thread.",
    name: "Daniel Okafor",
    role: "Head of Digital Commerce",
    company: "Vertex Retail",
  },
  {
    quote:
      "Security review took days, not months. SSO, audit logs and EU residency were already there, and the citations make our compliance team comfortable.",
    name: "Sofia Lindqvist",
    role: "CISO",
    company: "Kestrel Insurance",
  },
  {
    quote:
      "The agent builder lets our ops team ship changes the same afternoon. Simulation catches regressions before customers ever see them.",
    name: "Marcus Chen",
    role: "Director of Operations",
    company: "Atlas Logistics",
  },
  {
    quote:
      "Patients reach a helpful voice at 2am now. Appointment no-shows dropped by a third after we turned on automated reminders.",
    name: "Dr. Amara Nwosu",
    role: "COO",
    company: "Lumen Health",
  },
  {
    quote:
      "One platform replaced three vendors. Analytics finally show us what customers ask across every channel.",
    name: "Lucas Moreau",
    role: "Chief Digital Officer",
    company: "Meridian Travel",
  },
] as const;

/* -------------------------------------------------------------------- FAQ */

export const faqs = [
  {
    q: "How long does it take to launch our first agent?",
    a: "Most teams launch a production agent in one to two weeks. Connect your knowledge sources, pick a template, test with the simulator and publish. Enterprise rollouts with custom integrations typically take four to six weeks with our solutions team.",
  },
  {
    q: "Which languages and voices are supported?",
    a: "Voice and chat agents support more than 70 languages and regional dialects, including Hindi, Arabic, Spanish, Portuguese and Bahasa. You can choose from a library of natural voices or use a custom brand voice on Enterprise plans.",
  },
  {
    q: "Do you use our data to train models?",
    a: "No. Your conversations, documents and customer data are never used to train shared models. Data is encrypted, isolated per organisation and can be hosted in the region you choose.",
  },
  {
    q: "Can agents hand off to a human?",
    a: "Yes. Agents escalate based on sentiment, intent, value or explicit request, and pass the full context to your team in the shared inbox, your contact-centre platform or your helpdesk.",
  },
  {
    q: "How is pricing calculated?",
    a: "Plans include a monthly allowance of voice minutes and WhatsApp conversations. Usage above the allowance is billed at transparent per-unit rates, and annual plans save 20%. Enterprise plans offer committed-use discounts.",
  },
  {
    q: "Is there a free trial?",
    a: "Starter and Growth plans include a 14-day free trial with full features and no credit card required. You can also book a guided demo built around your own use case.",
  },
] as const;

/* ----------------------------------------------------------------- Footer */

export const footerColumns = [
  {
    title: "Product",
    links: modules.map((m) => ({ label: m.name, href: featurePath(m) })),
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "#" },
      { label: "Customers", href: "/#trusted-title" },
      { label: "Careers", href: "#" },
      { label: "Press", href: "#" },
      { label: "Contact", href: "/#contact" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Documentation", href: "#" },
      { label: "API reference", href: "#" },
      { label: "Status", href: "#" },
      { label: "Changelog", href: "#" },
      { label: "Blog", href: "#" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: "#" },
      { label: "Terms", href: "#" },
      { label: "Security", href: "/#security" },
      { label: "DPA", href: "#" },
    ],
  },
] as const;
