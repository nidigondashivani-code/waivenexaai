import { dynamic } from "@/shared/controllers/router";
import { PanelSkeleton } from "@/shared/views/components/lazy";
import { LoginForm } from "../components/LoginForm";
import { useLoginForm } from "../hooks/use-login-form";

// Only accounts with 2FA see this step, so it is not part of the first download.
const MfaStep = dynamic(() => import("@/features/authentication/views/components/mfa-step").then((m) => m.MfaStep), {
  loading: () => <PanelSkeleton rows={2} label="Loading two-step verification" />,
});

export default function LoginPage() {
  const login = useLoginForm();

  if (login.mfaToken) {
    return (
      <MfaStep
        token={login.mfaToken}
        onCancel={login.cancelMfa}
        onSuccess={async (auth) => {
          await login.establish(auth);
        }}
      />
    );
  }
  return <LoginForm login={login} />;
}
