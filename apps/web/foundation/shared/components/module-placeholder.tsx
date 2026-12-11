import { EmptyState } from "@wavenexa/ui-components";
import { Construction } from "lucide-react";
import { PageShell } from "./page-shell";

/** Temporary screen for a Foundation route whose UI is still being assembled. */
export function ModulePlaceholder({ title, description, permission }: { title: string; description: string; permission?: string }) {
  return (
    <PageShell title={title} description={description} permission={permission}>
      <EmptyState icon={<Construction />} title={`${title} is on its way`} description="This screen is being built on the Foundation platform." />
    </PageShell>
  );
}
