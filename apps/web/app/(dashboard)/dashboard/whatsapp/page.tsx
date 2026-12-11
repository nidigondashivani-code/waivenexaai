import { ModuleHome, moduleMetadata } from "@/components/dashboard/module-home";

export const metadata = moduleMetadata("whatsapp");

export default function Page() {
  return <ModuleHome id="whatsapp" />;
}
