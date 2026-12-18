import { Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { Building2, Clock, Globe2, MapPin, Palette } from "lucide-react";
import { useSearchParams, useRouter, usePathname } from "@/shared/controllers/router";
import { PageShell, lazySection } from "@/shared";
import { DangerZone } from "@/features/organization/views/components/danger-zone";
import { NewOrganizationButton, OrganizationsCard, useManagesOrganizations } from "@/features/organization/views/components/organizations-card";
import { ProfileTab } from "@/features/organization/views/components/profile-tab";

const BrandingTab = lazySection(() => import("@/features/organization/views/components/branding-tab").then((m) => m.BrandingTab));
const HoursTab = lazySection(() => import("@/features/organization/views/components/hours-tab").then((m) => m.HoursTab));
const LocalizationTab = lazySection(() => import("@/features/organization/views/components/localization-tab").then((m) => m.LocalizationTab));
const LocationsTab = lazySection(() => import("@/features/organization/views/components/locations-tab").then((m) => m.LocationsTab));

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
  const managesOrganizations = useManagesOrganizations();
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
      actions={managesOrganizations ? <NewOrganizationButton /> : undefined}
    >
      {managesOrganizations && <OrganizationsCard />}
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
