/**
 * Minimal in-memory stand-in for PrismaClient covering exactly the query shapes this service uses
 * (where with equality / operators / compound uniques, include, orderBy, take, atomic updateMany,
 * unique-constraint errors, interactive + batch $transaction). Lets unit and e2e tests exercise real
 * service logic without a database.
 */
import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;
type Where = Record<string, any> | undefined;

interface Relation {
  model: ModelName;
  local: string;
  foreign: string;
  many?: boolean;
}

export const MODEL_NAMES = [
  'user',
  'oAuthAccount',
  'session',
  'refreshToken',
  'emailVerificationToken',
  'passwordResetToken',
  'organization',
  'workspace',
  'membership',
  'organizationBranding',
  'organizationBusinessHour',
  'holiday',
  'organizationSettings',
  // Foundation platform
  'organizationLocation', 'workspaceMember', 'workspaceSettings', 'invitation', 'department', 'team', 'teamMember',
  'role', 'permission', 'userRole', 'userPermission', 'apiKey', 'apiKeyUsage', 'apiRequestLog', 'oAuthApp', 'webhook',
  'webhookDelivery', 'integration', 'notification', 'notificationPreference', 'activityLog', 'auditLog', 'storedFile',
  'subscription', 'billingAccount', 'invoice', 'payment', 'paymentMethod', 'coupon', 'usageRecord', 'securitySettings',
  'blockedIp', 'creditWallet', 'creditTransaction', 'subscriptionPlan', 'paymentTransaction', 'lead', 'leadActivity', 'task', 'platformSetting', 'featureManagement', 'voiceCallUsage',
  // Voice Platform
  'voiceModel', 'voiceModelAccess', 'voiceInference', 'voicePolicyAudit', 'voiceProvider', 'voice', 'voiceFavorite', 'voiceProfile', 'voiceClone', 'voiceAgent', 'voiceSettings', 'voiceAnalytics',
  'voiceGeneration', 'voiceCall', 'voiceAgentKnowledge', 'voiceKnowledgeSource', 'voiceWorkflow', 'knowledgeBase',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

const DEFAULTS: Record<ModelName, Row> = {
  user: {
    passwordHash: null, emailVerifiedAt: null, avatarUrl: null, passwordChangedAt: null, firstName: null, lastName: null,
    phone: null, lastLoginAt: null, mfaSecretEnc: null, mfaEnabledAt: null, mfaRecoveryCodes: [], platformRole: 'USER',
  },
  oAuthAccount: { email: null },
  session: { userAgent: null, ip: null, rememberMe: false, revokedAt: null, revokedReason: null },
  refreshToken: { rotatedAt: null, replacedById: null, revokedAt: null },
  emailVerificationToken: { attempts: 0, consumedAt: null },
  passwordResetToken: { usedAt: null },
  organization: {
    size: null, industry: null, createdById: null, legalName: null, website: null, description: null,
    country: null, timezone: 'UTC', currency: 'USD', defaultLanguage: 'en', languages: ['en'],
    status: 'ACTIVE', suspendedAt: null, suspendedReason: null,
  },
  workspace: { createdById: null, description: null, status: 'ACTIVE', archivedAt: null },
  membership: {
    role: 'MEMBER', status: 'ACTIVE', departmentId: null, jobTitle: null, invitedById: null, joinedAt: null, deactivatedAt: null,
  },
  organizationBranding: {},
  organizationBusinessHour: { isWorkingDay: true, opensAt: null, closesAt: null },
  holiday: { recurring: false, description: null },
  organizationSettings: {},
  organizationLocation: { addressLine2: null, region: null, postalCode: null, timezone: null, phone: null, isPrimary: false },
  workspaceMember: { role: 'MEMBER', addedById: null },
  workspaceSettings: { timezone: null, defaultLanguage: null, color: '#2563EB', icon: null, allowMemberInvites: true, preferences: {} },
  invitation: { invitedById: null, acceptedAt: null, revokedAt: null },
  department: { description: null, headUserId: null },
  team: { departmentId: null, description: null, managerUserId: null },
  teamMember: { addedById: null },
  role: { description: null, color: '#2563EB', permissions: [], createdById: null },
  permission: { description: null },
  userRole: { assignedById: null },
  userPermission: { effect: 'ALLOW', grantedById: null },
  apiKey: {
    kind: 'ORGANIZATION', userId: null, description: null, scopes: [], expiresAt: null, lastUsedAt: null, lastUsedIp: null,
    usageCount: 0, revokedAt: null, createdById: null,
  },
  apiKeyUsage: { count: 0, errors: 0 },
  apiRequestLog: { apiKeyId: null, ip: null, userAgent: null, requestId: null },
  oAuthApp: { description: null, homepageUrl: null, redirectUris: [], scopes: [], createdById: null, revokedAt: null },
  webhook: {
    description: null, events: [], status: 'ACTIVE', maxAttempts: 6, backoff: 'EXPONENTIAL', backoffBaseSeconds: 30,
    timeoutMs: 10000, headers: {}, consecutiveFailures: 0, lastDeliveryAt: null, lastSuccessAt: null, createdById: null,
  },
  webhookDelivery: {
    status: 'PENDING', attempts: 0, responseStatus: null, responseBody: null, error: null, durationMs: null,
    nextAttemptAt: null, deliveredAt: null,
  },
  integration: {
    status: 'PENDING', accountLabel: null, config: {}, credentialsEnc: null, scopes: [], connectedById: null,
    connectedAt: null, tokenExpiresAt: null, lastCheckedAt: null, lastError: null,
  },
  notification: { category: 'system', body: null, severity: 'INFO', link: null, data: null, deliveries: [], readAt: null, archivedAt: null },
  notificationPreference: { inApp: true, email: true, sms: false, push: false, whatsapp: false },
  activityLog: {
    organizationId: null, actorUserId: null, actorApiKeyId: null, actorLabel: null, targetType: null, targetId: null,
    ip: null, userAgent: null, metadata: null,
  },
  auditLog: {
    organizationId: null, actorUserId: null, actorApiKeyId: null, actorLabel: null, oldValue: null, newValue: null,
    changedFields: [], ip: null, userAgent: null, browser: null, requestId: null,
  },
  storedFile: { workspaceId: null, category: 'OTHER', uploadedById: null, metadata: null, deletedAt: null },
  subscription: {
    planKey: 'free', planId: null, status: 'ACTIVE', billingCycle: 'MONTHLY', seats: 1, cancelAtPeriodEnd: false, trialEndsAt: null,
    couponCode: null, provider: 'manual', providerCustomerId: null, providerSubscriptionId: null,
  },
  billingAccount: {
    billingEmail: null, companyName: null, taxId: null, addressLine1: null, addressLine2: null, city: null, region: null,
    postalCode: null, country: null, currency: 'USD',
  },
  invoice: { status: 'OPEN', discount: 0, tax: 0, lineItems: [], dueAt: null, paidAt: null },
  payment: { invoiceId: null, status: 'PENDING', methodLabel: null, provider: 'manual', providerRef: null, failureReason: null },
  paymentMethod: { brand: null, last4: null, expMonth: null, expYear: null, holderName: null, isDefault: false },
  coupon: {
    description: null, percentOff: null, amountOff: null, currency: null, planKeys: [], validUntil: null,
    maxRedemptions: null, redemptions: 0, active: true,
  },
  usageRecord: { quantity: 0 },
  securitySettings: {
    require2fa: false, passwordMinLength: 12, passwordRequireUpper: true, passwordRequireLower: true,
    passwordRequireNumber: true, passwordRequireSymbol: false, passwordExpiryDays: null, sessionTimeoutMinutes: null,
    maxSessionsPerUser: null, allowedDomains: [], ipAllowlist: [], allowedLoginMethods: ['password', 'google', 'microsoft', 'github'],
    ssoEnabled: false, ssoProtocol: null, ssoIssuer: null, ssoClientId: null, ssoClientSecretEnc: null,
    ssoMetadataUrl: null, ssoAutoProvision: false, ssoEnforced: false,
  },
  blockedIp: { reason: null, createdById: null, expiresAt: null },
  voiceProvider: {
    status: 'DEMO', enabled: true, isDefault: false, apiKeyEncrypted: null, apiKeyLast4: null, apiKeyUpdatedAt: null, region: null,
    timeoutMs: 30000, capabilities: [], costPer1kChars: 0, costPerSttMinute: 0, healthStatus: 'unknown', healthMessage: null,
    latencyMs: null, lastHealthCheckAt: null, lastSyncedAt: null,
  },
  voice: {
    description: '', languages: [], gender: 'NEUTRAL', age: 'MIDDLE_AGED', accent: '', emotions: [], speakingStyle: '',
    category: 'PREMADE', quality: 'HIGH', tags: [], labels: {}, previewText: '', previewUrl: null, synced: false, usageCount: 0, createdById: null,
  },
  voiceFavorite: {},
  voiceProfile: { description: '', accent: '', pronunciation: [], isDefault: false, createdById: null, departmentId: null, enabled: true },
  voiceClone: {
    departmentId: null, enabled: true,
    voiceId: null, providerVoiceId: null, description: '', type: 'INSTANT', status: 'PROCESSING', progress: 0, stage: '', samples: [],
    detectedLanguage: null, qualityScore: null, qualityNotes: [], consentConfirmedById: null, consentConfirmedAt: null,
    visibility: 'PRIVATE', sharedUserIds: [], error: null, createdById: null, readyAt: null,
  },
  voiceAgent: {
    enabled: true, departmentId: null, voiceProfileId: null, workflowId: null, description: '', avatar: {}, role: '', template: 'custom',
    businessCategory: '', personality: {}, languages: {}, knowledge: {}, memory: {}, workflowConfig: {}, deployment: {}, tests: [],
    status: 'DRAFT', wizardStep: 1, version: 0, publishedAt: null, createdById: null,
  },
  voiceSettings: {
    defaultProviderId: null, defaultLanguage: 'en-US', fallbackProviderId: null, fallbackVoiceId: null, recording: {}, streaming: {},
    cache: {}, pronunciation: [], policies: {}, callEngine: {},
  },
  voiceAnalytics: {
    providerId: null, agentId: null, granularity: 'EVENT', requests: 1, characters: 0, audioSeconds: 0, latencyMsAvg: 0,
    latencyMsP95: 0, errors: 0, errorCode: null, cost: 0,
  },
  voiceGeneration: {
    userId: null, agentId: null, providerId: null, voiceId: null, voiceName: '', profileId: null, status: 'SUCCEEDED', errorCode: null,
    model: '', outputFormat: '', contentType: 'audio/mpeg', characters: 0, durationSec: 0, sizeBytes: 0, latencyMs: 0, totalMs: 0,
    streamed: false, retries: 0, cost: 0, textSha256: '', storage: 'none', storageKey: null, providerRequestId: null,
  },
  voiceCall: {
    agentId: null, queuedAt: null, startedAt: null, endedAt: null, scheduledAt: null, durationSec: 0, outcome: null, sentiment: null,
  },
  voiceAgentKnowledge: {},
  voiceKnowledgeSource: {
    baseId: null, departmentId: null, createdById: null, enabled: true, description: '', status: 'SYNCED', itemCount: 0, config: {}, lastSyncedAt: null,
  },
  voiceWorkflow: { departmentId: null, createdById: null, description: '', status: 'ACTIVE', steps: [] },
  knowledgeBase: { archivedAt: null, departmentId: null },
  creditWallet: { allocatedCredits: 0, purchasedCredits: 0, usedCredits: 0, expiredCredits: 0, periodStart: new Date(0), expiresAt: null },
  creditTransaction: { userId: null, metadata: null },
  subscriptionPlan: { monthlyCredits: 0, voiceMinutes: 0, aiRequests: 0, storageGb: 1, teamLimit: null, description: null, features: [], limitations: [], voiceCloningEnabled: false, whatsappEnabled: false, multipleAgentsEnabled: false, bulkCallingEnabled: false, automationEnabled: false, apiAccessEnabled: false, stripePriceId: null, stripeYearlyPriceId: null, sortOrder: 0, active: true },
  paymentTransaction: { razorpayPaymentId: null, razorpaySubscriptionId: null, eventId: null, planKey: null, billingCycle: null, amount: 0, currency: 'INR', paymentMethod: null, failureReason: null, metadata: {} },
  lead: { company: null, phone: null, email: null, assignedEmployeeId: null, status: 'NEW', priority: 'MEDIUM', notes: null, source: null, createdById: null, closedAt: null },
  leadActivity: { userId: null, metadata: null },
  task: { leadId: null, assignedEmployeeId: null, description: null, status: 'TODO', dueAt: null, completedAt: null, createdById: null },
  platformSetting: { updatedById: null },
  featureManagement: { description: null, enabled: true, availablePlans: [], usageLimit: null },
  voiceCallUsage: { userId: null, agentId: null, callId: null, durationMinutes: 0, creditsUsed: 0, endTime: null },
};
const HAS_UPDATED_AT = new Set<ModelName>([
  'user', 'oAuthAccount', 'organization', 'workspace', 'membership',
  'organizationBranding', 'organizationBusinessHour', 'holiday', 'organizationSettings',
  'organizationLocation', 'workspaceSettings', 'department', 'team', 'role', 'permission', 'apiKey', 'oAuthApp', 'webhook',
  'webhookDelivery', 'integration', 'notificationPreference', 'storedFile', 'subscription', 'billingAccount', 'invoice',
  'usageRecord', 'securitySettings', 'creditWallet', 'subscriptionPlan', 'lead', 'task', 'platformSetting', 'featureManagement',
  'voiceProvider', 'voice', 'voiceProfile', 'voiceClone', 'voiceAgent', 'voiceSettings', 'voiceKnowledgeSource', 'voiceWorkflow',
]);

const UNIQUES: Partial<Record<ModelName, string[][]>> = {
  user: [['email']],
  oAuthAccount: [['provider', 'providerAccountId'], ['userId', 'provider']],
  refreshToken: [['tokenHash']],
  passwordResetToken: [['tokenHash']],
  organization: [['slug']],
  workspace: [['organizationId', 'slug']],
  membership: [['userId', 'organizationId']],
  organizationBranding: [['organizationId']],
  organizationBusinessHour: [['organizationId', 'dayOfWeek']],
  holiday: [['organizationId', 'date', 'name']],
  organizationSettings: [['organizationId']],
  organizationLocation: [['organizationId', 'name']],
  workspaceMember: [['workspaceId', 'userId']],
  workspaceSettings: [['workspaceId']],
  invitation: [['tokenHash']],
  department: [['organizationId', 'name']],
  team: [['organizationId', 'name']],
  teamMember: [['teamId', 'userId']],
  role: [['organizationId', 'key']],
  permission: [['organizationId', 'key']],
  userRole: [['userId', 'roleId']],
  userPermission: [['organizationId', 'userId', 'permission']],
  apiKey: [['keyHash']],
  apiKeyUsage: [['apiKeyId', 'date']],
  oAuthApp: [['clientId']],
  integration: [['organizationId', 'provider']],
  notificationPreference: [['organizationId', 'userId', 'category']],
  storedFile: [['storageKey']],
  subscription: [['organizationId']],
  creditWallet: [['organizationId']],
  subscriptionPlan: [['key']],
  paymentTransaction: [['eventId']],
  platformSetting: [['key']],
  featureManagement: [['key']],
  billingAccount: [['organizationId']],
  invoice: [['number']],
  coupon: [['code']],
  usageRecord: [['organizationId', 'metric', 'periodStart']],
  securitySettings: [['organizationId']],
  blockedIp: [['organizationId', 'cidr']],
  voiceProvider: [['organizationId', 'key']],
  voice: [['providerId', 'providerVoiceId']],
  voiceFavorite: [['voiceId', 'userId']],
  voiceProfile: [['organizationId', 'name']],
  voiceClone: [['voiceId']],
  voiceSettings: [['organizationId']],
};

const RELATIONS: Partial<Record<ModelName, Record<string, Relation>>> = {
  user: {
    memberships: { model: 'membership', local: 'id', foreign: 'userId', many: true },
    teamMemberships: { model: 'teamMember', local: 'id', foreign: 'userId', many: true },
    userRoles: { model: 'userRole', local: 'id', foreign: 'userId', many: true },
    workspaceMemberships: { model: 'workspaceMember', local: 'id', foreign: 'userId', many: true },
    sessions: { model: 'session', local: 'id', foreign: 'userId', many: true },
    oauthAccounts: { model: 'oAuthAccount', local: 'id', foreign: 'userId', many: true },
  },
  session: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    refreshTokens: { model: 'refreshToken', local: 'id', foreign: 'sessionId', many: true },
  },
  refreshToken: { session: { model: 'session', local: 'sessionId', foreign: 'id' } },
  oAuthAccount: { user: { model: 'user', local: 'userId', foreign: 'id' } },
  membership: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    organization: { model: 'organization', local: 'organizationId', foreign: 'id' },
    department: { model: 'department', local: 'departmentId', foreign: 'id' },
    invitations: { model: 'invitation', local: 'id', foreign: 'membershipId', many: true },
  },
  organization: {
    memberships: { model: 'membership', local: 'id', foreign: 'organizationId', many: true },
    workspaces: { model: 'workspace', local: 'id', foreign: 'organizationId', many: true },
    subscription: { model: 'subscription', local: 'id', foreign: 'organizationId' },
    creditWallet: { model: 'creditWallet', local: 'id', foreign: 'organizationId' },
    securitySettings: { model: 'securitySettings', local: 'id', foreign: 'organizationId' },
  },
  lead: {
    assignedEmployee: { model: 'user', local: 'assignedEmployeeId', foreign: 'id' },
    tasks: { model: 'task', local: 'id', foreign: 'leadId', many: true },
    activities: { model: 'leadActivity', local: 'id', foreign: 'leadId', many: true },
  },
  task: {
    assignedEmployee: { model: 'user', local: 'assignedEmployeeId', foreign: 'id' },
    lead: { model: 'lead', local: 'leadId', foreign: 'id' },
  },
  creditTransaction: { user: { model: 'user', local: 'userId', foreign: 'id' } },
  workspace: {
    organization: { model: 'organization', local: 'organizationId', foreign: 'id' },
    members: { model: 'workspaceMember', local: 'id', foreign: 'workspaceId', many: true },
    settings: { model: 'workspaceSettings', local: 'id', foreign: 'workspaceId' },
  },
  workspaceMember: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    workspace: { model: 'workspace', local: 'workspaceId', foreign: 'id' },
  },
  invitation: {
    membership: { model: 'membership', local: 'membershipId', foreign: 'id' },
    organization: { model: 'organization', local: 'organizationId', foreign: 'id' },
  },
  department: {
    head: { model: 'user', local: 'headUserId', foreign: 'id' },
    members: { model: 'membership', local: 'id', foreign: 'departmentId', many: true },
    teams: { model: 'team', local: 'id', foreign: 'departmentId', many: true },
  },
  team: {
    department: { model: 'department', local: 'departmentId', foreign: 'id' },
    manager: { model: 'user', local: 'managerUserId', foreign: 'id' },
    members: { model: 'teamMember', local: 'id', foreign: 'teamId', many: true },
  },
  teamMember: {
    user: { model: 'user', local: 'userId', foreign: 'id' },
    team: { model: 'team', local: 'teamId', foreign: 'id' },
  },
  role: { assignments: { model: 'userRole', local: 'id', foreign: 'roleId', many: true } },
  userRole: {
    role: { model: 'role', local: 'roleId', foreign: 'id' },
    user: { model: 'user', local: 'userId', foreign: 'id' },
  },
  userPermission: { user: { model: 'user', local: 'userId', foreign: 'id' } },
  apiKey: {
    usage: { model: 'apiKeyUsage', local: 'id', foreign: 'apiKeyId', many: true },
    requestLogs: { model: 'apiRequestLog', local: 'id', foreign: 'apiKeyId', many: true },
  },
  apiKeyUsage: { apiKey: { model: 'apiKey', local: 'apiKeyId', foreign: 'id' } },
  apiRequestLog: { apiKey: { model: 'apiKey', local: 'apiKeyId', foreign: 'id' } },
  webhook: { deliveries: { model: 'webhookDelivery', local: 'id', foreign: 'webhookId', many: true } },
  webhookDelivery: { webhook: { model: 'webhook', local: 'webhookId', foreign: 'id' } },
  notification: { user: { model: 'user', local: 'userId', foreign: 'id' } },
  storedFile: { workspace: { model: 'workspace', local: 'workspaceId', foreign: 'id' } },
  invoice: { payments: { model: 'payment', local: 'id', foreign: 'invoiceId', many: true } },
  payment: { invoice: { model: 'invoice', local: 'invoiceId', foreign: 'id' } },
  paymentTransaction: { organization: { model: 'organization', local: 'organizationId', foreign: 'id' } },
  voiceProvider: { voices: { model: 'voice', local: 'id', foreign: 'providerId', many: true } },
  voice: {
    provider: { model: 'voiceProvider', local: 'providerId', foreign: 'id' },
    favorites: { model: 'voiceFavorite', local: 'id', foreign: 'voiceId', many: true },
    profiles: { model: 'voiceProfile', local: 'id', foreign: 'voiceId', many: true },
    clone: { model: 'voiceClone', local: 'id', foreign: 'voiceId' },
  },
  voiceProfile: {
    voice: { model: 'voice', local: 'voiceId', foreign: 'id' },
    agents: { model: 'voiceAgent', local: 'id', foreign: 'voiceProfileId', many: true },
    department: { model: 'department', local: 'departmentId', foreign: 'id' },
  },
  voiceModel: { policies: { model: 'voiceModelAccess', local: 'id', foreign: 'modelId', many: true } },
  voiceGeneration: { agent: { model: 'voiceAgent', local: 'agentId', foreign: 'id' } },
  voiceCall: { agent: { model: 'voiceAgent', local: 'agentId', foreign: 'id' } },
  voiceAgentKnowledge: {
    agent: { model: 'voiceAgent', local: 'agentId', foreign: 'id' },
    source: { model: 'voiceKnowledgeSource', local: 'sourceId', foreign: 'id' },
  },
  voiceKnowledgeSource: {
    agents: { model: 'voiceAgentKnowledge', local: 'id', foreign: 'sourceId', many: true },
    department: { model: 'department', local: 'departmentId', foreign: 'id' },
    base: { model: 'knowledgeBase', local: 'baseId', foreign: 'id' },
  },
  voiceWorkflow: {
    agents: { model: 'voiceAgent', local: 'id', foreign: 'workflowId', many: true },
    department: { model: 'department', local: 'departmentId', foreign: 'id' },
  },
  voiceClone: { provider: { model: 'voiceProvider', local: 'providerId', foreign: 'id' } },
  voiceAgent: { department: { model: 'department', local: 'departmentId', foreign: 'id' }, voiceProfile: { model: 'voiceProfile', local: 'voiceProfileId', foreign: 'id' } },
};

