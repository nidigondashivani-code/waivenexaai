import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ComboBox, MultiSelect, type PickerOption } from "@/shared/views/components/pickers";
import type { Paginated } from "@/shared/models/types";
import { languageName } from "@/features/voice-platform/shared/models/constants";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { Voice, VoiceAgent, VoiceProfile } from "@/features/voice-platform/shared/models/types";

/** Lightweight option lists for pickers (cached; invalidated with their module's queries). */
export function useVoiceOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("library", "options"),
    queryFn: () => api.get<Paginated<Voice>>("/library", { page: 1, pageSize: 500, sort: "name", order: "asc" }),
    select: (d) => d.items,
    staleTime: 60_000,
  });
}

export function useProfileOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("profiles", "options"),
    queryFn: () => api.get<Paginated<VoiceProfile>>("/profiles", { page: 1, pageSize: 200, sort: "name", order: "asc" }),
    select: (d) => d.items,
    staleTime: 60_000,
  });
}

export function useAgentOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("agents", "options"),
    queryFn: () => api.get<Paginated<VoiceAgent>>("/agents", { page: 1, pageSize: 200, sort: "name", order: "asc" }),
    select: (d) => d.items,
    staleTime: 60_000,
  });
}

const voiceOption = (v: Voice): PickerOption => ({ value: v.id, label: v.name, description: `${languageName(v.language)} · ${v.gender} · ${v.accent}${v.synced ? "" : " · demo"}` });

type PickerProps = { value: string | null | undefined; onChange: (v: string | null) => void; id?: string; placeholder?: string; disabled?: boolean; allowClear?: boolean; "aria-invalid"?: boolean };

export function VoicePicker(props: PickerProps & { filter?: (v: Voice) => boolean }) {
  const { data, isLoading } = useVoiceOptions();
  const options = React.useMemo(() => (data ?? []).filter(props.filter ?? (() => true)).map(voiceOption), [data, props.filter]);
  return <ComboBox {...props} options={options} loading={isLoading} placeholder={props.placeholder ?? "Choose a voice"} searchPlaceholder="Search voices…" emptyText="No voices" />;
}

export function ProfilePicker(props: PickerProps) {
  const { data, isLoading } = useProfileOptions();
  const options = React.useMemo(() => (data ?? []).map((p) => ({ value: p.id, label: p.name, description: `${p.voice?.name ?? "No voice"} · ${languageName(p.language)}` })), [data]);
  return <ComboBox {...props} options={options} loading={isLoading} placeholder={props.placeholder ?? "Choose a voice profile"} searchPlaceholder="Search profiles…" emptyText="No profiles" />;
}

export function AgentPicker(props: PickerProps) {
  const { data, isLoading } = useAgentOptions();
  const options = React.useMemo(() => (data ?? []).map((a) => ({ value: a.id, label: a.name, description: a.role || a.template })), [data]);
  return <ComboBox {...props} options={options} loading={isLoading} placeholder={props.placeholder ?? "Choose a voice agent"} searchPlaceholder="Search agents…" emptyText="No agents" />;
}

export function AgentMultiPicker({ value, onChange, id }: { value: string[]; onChange: (v: string[]) => void; id?: string }) {
  const { data, isLoading } = useAgentOptions();
  const options = React.useMemo(() => (data ?? []).map((a) => ({ value: a.id, label: a.name, description: a.role || a.template })), [data]);
  return <MultiSelect id={id} value={value} onChange={onChange} options={options} loading={isLoading} placeholder="Choose voice agents" searchPlaceholder="Search agents…" emptyText="No agents" />;
}
