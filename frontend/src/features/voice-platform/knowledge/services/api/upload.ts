import { useOrg } from "@/shared/services/hooks/use-organization";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { ApiError } from "@/services/api/client";
import { knowledgeRequest } from "@/features/knowledge-platform/services/api";
import type { Base } from "@/features/knowledge-platform/models/types";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceKnowledgeSource } from "@/features/voice-platform/shared/models/types";

/** What people upload, in their words. FAQs are stored as question and answer; the rest as documents. */
export const KNOWLEDGE_KINDS = [
  { value: "document", label: "Document", description: "Guides, manuals, catalogs" },
  { value: "product", label: "Product information", description: "Specifications and prices" },
  { value: "policy", label: "Policy", description: "Refunds, privacy, compliance" },
  { value: "other", label: "Other", description: "Anything else the sector knows" },
] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number]["value"];

export interface KnowledgeUpload {
  /** Add to this source's knowledge base, or create a new base and source. */
  source: VoiceKnowledgeSource | null;
  newSource: { name: string; departmentId: string | null };
  kind: KnowledgeKind;
  files: File[];
  note: { title: string; text: string } | null;
  faqs: { question: string; answer: string }[];
}

export interface KnowledgeUploadResult {
  source: VoiceKnowledgeSource;
  added: number;
  failed: { name: string; reason: string }[];
}

/**
 * Puts files, FAQs and text into a department's knowledge base and returns the voice source agents
 * attach. One item failing (an unreadable PDF, say) does not lose the others: failures are reported.
 */
export function useKnowledgeUpload() {
  const { organizationId } = useOrg();
  const { api, key } = useVoiceApi();
  return useApiMutation<KnowledgeUpload, KnowledgeUploadResult>({
    mutationFn: async ({ source: existing, newSource, kind, files, note, faqs }) => {
      const send = <T>(path: string, body: Record<string, unknown> | FormData) => knowledgeRequest<T>(organizationId, path, "POST", body);
      let source = existing;
      let baseId = existing?.base?.id;
      if (!source || !baseId) {
        const { name, departmentId } = newSource;
        const base = await send<Base>("bases", { name, departmentId, visibility: departmentId ? "DEPARTMENT" : "ORGANIZATION" });
        baseId = base.id;
        source = await api.post<VoiceKnowledgeSource>("/knowledge", { name, type: "knowledge_base", departmentId, baseId });
      }
      const failed: KnowledgeUploadResult["failed"] = [];
      let added = 0;
      const add = async (name: string, work: () => Promise<unknown>) => {
        try {
          await work();
          added++;
        } catch (e) {
          failed.push({ name, reason: e instanceof ApiError ? e.message : "The upload failed." });
        }
      };
      const tags = kind === "other" ? [] : [kind];
      for (const file of files) {
        await add(file.name, () => {
          const form = new FormData();
          form.append("baseId", baseId);
          form.append("kind", "document");
          form.append("tags", tags.join(","));
          form.append("file", file, file.name);
          return send("upload", form);
        });
      }
      if (note) await add(note.title, () => send("documents", { baseId, kind: "document", title: note.title, text: note.text, tags }));
      for (const { question, answer } of faqs) await add(question, () => send("documents", { baseId, kind: "faq", question, answer, category: "General", tags: ["faq"] }));
      return { source, added, failed };
    },
    invalidate: [key("knowledge"), key("agents"), key("sectors"), ["knowledge", organizationId]],
  });
}