// Cascade deletes (parent -> children foreign keys)
const CASCADE: Partial<Record<ModelName, [ModelName, string][]>> = {
  user: [
    ['oAuthAccount', 'userId'],
    ['session', 'userId'],
    ['emailVerificationToken', 'userId'],
    ['passwordResetToken', 'userId'],
    ['membership', 'userId'],
    ['teamMember', 'userId'],
    ['workspaceMember', 'userId'],
    ['userRole', 'userId'],
    ['userPermission', 'userId'],
    ['notification', 'userId'],
    ['notificationPreference', 'userId'],
  ],
  session: [['refreshToken', 'sessionId']],
  membership: [['invitation', 'membershipId']],
  workspace: [['workspaceMember', 'workspaceId'], ['workspaceSettings', 'workspaceId']],
  team: [['teamMember', 'teamId']],
  role: [['userRole', 'roleId']],
  apiKey: [['apiKeyUsage', 'apiKeyId']],
  webhook: [['webhookDelivery', 'webhookId']],
  voiceProvider: [['voice', 'providerId'], ['voiceClone', 'providerId']],
  voice: [['voiceFavorite', 'voiceId']],
  organization: [
    ['membership', 'organizationId'],
    ['workspace', 'organizationId'],
    ['organizationBranding', 'organizationId'],
    ['organizationBusinessHour', 'organizationId'],
    ['holiday', 'organizationId'],
    ['organizationSettings', 'organizationId'],
    ...([
      'organizationLocation', 'invitation', 'department', 'team', 'role', 'permission', 'userRole', 'userPermission',
      'apiKey', 'apiRequestLog', 'oAuthApp', 'webhook', 'webhookDelivery', 'integration', 'notification',
      'notificationPreference', 'activityLog', 'auditLog', 'storedFile', 'subscription', 'billingAccount', 'invoice',
      'payment', 'paymentMethod', 'usageRecord', 'securitySettings', 'blockedIp',
      'creditWallet', 'creditTransaction', 'paymentTransaction', 'voiceCallUsage', 'lead', 'leadActivity', 'task',
      'voiceProvider', 'voice', 'voiceProfile', 'voiceClone', 'voiceAgent', 'voiceSettings', 'voiceAnalytics', 'voiceGeneration',
    ] as ModelName[]).map((m) => [m, 'organizationId'] as [ModelName, string]),
  ],
};

