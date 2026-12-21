import { beforeEach, describe, expect, it } from "vitest";
import type { AgentReply, VoiceAgent, VoiceKnowledgeSource, VoiceSectors } from "@/features/voice-platform/shared/models/types";
import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { signIn } from "@/services/mock/auth";
import type { Paginated } from "@/shared/models/types";
import { call, failure, ORG, signInAs } from "./helpers";

const V = `${ORG}/voice`;
/** Switches account and keeps the data. */
const become = (email: string) => expect(signIn(email, DEMO_PASSWORD!, true).ok).toBe(true);
const OWNER = "admin@waivenexa.ai";
const EMPLOYEE = "employee@waivenexa.ai";

describe("sector workspaces (mock)", () => {
  beforeEach(() => signInAs("employee")); // Customer Success

  it("gives an employee their own sector and an owner every sector", async () => {
    const mine = await call<VoiceSectors>("GET", `${V}/sectors`);
    expect(mine).toMatchObject({ everySector: false, defaultSectorId: "dep_cs" });
    expect(mine.items.map((s) => s.id)).toContain("dep_cs");
    expect(mine.items.map((s) => s.id)).not.toContain("dep_sales");
    become(OWNER);
    const all = await call<VoiceSectors>("GET", `${V}/sectors`);
    expect(all.everySector).toBe(true);
    expect(all.items.length).toBeGreaterThan(mine.items.length);
  });

  it("answers from knowledge the employee attached, and obeys the owner's switch", async () => {
    const base = await call<{ id: string; visibility: string; departmentId: string }>("POST", `${ORG}/knowledge/bases`, { name: "Catalog" });
    expect(base).toMatchObject({ visibility: "DEPARTMENT", departmentId: "dep_cs" });
    await call("POST", `${ORG}/knowledge/documents`, { baseId: base.id, title: "Product catalog", text: "The Falcon headset costs 120 euros and ships in two days." });
    const source = await call<VoiceKnowledgeSource>("POST", `${V}/knowledge`, { name: "Catalog", type: "knowledge_base", baseId: base.id });
    expect(source).toMatchObject({ canEdit: true, enabled: true, itemCount: 1, base: { id: base.id }, department: { id: "dep_cs" } });

    const agent = await call<VoiceAgent>("POST", `${V}/agents`, { name: "Desk", template: "support" });
    await call("PATCH", `${V}/agents/${agent.id}`, { knowledge: { sourceIds: [source.id] } });
    const ask = (message: string) => call<AgentReply>("POST", `${V}/agents/${agent.id}/respond`, { message, speak: false });
    const reply = await ask("Falcon headset costs");
    expect(reply.reply).toContain("120 euros");
    expect(reply.sources[0]?.title).toBe("Product catalog");

    // The switch is the owner's alone.
    expect((await failure(call("PATCH", `${V}/agents/${agent.id}/enabled`, { enabled: false }))).code).toBe("OWNER_ONLY");
    become(OWNER);
    expect(await call("PATCH", `${V}/agents/${agent.id}/enabled`, { enabled: false })).toEqual({ id: agent.id, enabled: false });
    const audit = await call<Paginated<{ entityId: string }>>("GET", `${ORG}/audit?pageSize=20`);
    expect(audit.items.some((a) => a.entityId === agent.id)).toBe(true);
    become(EMPLOYEE);
    expect((await failure(ask("Falcon headset costs"))).code).toBe("AGENT_DISABLED");
    expect((await failure(call("POST", `${V}/agents/${agent.id}/publish`))).code).toBe("AGENT_DISABLED");
  });

  it("hides another sector's knowledge", async () => {
    become("manager@waivenexa.ai"); // Sales
    const base = await call<{ id: string }>("POST", `${ORG}/knowledge/bases`, { name: "Price list" });
    const source = await call<VoiceKnowledgeSource>("POST", `${V}/knowledge`, { name: "Price list", type: "knowledge_base", baseId: base.id });
    become(EMPLOYEE);
    expect((await failure(call("GET", `${V}/knowledge/${source.id}`))).status).toBe(404);
    expect((await failure(call("POST", `${V}/knowledge`, { name: "Copy", type: "knowledge_base", baseId: base.id }))).code).toBe("KNOWLEDGE_BASE_NOT_FOUND");
  });
});
