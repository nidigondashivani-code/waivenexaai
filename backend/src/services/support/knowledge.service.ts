import { troubleshooting } from './troubleshooting.service.js';
import type { Scope } from './conversation.service.js';
import { editDistance } from './dialogue.js';

// Approved public help articles grounded strictly in actual GAVOX AI website content.
// Never index tenant uploads, private tickets, or raw repository files.
type Article = readonly [string, string, string, string, string?];

const articles: readonly Article[] = [
  ['overview', 'gavox platform products what is gavox about company परिचय क्या आहे काय ఏమిటి', 'GAVOX AI',
    'GAVOX AI helps businesses build AI voice employees that handle customer conversations, connect approved knowledge, automate repeatable workflows, and track analytics across channels.', '/#products'],
  ['features_page', 'features all products modules overview catalog', 'Explore all products',
    'GAVOX AI includes seven connected modules: Voice Agents, Voice Studio, WhatsApp AI, Knowledge Intelligence (RAG), AI Workflow Automation, Analytics, and AI CRM. Every module shares the same customer context and guardrails.', '/features'],
  ['agents', 'voice agents ai agent create build explore agent builder व्हॉइस एजंट एजेंट ఏజెంట్', 'AI Voice Agents',
    'Use the no-code agent builder to define goals, select a voice, write prompts, connect knowledge bases, and test conversations with simulations before publishing. You can build receptionists, sales, customer support, appointment, HR interview, and training agents.', '/features/ai-agents'],
  ['calls', 'calls calling telephone inbound outbound sip twilio फोन कॉल కాల్స్', 'How AI calls work',
    'A voice agent uses speech recognition to understand the caller, generates grounded replies from your instructions and knowledge, and speaks back with low-latency synthesis. Test voice and responses in Voice Studio first. Live telephony (Twilio, Genesys, Amazon Connect, SIP) requires separate configuration.', '/features/voice-ai'],
  ['studio', 'voice studio library cloning speech preview customization olivia sophia james arjun स्टूडियो स्टुडिओ స్టూడియో', 'Voice Studio',
    'Voice Studio lets you browse voices, preview demo samples (such as Olivia, Sophia, James, and Arjun on the landing page), customize pitch/speed/stability profiles, and manage cloning where permitted and configured.', '/features/voice-ai'],
  ['languages', 'languages dialects multilingual accent hindi telugu marathi spanish arabic portuguese bahasa translation भाषा', 'Supported languages',
    'GAVOX AI voice and chat agents support more than 70 languages and regional dialects, including English, Hindi, Arabic, Spanish, Portuguese, and Bahasa.', '/#faq'],
  ['roles', 'receptionist sales appointment interview hr training customer support agent scheduling lead generation भर्ती बिक्री प्रशिक्षण విక్రయాలు', 'Agent use cases',
    'You can configure agents for Reception, Sales & Lead Generation, Customer Support, Appointment Scheduling, HR Screening Interviews, and Team Training. Live bookings and external system updates require connected integrations.', '/features/ai-agents'],
  ['whatsapp', 'whatsapp messaging broadcast catalogue template व्हाट्सएप व्हॉट्सअॅप వాట్సాప్', 'WhatsApp AI',
    'WhatsApp AI supports conversational sales, FAQ automation, approved template campaigns, rich catalogues, and shared team inbox workflows via the official WhatsApp Business API. Contact sales for rollout availability.', '/features/whatsapp-ai'],
  ['knowledge', 'knowledge rag retrieval search documents sources pdf faq notion confluence ज्ञान खोज शोध శోధన', 'Knowledge Intelligence',
    'Connect help centres, PDFs, FAQs, Notion, Confluence, and policies into a knowledge base. Hybrid RAG search retrieves relevant passages with source citations so every answer stays grounded and verifiable.', '/features/knowledge-ai'],
  ['workflow', 'workflows workflow automation automate triggers webhooks approvals campaigns ऑटोमेशन कार्यप्रवाह ఆటోమేషన్', 'AI Workflow Automation',
    'Trigger multi-step workflows from conversations, schedules, or webhooks — update CRMs, call REST/GraphQL APIs, send confirmations, and pause for human approval on sensitive actions. Always test your workflow before activating.', '/features/workflow-automation'],
  ['crm', 'crm tasks leads customers contacts pipeline timeline ग्राहकों ग्राहक పనులు', 'AI CRM and tasks',
    'Track leads, assigned tasks, customer timelines, and interactions directly in the dashboard within your role permissions. Agents can auto-log call outcomes and update records when connected.', '/features/crm'],
  ['analytics', 'analytics reports reporting conversations transcripts sentiment csat scorecards रिपोर्ट अहवाल నివేదికలు', 'Analytics',
    'Monitor call volume, resolution rates, handle time, CSAT, transcripts, sentiment, intent detection, and provider usage in Analytics. Export summaries to your BI tools where configured.', '/features/analytics'],
  ['integrations_overview', 'integrations salesforce hubspot zoho zendesk freshdesk intercom slack teams shopify stripe razorpay google calendar notion confluence एकीकरण', 'Integrations',
    'GAVOX AI supports CRM (Salesforce, HubSpot, Zoho, Dynamics 365, Pipedrive), Support (Zendesk, Freshdesk, Intercom, ServiceNow, Jira), Telephony (Twilio, Genesys, Amazon Connect, Vonage, SIP), Knowledge (Notion, Confluence, Google Drive, SharePoint, Dropbox), Commerce (Shopify, Stripe, Razorpay), and Productivity (Slack, Microsoft Teams, Google Calendar, Outlook, Zapier).', '/dashboard/integrations'],
  ['security', 'security encryption sso scim rbac audit pii gdpr hipaa soc2 iso pci dpdp residency privacy data train सुरक्षितता सुरक्षा', 'Security & privacy',
    'GAVOX AI uses AES-256 encryption at rest, TLS 1.3 in transit, SSO & SCIM, granular RBAC, immutable audit logs, PII redaction, and regional data residency (US, EU, India). Your conversations and documents are never used to train shared models.', '/#faq'],
  ['onboarding', 'launch deploy rollout how long setup wizard get started start building सुरुवात', 'Getting started',
    'Most teams launch their first production agent in 1 to 2 weeks: register an account, verify your email, complete the setup wizard, add approved knowledge, test in the simulator, and publish. Custom enterprise rollouts typically take 4 to 6 weeks.', '/register'],
  ['team', 'members invite teams roles permissions owner employee manager कर्मचारी सदस्य బృందం', 'Team access & roles',
    'Organization owners can invite members, create departments and teams, and manage permissions under Users, Teams, and Roles. Ask your organization owner if you need additional access.', '/dashboard/users'],
  ['platform', 'super admin platform management system configuration organizations revenue', 'Platform management',
    'Use the platform console to manage Organizations, Users, Subscriptions, Plans & Pricing, AI Usage Analytics, Revenue Analytics, Feature Flags, and System Logs. Access is restricted to platform administrators.', '/platform/dashboard'],
  ['demo', 'demo demonstration sales enterprise custom contract quote डेमो సంప్రదించండి', 'Request a demo',
    'To request a tailored demo or custom Enterprise pricing, email sales with your use case, preferred language, and expected call/message volume.', 'mailto:sales@wavenexa.ai?subject=GAVOX%20AI%20demo%20request'],
  ['tickets', 'ticket tickets status open in progress resolved track tracking raise submit complaint issue id email confirmation', 'Support tickets',
    'Click Create ticket below to submit a request with your name, email, category, priority, and description (never include passwords, OTPs, or payment details). After submitting, you receive a unique Ticket ID with copy-to-clipboard support and a confirmation email if accepted by the mail server.\nTicket statuses:\n• Open — Received and queued for review.\n• In Progress — Being investigated by our support team.\n• Resolved — Completed and closed.\nSave your Ticket ID for reference when following up with our team.'],
  ['help', 'troubleshoot issue error problem broken help fix debugging समस्या मदद मदत సమస్య', 'Troubleshooting',
    'Which area is failing: sign-in, OTP verification, billing, voice playback, microphone access, knowledge upload, or an integration? Share your device and a short description of the error without personal details.'],
  ['support', 'contact support human ticket escalate representative team customer care service assistance सहायता संपर्क सहाय्य సహాయం', 'Contact support',
    'Our support team is here to help! Click Create ticket below to reach us directly — review your details and submit, and we will follow up using your email. Never paste passwords, verification codes, or payment details in chat.'],
  ['trial', 'trial free signup 2-day 2 day no card मुफ्त मोफत ఉచిత', 'Start free trial',
    'Eligible new organizations get a 2-day free trial with no credit card required. Click Start Free Trial, register your email, verify the code, and follow the setup wizard to launch your workspace.', '/register?plan=free'],
  ['pricing', 'pricing plans cost price fees credits discount billing subscriptions yearly monthly currency दर कीमत प्राइसिंग किंमत योजना क्रेडिट ధర ప్లాన్ క్రెడిట్', 'Plans and credits',
    'Compare our live plan prices, included AI credits, and limits below. Annual prices show the yearly total.', '/#pricing'],
  ...troubleshooting,
];

