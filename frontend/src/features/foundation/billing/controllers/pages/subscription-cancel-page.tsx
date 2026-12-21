import * as React from "react";
import { XCircle } from "lucide-react";
import { Button } from "@wavenexa/ui";
import { useRouter } from "@/shared/controllers/router";

export default function SubscriptionCancelPage() {
  const router = useRouter();

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-6 py-16 text-center">
      <XCircle className="size-14 text-muted-foreground" aria-hidden />
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Payment Cancelled</h1>
      <p className="mt-2 text-muted-foreground">
        Your checkout was cancelled and your organization has not been charged. You can retry subscribing at any time.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button size="lg" onClick={() => router.push("/#pricing")}>
          Retry Subscription
        </Button>
        <Button variant="outline" size="lg" onClick={() => router.push("/dashboard/billing")}>
          Go to Billing
        </Button>
      </div>
    </div>
  );
}
