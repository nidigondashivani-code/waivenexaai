import * as React from "react";
import { toast } from "@wavenexa/ui";
import { useAuth } from "@/controllers/providers/auth-provider";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { oauthErrorMessage, signInErrorMessage } from "@/services/api/errors";
import { useRouter } from "@/shared/controllers/router";
import { useUrlParams } from "@/shared/services/hooks/use-url-params";
import { validateSignupEmail } from "../utils/password-rules";
import { PROVIDER_NAMES, TOASTS } from "../constants";
import type { LoginErrors } from "../types";

const INVALID_LOGIN = "Invalid email address or password.";

/** Sign-in state and flow: password step, hand-over to two-step verification, and leaving the page. */
export function useLoginForm() {
  const router = useRouter();
  // Reads the query string the page was opened with (see src/shared/services/hooks/use-url-params.ts).
  const params = useUrlParams();
  const next = params.get("next");
  const { status, user, memberships, signIn, establish, routeAfterAuth } = useAuth();
  // Mirror the email only for the forgot-password link.
  const [email, setEmail] = React.useState("");
  // Until React is listening, submitting would be a native form post (a full page reload).
  const [ready, setReady] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(false);
  const [errors, setErrors] = React.useState<LoginErrors>({});
  const touched = React.useRef(new Set<"email" | "password">());
  function bind(field: "email" | "password") {
    function check(value: string, edited = false) {
      const message = field === "email" ? validateSignupEmail(value) : value ? undefined : "Password is required.";
      setErrors((prev) => {
        if (prev.password === INVALID_LOGIN) return edited ? { [field]: message } : prev;
        return prev[field] === message ? prev : { ...prev, [field]: message };
      });
    }
    return {
      disabled: submitting,
      onBlur(event: React.FocusEvent<HTMLInputElement>) {
        touched.current.add(field);
        check(event.currentTarget.value);
      },
      onChange(event: React.ChangeEvent<HTMLInputElement>) {
        if (field === "email") setEmail(event.currentTarget.value);
        if (touched.current.has(field)) check(event.currentTarget.value, true);
      },
    };
  }
  const [submitting, setSubmitting] = React.useState(false);
  // State updates are async; the ref stops a second submit (double click, Enter + click) right away.
  const inFlight = React.useRef(false);
  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  // Remount both inputs to discard browser-restored values and reset password visibility.
  const [formVersion, resetFields] = React.useReducer((version: number) => version + 1, 0);
  const clearCredentials = React.useCallback(() => {
    setEmail("");
    touched.current.clear();
    setErrors({});
    resetFields();
  }, []);
  React.useEffect(() => {
    setReady(true);
    if (emailRef.current) emailRef.current.value = "";
    if (passwordRef.current) passwordRef.current.value = "";
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) clearCredentials();
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [clearCredentials]);
  // Second step for accounts with two-factor authentication (password or OAuth already verified).
  const [mfaToken, setMfaToken] = React.useState<string | null>(null);

  // OAuth sign-ins of 2FA accounts land here with ?mfa=<token>: keep it in memory and clean the URL.
  React.useEffect(() => {
    const rest = new URLSearchParams(window.location.search);
    const token = rest.get("mfa");
    if (!token) return;
    setMfaToken(token);
    rest.delete("mfa");
    rest.delete("provider");
    const qs = rest.toString();
    router.replace(qs ? `/login?${qs}` : "/login");
  }, [router]);

  // The one place that leaves this page: after a sign-in, or when a session already existed.
  React.useEffect(() => {
    if (status === "authenticated" && user) router.replace(routeAfterAuth({ user, memberships }, next));
  }, [status, user, memberships, next, router, routeAfterAuth]);

  // A failed provider sign-in comes back as /login?error=CODE&provider=google: say so once.
  const oauthError = oauthErrorMessage(params.get("error"));
  const oauthProvider = PROVIDER_NAMES[params.get("provider") ?? ""];
  React.useEffect(() => {
    if (oauthError) toast.error(oauthProvider ? TOASTS.providerFailed(oauthProvider) : oauthError, { id: "oauth-error", description: oauthProvider ? oauthError : undefined });
  }, [oauthError, oauthProvider]);

  async function submit() {
    if (inFlight.current) return;
    const email = emailRef.current?.value ?? "";
    const password = passwordRef.current?.value ?? "";
    const invalid = { email: validateSignupEmail(email), password: password ? undefined : "Password is required." };
    touched.current.add("email").add("password");
    if (invalid.email || invalid.password) {
      setErrors(invalid);
      (invalid.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    const normalized = email.trim().toLowerCase();
    inFlight.current = true;
    setSubmitting(true);
    setErrors({});
    try {
      const result = await signIn({ email: normalized, password, rememberMe });
      // Signed in: stay busy until the effect above has navigated away.
      if (result.status === "signed-in") {
        toast.success(TOASTS.loginSuccess);
        return;
      }
      setMfaToken(result.challenge.mfaToken);
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        await authApi.resendOtp({ email: normalized }).catch(() => {});
        router.push(`/verify-email?email=${encodeURIComponent(normalized)}`);
        return;
      }
      if (err instanceof ApiError && (err.status === 401 || err.code === "INVALID_CREDENTIALS")) {
        setErrors({ password: INVALID_LOGIN });
        requestAnimationFrame(() => {
          passwordRef.current?.focus();
          passwordRef.current?.select();
        });
      } else {
        clearCredentials();
        toast.error(err instanceof ApiError && (err.status === 429 || err.status >= 500)
          ? signInErrorMessage(err)
          : err instanceof ApiError && err.status === 0
            ? "Can't reach the server. Check your connection and try again."
            : "Unable to sign in. Please try again.");
      }
    }
    inFlight.current = false;
    setSubmitting(false);
  }

  return {
    formVersion,
    emailRef,
    passwordRef,
    email,
    bind,
    rememberMe,
    setRememberMe,
    ready,
    submitting,
    errors,
    notice: params.get("reset") === "1" ? "Password updated. Sign in with your new password." : null,
    oauthError,
    submit,
    mfaToken,
    establish,
    cancelMfa(message?: string) {
      clearCredentials();
      setMfaToken(null);
      if (message) setErrors({ form: message });
    },
  };
}

export type LoginFormState = ReturnType<typeof useLoginForm>;