/** Foreign keys nulled (not deleted) when the parent goes: onDelete: SetNull. */
const SET_NULL: Partial<Record<ModelName, [ModelName, string][]>> = {
  department: [['membership', 'departmentId'], ['team', 'departmentId']],
  user: [['department', 'headUserId'], ['team', 'managerUserId']],
  workspace: [['storedFile', 'workspaceId']],
  apiKey: [['apiRequestLog', 'apiKeyId']],
  invoice: [['payment', 'invoiceId']],
  voiceProvider: [['voiceAnalytics', 'providerId'], ['voiceGeneration', 'providerId']],
  voice: [['voiceClone', 'voiceId']],
  voiceProfile: [['voiceAgent', 'voiceProfileId']],
  voiceAgent: [['voiceAnalytics', 'agentId'], ['voiceGeneration', 'agentId']],
};

const OPS = new Set([
  'equals', 'not', 'in', 'notIn', 'lt', 'lte', 'gt', 'gte', 'contains', 'startsWith', 'endsWith', 'mode',
  'has', 'hasSome', 'hasEvery', 'isEmpty',
]);
function clone<T>(v: T): T {
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(clone) as T;
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Row).map(([k, x]) => [k, clone(x)])) as T;
  }
  return v;
}

const isPlain = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !(v instanceof Date) && !Array.isArray(v);
const norm = (v: unknown) => (v instanceof Date ? v.getTime() : v ?? null);
const eq = (a: unknown, b: unknown) => norm(a) === norm(b);

