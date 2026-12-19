import { branding } from "@/config/branding";
import { BarChart3, BookOpen, Bot, Building2, Contact, MessageCircle, Mic, Workflow } from "lucide-react";
import type { Feature, Stat } from "./types";

/** Copy of the authentication screens. */
export const BRAND_NAME = branding.name;
/** The second half is set in the brand gradient. */
export const HEADLINE = ["Voice Intelligence", "Platform"] as const;


export const FEATURES: readonly Feature[] = [
  { label: "Voice Agents", icon: Mic },
  { label: "Voice Studio", icon: Bot },
  { label: "AI Workflows", icon: Workflow },
  { label: "Knowledge Intelligence", icon: BookOpen },
  { label: "CRM Automation", icon: Contact },
  { label: "WhatsApp AI", icon: MessageCircle },
  { label: "Conversation Intelligence", icon: BarChart3 },
  { label: "Enterprise AI Solutions", icon: Building2 },
];

/**
 * Example figures from the design brief. Only entries marked `verified: true` are shown: set it once a figure
 * is backed by real data (an availability figure needs a measured SLA), so nothing unverified is published.
 */
export const STATS: readonly Stat[] = [
  { value: "100+", label: "AI Employees", verified: false },
  { value: "20+", label: "Business Modules", verified: false },
  { value: "99.9%", label: "Platform Availability", verified: false },
];

/** Length of the emailed verification code (must match the API). */
export const OTP_LENGTH = 4;

/** Toast copy for the authentication flows. Never includes account details beyond what the person typed. */
export const TOASTS = {
  loginSuccess: "Login successful",
  invalidCredentials: "Invalid login credentials",
  sending: "Sending verification code…",
  codeSent: "Check your inbox and spam folder for a verification code.",
  sendFailed: "Failed to send verification email",
  registrationFailed: "Registration failed",
  verifying: "Verifying your account…",
  verified: "Email verified successfully. Your account has been created.",
  verifyFailed: "Verification failed",
  invalidOtp: "Invalid OTP",
  expiredOtp: "Expired OTP",
  tooManyAttempts: "Too many verification attempts",
  resendCountdown: (seconds: number) => `Resend available in ${seconds}s`,
  providerSuccess: (provider: string) => `${provider} login successful`,
  providerFailed: (provider: string) => `${provider} authentication failed`,
} as const;

/** Display names of the sign-in providers, for messages. */
export const PROVIDER_NAMES: Record<string, string> = { google: "Google", microsoft: "Microsoft", github: "GitHub" };
