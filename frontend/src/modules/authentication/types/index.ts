import type * as React from "react";
import type { LucideIcon } from "lucide-react";

export interface Feature {
  label: string;
  icon: LucideIcon;
}

export interface Stat {
  value: string;
  label: string;
  /** Backed by real data and approved for publication. */
  verified: boolean;
}

export type LoginErrors = Partial<Record<"email" | "password" | "form", string>>;

/** The text fields of the Create Account form. */
export interface RegisterValues {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export type RegisterField = keyof RegisterValues | "terms";

export type RegisterErrors = Partial<Record<Exclude<RegisterField, "email"> | "form", string>> & { email?: React.ReactNode };