const destinations: Record<string, [string, string]> = {
  agents: ['voice:read', '/dashboard/voice/agents'],
  studio: ['voice:read', '/dashboard/voice'],
  configuration: ['voice:read', '/dashboard/voice/agents'],
  preview: ['voice:read', '/dashboard/voice/library'],
  workflow: ['voice:read', '/dashboard/voice/workflow'],
  analytics: ['voice:read', '/dashboard/voice/analytics'],
  knowledge: ['knowledge:read', '/dashboard/knowledge'],
  upload: ['knowledge:read', '/dashboard/knowledge'],
  activation: ['billing:read', '/dashboard/billing'],
  pricing: ['billing:read', '/dashboard/billing'],
  team: ['member:read', '/dashboard/users'],
  integrations: ['integration:read', '/dashboard/integrations'],
  integrations_overview: ['integration:read', '/dashboard/integrations'],
  crm: ['lead:read', '/dashboard'],
  navigation: ['', '/dashboard'],
};

const STOP_WORDS = new Set([
  'what', 'is', 'are', 'ai', 'how', 'in', 'a', 'an', 'the', 'to', 'for', 'of', 'on', 'me', 'my',
  'can', 'do', 'does', 'you', 'your', 'our', 'i', 'with', 'about', 'it', 'and', 'or', 'be', 'get',
  'some', 'need', 'want', 'tell', 'show', 'give', 'please',
]);

