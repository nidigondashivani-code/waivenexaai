import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("crm");

export default function Page() {
  return <ModuleHome id="crm" />;
}
