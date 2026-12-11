import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("knowledge");

export default function Page() {
  return <ModuleHome id="knowledge" />;
}
