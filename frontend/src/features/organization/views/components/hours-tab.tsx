import * as React from "react";
import { Badge, Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Switch } from "@wavenexa/ui";
import { CalendarDays, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { ErrorState, FormDialog, SectionCard, useCan, useConfirm, type FieldConfig } from "@/shared";
import { useBusinessHours, useHolidays, useOrganizationMutations } from "@/features/organization/services/api";
import { holidaySchema, type HolidayInput } from "@/features/organization/models/schemas";
import type { BusinessDay, Holiday } from "@/features/organization/models/types";

/** Monday-first display order (0 = Sunday in the API). */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function WeeklyHours() {
  const { data, isLoading, error, refetch } = useBusinessHours();
  const { replaceHours } = useOrganizationMutations();
  const canEdit = useCan("org:update");
  const [days, setDays] = React.useState<BusinessDay[] | null>(null);
  React.useEffect(() => setDays(null), [data]);

  if (isLoading) return <Skeleton className="h-80 rounded-2xl" />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  const current = days ?? data.days;
  const dirty = days !== null;
  const invalid = current.filter((d) => d.isWorkingDay && !(d.opensAt && d.closesAt && d.opensAt < d.closesAt)).map((d) => d.dayOfWeek);
  const patch = (dow: number, p: Partial<BusinessDay>) =>
    setDays(current.map((d) => (d.dayOfWeek === dow ? { ...d, ...p } : d)));
  const copyToWeekdays = (src: BusinessDay) =>
    setDays(current.map((d) => (d.dayOfWeek >= 1 && d.dayOfWeek <= 5 ? { ...d, isWorkingDay: src.isWorkingDay, opensAt: src.opensAt, closesAt: src.closesAt } : d)));

  return (
    <SectionCard
      title="Business hours"
      description={`Weekly opening hours in the organization time zone (${data.timezone}). Working days drive scheduling and SLAs.`}
      footer={
        canEdit && (
          <>
            <Button variant="ghost" disabled={!dirty} onClick={() => setDays(null)}>
              Reset
            </Button>
            <Button disabled={!dirty || invalid.length > 0} loading={replaceHours.isPending} onClick={() => replaceHours.mutate(current)}>
              Save hours
            </Button>
          </>
        )
      }
    >
      <ul className="grid gap-2" aria-label="Weekly business hours">
        {ORDER.map((dow) => {
          const d = current.find((x) => x.dayOfWeek === dow)!;
          const bad = invalid.includes(dow);
          return (
            <li key={dow} className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2.5">
              <Switch
                checked={d.isWorkingDay}
                disabled={!canEdit}
                aria-label={`${d.dayName} is a working day`}
                onCheckedChange={(on) => patch(dow, { isWorkingDay: on, opensAt: on ? (d.opensAt ?? "09:00") : d.opensAt, closesAt: on ? (d.closesAt ?? "17:00") : d.closesAt })}
              />
              <span className="w-24 text-sm font-semibold">{d.dayName}</span>
              {d.isWorkingDay ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    size="sm"
                    className="w-28"
                    aria-label={`${d.dayName} opens at`}
                    value={d.opensAt ?? ""}
                    disabled={!canEdit}
                    aria-invalid={bad || undefined}
                    onChange={(e) => patch(dow, { opensAt: e.target.value })}
                  />
                  <span className="text-sm text-muted-foreground">to</span>
                  <Input
                    type="time"
                    size="sm"
                    className="w-28"
                    aria-label={`${d.dayName} closes at`}
                    value={d.closesAt ?? ""}
                    disabled={!canEdit}
                    aria-invalid={bad || undefined}
                    onChange={(e) => patch(dow, { closesAt: e.target.value })}
                  />
                </div>
              ) : (
                <Badge variant="secondary" size="sm">
                  Closed
                </Badge>
              )}
              {bad && <span className="text-xs text-destructive">Closing time must be after opening time</span>}
              {canEdit && dow === 1 && (
                <Button variant="link" size="xs" className="ml-auto" onClick={() => copyToWeekdays(d)}>
                  Copy to Mon–Fri
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

function HolidayDialog({ open, onOpenChange, holiday }: { open: boolean; onOpenChange: (o: boolean) => void; holiday: Holiday | null }) {
  const { createHoliday, updateHoliday } = useOrganizationMutations();
  const fields: FieldConfig<HolidayInput>[] = [
    { name: "name", label: "Name", type: "text", required: true, placeholder: "Diwali" },
    { name: "date", label: "Date", type: "date", required: true },
    { name: "recurring", label: "Repeats every year", type: "switch", description: "Same day and month each year." },
    { name: "description", label: "Note", type: "textarea", rows: 2, placeholder: "Optional" },
  ];
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={holiday ? "Edit holiday" : "Add holiday"}
      schema={holidaySchema}
      resetKey={holiday?.id ?? `new-${open}`}
      defaultValues={{ name: holiday?.name ?? "", date: holiday?.date ?? "", recurring: holiday?.recurring ?? false, description: holiday?.description ?? "" }}
      fields={fields}
      submitLabel={holiday ? "Save holiday" : "Add holiday"}
      onSubmit={async (values) => {
        if (holiday) await updateHoliday.mutateAsync({ id: holiday.id, body: values });
        else await createHoliday.mutateAsync(values);
        onOpenChange(false);
      }}
    />
  );
}

function Holidays() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = React.useState(thisYear);
  const { data, isLoading, error, refetch } = useHolidays(year);
  const { removeHoliday } = useOrganizationMutations();
  const canEdit = useCan("org:update");
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Holiday | null>(null);
  const fmt = (iso: string) => new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

  return (
    <SectionCard
      title="Holiday calendar"
      description="Days the organization is closed. Recurring holidays repeat every year."
      action={
        <div className="flex items-center gap-2">
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger size="sm" className="w-24" aria-label="Year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {canEdit && (
            <Button size="sm" leftIcon={<Plus />} onClick={() => (setEditing(null), setOpen(true))}>
              Add
            </Button>
          )}
        </div>
      }
    >
      {isLoading ? (
        <Skeleton className="h-32" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !data?.holidays.length ? (
        <div className="grid justify-items-center gap-2 py-8 text-center">
          <CalendarDays className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold">No holidays in {year}</p>
          <p className="text-xs text-muted-foreground">Add public holidays and company days off.</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {data.holidays.map((h) => (
            <li key={`${h.id}-${h.occursOn}`} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5">
              <span className="grid w-20 shrink-0 text-sm font-semibold tabular-nums">{fmt(h.occursOn)}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                  {h.name}
                  {h.recurring && <Repeat className="size-3.5 text-muted-foreground" aria-label="Repeats yearly" />}
                </p>
                {h.description && <p className="truncate text-xs text-muted-foreground">{h.description}</p>}
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${h.name}`} onClick={() => (setEditing(h), setOpen(true))}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${h.name}`}
                    onClick={() =>
                      confirm({ title: `Delete ${h.name}?`, description: h.recurring ? "It is removed from every year." : undefined, confirmLabel: "Delete", destructive: true, onConfirm: () => removeHoliday.mutateAsync(h) })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <HolidayDialog open={open} onOpenChange={setOpen} holiday={editing} />
    </SectionCard>
  );
}

export function HoursTab() {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <WeeklyHours />
      <Holidays />
    </div>
  );
}


