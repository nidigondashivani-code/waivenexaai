import * as React from "react";
import { Lock, Mail } from "lucide-react";
import { Alert, Button, Card, FormField, Input } from "@wavenexa/ui";
import { Logo } from "@/components/branding/Logo";
import { request, tokenStore, ApiError } from "@/services/api/client";
import { useRouter } from "@/shared/controllers/router";

interface PlatformLoginResponse {
  accessToken: string;
  user: { id: string; email: string; name?: string | null };
}

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await request<PlatformLoginResponse>("/platform/auth/login", {
        method: "POST",
        auth: false,
        body: { email: email.trim(), password },
      });
      tokenStore.set(res.accessToken);
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Invalid Super Admin credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <Card className="flex min-h-[540px] w-full max-w-md flex-col justify-center bg-white px-8 py-12 shadow-lg">
        <p className="mb-2 text-center text-2xl font-bold tracking-wide text-slate-900 uppercase">LOGIN</p>
        <div className="flex items-center gap-3.5">
          <Logo size="md" showWordmark={false} />
          <div>
            <h1 className="text-xl font-bold text-slate-900">GAVOX AI Super Admin</h1>
            <p className="text-xs text-slate-500">Platform owner sign-in (separate from organization accounts)</p>
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="mt-6" title="Sign-in failed">
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-6">
          <FormField label="Super Admin Email" htmlFor="sa-email" required>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-3 left-3.5 size-4 text-slate-400" aria-hidden />
              <Input
                id="sa-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@gavox.ai"
                className="h-11 pl-10"
                autoComplete="username"
                required
              />
            </div>
          </FormField>

          <FormField label="Password" htmlFor="sa-password" required>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-3 left-3.5 size-4 text-slate-400" aria-hidden />
              <Input
                id="sa-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 pl-10"
                autoComplete="current-password"
                required
              />
            </div>
          </FormField>

          <div className="pt-2">
            <Button type="submit" size="lg" fullWidth loading={loading}>
              Sign in to Super Admin Panel
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
