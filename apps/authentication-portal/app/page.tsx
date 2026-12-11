"use client";

import Link from "next/link";
import { Button, Kbd } from "@wavenexa/ui-components";
import { ArrowRight, ChevronRight, Sparkles } from "lucide-react";
import { AuthHeading, AuthShell } from "@/components/auth-shell";

export default function WelcomePage() {
  return (
    <AuthShell>
      <AuthHeading
        icon={<Sparkles />}
        kicker="The future of customer intelligence"
        title="Build better"
        highlight="conversations."
        description="One intelligent layer for every voice, message and moment that moves your business forward."
      />
      <div className="grid gap-3">
        <Button asChild size="lg" fullWidth>
          <Link href="/register">
            Create your workspace <ArrowRight />
          </Link>
        </Button>
        <Button asChild size="lg" variant="ghost" fullWidth>
          <Link href="/login">
            I already have an account <ChevronRight />
          </Link>
        </Button>
      </div>
      <div className="mt-10 flex items-center justify-center gap-2 font-mono text-2xs text-muted-foreground">
        <Kbd>2 min</Kbd> setup · No credit card required
      </div>
    </AuthShell>
  );
}
