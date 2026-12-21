import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/services/mock/db";
import { retrieveKnowledgeContext } from "@/features/knowledge-platform/services/api";
import type { Base, Document, DocumentDetails, SearchResponse } from "@/features/knowledge-platform/models/types";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import { signIn } from "@/services/mock/auth";
import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { call, failure, ORG, signInAs } from "./helpers";

const path = `${ORG}/knowledge`;

describe("central knowledge API", () => {
  beforeEach(() => signInAs("admin"));

  it("indexes a document, returns a citation, and restores a prior revision", async () => {
    const base = await call<Base>("POST", `${path}/bases`, { name: "Operations", language: "en" });
    const doc = await call<Document>("POST", `${path}/documents`, {
      baseId: base.id, title: "Refund policy", text: "Refunds are available for thirty days.", tags: ["policy"],
    });
    const initial = await retrieveKnowledgeContext(DEMO_ORG_ID, { query: "refunds", baseId: base.id, tag: "policy", consumer: "voice" });
    expect(initial.hits[0]).toMatchObject({ documentId: doc.id, revision: 1, startOffset: 0, title: "Refund policy" });

    await call("PATCH", `${path}/documents/${doc.id}`, { text: "Customers can exchange their purchase within a week." });
    expect((await call<SearchResponse>("POST", `${path}/search`, { query: "refunds", baseId: base.id })).hits).toEqual([]);
    await call("POST", `${path}/documents/${doc.id}/revisions/1/rollback`);
    const detail = await call<DocumentDetails>("GET", `${path}/documents/${doc.id}`);
    expect(detail.version).toMatchObject({ revision: 3, text: expect.stringContaining("thirty days") });
    const audit = await call<{ action: string }[]>("GET", `${path}/documents/${doc.id}/audit`);
    expect(audit.map(({ action }) => action)).toContain("document.rollback");

    await call("PATCH", `${path}/bases/${base.id}`, { archived: true });
    expect((await retrieveKnowledgeContext(DEMO_ORG_ID, { query: "refunds", baseId: base.id })).hits).toEqual([]);
  });

  it("applies base and collection visibility to document preview and retrieval", async () => {
    const base = await call<Base>("POST", `${path}/bases`, { name: "Operations" });
    const collection = await call<{ id: string }>("POST", `${path}/collections`, {
      baseId: base.id, name: "Private collection", visibility: "PRIVATE",
    });
    const doc = await call<Document>("POST", `${path}/documents`, {
      baseId: base.id, collectionId: collection.id, title: "Calibration", text: "Calibration procedures",
    });
    const member = getDb().accounts.find((account) => account.email === "employee@waivenexa.ai")!;
    const privateBase = await call<Base>("POST", `${path}/bases`, { name: "Private", ownerId: member.id, visibility: "PRIVATE" });
    expect((await failure(call("GET", `${path}/documents/other-tenant-id`))).status).toBe(404);
    await call("PATCH", `${path}/collections/${collection.id}`, { visibility: "ORGANIZATION" });
    expect((await retrieveKnowledgeContext(DEMO_ORG_ID, { query: "calibration" })).hits[0]?.documentId).toBe(doc.id);
    // Owners see every base; a colleague never sees someone else's private one.
    signIn("manager@waivenexa.ai", DEMO_PASSWORD!, true);
    expect((await failure(call("POST", `${path}/documents`, { baseId: privateBase.id, title: "Denied", text: "Denied" }))).status).toBe(404);
  });
});
