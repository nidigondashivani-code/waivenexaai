import { branding } from "@/config/branding";
/**
 * Copy for the public product detail pages (`/features/<slug>`), one entry per platform module.
 *
 * Sections are presentational: everything a marketer would change lives here. The headline
 * `stats` on each page are SAMPLE FIGURES: replace them with verified customer results before
 * launch, exactly like the figures in src/config/site.ts.
 *
 * Headlines for the five products featured on the home page come from `featureSections` in
 * src/config/site.ts, so the home page and the detail page always say the same thing.
 */
import type { ModuleId } from "@/config/modules";
import type { IconName } from "@/shared/views/icons";
import { featureSections, type integrationGroups } from "@/config/site";

export type IntegrationGroupName = (typeof integrationGroups)[number]["name"];

export interface FeaturePageContent {
  /** Short phrase after the product name in the page title: "Voice AI: <tagline>". */
  tagline: string;
  /** Meta description, also used in Open Graph. ~150 characters. */
  description: string;
  hero: { eyebrow: string; title: string; highlight: string; lead: string };
  /** Sample figures (see file comment). Exactly three. */
  stats: readonly { value: string; label: string }[];
  /** Six capabilities. */
  capabilities: readonly { icon: IconName; title: string; body: string }[];
  /** Three steps. */
  steps: readonly { title: string; body: string }[];
  useCases: readonly { icon: IconName; team: string; title: string; body: string }[];
  /** Integration groups from src/config/site.ts shown in the "Works with" row. */
  integrations: readonly IntegrationGroupName[];
  /** Other modules to cross-sell, in display order. */
  related: readonly ModuleId[];
  faqs: readonly { q: string; a: string }[];
}

const headline = (s: { eyebrow: string; title: string; highlight: string }, lead: string) => ({
  eyebrow: s.eyebrow,
  title: s.title,
  highlight: s.highlight,
  lead,
});

