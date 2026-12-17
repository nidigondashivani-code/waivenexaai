/**
 * Integration provider catalog. Providers are defined in code (the database only stores each
 * organization's connection). Adding a provider = adding an entry here; OAuth providers also need
 * INTEGRATION_<KEY>_CLIENT_ID / INTEGRATION_<KEY>_CLIENT_SECRET on the server (key upper-cased,
 * dashes → underscores) and the redirect URI `${API_PUBLIC_URL}/integrations/oauth/<key>/callback`
 * registered with the provider.
 */
import { pick, pickText } from '#common/services/json/json-path.js';

export type IntegrationAuthType = 'oauth2' | 'api_key' | 'basic' | 'none';
export type IntegrationCategory = 'Productivity' | 'Communication' | 'Meetings' | 'Messaging' | 'Payments' | 'CRM' | 'Developer';

export interface IntegrationField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'email';
  required: boolean;
  /** Secret fields are encrypted at rest and never returned (only a masked hint). */
  secret: boolean;
  placeholder?: string;
  help?: string;
  /** Server-side format check */
  pattern?: RegExp;
  patternMessage?: string;
}

/** Everything a live check may use: decrypted secrets, non-secret config and the OAuth access token. */
export interface CheckInput {
  fields: Record<string, string>;
  config: Record<string, string>;
  accessToken?: string;
}

export interface LiveCheck {
  url: string;
  init?: RequestInit;
  /** Account label from the JSON response; throw to report a failure the HTTP status does not show. */
  label?: (body: unknown) => string | null;
}

export interface OAuthSpec {
  authorizeUrl: string;
  tokenUrl: string;
  /** Default ' ' */
  scopeSeparator?: ' ' | ',';
  /** Send client credentials as HTTP Basic instead of in the form body. */
  basicAuth?: boolean;
  pkce?: boolean;
  authorizeParams?: Record<string, string>;
  /** Non-secret values to keep from the token response (e.g. Salesforce instance_url). */
  keepFromToken?: Record<string, string>;
}

export interface ProviderDefinition {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  authType: IntegrationAuthType;
  fields: IntegrationField[];
  scopes: string[];
  docsUrl: string;
  brandColor: string;
  oauth?: OAuthSpec;
  /** Lightweight authenticated request proving the credentials work. */
  check?: (input: CheckInput) => LiveCheck;
}