const terms = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const productTerms = new Set(articles.flatMap(([, keywords, title]) => terms(keywords + ' ' + title)));

function fuzzyTokenMatch(queryWords: string[], keyword: string): boolean {
  if (keyword.length < 4 || STOP_WORDS.has(keyword)) return false;
  const maxDist = keyword.length >= 7 ? 2 : 1;
  return queryWords.some((qw) => {
    if (qw.length < 4 || Math.abs(qw.length - keyword.length) > maxDist) return false;
    return editDistance(qw, keyword) <= maxDist;
  });
}

// Off-topic check for clearly unrelated general trivia / tasks.
const OFF_TOPIC = /\b(weather|forecast|temperature|recipe|cook|cricket|football|soccer|ipl|movie|film|netflix|song|lyrics|poem|joke|riddle|homework|essay|capital of|president of|prime minister of|bitcoin price|stock price|horoscope|translate this story)\b/i;

export function isOffTopic(text: string): boolean {
  return OFF_TOPIC.test(text) && !/\b(gavox|voice|agent|pricing|plan|trial|ticket|support|billing|login|otp|whatsapp|crm|rag|knowledge|workflow|analytics)\b/i.test(text);
}

// Keep sentence structure, negation and language. Strip pasted identifiers and
// customer-specific details before either cloud inference or encrypted history.
export class KnowledgeService {
  cloudQuestion(question: string) {
    return question
      .replace(/https?:\/\/\S+|\S+@\S+|\b(?:[0-9a-f]{8}-)[\da-f-]+|\+?\d[\d ()-]{3,}\d/gi, '[private]')
      .replace(/\b(?:my name is|i am called|our company is|my company is|customer name|company name|client name|my address is|organization name|account id|order id|ticket id)\s*[:=]?\s*[^,.;!?\n]+/gi, '[private]')
      .replace(/\b(for|from|at|with|by|I am|I'm)\s+([A-Z][\w-]*(?:\s+[A-Z][\w-]*)*)/g,
        (_, prefix: string, names: string) =>
          prefix + ' ' + names.split(' ').map((name) =>
            productTerms.has(name.toLowerCase()) || ['AI', 'GAVOX', 'Gavox', 'RAG', 'CRM', 'API', 'OTP', 'Android', 'Chrome', 'Safari'].includes(name)
              ? name
              : '[private]').join(' '))
      .replace(/\b(?:password|passcode|pin|otp|token|secret|api key)\s+(?!(?:is|was|not|reset|expired|incorrect|invalid|missing|nahi|nhi|did|has|does|never|email|issue|problem|verification|received|failed|error|link|code|still|again|didn|isn|won|locked|kaise|ka|ki|ko)\b)[a-z0-9_!@#$%-]{4,}/gi, (m) => m.split(/\s/)[0] + ' [private]')
      .replace(/\b[\w.-]{28,}\b|\b\d{4,}\b/g, '[private]')
      .trim();
  }

  retrieve(message: string, scope: Scope, topic?: string) {
    const queryWords = terms(message).filter((w) => !STOP_WORDS.has(w));
    const words = new Set(queryWords);
    const query = message.toLowerCase();

    const ranked = articles
      .filter(([id]) => id !== 'platform' || scope.role === 'SUPER_ADMIN')
      .map(([id, keywords, title, body, href]) => {
        const [permission, path] = destinations[id] ?? [];
        const link = path && scope.organizationId && (!permission || scope.permissions.has(permission)) ? path : href;
        const kwTokens = terms(keywords);

        let score = 0;
        for (const k of kwTokens) {
          if (STOP_WORDS.has(k)) continue;
          if (words.has(k)) score += 2;
          else if (fuzzyTokenMatch(queryWords, k)) score += 1.2;
        }
        if (topic === id) score += 100;
        if (query.includes(title.toLowerCase())) score += 4;

        // Intent-level boosts for natural phrasing variations.
        if (id === 'register' && /register|registration|create (an )?account|new account/.test(query)) score += 9;
        if (id === 'otp' && /otp|ओटीपी|ఓటీపీ|verification code|code (never|did not|not)|resend code|not receiving code/i.test(message)) score += 12;
        if (id === 'login' && /लॉगिन|లాగిన్|signing in|locked out|access my account|log into|cannot login|can.?t login/i.test(message)) score += 7;
        if (id === 'upload' && /upload|import|indexing|pdf failed/i.test(message)) score += 7;
        if (id === 'preview' && /playback|preview|can.?t hear|no sound|muted|silent|audio not playing/i.test(message)) score += 6;
        if (id === 'microphone' && /\bmic\b|microphone/i.test(message)) score += 8;
        if (id === 'trial' && /trial|try (it |gavox )?for free|free plan|2[- ]?day/i.test(message)) score += 8;
        if (id === 'tickets' && /(create|raise|submit|open|track|check|find).{0,15}ticket|ticket.{0,15}(status|id|track|open|progress|resolved)/i.test(query)) score += 11;
        if (id === 'support' && /talk to|human|contact (support|your team|team|us)|support (contact|details|email|number|team)|i need help|can someone help|need assistance|reach (out|support|team)|open a ticket|real person|escalate|customer care|help me/i.test(query)) score += 10;
        if (id === 'overview' && /^(what (is|does) gavox( ai)?( do)?|tell me about gavox)/i.test(query)) score += 6;
        if (id === 'features_page' && /(all|list of|available) (features|products|services|modules)|what features/i.test(query)) score += 8;
        if (id === 'studio' && /\b(olivia|sophia|james|arjun)\b|demo voice|voice sample|sample voice/i.test(query)) score += 8;
        if (id === 'languages' && /which languages|how many languages|supported languages|regional|hindi|arabic|spanish|portuguese|bahasa/i.test(query)) score += 8;
        if (id === 'security' && /soc ?2|iso ?27001|gdpr|hipaa|pci|dpdp|train (on )?(our |my )?data|data residency|encrypt|privacy|pii/i.test(query)) score += 9;
        if (id === 'onboarding' && /how long.*(launch|setup|start)|get started|onboarding|setup wizard|time to launch/i.test(query)) score += 8;
        if (id === 'integrations_overview' && /salesforce|hubspot|zoho|zendesk|freshdesk|twilio|genesys|amazon connect|shopify|stripe|razorpay|slack|notion|confluence|zapier|(what|which|supported|available|list of) integrations?\b|integrations? (do you|available|supported)/i.test(query)) score += 8;
        if (id === 'integrations' && /(fail|broken|error|not working|reconnect|disconnect|permission|authoriz|webhook delivery)/i.test(query)) score += 8;
        if (id === 'pricing' && /subscription|\bplans?\b|कीमत|किंमत|ధర|kitna|kitne|monthly|annual|yearly|tariff|currency/i.test(message)) score += 5;
        if (id === 'pricing' && /\b(prices?|pricing|credits?|costs?|subscription plans|how much|discounts?)\b/i.test(message)) score += 7;
        if (id === 'activation' && /payment|charged|activat/i.test(message)) score += 8;
        if (id === 'configuration' && /agent.*(error|fail|config|broken)/i.test(message)) score += 5;
        if (id === 'login' && /invalid (email|password)|incorrect password|wrong password/.test(query)) score += 8;
        if (id === 'login' && /\b(login|sign in)\b/i.test(message)) score += 3;
        if (id === 'oauth' && /google|microsoft|sso/i.test(message)) score += 5;
        if (id === 'reset' && /forgot|reset password/i.test(query)) score += 6;
        if (id === 'roles' && /customer support agent|sales agent|hr interview|appointment agent|training agent|receptionist/i.test(message)) score += 6;
        if (id === 'demo' && /demo|enterprise/i.test(message)) score += 4;
        if (id === 'help' && /troubleshoot/i.test(message)) score += 6;

        return { id, title, body, link, score, technical: troubleshooting.some((t) => t[0] === id) };
      })
      .filter((a) => a.score >= 1.2)
      .sort((a, b) => b.score - a.score);

    return ranked.filter((a) => a.score >= (ranked[0]?.score ?? 0) * 0.65).slice(0, 2);
  }

  guidance(s: Scope) {
    if (s.role === 'SUPER_ADMIN') {
      return 'Platform administrator: manage organizations, subscriptions and platform reports in the platform console.';
    }
    if (!s.organizationId) return 'Website visitor. No account or organization data is available.';
    const allowed: string[] = [];
    for (const [permission, label] of [
      ['member:read', 'team directory'],
      ['voice:create', 'create voice agents'],
      ['voice:read', 'voice operations and analytics'],
      ['lead:assign', 'customer assignment'],
      ['task:read', 'assigned tasks'],
      ['billing:read', 'billing usage'],
    ] as const) {
      if (s.permissions.has(permission)) allowed.push(label);
    }
    return 'Organization role: ' + s.role + '. Verified areas: ' + (allowed.join(', ') || 'personal dashboard') + '. Do not assume other privileges.';
  }
}
