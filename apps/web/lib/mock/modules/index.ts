/**
 * Every mock API module. Order matters only for seeding (core tables are seeded first).
 *
 * Modules export `mockModule`, never `module`: that name shadows webpack's own `module`, which React
 * Refresh reads (`module.hot`) at the end of every file in `next dev`, so the chunk would crash on load.
 */
import type { MockModule } from "../router";
import { mockModule as auth } from "./auth";
import { mockModule as account } from "./account";
import { mockModule as users } from "./users";
import { mockModule as departments } from "./departments";
import { mockModule as teams } from "./teams";
import { mockModule as roles } from "./roles";
import { mockModule as permissions } from "./permissions";
import { mockModule as workspace } from "./workspace";
import { mockModule as organization } from "./organization";
import { mockModule as settings } from "./settings";
import { mockModule as storage } from "./storage";
import { mockModule as billing } from "./billing";
import { mockModule as integrations } from "./integrations";
import { mockModule as apikeys } from "./apikeys";
import { mockModule as webhooks } from "./webhooks";
import { mockModule as developer } from "./developer";
import { mockModule as security } from "./security";
import { mockModule as activity } from "./activity";
import { mockModule as audit } from "./audit";
import { mockModule as notifications } from "./notifications";
import { mockModule as dashboard } from "./dashboard";
import { mockModule as search } from "./search";

export const mockModules: MockModule[] = [auth, account, users, departments, teams, roles, permissions, workspace, organization, settings, storage, billing, integrations, apikeys, webhooks, developer, security, activity, audit, notifications, dashboard, search];
