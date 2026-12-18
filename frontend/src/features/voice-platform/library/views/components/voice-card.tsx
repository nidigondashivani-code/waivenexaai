import * as React from "react";
import { Badge, Card, cn } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Star } from "lucide-react";
import { PreviewButton, ProviderMark, VoiceAvatar, languageName, type Voice } from "@/features/voice-platform/shared";
import { AGE_LABELS, GENDER_LABELS, QUALITY_LABELS, capitalize } from "@/features/voice-platform/library/services/api";

export function FavoriteButton({ voice, favorite, onToggle, className }: { voice: Voice; favorite: boolean; onToggle: (next: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle(!favorite);
      }}
      aria-pressed={favorite}
      aria-label={favorite ? `Remove ${voice.name} from favorites` : `Add ${voice.name} to favorites`}
      className={cn(
        "relative z-10 grid size-8 place-items-center rounded-md transition-[color,background-color,transform] duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 active:scale-90",
        favorite ? "text-warning" : "text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      <Star className={cn("size-4 transition-transform duration-200", favorite && "scale-110 fill-current")} aria-hidden />
    </button>
  );
}

export const Chip = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span className={cn("inline-flex max-w-full items-center truncate rounded-full border border-border bg-muted/40 px-2 py-0.5 text-2xs font-medium text-muted-foreground", className)}>{children}</span>
);

const QUALITY_VARIANT = { standard: "secondary", high: "info", studio: "success" } as const;

/** Library card: the name is the card's button (stretched), favorite and preview sit above it. */
export function VoiceCard({ voice, favorite, onFavorite, onOpen, index }: { voice: Voice; favorite: boolean; onFavorite: (next: boolean) => void; onOpen: () => void; index: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index, 12) * 0.025 }}
      className="list-none"
    >
      <Card padding="sm" className="relative h-full gap-3 transition-[transform,box-shadow,border-color] duration-200 focus-within:border-primary/40 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg">
        <div className="flex items-start gap-3">
          <VoiceAvatar name={voice.name} gender={voice.gender} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-semibold leading-tight">
              <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-ring/30">
                {voice.name}
              </button>
            </h3>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <ProviderMark providerKey={voice.providerKey} size="sm" className="size-4 rounded text-[7px]" />
              <span className="truncate">{languageName(voice.language)}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <FavoriteButton voice={voice} favorite={favorite} onToggle={onFavorite} />
            <PreviewButton id={`lib-${voice.id}`} request={{ voiceId: voice.id, text: voice.previewText }} label={`Preview ${voice.name}`} variant="ghost" iconOnly className="relative z-10" />
          </div>
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{voice.description}</p>
        <div className="flex flex-wrap gap-1.5">
          <Chip>{GENDER_LABELS[voice.gender]}</Chip>
          <Chip>{AGE_LABELS[voice.age]}</Chip>
          <Chip>{voice.accent}</Chip>
          {voice.emotions.slice(0, 2).map((e) => (
            <Chip key={e} className="border-primary/20 bg-primary/5 text-primary">
              {capitalize(e)}
            </Chip>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2.5">
          <span className="min-w-0 truncate text-2xs text-muted-foreground">{voice.tags.slice(0, 3).map((t) => `#${t}`).join("  ")}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            <Badge variant={QUALITY_VARIANT[voice.quality]} size="sm">
              {QUALITY_LABELS[voice.quality]}
            </Badge>
            <span className={cn("text-2xs font-medium", voice.synced ? "text-success" : "text-muted-foreground")} title={voice.synced ? "Synced from the live provider" : "Demo voice: previews use browser speech"}>
              {voice.synced ? "Synced" : "Demo"}
            </span>
          </span>
        </div>
      </Card>
    </motion.li>
  );
}
