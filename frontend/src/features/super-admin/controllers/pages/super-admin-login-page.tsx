import * as React from "react";
import { Shield, Lock, Mail } from "lucide-react";
import { Alert, Button, Card, FormField, Input } from "@wavenexa/ui";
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
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <Card className="w-full max-w-md bg-white p-7 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-primary text-white">
            <Shield className="size-5" aria-hidden />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">GAVOX AI Super Admin</h1>
            <p className="text-xs text-slate-500">Platform owner sign-in (separate from organization accounts)</p>
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="mt-5" title="Sign-in failed">
            {error}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <FormField label="Super Admin Email" htmlFor="sa-email" required>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" aria-hidden />
              <Input
                id="sa-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@gavox.ai"
                className="pl-9"
                autoComplete="username"
                required
              />
            </div>
          </FormField>

          <FormField label="Password" htmlFor="sa-password" required>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-2.5 left-3 size-4 text-slate-400" aria-hidden />
              <Input
                id="sa-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="pl-9"
                autoComplete="current-password"
                required
              />
            </div>
          </FormField>

          <Button type="submit" size="lg" fullWidth loading={loading}>
            Sign in to Super Admin Panel
          </Button>
        </form>
      </Card>
    </div>
  );
}