const bearer = (token: string | undefined): RequestInit => ({ headers: { Authorization: `Bearer ${token ?? ''}`, Accept: 'application/json' } });
const basic = (user: string | undefined, pass: string | undefined): RequestInit => ({
  headers: { Authorization: `Basic ${Buffer.from(`${user ?? ''}:${pass ?? ''}`).toString('base64')}`, Accept: 'application/json' },
});
const field = (f: Omit<IntegrationField, 'type' | 'required' | 'secret'> & Partial<Pick<IntegrationField, 'type' | 'required' | 'secret'>>): IntegrationField => ({
  type: f.secret ? 'password' : 'text',
  required: true,
  secret: false,
  ...f,
});
const httpsUrl = { pattern: /^https?:\/\/[^\s/$.?#].[^\s]*$/i, patternMessage: 'Enter a full URL starting with https://' };

const MICROSOFT_OAUTH: OAuthSpec = {
  authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  pkce: true,
  authorizeParams: { prompt: 'select_account' },
};
const microsoftMe = ({ accessToken }: CheckInput): LiveCheck => ({
  url: 'https://graph.microsoft.com/v1.0/me',
  init: bearer(accessToken),
  label: (b) => pickText(b, 'mail', 'userPrincipalName'),
});

export const INTEGRATION_PROVIDERS: readonly ProviderDefinition[] = [
  {
    key: 'google',
    name: 'Google Workspace',
    category: 'Productivity',
    description: 'Sign in with Google accounts and use Gmail, Calendar and Drive data in your workflows.',
    authType: 'oauth2',
    fields: [],
    scopes: ['openid', 'email', 'profile'],
    docsUrl: 'https://developers.google.com/identity/protocols/oauth2/web-server',
    brandColor: '#4285F4',
    oauth: {
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      pkce: true,
      authorizeParams: { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
    },
    check: ({ accessToken }) => ({ url: 'https://openidconnect.googleapis.com/v1/userinfo', init: bearer(accessToken), label: (b) => pickText(b, 'email') }),
  },
  {
    key: 'microsoft',
    name: 'Microsoft 365',
    category: 'Productivity',
    description: 'Connect Microsoft 365 accounts for Outlook mail, calendar and OneDrive access.',
    authType: 'oauth2',
    fields: [],
    scopes: ['openid', 'email', 'profile', 'offline_access', 'User.Read'],
    docsUrl: 'https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow',
    brandColor: '#0078D4',
    oauth: MICROSOFT_OAUTH,
    check: microsoftMe,
  },
  {
    key: 'slack',
    name: 'Slack',
    category: 'Communication',
    description: 'Post alerts and updates to Slack channels and look up workspace members.',
    authType: 'oauth2',
    fields: [],
    scopes: ['chat:write', 'channels:read', 'users:read'],
    docsUrl: 'https://api.slack.com/authentication/oauth-v2',
    brandColor: '#4A154B',
    oauth: {
      authorizeUrl: 'https://slack.com/oauth/v2/authorize',
      tokenUrl: 'https://slack.com/api/oauth.v2.access',
      scopeSeparator: ',',
      keepFromToken: { teamName: 'team.name', teamId: 'team.id' },
    },
    check: ({ accessToken }) => ({
      url: 'https://slack.com/api/auth.test',
      init: { method: 'POST', ...bearer(accessToken) },
      label: (b) => {
        if (!pick(b, 'ok')) throw new Error(`Slack rejected the token (${pickText(b, 'error') ?? 'unknown error'})`);
        return pickText(b, 'team', 'url');
      },
    }),
  },
  {
    key: 'microsoft-teams',
    name: 'Microsoft Teams',
    category: 'Communication',
    description: 'Send messages to Teams channels and read your teams and channels.',
    authType: 'oauth2',
    fields: [],
    scopes: ['offline_access', 'User.Read', 'Team.ReadBasic.All', 'Channel.ReadBasic.All', 'ChannelMessage.Send'],
    docsUrl: 'https://learn.microsoft.com/graph/teams-concept-overview',
    brandColor: '#5059C9',
    oauth: MICROSOFT_OAUTH,
    check: microsoftMe,
  },
  {
    key: 'zoom',
    name: 'Zoom',
    category: 'Meetings',
    description: 'Create Zoom meetings and read meeting details for your users.',
    authType: 'oauth2',
    fields: [],
    scopes: ['user:read:user', 'meeting:write:meeting', 'meeting:read:meeting'],
    docsUrl: 'https://developers.zoom.us/docs/integrations/oauth/',
    brandColor: '#0B5CFF',
    oauth: { authorizeUrl: 'https://zoom.us/oauth/authorize', tokenUrl: 'https://zoom.us/oauth/token', basicAuth: true, pkce: true },
    check: ({ accessToken }) => ({ url: 'https://api.zoom.us/v2/users/me', init: bearer(accessToken), label: (b) => pickText(b, 'email') }),
  },
  {
    key: 'meta',
    name: 'Meta (Facebook & Instagram)',
    category: 'Messaging',
    description: 'Connect Facebook Pages and Instagram business accounts for messaging and lead forms.',
    authType: 'oauth2',
    fields: [],
    scopes: ['public_profile', 'pages_show_list', 'pages_messaging', 'business_management'],
    docsUrl: 'https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow',
    brandColor: '#0866FF',
    oauth: {
      authorizeUrl: 'https://www.facebook.com/v19.0/dialog/oauth',
      tokenUrl: 'https://graph.facebook.com/v19.0/oauth/access_token',
      scopeSeparator: ',',
    },
    check: ({ accessToken }) => ({ url: 'https://graph.facebook.com/v19.0/me?fields=name', init: bearer(accessToken), label: (b) => pickText(b, 'name') }),
  },
  {
    key: 'whatsapp',
    name: 'WhatsApp Business',
    category: 'Messaging',
    description: 'Send and receive WhatsApp messages through the WhatsApp Business Cloud API.',
    authType: 'api_key',
    fields: [
      field({ key: 'accessToken', label: 'Permanent access token', secret: true, help: 'System user token from Meta Business Settings with whatsapp_business_messaging permission.' }),
      field({ key: 'phoneNumberId', label: 'Phone number ID', placeholder: '106540352242922', pattern: /^\d{5,20}$/, patternMessage: 'Phone number ID is numeric' }),
      field({ key: 'businessAccountId', label: 'WhatsApp Business account ID', required: false, pattern: /^\d{5,20}$/, patternMessage: 'Account ID is numeric' }),
    ],
    scopes: ['whatsapp_business_messaging', 'whatsapp_business_management'],
    docsUrl: 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started',
    brandColor: '#25D366',
    check: ({ fields }) => ({
      url: `https://graph.facebook.com/v19.0/${encodeURIComponent(fields.phoneNumberId ?? '')}?fields=display_phone_number,verified_name`,
      init: bearer(fields.accessToken),
      label: (b) => [pickText(b, 'verified_name'), pickText(b, 'display_phone_number')].filter(Boolean).join(' · ') || null,
    }),
  },
  {
    key: 'twilio',
    name: 'Twilio',
    category: 'Communication',
    description: 'Programmable SMS, voice and WhatsApp messaging through your Twilio account.',
    authType: 'basic',
    fields: [
      field({ key: 'accountSid', label: 'Account SID', placeholder: 'AC…', pattern: /^AC[0-9a-fA-F]{32}$/, patternMessage: 'Account SID starts with AC followed by 32 hex characters' }),
      field({ key: 'authToken', label: 'Auth token', secret: true, pattern: /^[0-9a-zA-Z]{32}$/, patternMessage: 'Auth token is 32 characters' }),
    ],
    scopes: [],
    docsUrl: 'https://www.twilio.com/docs/iam/api/account',
    brandColor: '#F22F46',
    check: ({ fields }) => ({
      url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(fields.accountSid ?? '')}.json`,
      init: basic(fields.accountSid, fields.authToken),
      label: (b) => pickText(b, 'friendly_name'),
    }),
  },
  {
    key: 'stripe',
    name: 'Stripe',
    category: 'Payments',
    description: 'Accept card payments and sync customers, invoices and payouts from Stripe.',
    authType: 'api_key',
    fields: [
      field({ key: 'secretKey', label: 'Secret key', secret: true, placeholder: 'sk_live_…', pattern: /^(sk|rk)_(live|test)_[0-9a-zA-Z]{10,}$/, patternMessage: 'Use a secret (sk_…) or restricted (rk_…) key' }),
    ],
    scopes: [],
    docsUrl: 'https://docs.stripe.com/keys',
    brandColor: '#635BFF',
    check: ({ fields }) => ({
      url: 'https://api.stripe.com/v1/balance',
      init: bearer(fields.secretKey),
      label: (b) => (pick(b, 'livemode') ? 'Live mode' : 'Test mode'),
    }),
  },
  {
    key: 'razorpay',
    name: 'Razorpay',
    category: 'Payments',
    description: 'Collect payments in India with UPI, cards and netbanking through Razorpay.',
    authType: 'basic',
    fields: [
      field({ key: 'keyId', label: 'Key ID', placeholder: 'rzp_live_…', pattern: /^rzp_(live|test)_[0-9a-zA-Z]{8,}$/, patternMessage: 'Key ID starts with rzp_live_ or rzp_test_' }),
      field({ key: 'keySecret', label: 'Key secret', secret: true }),
    ],
    scopes: [],
    docsUrl: 'https://razorpay.com/docs/api/authentication/',
    brandColor: '#0C2451',
    check: ({ fields }) => ({
      url: 'https://api.razorpay.com/v1/payments?count=1',
      init: basic(fields.keyId, fields.keySecret),
      label: () => (fields.keyId?.startsWith('rzp_live_') ? 'Live mode' : 'Test mode'),
    }),
  },
  {
    key: 'salesforce',
    name: 'Salesforce',
    category: 'CRM',
    description: 'Sync leads, contacts, accounts and opportunities with Salesforce.',
    authType: 'oauth2',
    fields: [],
    scopes: ['api', 'refresh_token', 'openid', 'email'],
    docsUrl: 'https://help.salesforce.com/s/articleView?id=sf.remoteaccess_oauth_web_server_flow.htm',
    brandColor: '#00A1E0',
    oauth: {
      authorizeUrl: 'https://login.salesforce.com/services/oauth2/authorize',
      tokenUrl: 'https://login.salesforce.com/services/oauth2/token',
      pkce: true,
      keepFromToken: { instanceUrl: 'instance_url' },
    },
    check: ({ accessToken }) => ({
      url: 'https://login.salesforce.com/services/oauth2/userinfo',
      init: bearer(accessToken),
      label: (b) => pickText(b, 'preferred_username', 'email'),
    }),
  },
  {
    key: 'hubspot',
    name: 'HubSpot',
    category: 'CRM',
    description: 'Sync contacts, companies and deals with HubSpot CRM.',
    authType: 'oauth2',
    fields: [],
    scopes: ['oauth', 'crm.objects.contacts.read', 'crm.objects.contacts.write', 'crm.objects.companies.read'],
    docsUrl: 'https://developers.hubspot.com/docs/api/oauth-quickstart-guide',
    brandColor: '#FF7A59',
    oauth: { authorizeUrl: 'https://app.hubspot.com/oauth/authorize', tokenUrl: 'https://api.hubapi.com/oauth/v1/token' },
    check: ({ accessToken }) => ({
      url: 'https://api.hubapi.com/account-info/v3/details',
      init: bearer(accessToken),
      label: (b) => (pick(b, 'portalId') ? `Portal ${String(pick(b, 'portalId'))}` : null),
    }),
  },
  {
    key: 'zoho',
    name: 'Zoho CRM',
    category: 'CRM',
    description: 'Sync leads, contacts and deals with Zoho CRM.',
    authType: 'oauth2',
    fields: [],
    scopes: ['ZohoCRM.modules.ALL', 'ZohoCRM.users.READ'],
    docsUrl: 'https://www.zoho.com/crm/developer/docs/api/v6/oauth-overview.html',
    brandColor: '#E42527',
    oauth: {
      authorizeUrl: 'https://accounts.zoho.com/oauth/v2/auth',
      tokenUrl: 'https://accounts.zoho.com/oauth/v2/token',
      scopeSeparator: ',',
      authorizeParams: { access_type: 'offline', prompt: 'consent' },
      keepFromToken: { apiDomain: 'api_domain' },
    },
    check: ({ accessToken, config }) => ({
      url: `${config.apiDomain || 'https://www.zohoapis.com'}/crm/v6/users?type=CurrentUser`,
      init: { headers: { Authorization: `Zoho-oauthtoken ${accessToken ?? ''}`, Accept: 'application/json' } },
      label: (b) => pickText(b, 'users.0.email'),
    }),
  },
  {
    key: 'rest-api',
    name: 'REST API',
    category: 'Developer',
    description: 'Call any HTTPS JSON API with a base URL and an API key header.',
    authType: 'api_key',
    fields: [
      field({ key: 'baseUrl', label: 'Base URL', type: 'url', placeholder: 'https://api.example.com/v1', ...httpsUrl }),
      field({ key: 'headerName', label: 'Auth header name', required: false, placeholder: 'Authorization', pattern: /^[A-Za-z0-9-]{1,60}$/, patternMessage: 'Letters, digits and dashes only' }),
      field({ key: 'apiKey', label: 'API key / header value', secret: true, required: false, help: 'Sent as the value of the auth header, e.g. "Bearer abc123".' }),
    ],
    scopes: [],
    docsUrl: 'https://developer.mozilla.org/docs/Web/HTTP/Headers/Authorization',
    brandColor: '#334155',
  },
  {
    key: 'webhook',
    name: 'Webhook',
    category: 'Developer',
    description: 'Send data to any HTTPS endpoint from workflows and AI agents.',
    authType: 'none',
    fields: [
      field({ key: 'url', label: 'Endpoint URL', type: 'url', placeholder: 'https://hooks.example.com/incoming', ...httpsUrl }),
      field({ key: 'signingSecret', label: 'Signing secret', secret: true, required: false, help: 'Optional. Used to sign outgoing requests (HMAC-SHA256).' }),
    ],
    scopes: [],
    docsUrl: 'https://en.wikipedia.org/wiki/Webhook',
    brandColor: '#0F766E',
  },
  {
    key: 'custom-oauth',
    name: 'Custom OAuth 2.0',
    category: 'Developer',
    description: 'Connect any service that supports the OAuth 2.0 authorization-code flow.',
    authType: 'oauth2',
    fields: [
      field({ key: 'authorizeUrl', label: 'Authorization URL', type: 'url', placeholder: 'https://auth.example.com/oauth/authorize', ...httpsUrl }),
      field({ key: 'tokenUrl', label: 'Token URL', type: 'url', placeholder: 'https://auth.example.com/oauth/token', ...httpsUrl }),
      field({ key: 'clientId', label: 'Client ID' }),
      field({ key: 'clientSecret', label: 'Client secret', secret: true }),
      field({ key: 'scopes', label: 'Scopes', required: false, placeholder: 'read write', help: 'Space-separated.' }),
    ],
    scopes: [],
    docsUrl: 'https://www.oauth.com/oauth2-servers/authorization/the-authorization-request/',
    brandColor: '#7C3AED',
  },
];

const BY_KEY = new Map(INTEGRATION_PROVIDERS.map((p) => [p.key, p]));

export function getProvider(key: string): ProviderDefinition | undefined {
  return BY_KEY.get(key);
}

/** INTEGRATION_<KEY>_CLIENT_ID / _CLIENT_SECRET */
export const clientEnvName = (key: string, part: 'CLIENT_ID' | 'CLIENT_SECRET') =>
  `INTEGRATION_${key.toUpperCase().replace(/-/g, '_')}_${part}`;
