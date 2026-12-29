import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useVoiceApi, type Paginated, type Voice, type VoiceAge, type VoiceCategory, type VoiceGender, type VoiceLibraryFacets, type VoiceQuality, type CloneStatus } from "@/features/voice-platform/shared";

export type LibraryQuery = Record<string, string | number | boolean | undefined>;

export function useVoiceLibrary(query: LibraryQuery) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("library", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<Voice>>("/library", query, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

export function useLibraryFacets() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("library", "facets"), queryFn: ({ signal }) => api.get<VoiceLibraryFacets>("/library/facets", undefined, signal), staleTime: 60_000 });
}

/** Per-user favorite toggle. The caller keeps an optimistic value; lists refresh afterwards. */
export function useFavoriteVoice() {
  const { api, key } = useVoiceApi();
  return useApiMutation<{ voice: Voice; favorite: boolean }, Voice>({
    mutationFn: ({ voice, favorite }) => api.post(`/library/${voice.id}/favorite`, { favorite }),
    invalidate: [key("library")],
  });
}

export const GENDER_LABELS: Record<VoiceGender, string> = { female: "Female", male: "Male", neutral: "Neutral" };
export const AGE_LABELS: Record<VoiceAge, string> = { young: "Young", middle_aged: "Middle-aged", old: "Mature" };
export const CATEGORY_LABELS: Record<VoiceCategory, string> = { premade: "Premade", professional: "Professional", cloned: "Cloned", generated: "Generated", community: "Community" };
export const QUALITY_LABELS: Record<VoiceQuality, string> = { standard: "Standard", high: "High", studio: "Studio" };
export const CLONE_STATUS_LABELS: Record<CloneStatus, string> = { none: "Not cloned", processing: "Processing", ready: "Ready", failed: "Failed" };

export const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
