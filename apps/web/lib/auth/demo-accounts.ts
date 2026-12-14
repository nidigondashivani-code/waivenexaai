/**
 * Development sign-in accounts for the mock auth provider. Shown on the login page as one-click
 * fills; seeded into the mock database (lib/mock/core/seed.ts). Never used with a real backend.
 */
import type { AppRole } from "./roles";

export interface DemoAccount {
  email: string;
  password: string;
  role: AppRole;
  name: string;
  jobTitle: string;
  /** What this account can do, for the login page hint. */
  summary: string;
}

export const DEMO_PASSWORD = "Admin@123";

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "superadmin@waivenexa.ai",
    password: DEMO_PASSWORD,
    role: "SUPER_ADMIN",
    name: "Aarav Mehta",
    jobTitle: "Founder & CEO",
    summary: "Everything, including billing and deleting the organization",
  },
  {
    email: "admin@waivenexa.ai",
    password: DEMO_PASSWORD,
    role: "ORG_ADMIN",
    name: "Priya Sharma",
    jobTitle: "Head of IT",
    summary: "People, security, integrations and developer settings",
  },
  {
    email: "manager@waivenexa.ai",
    password: DEMO_PASSWORD,
    role: "MANAGER",
    name: "Rohan Verma",
    jobTitle: "Sales Manager",
    summary: "Departments, teams, invitations and activity",
  },
  {
    email: "employee@waivenexa.ai",
    password: DEMO_PASSWORD,
    role: "EMPLOYEE",
    name: "Ananya Iyer",
    jobTitle: "Customer Success Associate",
    summary: "Day-to-day use, read-only organization data",
  },
];