function matchOps(value: unknown, ops: Row): boolean {
  const insensitive = ops.mode === 'insensitive';
  const str = (x: unknown) => (insensitive ? String(x ?? '').toLowerCase() : String(x ?? ''));
  for (const [op, arg] of Object.entries(ops)) {
    if (arg === undefined) continue;
    const v = norm(value) as any;
    const a = norm(arg) as any;
    switch (op) {
      case 'mode': break;
      case 'contains': if (value == null || !str(value).includes(str(arg))) return false; break;
      case 'startsWith': if (value == null || !str(value).startsWith(str(arg))) return false; break;
      case 'endsWith': if (value == null || !str(value).endsWith(str(arg))) return false; break;
      case 'has': if (!Array.isArray(value) || !value.includes(arg)) return false; break;
      case 'hasSome': if (!Array.isArray(value) || !(arg as unknown[]).some((x) => value.includes(x))) return false; break;
      case 'hasEvery': if (!Array.isArray(value) || !(arg as unknown[]).every((x) => value.includes(x))) return false; break;
      case 'isEmpty': if (!Array.isArray(value) || (value.length === 0) !== arg) return false; break;
      case 'equals': if (v !== a) return false; break;
      case 'not': if (isPlain(arg) ? matchOps(value, arg) : v === a) return false; break;
      case 'in': if (!(arg as unknown[]).map(norm).includes(v)) return false; break;
      case 'notIn': if ((arg as unknown[]).map(norm).includes(v)) return false; break;
      case 'lt': if (!(v !== null && v < a)) return false; break;
      case 'lte': if (!(v !== null && v <= a)) return false; break;
      case 'gt': if (!(v !== null && v > a)) return false; break;
      case 'gte': if (!(v !== null && v >= a)) return false; break;
      default: throw new Error(`FakePrisma: unsupported operator ${op}`);
    }
  }
  return true;
}

