/**
 * Development sign-in accounts for the mock auth provider, seeded into the mock database
 * (src/services/mock/core/seed.ts). Never shown in the UI and never used with a real backend.
 */
import type { SystemRole } from "@/shared/models/types";

export interface DemoAccount {
  email: string;
  role: SystemRole | "SUPER_ADMIN";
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
    role: "ADMIN",
    name: "Priya Sharma",
    jobTitle: "Head of IT",
  },
  {
    email: "employee@waivenexa.ai",
    role: "MEMBER",
    name: "Ananya Iyer",
    jobTitle: "Customer Success Associate",
  },
];
