/**
 * Every mock API module. Order matters only for seeding (core tables are seeded first).
 *
 * Modules export `mockModule`, never `module`: that name shadows webpack's own `module`, which React
 * Refresh reads (`module.hot`) at the end of every file in `next dev`, so the chunk would crash on load.
 */
import type { MockModule } from "../router";
import { module as auth } from "./auth";
import { module as account } from "./account";
import { module as users } from "./users";
import { module as departments } from "./departments";
import { module as teams } from "./teams";
import { module as roles } from "./roles";
import { module as permissions } from "./permissions";
import { module as workspace } from "./workspace";
import { module as organization } from "./organization";
import { module as settings } from "./settings";
import { module as storage } from "./storage";
import { module as billing } from "./billing";
import { module as integrations } from "./integrations";
import { module as apikeys } from "./apikeys";
import { module as webhooks } from "./webhooks";
import { module as developer } from "./developer";
import { module as security } from "./security";
import { module as activity } from "./activity";
import { module as audit } from "./audit";
import { module as notifications } from "./notifications";
import { module as dashboard } from "./dashboard";
import { module as search } from "./search";
import { module as knowledge } from "./knowledge";
import { module as voiceProviders } from "./voice/providers";
import { module as voiceLibrary } from "./voice/library";
import { module as voiceProfiles } from "./voice/profiles";
import { module as voiceSettings } from "./voice/settings";
import { module as voiceKnowledge } from "./voice/knowledge";
import { module as voiceWorkflows } from "./voice/workflows";
import { module as voiceAgents } from "./voice/agents";
import { module as voiceSectors } from "./voice/sectors";
import { module as voiceCloning } from "./voice/cloning";
import { module as voiceChanger } from "./voice/changer";
import { module as voiceCalls } from "./voice/calls";
import { module as voiceConversations } from "./voice/conversations";
import { module as voiceAnalytics } from "./voice/analytics";
import { module as voiceDashboard } from "./voice/dashboard";

export const mockModules: MockModule[] = [auth, account, users, departments, teams, roles, permissions, workspace, organization, settings, storage, billing, integrations, apikeys, webhooks, developer, security, activity, audit, notifications, dashboard, search, knowledge,
  // Voice Platform (seed order: providers → voices → profiles → knowledge/workflows → agents → calls …)
  voiceProviders, voiceLibrary, voiceProfiles, voiceSettings, voiceKnowledge, voiceWorkflows, voiceAgents, voiceSectors, voiceCloning, voiceChanger, voiceCalls, voiceConversations, voiceAnalytics, voiceDashboard,
];
