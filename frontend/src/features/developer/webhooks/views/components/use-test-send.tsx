import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@wavenexa/ui";
import { lazySection } from "@/shared";
import { useWebhookMutations } from "@/features/developer/webhooks/services/api";
import type { WebhookDeliveryDetail } from "@/features/developer/webhooks/models/types";

const DeliveryInspector = lazySection(() => import("./delivery-log").then((m) => m.DeliveryInspector));

/** Runs a test send and shows the full result (used by the detail sheet and the developer console). */
export function useTestSend() {
  const { test } = useWebhookMutations();
  const [result, setResult] = React.useState<WebhookDeliveryDetail | null>(null);
  const send = (id: string, data?: Record<string, unknown>) => test.mutate({ id, data }, { onSuccess: setResult });
  const dialog = (
    <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{result?.status === "SUCCEEDED" ? "Test event delivered" : "Test event failed"}</DialogTitle>
          <DialogDescription className="break-all">{result?.webhookUrl}</DialogDescription>
        </DialogHeader>
        {result && <DeliveryInspector delivery={result} />}
      </DialogContent>
    </Dialog>
  );
  return { send, pending: test.isPending, dialog };
}