/** Set by FakePrisma so matchesWhere can follow relation filters (`user: { email: ... }`, `members: { some: ... }`). */
let relationLookup: ((row: Row, key: string, model: ModelName) => Row[]) | null = null;

export function matchesWhere(row: Row, where: Where, model: ModelName | null = null): boolean {
  for (const [key, cond] of Object.entries(where ?? {})) {
    if (cond === undefined) continue;
    const rel = model && relationLookup ? RELATIONS[model]?.[key] : undefined;
    if (rel && isPlain(cond)) {
      const related = relationLookup!(row, key, model!);
      const m = (r: Row, w: Where) => matchesWhere(r, w, rel.model);
      if (rel.many) {
        if ('some' in cond && !related.some((r) => m(r, cond.some))) return false;
        if ('every' in cond && !related.every((r) => m(r, cond.every))) return false;
        if ('none' in cond && related.some((r) => m(r, cond.none))) return false;
      } else if ('is' in cond || 'isNot' in cond) {
        if ('is' in cond && (cond.is === null ? related.length > 0 : !related.some((r) => m(r, cond.is)))) return false;
        if ('isNot' in cond && (cond.isNot === null ? related.length === 0 : related.some((r) => m(r, cond.isNot)))) return false;
      } else if (!related.some((r) => m(r, cond))) {
        return false;
      }
      continue;
    }
    if (key === 'AND') { if (!([] as Where[]).concat(cond).every((w) => matchesWhere(row, w, model))) return false; continue; }
    if (key === 'OR') { if (!(cond as Where[]).some((w) => matchesWhere(row, w, model))) return false; continue; }
    if (key === 'NOT') { if (([] as Where[]).concat(cond).some((w) => matchesWhere(row, w, model))) return false; continue; }
    if (isPlain(cond)) {
      const keys = Object.keys(cond);
      if (keys.length > 0 && keys.every((k) => OPS.has(k))) {
        if (!matchOps(row[key], cond)) return false;
      } else if (!matchesWhere(row, cond, model)) {
        return false; // compound unique e.g. userId_organizationId: { userId, organizationId }
      }
    } else if (!eq(row[key], cond)) {
      return false;
    }
  }
  return true;
}

