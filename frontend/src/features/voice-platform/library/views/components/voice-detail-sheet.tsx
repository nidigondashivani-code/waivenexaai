import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { Badge, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@wavenexa/ui";
import { SlidersHorizontal } from "lucide-react";
import { routes } from "@/config/routes";
import { KeyValue, formatDate, formatNumber, useCan } from "@/shared";
import { DemoPill, ProviderMark, SpeechTester, VoiceAvatar, languageName, type Voice } from "@/features/voice-platform/shared";
import { AGE_LABELS, CATEGORY_LABELS, CLONE_STATUS_LABELS, GENDER_LABELS, QUALITY_LABELS, capitalize } from "@/features/voice-platform/library/services/api";
import { Chip, FavoriteButton } from "./voice-card";

/** Everything about a voice, a speech tester and a shortcut to build a profile from it. */
export function VoiceDetailSheet({ voice, favorite, onFavorite, onClose }: { voice: Voice | null; favorite: boolean; onFavorite: (next: boolean) => void; onClose: () => void }) {
  const canCreate = useCan("voice:create");
  return (
    <Sheet open={!!voice} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        {voice && (
          <>
            <SheetHeader className="border-b border-border">
              <div className="flex items-start gap-3 pr-8">
                <VoiceAvatar name={voice.name} gender={voice.gender} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle className="truncate">{voice.name}</SheetTitle>
                    <FavoriteButton voice={voice} favorite={favorite} onToggle={onFavorite} />
                  </div>
                  <SheetDescription>{voice.description}</SheetDescription>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge variant="soft" size="sm">
                      {QUALITY_LABELS[voice.quality]} quality
                    </Badge>
                    {voice.synced ? (
                      <Badge variant="success" size="sm">
                        Synced
                      </Badge>
                    ) : (
                      <DemoPill>Demo voice</DemoPill>
                    )}
                  </div>
                </div>
              </div>
            </SheetHeader>
            <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
              <section aria-labelledby="voice-try" className="grid gap-2">
                <h3 id="voice-try" className="text-sm font-semibold">
                  Try this voice
                </h3>
                <SpeechTester key={voice.id} id={`lib-detail-${voice.id}`} request={{ voiceId: voice.id }} defaultText={voice.previewText} />
              </section>
              <KeyValue
                items={[
                  {
                    label: "Provider",
                    value: (
                      <span className="inline-flex items-center gap-2">
                        <ProviderMark providerKey={voice.providerKey} size="sm" />
                        <code className="truncate font-mono text-xs">{voice.providerVoiceId}</code>
                      </span>
                    ),
                  },
                  { label: "Language", value: `${languageName(voice.language)} (${voice.language})` },
                  { label: "Also speaks", value: voice.languages.filter((l) => l !== voice.language).map(languageName).join(", ") || "—" },
                  { label: "Gender", value: GENDER_LABELS[voice.gender] },
                  { label: "Age", value: AGE_LABELS[voice.age] },
                  { label: "Accent", value: voice.accent },
                  { label: "Speaking style", value: voice.speakingStyle },
                  { label: "Category", value: CATEGORY_LABELS[voice.category] },
                  { label: "Clone status", value: CLONE_STATUS_LABELS[voice.cloneStatus] },
                  { label: "Used", value: `${formatNumber(voice.usageCount)} times` },
                  { label: "Added", value: formatDate(voice.createdAt) },
                ]}
              />
              <div className="grid gap-2">
                <h3 className="text-sm font-semibold">Emotions</h3>
                <div className="flex flex-wrap gap-1.5">
                  {voice.emotions.length ? voice.emotions.map((e) => <Chip key={e} className="border-primary/20 bg-primary/5 text-primary">{capitalize(e)}</Chip>) : <span className="text-sm text-muted-foreground">—</span>}
                </div>
              </div>
              <div className="grid gap-2">
                <h3 className="text-sm font-semibold">Tags</h3>
                <div className="flex flex-wrap gap-1.5">{voice.tags.length ? voice.tags.map((t) => <Chip key={t}>#{t}</Chip>) : <span className="text-sm text-muted-foreground">—</span>}</div>
              </div>
            </div>
            {canCreate && (
              <div className="border-t border-border p-4">
                <Button asChild fullWidth leftIcon={<SlidersHorizontal />}>
                  <Link href={`${routes.voice.profiles}?action=create&voiceId=${encodeURIComponent(voice.id)}`}>Create profile from this voice</Link>
                </Button>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
