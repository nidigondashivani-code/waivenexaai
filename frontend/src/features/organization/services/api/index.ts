import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { Branding, BrandingAsset, BusinessDay, BusinessHours, Holiday, Localization, Location, OrganizationProfile } from "@/features/organization/models/types";
import type { BrandingValues, HolidayValues, LocalizationValues, LocationValues, ProfileValues } from "@/features/organization/models/schemas";

const MODULE = "organization";

export function useOrganizationProfile() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "profile"), queryFn: () => api.get<OrganizationProfile>("") });
}

export function useLocalization() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "localization"), queryFn: () => api.get<Localization>("/localization") });
}

export function useBranding() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "branding"), queryFn: () => api.get<Branding>("/branding") });
}

export function useBusinessHours() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "business-hours"), queryFn: () => api.get<BusinessHours>("/business-hours") });
}

export function useHolidays(year: number) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "holidays", year),
    queryFn: () => api.get<{ holidays: Holiday[] }>("/holidays", { year }),
    placeholderData: keepPreviousData,
  });
}

export function useLocations(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "locations", query),
    queryFn: ({ signal }) => api.get<Paginated<Location>>("/locations", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useOrganizationMutations() {
  const { organizationId, api } = useOrg();
  const key = (section: string) => [qk(organizationId, MODULE, section)];
  return {
    updateProfile: useApiMutation<ProfileValues, OrganizationProfile>({
      mutationFn: (body) => api.patch("", body),
      invalidate: [qk(organizationId, MODULE)],
      success: "Profile saved",
    }),
    updateLocalization: useApiMutation<LocalizationValues, Localization>({
      mutationFn: (body) => api.patch("/localization", body),
      invalidate: [qk(organizationId, MODULE)],
      success: "Localization saved",
    }),
    updateBranding: useApiMutation<Partial<BrandingValues>, Branding>({
      mutationFn: (body) => api.patch("/branding", body),
      invalidate: key("branding"),
      success: "Branding saved",
    }),
    uploadAsset: useApiMutation<{ file: File; variant: BrandingAsset }, Branding>({
      mutationFn: ({ file, variant }) => api.upload(`/branding/logo?variant=${variant}`, file),
      invalidate: key("branding"),
      success: "Image uploaded",
    }),
    removeAsset: useApiMutation<BrandingAsset, Branding>({
      mutationFn: (variant) => api.delete(`/branding/logo`, { variant }),
      invalidate: key("branding"),
      success: "Image removed",
    }),
    replaceHours: useApiMutation<BusinessDay[], BusinessHours>({
      mutationFn: (days) =>
        api.put("/business-hours", {
          days: days.map((d) => ({ dayOfWeek: d.dayOfWeek, isWorkingDay: d.isWorkingDay, opensAt: d.isWorkingDay ? d.opensAt : null, closesAt: d.isWorkingDay ? d.closesAt : null })),
        }),
      invalidate: key("business-hours"),
      success: "Business hours saved",
    }),
    createHoliday: useApiMutation<HolidayValues, Holiday>({
      mutationFn: (body) => api.post("/holidays", body),
      invalidate: key("holidays"),
      success: (h) => `${h.name} added`,
    }),
    updateHoliday: useApiMutation<{ id: string; body: HolidayValues }, Holiday>({
      mutationFn: ({ id, body }) => api.patch(`/holidays/${id}`, body),
      invalidate: key("holidays"),
      success: "Holiday updated",
    }),
    removeHoliday: useApiMutation<Holiday, void>({
      mutationFn: (h) => api.delete(`/holidays/${h.id}`),
      invalidate: key("holidays"),
      success: (_r, h) => `${h.name} removed`,
    }),
    createLocation: useApiMutation<LocationValues, Location>({
      mutationFn: (body) => api.post("/locations", body),
      invalidate: key("locations"),
      success: (l) => `${l.name} added`,
    }),
    updateLocation: useApiMutation<{ id: string; body: Partial<LocationValues> }, Location>({
      mutationFn: ({ id, body }) => api.patch(`/locations/${id}`, body),
      invalidate: key("locations"),
      success: "Location updated",
    }),
    removeLocation: useApiMutation<Location, void>({
      mutationFn: (l) => api.delete(`/locations/${l.id}`),
      invalidate: key("locations"),
      success: (_r, l) => `${l.name} removed`,
    }),
    deleteOrganization: useApiMutation<string, void>({
      mutationFn: (slug) => api.delete("", { confirm: slug }),
    }),
  };
}
