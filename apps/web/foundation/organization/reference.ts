"use client";

import { useQuery } from "@tanstack/react-query";
import { referenceApi } from "@/lib/api/auth";
import type { PickerOption } from "../shared";

const STALE = 24 * 60 * 60 * 1000;

/** Country / time zone / currency / language pickers, from the public `/reference/*` endpoints. */
export function useReferenceOptions() {
  const countries = useQuery({ queryKey: ["reference", "countries"], queryFn: referenceApi.countries, staleTime: STALE });
  const timezones = useQuery({ queryKey: ["reference", "timezones"], queryFn: referenceApi.timezones, staleTime: STALE });
  const currencies = useQuery({ queryKey: ["reference", "currencies"], queryFn: referenceApi.currencies, staleTime: STALE });
  const languages = useQuery({ queryKey: ["reference", "languages"], queryFn: referenceApi.languages, staleTime: STALE });
  return {
    loading: countries.isLoading || timezones.isLoading || currencies.isLoading || languages.isLoading,
    error: countries.error ?? timezones.error ?? currencies.error ?? languages.error,
    countries: (countries.data ?? []).map((c): PickerOption => ({ value: c.code, label: c.name, description: c.code })),
    timezones: (timezones.data ?? []).map((t): PickerOption => ({ value: t.code, label: t.label, description: t.offset })),
    currencies: (currencies.data ?? []).map((c): PickerOption => ({ value: c.code, label: `${c.code} · ${c.name}`, description: c.symbol })),
    languages: (languages.data ?? []).map((l): PickerOption => ({ value: l.code, label: l.name, description: l.nativeName })),
  };
}
