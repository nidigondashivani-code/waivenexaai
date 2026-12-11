import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("voice");

export default function Page() {
  return <ModuleHome id="voice" />;
}
