import { request } from "@/services/api/client";

export interface Scope { scope: "public" | "member" | "platform"; organizationId?: string }
export interface Event {
  feedback?: string; retryable?: boolean; delta?: string; reset?: boolean; done?: boolean; context?: string;
  link?: string; title?: string; escalation?: boolean; source?: "ai" | "guide" | "catalog";
  suggestions?: string[];
}
export interface Ticket {
  id: string; status: "OPEN" | "IN_PROGRESS" | "RESOLVED"; createdAt: string; updatedAt?: string;
  category: string; priority: string; subject: string;
  name?: string; email?: string; organizationId?: string | null; userId?: string | null; hasScreenshot?: boolean;
}
export interface TicketCounts { total: number; open: number; inProgress: number; resolved: number }
export interface TicketListResponse { tickets: Ticket[]; counts?: TicketCounts; next: string | null }
export interface Details extends Ticket {
  email: string; name: string; description: string; screenshot: string | null; organizationId: string | null;
}

export function options({scope, organizationId}: Scope) {
  return {auth: scope !== "public", headers: organizationId ? {"x-organization-id": organizationId} : undefined};
}

export async function chat(scope: Scope, body: Record<string, unknown>, signal: AbortSignal, receive: (event:Event)=>void) {
  const {currency,...payload}=body;
  const query=typeof currency==="string"?"?currency="+encodeURIComponent(currency):"";
  const response = await request<Response>("/support/"+scope.scope+"/chat"+query, {
    ...options(scope), signal, method:"POST", body:payload, stream:true,
  });
  if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) throw Error("Unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (!signal.aborted) {
      const {value, done} = await reader.read();
      if (done) break;
      pending += decoder.decode(value,{stream:true});
      const lines = pending.split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as Event;
        if (signal.aborted) return;
        receive(event);
        if (event.done) return;
      }
    }
    throw Error("Incomplete reply");
  } finally {
    await reader.cancel().catch(()=>undefined);
  }
}
