/**
 * Mock Voice Platform: voice library (`/organizations/:orgId/voice/library…`) and speech
 * (`POST voice/speech`). Favorites are per user; demo voices are seeded for ElevenLabs and replaced
 * by real ones when a live provider syncs.
 */
import { getProviderDefinition } from "@/features/voice-platform/providers/services/catalog";
import type { Voice, VoiceAge, VoiceCategory, VoiceGender, VoiceLibraryFacets, VoiceProviderKey, VoiceQuality } from "@/features/voice-platform/shared/models/types";
import { daysAgo, paginate, qs } from "@/services/mock/http";
import type { MockModule, Router } from "@/services/mock/router";
import { DEMO_ORG_ID, SEED_USERS } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import data from "@/services/mock/data/voice/voices.json";
import { VOICE_SEED } from "./ids";
import { orgProviders, requireVoice, synthesize } from "./shared";
import { ofOrg, voiceTables, type VoiceRow } from "./tables";

export function voiceView(v: VoiceRow, userId: string): Voice {
  const { organizationId: _org, favoritedBy, ...rest } = v;
  return { ...rest, languages: [...v.languages], emotions: [...v.emotions], tags: [...v.tags], favorite: favoritedBy.includes(userId) };
}

const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));

function routes(r: Router) {
  r.org.get(
    "voice/library",
    (ctx) => {
      const q = ctx.query;
      const userId = ctx.user.id;
      orgProviders(ctx.db, ctx.organizationId); // new organizations get their default provider
      const search = qs.str(q, "search")?.trim().toLowerCase();
      const f = (key: string) => qs.list(q, key);
      const [providers, languages, genders, ages, accents, categories, cloneStatuses, qualities, emotions, styles, tags] = [
        f("providerKey"),
        f("language"),
        f("gender"),
        f("age"),
        f("accent"),
        f("category"),
        f("cloneStatus"),
        f("quality"),
        f("emotion"),
        f("style"),
        f("tag"),
      ];
      const favorite = qs.bool(q, "favorite");
      const synced = qs.bool(q, "synced");
      const has = (list: string[], v: string) => !list.length || list.includes(v);
      const any = (list: string[], vs: string[]) => !list.length || vs.some((v) => list.includes(v));
      const rows = ofOrg(voiceTables.voices(ctx.db), ctx.organizationId).filter(
        (v) =>
          (!search || [v.name, v.description, v.accent, v.speakingStyle, v.language, ...v.tags].some((s) => s.toLowerCase().includes(search))) &&
          has(providers, v.providerKey) &&
          // A voice matches a language when it's the primary language or one it also speaks.
          any(languages, [v.language, ...v.languages]) &&
          has(genders, v.gender) &&
          has(ages, v.age) &&
          has(accents, v.accent) &&
          has(categories, v.category) &&
          has(cloneStatuses, v.cloneStatus) &&
          has(qualities, v.quality) &&
          any(emotions, v.emotions) &&
          has(styles, v.speakingStyle) &&
          any(tags, v.tags) &&
          (!favorite || v.favoritedBy.includes(userId)) &&
          (synced === undefined || v.synced === synced),
      );
      const query = qs.str(q, "sort") ? q : { ...q, sort: "name", order: "asc" };
      const page = paginate(rows, query, {
        sorters: { name: (v) => v.name.toLowerCase(), usageCount: (v) => v.usageCount, createdAt: (v) => v.createdAt },
        defaultSort: "name",
        maxPageSize: 500,
      });
      return { ...page, items: page.items.map((v) => voiceView(v, userId)) };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "voice/library/facets",
    (ctx): VoiceLibraryFacets => {
      const rows = ofOrg(voiceTables.voices(ctx.db), ctx.organizationId);
      const keys = uniq(rows.map((v) => v.providerKey)) as VoiceProviderKey[];
      return {
        languages: uniq(rows.flatMap((v) => [v.language, ...v.languages])),
        accents: uniq(rows.map((v) => v.accent)),
        emotions: uniq(rows.flatMap((v) => v.emotions)),
        styles: uniq(rows.map((v) => v.speakingStyle)),
        tags: uniq(rows.flatMap((v) => v.tags)),
        providers: keys.map((key) => ({ key, name: getProviderDefinition(key)?.name ?? key })),
      };
    },
    { permission: "voice:read" },
  );

  r.org.get("voice/library/:id", (ctx) => voiceView(requireVoice(ctx.db, ctx.organizationId, ctx.params.id!), ctx.user.id), { permission: "voice:read" });

  r.org.post(
    "voice/library/:id/favorite",
    (ctx) => {
      const v = requireVoice(ctx.db, ctx.organizationId, ctx.params.id!);
      const userId = ctx.user.id;
      const on = ctx.body?.favorite === undefined ? !v.favoritedBy.includes(userId) : !!ctx.body.favorite;
      v.favoritedBy = on ? [...new Set([...v.favoritedBy, userId])] : v.favoritedBy.filter((id) => id !== userId);
      return voiceView(v, userId);
    },
    { permission: "voice:read" },
  );

  r.org.post("voice/speech", (ctx) => synthesize(ctx, ctx.body ?? {}), { permission: "voice:read" });
}

interface SeedVoice {
  id: string;
  name: string;
  description: string;
  language: string;
  languages: string[];
  gender: string;
  age: string;
  accent: string;
  emotions: string[];
  speakingStyle: string;
  category: string;
  quality: string;
  tags: string[];
  previewText: string;
  usageCount: number;
  favorite: boolean;
  days: number;
}

function seed(db: MockDb) {
  const rows = voiceTables.voices(db);
  if (ofOrg(rows, DEMO_ORG_ID).length) return;
  for (const s of (data as { voices: SeedVoice[] }).voices) {
    rows.push({
      id: s.id,
      organizationId: DEMO_ORG_ID,
      providerId: VOICE_SEED.provider.elevenlabs,
      providerKey: "elevenlabs",
      providerVoiceId: `demo_${s.id.replace(/^vv_/, "")}`,
      name: s.name,
      description: s.description,
      language: s.language,
      languages: s.languages,
      gender: s.gender as VoiceGender,
      age: s.age as VoiceAge,
      accent: s.accent,
      emotions: s.emotions,
      speakingStyle: s.speakingStyle,
      category: s.category as VoiceCategory,
      cloneStatus: "none",
      quality: s.quality as VoiceQuality,
      tags: s.tags,
      previewText: s.previewText,
      previewUrl: null,
      favoritedBy: s.favorite ? [SEED_USERS.superAdmin] : [],
      synced: false,
      usageCount: s.usageCount,
      createdAt: daysAgo(s.days),
    });
  }
}

const mockModule: MockModule = { name: "voice-library", seed, routes };

export { mockModule as module };
