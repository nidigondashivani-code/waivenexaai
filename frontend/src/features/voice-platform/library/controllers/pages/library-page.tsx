import * as React from "react";
import { Link, dynamic } from "@/shared/controllers/router";
import {
  Button,
  Card,
  Label,
  Pagination,
  PaginationButton,
  PaginationEllipsis,
  PaginationNext,
  PaginationPrevious,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  cn,
  pageRange,
} from "@wavenexa/ui";
import { Filter, Library, Server, Star, X } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { routes } from "@/config/routes";
import { EmptyCard, ErrorState, useDebouncedValue } from "@/shared";
import { VoicePage, languageName, type Voice } from "@/features/voice-platform/shared";
import { AGE_LABELS, CATEGORY_LABELS, CLONE_STATUS_LABELS, GENDER_LABELS, QUALITY_LABELS, capitalize, useFavoriteVoice, useLibraryFacets, useVoiceLibrary } from "@/features/voice-platform/library/services/api";
import { VoiceCard } from "@/features/voice-platform/library/views/components/voice-card";
import { UnifiedVoiceLibraryPanel } from "@/features/voice-platform/library/views/components/unified-voice-library-panel";

// Downloaded the first time a voice is opened.
const VoiceDetailSheet = dynamic(() => import("@/features/voice-platform/library/views/components/voice-detail-sheet").then((m) => m.VoiceDetailSheet), { loading: () => null });

const PAGE_SIZE = 24;
const ALL = "__all";

type FilterKey = "language" | "gender" | "age" | "accent" | "emotion" | "style" | "category" | "cloneStatus" | "providerKey" | "quality" | "tag";
type Filters = Partial<Record<FilterKey, string>>;
const SORTS = [
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "usageCount:desc", label: "Most used" },
  { value: "createdAt:desc", label: "Newest" },
];

const opts = (values: string[], label: (v: string) => string = (v) => v) => values.map((v) => ({ value: v, label: label(v) }));

