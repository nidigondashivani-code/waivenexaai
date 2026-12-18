import type * as React from "react";
import type { LucideIcon } from "lucide-react";

export interface Feature {
  label: string;
  icon: LucideIcon;
}

export interface Stat {
  value: string;
  label: string;
}

export type LoginErrors = Partial<Record<"email" | "password" | "form", string>>;

/** The text fields of the sign-up form. */
export interface RegisterValues {
  organization: string;
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export type RegisterErrors = Partial<Record<Exclude<keyof RegisterValues, "email"> | "terms" | "form", string>> & { email?: React.ReactNode };
