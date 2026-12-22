/**
 * Development sign-in accounts for the mock auth provider, seeded into the mock database
 * (src/services/mock/core/seed.ts). Never shown in the UI and never used with a real backend.
 */
import type { SystemRole } from "@/shared/models/types";

export interface DemoAccount {
  id: string;
  departmentId: string;
  email: string;
  role: SystemRole | "SUPER_ADMIN";
  name: string;
  jobTitle: string;
}

/** Shared by every seeded account. Null (not configured) means they cannot sign in. */
export const DEMO_PASSWORD: string | null = import.meta.env.VITE_MOCK_PASSWORD || null;

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: "usr_aarav",
    departmentId: "dep_exec",
    email: "superadmin@waivenexa.ai",
    role: "SUPER_ADMIN",
    name: "Aarav Mehta",
    jobTitle: "Founder & CEO",
  },
  {
    id: "usr_priya",
    departmentId: "dep_ops",
    email: "admin@waivenexa.ai",
    role: "ADMIN",
    name: "Priya Sharma",
    jobTitle: "Head of IT",
  },
  {
    // Team responsibility is a job assignment, not a membership role.
    id: "usr_rohan",
    departmentId: "dep_sales",
    email: "manager@waivenexa.ai",
    role: "MEMBER",
    name: "Rohan Shah",
    jobTitle: "Sales Manager",
  },
  {
    id: "usr_ananya",
    departmentId: "dep_cs",
    email: "employee@waivenexa.ai",
    role: "MEMBER",
    name: "Ananya Iyer",
    jobTitle: "Customer Success Associate",
  },
];