function FilterSelect({ label, value, options, onChange }: { label: string; value: string | undefined; options: { value: string; label: string }[]; onChange: (v: string | undefined) => void }) {
  const id = React.useId();
  return (
    <div className="grid min-w-0 gap-1">
      <Label htmlFor={id} className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </Label>
      <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
        <SelectTrigger id={id} size="sm" className={cn(value && "border-primary/50 bg-primary/5")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function GridSkeleton() {
  return (
    <ul className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-3 @7xl/workspace:grid-cols-4" aria-busy="true" aria-label="Loading voices">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="list-none">
          <Card padding="sm" className="gap-3">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="grid flex-1 gap-1.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-5 w-3/4" />
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** Voice Library: search and filter every voice of every provider, preview, favorite and inspect. */
export function VoiceLibraryPage() {
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search, 300);
  const [filters, setFilters] = React.useState<Filters>({});
  const [favoritesOnly, setFavoritesOnly] = React.useState(false);
  const [sort, setSort] = React.useState(SORTS[0]!.value);
  const [page, setPage] = React.useState(1);
  const [showFilters, setShowFilters] = React.useState(false);
  const [opened, setOpened] = React.useState<Voice | null>(null);
  const [favOverride, setFavOverride] = React.useState<Record<string, boolean>>({});

  const [sortField, order] = sort.split(":") as [string, string];
  const query = { ...filters, search: debounced || undefined, favorite: favoritesOnly || undefined, sort: sortField, order, page, pageSize: PAGE_SIZE };
  const { data, isLoading, isFetching, error, refetch } = useVoiceLibrary(query);
  const facets = useLibraryFacets().data;
  const favorite = useFavoriteVoice();

  // Any change of the criteria goes back to page 1.
  React.useEffect(() => setPage(1), [debounced, filters, favoritesOnly, sort]);

  const setFilter = (k: FilterKey, v: string | undefined) => setFilters((f) => ({ ...f, [k]: v }));
  const activeCount = Object.values(filters).filter(Boolean).length + (favoritesOnly ? 1 : 0) + (search ? 1 : 0);
  const clear = () => {
    setFilters({});
    setFavoritesOnly(false);
    setSearch("");
  };

  const isFav = (v: Voice) => favOverride[v.id] ?? v.favorite;
  const toggleFav = (v: Voice, next: boolean) => {
    setFavOverride((o) => ({ ...o, [v.id]: next }));
    favorite.mutate(
      { voice: v, favorite: next },
      {
        onSettled: () => setFavOverride(({ [v.id]: _drop, ...rest }) => rest),
      },
    );
  };

  const items = data?.items ?? [];
  // Latest copy from the list when it's on this page, else the snapshot taken when opened.
  const openVoice = opened ? (items.find((v) => v.id === opened.id) ?? opened) : null;
  const pageCount = data?.pageCount ?? 1;

  const filterFields: { key: FilterKey; label: string; options: { value: string; label: string }[] }[] = [
    { key: "language", label: "Language", options: opts(facets?.languages ?? [], (l) => languageName(l)) },
    { key: "gender", label: "Gender", options: opts(Object.keys(GENDER_LABELS), (g) => GENDER_LABELS[g as keyof typeof GENDER_LABELS]) },
    { key: "age", label: "Age", options: opts(Object.keys(AGE_LABELS), (a) => AGE_LABELS[a as keyof typeof AGE_LABELS]) },
    { key: "accent", label: "Accent", options: opts(facets?.accents ?? []) },
    { key: "emotion", label: "Emotion", options: opts(facets?.emotions ?? [], capitalize) },
    { key: "style", label: "Speaking style", options: opts(facets?.styles ?? []) },
    { key: "category", label: "Category", options: opts(Object.keys(CATEGORY_LABELS), (c) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS]) },
    { key: "cloneStatus", label: "Clone status", options: opts(Object.keys(CLONE_STATUS_LABELS), (c) => CLONE_STATUS_LABELS[c as keyof typeof CLONE_STATUS_LABELS]) },
    { key: "providerKey", label: "Provider", options: (facets?.providers ?? []).map((p) => ({ value: p.key, label: p.name })) },
    { key: "quality", label: "Quality", options: opts(Object.keys(QUALITY_LABELS), (q) => QUALITY_LABELS[q as keyof typeof QUALITY_LABELS]) },
    { key: "tag", label: "Tag", options: opts(facets?.tags ?? [], (t) => `#${t}`) },
  ];

  return (
    <VoicePage
      title="Voice Library"
      icon="Library"
      description="Use Voice Testing to preview voices from connected providers and save your favorites."
      actions={
        <Button asChild variant="outline" leftIcon={<Server />}>
          <Link href={routes.voice.providers}>Providers</Link>
        </Button>
      }
    >
      <Card padding="sm" className="gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search voices, accents, tags…" aria-label="Search voices" className="sm:flex-1" />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-10 items-center gap-2 rounded-lg border border-input bg-surface px-3 text-sm font-medium">
              <Star className={cn("size-4", favoritesOnly ? "fill-current text-warning" : "text-muted-foreground")} aria-hidden />
              Favorites
              <Switch size="sm" checked={favoritesOnly} onCheckedChange={setFavoritesOnly} aria-label="Show favorites only" />
            </label>
            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger className="w-40" aria-label="Sort voices">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" className="md:hidden" leftIcon={<Filter />} aria-expanded={showFilters} aria-controls="library-filters" onClick={() => setShowFilters((s) => !s)}>
              Filters{activeCount ? ` · ${activeCount}` : ""}
            </Button>
          </div>
        </div>
        <div id="library-filters" className={cn("grid grid-cols-1 gap-2 @xs/workspace:grid-cols-2 @xl/workspace:grid-cols-3 @3xl/workspace:grid-cols-4 @6xl/workspace:grid-cols-6", !showFilters && "hidden md:grid")}>
          {filterFields.map((f) => (
            <FilterSelect key={f.key} label={f.label} value={filters[f.key]} options={f.options} onChange={(v) => setFilter(f.key, v)} />
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2" aria-live="polite">
        <p className="text-sm text-muted-foreground">
          {isLoading ? "Loading voices…" : `${data?.total ?? 0} voice${data?.total === 1 ? "" : "s"}`}
          {isFetching && !isLoading && <span className="ml-2 text-xs">Updating…</span>}
        </p>
        {activeCount > 0 && (
          <Button size="sm" variant="ghost" leftIcon={<X />} onClick={clear}>
            Clear filters
          </Button>
        )}
      </div>

      {isLoading ? (
        <GridSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !items.length ? (
        <EmptyCard
          icon={favoritesOnly ? <Star /> : <Library />}
          title={activeCount ? "No voices match these filters" : "No voices yet"}
          description={activeCount ? "Try removing a filter or searching for something else." : "Connect a provider and sync its voices to fill the library."}
          action={
            activeCount ? (
              <Button size="sm" variant="outline" onClick={clear}>
                Clear filters
              </Button>
            ) : (
              <Button asChild size="sm">
                <Link href={routes.voice.providers}>Open providers</Link>
              </Button>
            )
          }
        />
      ) : (
        <ul className={cn("grid grid-cols-1 gap-4 transition-opacity @2xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-3 @7xl/workspace:grid-cols-4", isFetching && "opacity-70")}>
          {items.map((v, i) => (
            <VoiceCard key={v.id} voice={v} index={i} favorite={isFav(v)} onFavorite={(next) => toggleFav(v, next)} onOpen={() => setOpened(v)} />
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <Pagination className="flex-wrap justify-center">
          <PaginationPrevious disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} />
          {pageRange(page, pageCount).map((p, i) =>
            p === "…" ? (
              <PaginationEllipsis key={`e${i}`} />
            ) : (
              <PaginationButton key={p} active={p === page} onClick={() => setPage(p)} aria-label={`Page ${p}`}>
                {p}
              </PaginationButton>
            ),
          )}
          <PaginationNext disabled={page >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))} />
        </Pagination>
      )}

      <UnifiedVoiceLibraryPanel
        defaultTab="ALL"
        title="Organization Voice Assets"
        description="Shared voice assets recorded, customized, cloned, or generated across Voice Customization, Voice Cloning, AI Agents, and Live Calls."
      />

      <MountOnOpen open={!!openVoice}>
        <VoiceDetailSheet voice={openVoice} favorite={openVoice ? isFav(openVoice) : false} onFavorite={(next) => openVoice && toggleFav(openVoice, next)} onClose={() => setOpened(null)} />
      </MountOnOpen>
    </VoicePage>
  );
}