export const featurePages: Record<ModuleId, FeaturePageContent> = {
  /* ------------------------------------------------------------ AI Agents */
  agents: {
    tagline: "Build, test and deploy AI agents without code",
    description:
      "Design AI agents on a visual canvas, ground them in your knowledge, connect them to your tools and publish to voice, WhatsApp and chat with staged releases.",
    hero: headline(
      featureSections.agentBuilder,
      "Give operations, support and sales teams one place to define what an agent knows, what it may do and when it must hand off. Every change is versioned, simulated against real conversations and approved before it reaches a customer.",
    ),
    stats: [
      { value: "2 weeks", label: "median time to first production agent" },
      { value: "5x", label: "faster iteration on agent changes" },
      { value: "92%", label: "of regressions caught in simulation" },
    ],
    capabilities: [
      { icon: "SquareMousePointer", title: "Visual agent canvas", body: "Model goals, intents, tools and escalation rules as a flow your whole team can read, review and comment on." },
      { icon: "Wand", title: "Versioned prompt studio", body: "Every instruction change is versioned and diffable, with A/B testing against a share of live traffic." },
      { icon: "Gauge", title: "Simulation at scale", body: "Replay thousands of historical transcripts and scripted personas to measure accuracy before go-live." },
      { icon: "ShieldCheck", title: "Guardrails and policies", body: "Restrict topics, mask sensitive data, cap refund amounts and require approval for high-risk actions." },
      { icon: "GitBranch", title: "Staged releases", body: "Promote from draft to staging to production with approvals, and roll back any agent in one click." },
      { icon: "Layers", title: "Publish to every channel", body: "Deploy one agent to phone, WhatsApp, web chat and email, with channel-specific tone and formatting." },
    ],
    steps: [
      { title: "Describe the job", body: "Start from a template or a blank canvas. Set the agent's goal, persona, tone and the knowledge sources it may use." },
      { title: "Connect tools and guardrails", body: "Grant scoped access to your CRM, helpdesk or any API, and define exactly when the agent must bring in a human." },
      { title: "Simulate, approve, publish", body: "Test against real transcripts, review the scorecard, then publish to every channel with a full approval trail." },
    ],
    useCases: [
      { icon: "Headphones", team: "Customer support", title: "Resolve tier-1 requests end to end", body: "Answer order, billing and account questions, take the action in your back office and close the ticket without a queue." },
      { icon: "Target", team: "Sales", title: "Qualify every inbound lead", body: "Ask discovery questions, score against your ideal customer profile, book the meeting and write the summary into the CRM." },
      { icon: "Building2", team: "Internal operations", title: "Automate employee requests", body: "Handle IT, HR and facilities requests with the same governed agents your customers already use." },
      { icon: "ScrollText", team: "Risk and compliance", title: "Prove every decision", body: "Audit logs capture each prompt version, tool call and approval, ready for internal review or a regulator." },
    ],
    integrations: ["CRM", "Support", "Knowledge"],
    related: ["knowledge", "workflows", "analytics"],
    faqs: [
      {
        q: "Do we need engineers to build an agent?",
        a: "No. Operations and CX teams build agents on the visual canvas. Engineers are usually only involved to expose a new internal API as a tool, which takes minutes with an OpenAPI specification.",
      },
      {
        q: "Which language models power the agents?",
        a: "Agents run on a routed mix of leading commercial and open models, chosen per task for quality, latency and cost. Enterprise customers can pin specific models or bring their own model endpoint.",
      },
      {
        q: "How do we stop an agent from doing something it shouldn't?",
        a: "Every tool is scoped with explicit permissions and limits, high-risk actions can require human approval, and topic guardrails block out-of-scope requests. Every action is written to the audit log.",
      },
      {
        q: "Can we test changes without affecting customers?",
        a: "Yes. Drafts and staging are fully isolated from production. The simulator replays real or synthetic conversations, and you can A/B test a new version on a small share of traffic before a full rollout.",
      },
    ],
  },

  /* ------------------------------------------------------------- Voice AI */
  voice: {
    tagline: "AI phone agents for inbound and outbound calls",
    description:
      "Natural, low-latency AI voice agents that answer inbound calls, run outbound campaigns and resolve requests in 70+ languages on your existing telephony.",
    hero: headline(
      featureSections.voice,
      `${branding.name} voice agents answer on the first ring, handle interruptions and accents, and complete the task: rebooking, refunds, payments, verification. When a person is needed, the call transfers warm with the full context on screen.`,
    ),
    stats: [
      { value: "<600ms", label: "average response latency" },
      { value: "70%", label: "of inbound calls resolved without a human" },
      { value: "0 min", label: "time on hold, at any call volume" },
    ],
    capabilities: [
      { icon: "Timer", title: "Natural turn-taking", body: "Sub-second responses, barge-in handling and back-channelling keep calls flowing like a skilled agent." },
      { icon: "Languages", title: "70+ languages and dialects", body: "Accent-aware recognition and native-sounding voices, with language switching in the middle of a call." },
      { icon: "PhoneCall", title: "Bring your telephony", body: "Connect over SIP, or use the Twilio, Genesys, Amazon Connect or Vonage numbers you already own." },
      { icon: "Send", title: "Outbound campaigns", body: "Run reminders, renewals, collections and surveys with pacing, retry rules and calling-hour compliance." },
      { icon: "Headphones", title: "Warm transfer and live assist", body: "Hand off to a person with a summary on screen, or coach human agents in real time with suggested replies." },
      { icon: "Fingerprint", title: "Secure caller verification", body: "Verify identity with one-time codes or CRM lookups, with card numbers redacted from recordings." },
    ],
    steps: [
      { title: "Connect a number", body: "Port a number, forward an existing line or connect your contact-centre platform over SIP." },
      { title: "Configure the agent", body: "Choose a voice and languages, connect knowledge and tools, and set escalation rules for sensitive calls." },
      { title: "Go live and monitor", body: "Route a share of calls to the agent, review transcripts and QA scores, and scale up as confidence grows." },
    ],
    useCases: [
      { icon: "Headphones", team: "Contact centre", title: "Absorb peak call volume", body: "Answer every call instantly during launches, outages and seasonal spikes without adding headcount." },
      { icon: "CalendarClock", team: "Healthcare", title: "Book and remind appointments", body: "Schedule, reschedule and confirm visits around the clock, and call patients the day before to cut no-shows." },
      { icon: "ShieldCheck", team: "Financial services", title: "Verify and resolve billing calls", body: "Authenticate the caller, explain charges, process refunds and log every step for audit." },
      { icon: "TrendingUp", team: "Sales", title: "Call every new lead in minutes", body: "Phone sign-ups and form fills while intent is high, qualify them and book a meeting with the right rep." },
    ],
    integrations: ["Telephony", "CRM", "Support"],
    related: ["agents", "whatsapp", "analytics"],
    faqs: [
      {
        q: "Will callers know they are speaking with AI?",
        a: "You decide. We recommend, and some jurisdictions require, a short disclosure at the start of the call. The agent always transfers to a person when the caller asks.",
      },
      {
        q: "Can we keep our phone numbers and contact-centre platform?",
        a: "Yes. Voice AI connects to Twilio, Genesys, Amazon Connect, Vonage and any SIP trunk, so your numbers, routing and reporting stay where they are.",
      },
      {
        q: "How are recordings and transcripts protected?",
        a: "Recordings and transcripts are encrypted, kept for a retention period you set, and card numbers, national IDs and health data are redacted automatically before storage.",
      },
      {
        q: "How is Voice AI priced?",
        a: "Every plan includes a monthly allowance of voice minutes. Additional minutes are billed per minute at published rates, and carrier charges for numbers we provide are passed through at cost.",
      },
    ],
  },

  /* ---------------------------------------------------------- WhatsApp AI */
  whatsapp: {
    tagline: "AI sales and support on WhatsApp Business",
    description:
      "AI-powered sales, support and notifications on the official WhatsApp Business Platform: answer questions, share catalogues, take payments and follow up automatically.",
    hero: headline(
      featureSections.whatsapp,
      "Turn WhatsApp into a channel that sells and supports around the clock. AI agents reply in the customer's language, recommend products from your catalogue, collect payment in the thread and bring in your team when a conversation needs a person.",
    ),
    stats: [
      { value: "3x", label: "higher campaign conversion than email" },
      { value: "45 s", label: "median first response, day or night" },
      { value: "60%", label: "of conversations resolved without an agent" },
    ],
    capabilities: [
      { icon: "BadgeCheck", title: "Official Business Platform", body: "Verified sender profile, template approvals and quality-rating monitoring, handled inside the platform." },
      { icon: "MessagesSquare", title: "AI conversations", body: "Natural replies grounded in your knowledge base, with order lookups, returns and tracking built in." },
      { icon: "ShoppingBag", title: "Catalogues and checkout", body: "Share product carousels, lists and buttons, then take payment in the chat with Stripe or Razorpay." },
      { icon: "Send", title: "Template campaigns", body: "Send approved broadcasts to CRM segments, then let the agent handle every reply that comes back." },
      { icon: "Users", title: "Shared team inbox", body: "The AI drafts, your team approves when it matters, with assignment, internal notes and SLAs." },
      { icon: "Bell", title: "Proactive notifications", body: "Order updates, appointment reminders and payment links, triggered from your systems in real time." },
    ],
    steps: [
      { title: "Connect your number", body: "Complete Meta Business verification and link a new or existing number in a guided flow." },
      { title: "Sync catalogue and knowledge", body: "Import your product catalogue and help content, and connect your commerce, CRM and helpdesk systems." },
      { title: "Start conversations", body: "Switch the AI agent on for inbound messages and launch approved campaigns to opted-in customers." },
    ],
    useCases: [
      { icon: "ShoppingBag", team: "E-commerce", title: "Sell inside the chat", body: "Recommend products, answer sizing questions and take payment without sending customers to a website." },
      { icon: "MessageCircle", team: "Customer support", title: "Resolve order questions instantly", body: "Track orders, start returns and change delivery addresses in the same thread the customer opened." },
      { icon: "Send", team: "Marketing", title: "Recover abandoned carts", body: "Send a personalised reminder with the cart contents and let the agent answer objections and close the sale." },
      { icon: "CalendarClock", team: "Services", title: "Confirm bookings and deposits", body: "Send confirmations, reschedule appointments and collect deposits for clinics, salons and travel." },
    ],
    integrations: ["Commerce", "CRM", "Support"],
    related: ["agents", "crm", "workflows"],
    faqs: [
      {
        q: "Do we need our own WhatsApp Business account?",
        a: "You need a Meta Business account and a phone number. We guide you through verification and connect the number to the official WhatsApp Business Platform, with no reseller in between.",
      },
      {
        q: "Can we message customers who haven't contacted us?",
        a: "Only with an approved template, and only to customers who have opted in. The platform manages opt-ins, template approvals and messaging windows so you stay within WhatsApp policy.",
      },
      {
        q: "Can our team take over a conversation?",
        a: "Yes. Conversations escalate on request, sentiment or order value, and your team replies from the shared inbox with the full history. The AI can also draft replies for a person to approve.",
      },
      {
        q: "How are WhatsApp conversations billed?",
        a: "Your plan includes a monthly conversation allowance. Meta's per-conversation fees are passed through at cost and shown separately on your invoice.",
      },
    ],
  },

  /* ------------------------------------------------------------------ CRM */
  crm: {
    tagline: "The AI-native CRM with one conversation timeline",
    description:
      "Contacts, companies, deals and every conversation in one timeline. AI agents log calls and messages, update fields and move deals forward automatically.",
    hero: {
      eyebrow: "AI CRM",
      title: "Every customer and every conversation,",
      highlight: "in one timeline.",
      lead: `${branding.name} CRM is the shared memory behind every agent. Calls, WhatsApp threads, emails and agent actions are logged against the right contact and deal automatically, so your team and your AI always pick up where the last conversation ended.`,
    },
    stats: [
      { value: "100%", label: "of AI conversations logged automatically" },
      { value: "6 hrs", label: "of data entry saved per rep each week" },
      { value: "27%", label: "shorter average sales cycle" },
    ],
    capabilities: [
      { icon: "Layers", title: "Unified timeline", body: "Calls, WhatsApp messages, emails, notes and agent actions in one chronological view for every contact." },
      { icon: "Sparkles", title: "Automatic logging", body: "Agents write the summary, outcome and next step after every interaction, with no manual entry." },
      { icon: "Kanban", title: "Deal pipelines", body: "Custom stages, probabilities and owners, with agents advancing deals when qualification criteria are met." },
      { icon: "Brain", title: "Customer memory for agents", body: "Agents read preferences, history and open issues before replying, so customers never repeat themselves." },
      { icon: "Search", title: "Live segments", body: "Build segments from any field or conversation signal, and use them in campaigns and workflows." },
      { icon: "Repeat", title: "Two-way CRM sync", body: "Prefer your current system of record? Keep Salesforce, HubSpot, Dynamics 365 or Zoho CRM in sync instead." },
    ],
    steps: [
      { title: "Import or sync contacts", body: "Upload a CSV or connect your existing CRM. Fields, owners and pipelines map automatically." },
      { title: "Connect your channels", body: "Voice, WhatsApp and email conversations start flowing into each contact's timeline straight away." },
      { title: "Let agents keep it current", body: "Set pipeline rules once. Agents log, tag and advance deals while your team spends its time selling." },
    ],
    useCases: [
      { icon: "Handshake", team: "Sales", title: "A pipeline that updates itself", body: "Agents qualify leads, log every touch and move deals to the next stage, so the forecast reflects reality." },
      { icon: "Smile", team: "Customer success", title: "Full context before every call", body: "See open tickets, recent sentiment and every past conversation in one view before a renewal meeting." },
      { icon: "Headphones", team: "Support", title: "No more repeat explanations", body: "Agents and people see the whole cross-channel history, so customers describe their problem once." },
      { icon: "Database", team: "Revenue operations", title: "Clean, consistent data", body: "Required fields, de-duplication and structured summaries keep reports trustworthy without chasing reps." },
    ],
    integrations: ["CRM", "Productivity", "Commerce"],
    related: ["agents", "whatsapp", "analytics"],
    faqs: [
      {
        q: "Do we have to replace our current CRM?",
        a: `No. Use ${branding.name} CRM as your system of record, or keep Salesforce, HubSpot, Dynamics 365, Zoho CRM or Pipedrive and sync contacts, deals and activities both ways.`,
      },
      {
        q: "What do agents log automatically?",
        a: "Each conversation adds a timeline entry with the channel, transcript, a short summary, detected intent, sentiment and outcome. Agents can also update fields and deal stages where your rules allow it.",
      },
      {
        q: "Can we control what agents are allowed to change?",
        a: "Yes. Field-level permissions define what each agent can read and write, and stage changes or high-value updates can require human approval. Every change is recorded in the audit log.",
      },
      {
        q: "Is there a limit on contacts?",
        a: "Contacts are unlimited on every plan. Storage for call recordings and attachments follows the retention settings of your plan.",
      },
    ],
  },

  /* --------------------------------------------------------- Knowledge AI */
  knowledge: {
    tagline: "Grounded, cited answers from your own content",
    description:
      "Connect help centres, documents and databases. Retrieval-augmented generation keeps every AI answer grounded in your content, permission-aware and cited.",
    hero: headline(
      featureSections.knowledge,
      "Knowledge Intelligence turns the content you already maintain into answers your agents and employees can trust. Every response is retrieved from approved sources, respects document permissions and shows exactly where it came from.",
    ),
    stats: [
      { value: "96%", label: "answer accuracy on evaluation sets" },
      { value: "<15 min", label: "from content change to updated answers" },
      { value: "40%", label: "fewer escalations for missing information" },
    ],
    capabilities: [
      { icon: "Plug", title: "Connect any source", body: "Sync Notion, Confluence, SharePoint, Google Drive, help centres, websites, PDFs and databases." },
      { icon: "Database", title: "Hybrid retrieval", body: "Semantic and keyword search with re-ranking finds the right passage, even for product codes and acronyms." },
      { icon: "FileText", title: "Citations on every answer", body: "Each answer links to the exact document and section, so customers and auditors can check the source." },
      { icon: "Clock", title: "Always in sync", body: "Incremental re-indexing picks up edits, new files and deletions without a manual rebuild." },
      { icon: "Eye", title: "Permission-aware", body: "Answers respect source permissions, so public, customer and internal agents each see the right content." },
      { icon: "ListChecks", title: "Answer evaluation", body: "Run test question sets, track accuracy over time and find the gaps your content team should fill." },
    ],
    steps: [
      { title: "Connect your sources", body: "Authorise the tools where your content lives, or upload files. Permissions come across with the content." },
      { title: "Index and evaluate", body: "Content is chunked and indexed automatically. Run a question set to see accuracy and missing topics." },
      { title: "Answer everywhere", body: "Attach the knowledge base to any agent, on any channel, with citations switched on by default." },
    ],
    useCases: [
      { icon: "Headphones", team: "Customer support", title: "Deflect repetitive questions", body: "Answer policy, product and how-to questions instantly, with a link to the article behind every answer." },
      { icon: "Building2", team: "IT and HR", title: "Answer internal policy questions", body: "Give employees one assistant for benefits, travel, security and IT questions, limited to what each team may see." },
      { icon: "Search", team: "Field and frontline teams", title: "Find the right procedure fast", body: "Technicians and store staff get the exact step from a 200-page manual on their phone, in their language." },
      { icon: "ShieldCheck", team: "Compliance", title: "Stay within approved content", body: "Agents answer only from approved sources and say so when they don't know, instead of guessing." },
    ],
    integrations: ["Knowledge", "Support"],
    related: ["agents", "voice", "workflows"],
    faqs: [
      {
        q: "What happens when the answer isn't in our content?",
        a: "The agent says it doesn't know rather than guessing. It can escalate to a person and log the question as a knowledge gap for your content team.",
      },
      {
        q: "Which file types and sources are supported?",
        a: "PDF, Word, PowerPoint, HTML, Markdown, CSV and plain text, plus native connectors for Notion, Confluence, SharePoint, Google Drive, Dropbox and major help-centre platforms. Databases connect read-only.",
      },
      {
        q: "Is our content used to train models?",
        a: "No. Your documents are indexed in an isolated store for your organisation and are never used to train shared models.",
      },
      {
        q: "How do permissions work?",
        a: "Each source keeps its access rules. When an agent answers, it only retrieves passages its audience is allowed to see, whether that is the public, a customer segment or a specific internal team.",
      },
    ],
  },

  /* ------------------------------------------------------------ Analytics */
  analytics: {
    tagline: "Conversation analytics, QA and revenue attribution",
    description:
      "One view of every voice, WhatsApp and chat conversation: automated QA, conversation intelligence, revenue attribution and export to your BI tools.",
    hero: {
      eyebrow: "Analytics",
      title: "See every conversation,",
      highlight: "measure every outcome.",
      lead: "Analytics brings voice, WhatsApp and chat into one view of what customers ask, how well they are answered and what it is worth. Every conversation is scored automatically, so you improve quality and prove ROI with complete data instead of samples.",
    },
    stats: [
      { value: "100%", label: "of conversations QA-scored, not a 2% sample" },
      { value: "82%", label: "automated resolution, tracked in real time" },
      { value: "$2.4M", label: "revenue attributed to AI conversations" },
    ],
    capabilities: [
      { icon: "LayoutDashboard", title: "Real-time dashboards", body: "Volume, resolution, handle time and CSAT across every channel, filterable by agent, team and region." },
      { icon: "MessagesSquare", title: "Conversation intelligence", body: "Automatic intent, topic and sentiment tagging shows what customers ask about and how that changes." },
      { icon: "ListChecks", title: "Automated QA scorecards", body: "Score every AI and human interaction against your rubric, with flagged calls routed for review." },
      { icon: "TrendingUp", title: "Revenue attribution", body: "Connect conversations to orders, renewals and pipeline to see the revenue each channel influences." },
      { icon: "Bell", title: "Alerts and anomalies", body: "Get notified in Slack or Teams when escalations spike, sentiment drops or a new topic emerges." },
      { icon: "Upload", title: "Export to your warehouse", body: "Stream conversations and metrics to Snowflake, BigQuery or your BI tool on a schedule or in real time." },
    ],
    steps: [
      { title: "Channels connect themselves", body: `Every conversation handled on ${branding.name} is captured, transcribed and tagged with no extra setup.` },
      { title: "Define what good looks like", body: "Set QA rubrics, resolution goals and revenue events so every conversation is measured the same way." },
      { title: "Act on what you find", body: "Share dashboards, subscribe to alerts and send insights straight back into agent and content improvements." },
    ],
    useCases: [
      { icon: "Gauge", team: "CX leadership", title: "Prove automation ROI", body: "Track cost per contact, automated resolution and CSAT side by side, ready for the quarterly business review." },
      { icon: "ListChecks", team: "Quality assurance", title: "Review every interaction", body: "Replace manual sampling with automatic scoring, and spend reviewer time on the conversations that were flagged." },
      { icon: "Search", team: "Product", title: "Hear the voice of the customer", body: "See emerging topics, feature requests and complaints across channels, with real quotes for every trend." },
      { icon: "TrendingUp", team: "Finance and revenue", title: "Attribute revenue to conversations", body: "Tie WhatsApp sales, retention calls and upsells to the revenue they produced, by campaign and agent." },
    ],
    integrations: ["CRM", "Support", "Productivity"],
    related: ["agents", "crm", "voice"],
    faqs: [
      {
        q: "Does Analytics include conversations handled by people?",
        a: "Yes. Conversations your team handles in the shared inbox or on connected contact-centre platforms are transcribed, tagged and scored alongside AI conversations.",
      },
      {
        q: "Can we use our own QA criteria?",
        a: "Yes. Build scorecards with your own questions, weights and pass marks. Scores are explained line by line, and reviewers can override and comment on any score.",
      },
      {
        q: "How is revenue attribution calculated?",
        a: "Conversations are linked to orders, deals or renewals through your CRM and commerce integrations. You choose the attribution window and whether an influenced or a direct model is used.",
      },
      {
        q: "Can we export the data?",
        a: "Yes. Dashboards export to CSV, and scheduled or streaming exports to Snowflake and BigQuery are available on Growth and Enterprise plans, with PII redaction applied before export.",
      },
    ],
  },

  /* -------------------------------------------------- Workflow Automation */
  workflows: {
    tagline: "Turn conversations into completed work",
    description:
      "Trigger multi-step workflows from any conversation: create tickets, update deals, schedule visits or call any API, with human approvals where you need them.",
    hero: headline(
      featureSections.workflows,
      "Agents should finish the job, not just describe it. Workflow Automation connects every conversation to the systems that do the work, with branching logic, retries and human approval steps built in, and a full record of every run.",
    ),
    stats: [
      { value: "65%", label: "fewer manual follow-up tasks" },
      { value: "250+", label: "native integrations, plus any REST API" },
      { value: "4 min", label: "average from request to completed action" },
    ],
    capabilities: [
      { icon: "Zap", title: "Event triggers", body: "Start workflows from intents, keywords, deal stage changes, schedules or incoming webhooks." },
      { icon: "Webhook", title: "Connect any API", body: "REST, GraphQL and webhooks alongside 250+ native connectors, with request testing built in." },
      { icon: "CircleCheck", title: "Human approvals", body: "Pause for a person on refunds, discounts or other high-value actions, from Slack, Teams or email." },
      { icon: "Network", title: "Branching logic", body: "Conditions, loops, parallel steps, retries and timeouts for processes that don't run in a straight line." },
      { icon: "KeyRound", title: "Secrets vault", body: "Store API keys and OAuth tokens encrypted, scoped per workspace and never exposed to the model." },
      { icon: "ScrollText", title: "Run history and audit", body: "Inspect every run step by step, replay failures and export a complete audit trail." },
    ],
    steps: [
      { title: "Choose a trigger", body: "Start from a template or pick an event: an intent detected in a conversation, a schedule or a webhook." },
      { title: "Add steps and approvals", body: "Chain actions across your systems, add conditions and insert approval steps where a person must decide." },
      { title: "Test and switch on", body: "Run the workflow against sample data, check each step's output, then publish it to your agents." },
    ],
    useCases: [
      { icon: "Repeat", team: "Customer support", title: "Refunds and replacements", body: "Check eligibility, issue the refund in your payment system, update the ticket and confirm with the customer." },
      { icon: "CalendarClock", team: "Sales", title: "Book meetings and hand off", body: "Find a slot on the right rep's calendar, create the deal and post a briefing to the team channel." },
      { icon: "Route", team: "Field service", title: "Schedule site visits", body: "Collect the address and fault details, pick a technician by region and skill, and send the confirmation." },
      { icon: "Lock", team: "Finance", title: "Collections with approval", body: "Offer payment plans within set limits, and route anything outside policy to a person before it is agreed." },
    ],
    integrations: ["Productivity", "Support", "CRM", "Commerce"],
    related: ["agents", "crm", "knowledge"],
    faqs: [
      {
        q: "Who builds workflows: developers or operations teams?",
        a: "Both. Operations teams build most workflows visually from templates and native connectors. Developers can add custom API steps and reusable actions that everyone else then uses without code.",
      },
      {
        q: "What happens when a step fails?",
        a: "Steps retry with back-off according to the rules you set. If a step still fails, the run pauses, alerts the owner and can be replayed from the failed step once the issue is fixed.",
      },
      {
        q: "Can agents call workflows in the middle of a conversation?",
        a: "Yes. Any published workflow can be exposed to an agent as a tool. The agent collects the inputs, runs the workflow and tells the customer the result, within the permissions you grant.",
      },
      {
        q: "Are there limits on workflow runs?",
        a: "Workflow Automation, including approval steps and run history, is part of the Growth plan with a generous monthly run allowance. Enterprise plans add higher volumes and committed-use pricing.",
      },
    ],
  },
};

export const getFeaturePage = (id: ModuleId) => featurePages[id];
