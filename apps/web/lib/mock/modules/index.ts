/** Every mock API module. Order matters only for seeding (core tables are seeded first). */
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

export const mockModules: MockModule[] = [auth, account, users, departments, teams, roles, permissions, workspace, organization, settings, storage, billing, integrations, apikeys, webhooks, developer, security, activity, audit, notifications, dashboard, search];
