import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("workflows");

export default function Page() {
  return <ModuleHome id="workflows" />;
}
