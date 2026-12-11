import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("analytics");

export default function Page() {
  return <ModuleHome id="analytics" />;
}
