/**
 * Development sign-in accounts for the mock auth provider, seeded into the mock database
 * (src/services/mock/core/seed.ts). Never shown in the UI and never used with a real backend.
 */
import type { AppRole } from "./roles";

export interface DemoAccount {
  email: string;
  role: AppRole;
  name: string;
  jobTitle: string;
}

/** Shared by every seeded account. Null (not configured) means they cannot sign in. */
export const DEMO_PASSWORD: string | null = import.meta.env.VITE_MOCK_PASSWORD || null;

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    email: "superadmin@waivenexa.ai",
    role: "SUPER_ADMIN",
    name: "Aarav Mehta",
    jobTitle: "Founder & CEO",
  },
  {
    email: "admin@waivenexa.ai",
    role: "ORG_ADMIN",
    name: "Priya Sharma",
    jobTitle: "Head of IT",
  },
  {
    email: "manager@waivenexa.ai",
    role: "MANAGER",
    name: "Rohan Verma",
    jobTitle: "Sales Manager",
  },
  {
    email: "employee@waivenexa.ai",
    role: "EMPLOYEE",
    name: "Ananya Iyer",
    jobTitle: "Customer Success Associate",
  },
];