function applyData(row: Row, data: Row): void {
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (isPlain(v) && ('increment' in v || 'decrement' in v || 'set' in v)) {
      if ('set' in v) row[k] = v.set;
      if ('increment' in v) row[k] = (row[k] ?? 0) + v.increment;
      if ('decrement' in v) row[k] = (row[k] ?? 0) - v.decrement;
    } else {
      row[k] = v;
    }
  }
}

/** `resolve` follows to-one relations for nested sorts such as `orderBy: { user: { name: 'asc' } }`. */
function sortRows(rows: Row[], orderBy: Row | Row[] | undefined, resolve?: (row: Row, rel: string) => Row | undefined): Row[] {
  if (!orderBy) return rows;
  const specs = (Array.isArray(orderBy) ? orderBy : [orderBy]).flatMap((o) => Object.entries(o)).map(([field, dir]) =>
    isPlain(dir) && resolve
      ? ([Object.values(dir)[0], (r: Row) => resolve(r, field)?.[Object.keys(dir)[0]]] as const)
      : ([dir, (r: Row) => r[field]] as const),
  );
  return [...rows].sort((a, b) => {
    for (const [dir, get] of specs) {
      const x = norm(get(a)) as any;
      const y = norm(get(b)) as any;
      if (x === y) continue;
      return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1);
    }
    return 0;
  });
}

