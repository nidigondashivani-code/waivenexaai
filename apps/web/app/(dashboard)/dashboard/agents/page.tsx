import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("agents");

export default function Page() {
  return <ModuleHome id="agents" />;
}
