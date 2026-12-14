"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui-components";
import { Building2, Clock, Globe2, MapPin, Palette } from "lucide-react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { PageShell } from "../../shared";
import { BrandingTab } from "./branding-tab";
import { DangerZone } from "./danger-zone";
import { HoursTab } from "./hours-tab";
import { LocalizationTab } from "./localization-tab";
import { LocationsTab } from "./locations-tab";
import { ProfileTab } from "./profile-tab";

const TABS = [
  { id: "profile", label: "Profile", icon: Building2, Panel: ProfileTab },
  { id: "branding", label: "Branding", icon: Palette, Panel: BrandingTab },
  { id: "hours", label: "Hours & holidays", icon: Clock, Panel: HoursTab },
  { id: "localization", label: "Localization", icon: Globe2, Panel: LocalizationTab },
  { id: "locations", label: "Locations", icon: MapPin, Panel: LocationsTab },
] as const;

export function OrganizationPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = params.get("tab");
  const tab = TABS.some((t) => t.id === requested) ? requested! : "profile";

  const select = (id: string) => {
    const next = new URLSearchParams(params);
    if (id === "profile") next.delete("tab");
    else next.set("tab", id);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  return (
    <PageShell
      title="Organization"
      description="Company profile, brand, working hours, regional defaults and physical locations."
      icon={<Building2 />}
      permission="org:read"
    >
      <Tabs value={tab} onValueChange={select} className="gap-6">
        <TabsList aria-label="Organization settings" className="max-w-full overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id}>
              <Icon aria-hidden />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ id, Panel }) => (
          <TabsContent key={id} value={id}>
            <Panel />
          </TabsContent>
        ))}
      </Tabs>
      <div className="mt-10">
        <DangerZone />
      </div>
    </PageShell>
  );
}