export class UniqueViolation extends Error {
  readonly code = 'P2002';
  constructor(readonly model: string, readonly fields: string[]) {
    super(`Unique constraint failed on ${model}(${fields.join(', ')})`);
  }
}
export class RecordNotFound extends Error {
  readonly code = 'P2025';
}

export class FakePrisma {
  readonly tables: Record<ModelName, Row[]> = Object.fromEntries(MODEL_NAMES.map((m) => [m, []])) as any;
  private seq = 0;

  constructor() {
    for (const id of ['llama3.1:8b','deepseek-r1:7b','qwen2.5:14b']) this.tables.voiceModel.push({ id, name: id, enabled: true, plans: [] });
    for (const m of MODEL_NAMES) (this as any)[m] = this.delegate(m);
  }

  /** Rows related to `row` through `model.key` (used for relation filters in `where`). */
  private related(model: ModelName, row: Row, key: string): Row[] {
    const rel = RELATIONS[model]?.[key];
    if (!rel) return [];
    return this.tables[rel.model].filter((r) => eq(r[rel.foreign], row[rel.local]));
  }

  private match(model: ModelName, row: Row, where: Where): boolean {
    const prev = relationLookup;
    relationLookup = (r, k, m) => this.related(m, r, k);
    try {
      return matchesWhere(row, where, model);
    } finally {
      relationLookup = prev;
    }
  }

  // typed accessors used by tests
  declare user: any; declare oAuthAccount: any; declare session: any; declare refreshToken: any;
  declare emailVerificationToken: any; declare passwordResetToken: any; declare organization: any;
  declare workspace: any; declare membership: any;
  declare organizationBranding: any; declare organizationBusinessHour: any; declare holiday: any;
  declare organizationSettings: any;
  declare organizationLocation: any; declare workspaceMember: any; declare workspaceSettings: any; declare invitation: any;
  declare department: any; declare team: any; declare teamMember: any; declare role: any; declare permission: any;
  declare userRole: any; declare userPermission: any; declare apiKey: any; declare apiKeyUsage: any;
  declare apiRequestLog: any; declare oAuthApp: any; declare webhook: any; declare webhookDelivery: any;
  declare integration: any; declare notification: any; declare notificationPreference: any; declare activityLog: any;
  declare auditLog: any; declare storedFile: any; declare subscription: any; declare billingAccount: any;
  declare invoice: any; declare payment: any; declare paymentMethod: any; declare coupon: any; declare usageRecord: any;
  declare securitySettings: any; declare blockedIp: any; declare creditWallet: any;
  declare creditTransaction: any; declare subscriptionPlan: any; declare paymentTransaction: any; declare lead: any; declare leadActivity: any;
  declare task: any; declare platformSetting: any; declare featureManagement: any; declare voiceCallUsage: any;
  declare voiceProvider: any; declare voice: any; declare voiceFavorite: any; declare voiceProfile: any; declare voiceClone: any;
  declare voiceAgent: any; declare voiceSettings: any; declare voiceAnalytics: any; declare voiceGeneration: any;
  declare voiceCall: any; declare voiceAgentKnowledge: any;

  async $connect() {}
  async $disconnect() {}

  async $transaction(arg: unknown): Promise<unknown> {
    if (typeof arg === 'function') return (arg as (tx: this) => unknown)(this);
    const results = [];
    for (const p of arg as Promise<unknown>[]) results.push(await p);
    return results;
  }

  reset(): void {
    for (const m of MODEL_NAMES) this.tables[m].length = 0;
  }

  private withIncludes(model: ModelName, row: Row, include?: Row): Row {
    const out = clone(row);
    for (const [name, spec] of Object.entries(include ?? {})) {
      if (!spec) continue;
      if (name === '_count') {
        const sel = (isPlain(spec) && isPlain(spec.select) ? spec.select : {}) as Row;
        out._count = Object.fromEntries(
          Object.entries(sel).map(([relName, relSpec]) => {
            const rel = RELATIONS[model]?.[relName];
            if (!rel) throw new Error(`FakePrisma: unknown relation ${model}.${relName}`);
            const where = isPlain(relSpec) ? relSpec.where : undefined;
            const n = this.related(model, row, relName).filter((r) => this.match(rel.model, r, where)).length;
            return [relName, n];
          }),
        );
        continue;
      }
      if (!RELATIONS[model]?.[name] && spec === true && name in row) continue; // scalar picked by `select`
      const rel = RELATIONS[model]?.[name];
      if (!rel) throw new Error(`FakePrisma: unknown relation ${model}.${name}`);
      const nested = isPlain(spec) ? spec : {};
      const inner = (nested.include ?? nested.select) as Row | undefined;
      const related = this.tables[rel.model].filter((r) => eq(r[rel.foreign], row[rel.local]));
      if (rel.many) {
        let filtered = sortRows(related.filter((r) => this.match(rel.model, r, nested.where)), nested.orderBy);
        if (nested.take !== undefined) filtered = filtered.slice(0, nested.take);
        out[name] = filtered.map((r) => this.withIncludes(rel.model, r, inner));
      } else {
        out[name] = related[0] ? this.withIncludes(rel.model, related[0], inner) : null;
      }
    }
    return out;
  }

  private checkUnique(model: ModelName, candidate: Row, selfId?: string): void {
    for (const fields of UNIQUES[model] ?? []) {
      const clash = this.tables[model].find(
        (r) => r.id !== selfId && fields.every((f) => candidate[f] != null && eq(r[f], candidate[f])),
      );
      if (clash) throw new UniqueViolation(model, fields);
    }
  }

