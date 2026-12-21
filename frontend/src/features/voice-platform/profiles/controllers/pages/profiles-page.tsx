import { branding } from "@/config/branding";
import * as React from "react";
import { usePathname, useRouter, useSearchParams, dynamic } from "@/shared/controllers/router";
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Pagination,
  PaginationButton,
  PaginationNext,
  PaginationPrevious,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  cn,
} from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Bot, Copy, MoreHorizontal, Pencil, Plus, SlidersHorizontal, Star, Trash2 } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { ApiError } from "@/services/api/client";
import { EmptyCard, ErrorState, TimeAgo, useCan, useConfirm, useDebouncedValue } from "@/shared";
import { PreviewButton, VoiceAvatar, VoicePage, languageName, languageOptions, type VoiceProfile } from "@/features/voice-platform/shared";
import { useIsOwner } from "@/features/voice-platform/sectors/services/api";
import { DisabledBadge, EnabledMenuItem } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { useProfileMutations, useProfiles } from "@/features/voice-platform/profiles/services/api";

// Downloaded the first time the editor opens.
const ProfileEditor = dynamic(() => import("@/features/voice-platform/profiles/views/components/profile-editor").then((m) => m.ProfileEditor), { loading: () => null });

const PAGE_SIZE = 12;
const ALL = "__all";

function SettingBar({ label, value, pct }: { label: string; value: string; pct: number }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between text-2xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">{value}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
      </div>
    </div>
  );
}

