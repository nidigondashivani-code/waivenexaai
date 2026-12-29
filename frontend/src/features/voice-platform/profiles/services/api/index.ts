import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import type { ApiError } from "@/services/api/client";
import { useVoiceApi, type Paginated, type VoiceProfile, type VoiceProfileInput } from "@/features/voice-platform/shared";

export function useProfiles(query: Record<string, string | number | undefined>) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("profiles", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<VoiceProfile>>("/profiles", query, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

export function useProfileMutations(opts: { onFieldErrors?: (e: ApiError) => boolean } = {}) {
  const { api, key } = useVoiceApi();
  // Agents show their profile's voice, so agent queries refresh too.
  const invalidate = [key("profiles"), key("agents"), key("dashboard"), key("sectors")];
  return {
    create: useApiMutation<VoiceProfileInput, VoiceProfile>({
      mutationFn: (body) => api.post("/profiles", body),
      invalidate,
      success: (p) => `${p.name} created`,
      onError: opts.onFieldErrors,
    }),
    update: useApiMutation<{ id: string; body: Partial<VoiceProfileInput> }, VoiceProfile>({
      mutationFn: ({ id, body }) => api.patch(`/profiles/${id}`, body),
      invalidate,
      success: (p) => `${p.name} saved`,
      onError: opts.onFieldErrors,
    }),
    duplicate: useApiMutation<VoiceProfile, VoiceProfile>({
      mutationFn: (p) => api.post(`/profiles/${p.id}/duplicate`),
      invalidate,
      success: (p) => `${p.name} created`,
    }),
    makeDefault: useApiMutation<VoiceProfile, VoiceProfile>({
      mutationFn: (p) => api.post(`/profiles/${p.id}/default`),
      invalidate,
      success: (p) => `${p.name} is now the default profile`,
    }),
    remove: useApiMutation<VoiceProfile, { success: boolean }>({
      mutationFn: (p) => api.delete(`/profiles/${p.id}`),
      invalidate,
      success: (_r, p) => `${p.name} deleted`,
    }),
  };
}