  private delegate(model: ModelName) {
    const table = () => this.tables[model];
    const find = (where: Where) => table().filter((r) => this.match(model, r, where));
    // `select` is treated like `include` (relations resolved, scalars kept): a superset is fine for tests.
    const inc = (a: Row) => (a.include ?? a.select) as Row | undefined;

    const delegate: Record<string, (args: Row) => Promise<any>> = {
      findUnique: async (args: Row) => {
        const row = find(args.where)[0];
        return row ? this.withIncludes(model, row, inc(args)) : null;
      },
      findUniqueOrThrow: async (args: Row) => {
        const row = find(args.where)[0];
        if (!row) throw new RecordNotFound(`${model} not found`);
        return this.withIncludes(model, row, inc(args));
      },
      findFirst: async (args: Row = {}) => {
        const row = sortRows(find(args.where), args.orderBy)[0];
        return row ? this.withIncludes(model, row, inc(args)) : null;
      },
      findMany: async (args: Row = {}) => {
        let rows = sortRows(find(args.where), args.orderBy, (r, k) => this.related(model, r, k)[0]);
        if (args.skip !== undefined) rows = rows.slice(args.skip);
        if (args.take !== undefined) rows = rows.slice(0, args.take);
        return rows.map((r) => this.withIncludes(model, r, inc(args)));
      },
      aggregate: async ({ where, _sum, _count }: Row = {}) => {
        const rows = find(where);
        const out: Row = {};
        if (_sum) out._sum = Object.fromEntries(Object.keys(_sum).map((f) => [f, rows.length ? rows.reduce((t, r) => t + (r[f] ?? 0), 0) : null]));
        if (_count) out._count = _count === true ? rows.length : Object.fromEntries(Object.keys(_count).map((f) => [f, rows.filter((r) => r[f] != null).length]));
        return out;
      },
      groupBy: async ({ by, where, _count, _sum }: Row) => {
        const groups = new Map<string, Row[]>();
        for (const r of find(where)) {
          const k = JSON.stringify((by as string[]).map((f) => norm(r[f])));
          groups.set(k, [...(groups.get(k) ?? []), r]);
        }
        return [...groups.values()].map((rows) => ({
          ...Object.fromEntries((by as string[]).map((f) => [f, rows[0][f]])),
          ...(_count ? { _count: _count === true ? rows.length : Object.fromEntries(Object.keys(_count).map((f) => [f, rows.length])) } : {}),
          ...(_sum ? { _sum: Object.fromEntries(Object.keys(_sum).map((f) => [f, rows.reduce((t, r) => t + (r[f] ?? 0), 0)])) } : {}),
        }));
      },
      count: async ({ where }: Row = {}) => find(where).length,
      upsert: async ({ where, create, update, include, select }: Row) => {
        const existing = find(where)[0];
        if (existing) return delegate.update({ where, data: update, include: include ?? select });
        return delegate.create({ data: create, include: include ?? select });
      },
      createMany: async ({ data }: Row) => {
        for (const d of data as Row[]) await delegate.create({ data: d });
        return { count: (data as Row[]).length };
      },
      create: async ({ data, include, select }: Row) => {
        include ??= select;
        const now = new Date(Date.now() + this.seq++); // strictly increasing timestamps
        const row: Row = {
          ...clone(DEFAULTS[model]),
          id: randomUUID(),
          createdAt: now,
          ...(model === 'session' ? { lastUsedAt: now } : {}),
          ...(HAS_UPDATED_AT.has(model) ? { updatedAt: now } : {}),
        };
        applyData(row, data);
        this.checkUnique(model, row);
        table().push(row);
        return this.withIncludes(model, row, include);
      },
      update: async ({ where, data, include, select }: Row) => {
        include ??= select;
        const row = find(where)[0];
        if (!row) throw new RecordNotFound(`${model} not found`);
        const next = { ...row };
        applyData(next, data);
        if (HAS_UPDATED_AT.has(model)) next.updatedAt = new Date();
        this.checkUnique(model, next, row.id);
        Object.assign(row, next);
        return this.withIncludes(model, row, include);
      },
      updateMany: async ({ where, data }: Row) => {
        const rows = find(where);
        for (const row of rows) {
          applyData(row, data);
          if (HAS_UPDATED_AT.has(model)) row.updatedAt = new Date();
        }
        return { count: rows.length };
      },
      delete: async ({ where }: Row) => {
        const row = find(where)[0];
        if (!row) throw new RecordNotFound(`${model} not found`);
        this.remove(model, [row]);
        return clone(row);
      },
      deleteMany: async ({ where }: Row = {}) => {
        const rows = find(where);
        this.remove(model, rows);
        return { count: rows.length };
      },
    };
    return delegate;
  }

  private remove(model: ModelName, rows: Row[]): void {
    const removed = new Set(rows);
    const ids = new Set(rows.map((r) => r.id));
    this.tables[model] = this.tables[model].filter((r) => !removed.has(r));
    for (const [child, fk] of CASCADE[model] ?? []) {
      this.remove(child, this.tables[child].filter((r) => ids.has(r[fk])));
    }
    for (const [child, fk] of SET_NULL[model] ?? []) {
      for (const r of this.tables[child]) if (ids.has(r[fk])) r[fk] = null;
    }
  }
}

export function createFakePrisma(): FakePrisma {
  return new FakePrisma();
}