function ProfileCard({
  profile: p,
  index,
  onEdit,
  onDuplicate,
  onDefault,
  onDelete,
  canEdit,
  canCreate,
  canMakeDefault,
  canDelete,
}: {
  profile: VoiceProfile;
  index: number;
  onEdit: () => void;
  onDuplicate: () => void;
  onDefault: () => void;
  onDelete: () => void;
  canEdit: boolean;
  canCreate: boolean;
  canMakeDefault: boolean;
  canDelete: boolean;
}) {
  const reduce = useReducedMotion();
  const s = p.settings;
  return (
    <motion.li initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(index, 10) * 0.03 }} className="list-none">
      <Card padding="sm" className="relative h-full gap-3 transition-[transform,box-shadow,border-color] duration-200 focus-within:border-primary/40 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg">
        <div className="flex items-start gap-3">
          <VoiceAvatar name={p.voice?.name ?? p.name} gender={p.voice?.gender ?? "neutral"} />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <h3 className="truncate font-semibold leading-tight">
                {canEdit ? (
                  <button type="button" onClick={onEdit} className="text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-ring/30">
                    {p.name}
                  </button>
                ) : (
                  p.name
                )}
              </h3>
              {p.isDefault && (
                <Badge variant="soft" size="sm" className="shrink-0 gap-1">
                  <Star className="fill-current" aria-hidden /> Default
                </Badge>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {p.voice?.name ?? "Voice removed"} · {languageName(p.language)}
              {p.accent ? ` · ${p.accent}` : ""}
              {p.department ? ` · ${p.department.name}` : ""}
            </p>
            <DisabledBadge enabled={p.enabled} />
          </div>
          <div className="relative z-10 flex shrink-0 items-center gap-0.5">
            <PreviewButton id={`profile-${p.id}`} request={{ profileId: p.id, text: `Hello! Thanks for calling ${branding.name}. How can I help you today?` }} label={`Preview ${p.name}`} variant="ghost" iconOnly />
            {(canCreate || canDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-sm" variant="ghost" aria-label={`Actions for ${p.name}`}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canEdit && (
                    <DropdownMenuItem onSelect={onEdit}>
                      <Pencil /> Edit
                    </DropdownMenuItem>
                  )}
                  {canCreate && (
                    <DropdownMenuItem onSelect={onDuplicate}>
                      <Copy /> Duplicate
                    </DropdownMenuItem>
                  )}
                  {canMakeDefault && !p.isDefault && (
                    <DropdownMenuItem onSelect={onDefault}>
                      <Star /> Set as default
                    </DropdownMenuItem>
                  )}
                  <EnabledMenuItem kind="profiles" item={p} />
                  {canDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        {p.description && <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
        <div className="grid grid-cols-3 gap-3 [&>*]:min-w-0">
          <SettingBar label="Pitch" value={`${s.pitch > 0 ? "+" : ""}${s.pitch} st`} pct={((s.pitch + 12) / 24) * 100} />
          <SettingBar label="Speed" value={`${s.speed.toFixed(2)}×`} pct={((s.speed - 0.5) / 1.5) * 100} />
          <SettingBar label="Stability" value={s.stability.toFixed(2)} pct={s.stability * 100} />
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-2xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Bot className="size-3.5" aria-hidden />
            {p.usedByAgents ? `Used by ${p.usedByAgents} agent${p.usedByAgents === 1 ? "" : "s"}` : "Not used by agents"}
          </span>
          <span className="flex items-center gap-2">
            <span className="capitalize">{s.emotion}</span>
            {p.pronunciation.length > 0 && <span>· {p.pronunciation.length} rule{p.pronunciation.length === 1 ? "" : "s"}</span>}
            <span>
              · <TimeAgo value={p.updatedAt} />
            </span>
          </span>
        </div>
      </Card>
    </motion.li>
  );
}

/** Voice Profiles: reusable voice + tuning + pronunciation that agents use. */
export function VoiceProfilesPage() {
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search, 300);
  const [language, setLanguage] = React.useState<string | undefined>();
  const [page, setPage] = React.useState(1);
  const { data, isLoading, isFetching, error, refetch } = useProfiles({ search: debounced || undefined, language, page, pageSize: PAGE_SIZE, sort: "name", order: "asc" });
  const m = useProfileMutations();
  const confirm = useConfirm();
  const canCreate = useCan("voice:create");
  const canDelete = useCan("voice:delete");
  const isOwner = useIsOwner();
  const [editor, setEditor] = React.useState<{ open: boolean; profile: VoiceProfile | null; voiceId?: string | null }>({ open: false, profile: null });

  React.useEffect(() => setPage(1), [debounced, language]);

  // `?action=create&voiceId=…` deep link (from the voice library).
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const action = params.get("action");
  const linkedVoice = params.get("voiceId");
  React.useEffect(() => {
    if (action !== "create") return;
    if (canCreate) setEditor({ open: true, profile: null, voiceId: linkedVoice });
    router.replace(pathname, { scroll: false });
  }, [action, linkedVoice, canCreate, router, pathname]);

  const openCreate = () => setEditor({ open: true, profile: null });
  const items = data?.items ?? [];
  const pageCount = data?.pageCount ?? 1;

  const remove = (p: VoiceProfile) =>
    confirm({
      title: `Delete ${p.name}?`,
      description: p.usedByAgents
        ? `${p.usedByAgents} agent${p.usedByAgents === 1 ? " uses" : "s use"} this profile. Assign them another profile before deleting it.`
        : "Agents can no longer use it. This can't be undone.",
      confirmLabel: "Delete profile",
      destructive: true,
      onConfirm: async () => {
        try {
          await m.remove.mutateAsync(p);
        } catch (e) {
          // In-use errors are toasted by the mutation; close the dialog rather than retrying.
          if (!(e instanceof ApiError && e.code === "PROFILE_IN_USE")) throw e;
        }
      },
    });

  return (
    <VoicePage
      title="Voice Profiles"
      icon="SlidersHorizontal"
      description="Reusable voice configurations: a voice, tuned settings and pronunciation rules your agents share."
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New profile
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search profiles or voices…" aria-label="Search profiles" className="sm:max-w-sm" />
        <Select value={language ?? ALL} onValueChange={(v) => setLanguage(v === ALL ? undefined : v)}>
          <SelectTrigger className="sm:w-56" aria-label="Filter by language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All languages</SelectItem>
            {languageOptions().map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">
          {isLoading ? "" : `${data?.total ?? 0} profile${data?.total === 1 ? "" : "s"}`}
        </p>
      </div>

      {isLoading ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading profiles">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="list-none">
              <Card padding="sm" className="gap-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-full" />
                  <div className="grid flex-1 gap-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-40" />
                  </div>
                </div>
                <Skeleton className="h-8" />
                <Skeleton className="h-4 w-2/3" />
              </Card>
            </li>
          ))}
        </ul>
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !items.length ? (
        <EmptyCard
          icon={<SlidersHorizontal />}
          title={debounced || language ? "No profiles match" : "No voice profiles yet"}
          description={debounced || language ? "Try another search or language." : "Create a profile to give your agents a consistent, tuned voice."}
          action={
            canCreate && !(debounced || language) ? (
              <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                Create your first profile
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3", isFetching && "opacity-70")}>
          {items.map((p, i) => (
            <ProfileCard
              key={p.id}
              profile={p}
              index={i}
              canEdit={canCreate && p.canEdit !== false}
              canCreate={canCreate}
              canMakeDefault={isOwner}
              canDelete={canDelete && p.canEdit !== false}
              onEdit={() => setEditor({ open: true, profile: p })}
              onDuplicate={() => m.duplicate.mutate(p)}
              onDefault={() => m.makeDefault.mutate(p)}
              onDelete={() => remove(p)}
            />
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <Pagination className="justify-center">
          <PaginationPrevious disabled={page <= 1} onClick={() => setPage((x) => x - 1)} />
          {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
            <PaginationButton key={n} active={n === page} onClick={() => setPage(n)} aria-label={`Page ${n}`}>
              {n}
            </PaginationButton>
          ))}
          <PaginationNext disabled={page >= pageCount} onClick={() => setPage((x) => x + 1)} />
        </Pagination>
      )}

      <MountOnOpen open={editor.open}>
        <ProfileEditor open={editor.open} profile={editor.profile} initialVoiceId={editor.voiceId} onOpenChange={(o) => setEditor((e) => ({ ...e, open: o }))} />
      </MountOnOpen>
    </VoicePage>
  );
}
