import * as React from "react";
import { Badge, Button } from "@wavenexa/ui";
import { MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { DataTable, EmptyCard, FormDrawer, SectionCard, useCan, useConfirm, useListState, type DataTableColumn, type FieldConfig } from "@/shared";
import { useLocations, useOrganizationMutations } from "@/features/organization/services/api";
import { useReferenceOptions } from "@/features/organization/services/hooks/use-reference-options";
import { locationSchema, type LocationInput } from "@/features/organization/models/schemas";
import type { Location } from "@/features/organization/models/types";

function LocationDrawer({ open, onOpenChange, location }: { open: boolean; onOpenChange: (o: boolean) => void; location: Location | null }) {
  const ref = useReferenceOptions();
  const { createLocation, updateLocation } = useOrganizationMutations();
  const fields: FieldConfig<LocationInput>[] = [
    { name: "name", label: "Name", type: "text", required: true, placeholder: "Head office", wide: true },
    { name: "addressLine1", label: "Address line 1", type: "text", required: true, autoComplete: "address-line1", wide: true },
    { name: "addressLine2", label: "Address line 2", type: "text", autoComplete: "address-line2", wide: true },
    { name: "city", label: "City", type: "text", required: true, autoComplete: "address-level2" },
    { name: "region", label: "State / region", type: "text", autoComplete: "address-level1" },
    { name: "postalCode", label: "Postal code", type: "text", autoComplete: "postal-code" },
    { name: "country", label: "Country", type: "combobox", options: ref.countries, required: true, placeholder: "Choose a country" },
    { name: "timezone", label: "Time zone", type: "combobox", options: ref.timezones, placeholder: "Organization default", wide: true },
    { name: "phone", label: "Phone", type: "tel", placeholder: "+14155550123", description: "International format." },
    { name: "isPrimary", label: "Primary location", type: "switch", description: "Shown on invoices and as the main address.", wide: true },
  ];
  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={location ? "Edit location" : "Add location"}
      description="Offices, branches and other physical sites."
      schema={locationSchema}
      columns={2}
      resetKey={location?.updatedAt ?? `new-${open}`}
      defaultValues={{
        name: location?.name ?? "",
        addressLine1: location?.addressLine1 ?? "",
        addressLine2: location?.addressLine2 ?? "",
        city: location?.city ?? "",
        region: location?.region ?? "",
        postalCode: location?.postalCode ?? "",
        country: location?.country ?? "",
        timezone: location?.timezone ?? null,
        phone: location?.phone ?? "",
        isPrimary: location?.isPrimary ?? false,
      }}
      fields={fields}
      submitLabel={location ? "Save location" : "Add location"}
      onSubmit={async (values) => {
        if (location) await updateLocation.mutateAsync({ id: location.id, body: values });
        else await createLocation.mutateAsync(values);
        onOpenChange(false);
      }}
    />
  );
}

const address = (l: Location) => [l.addressLine1, l.addressLine2, l.city, l.region, l.postalCode].filter(Boolean).join(", ");

export function LocationsTab() {
  const list = useListState({ sort: "name", order: "asc" });
  const { data, isLoading, isFetching, error, refetch } = useLocations(list.query);
  const { updateLocation, removeLocation } = useOrganizationMutations();
  const canEdit = useCan("org:update");
  const confirm = useConfirm();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Location | null>(null);
  const edit = (l: Location | null) => (setEditing(l), setOpen(true));

  const columns: DataTableColumn<Location>[] = [
    {
      id: "name",
      header: "Location",
      sortField: "name",
      cell: (l) => (
        <div className="flex items-center gap-2">
          <span className="font-semibold">{l.name}</span>
          {l.isPrimary && (
            <Badge variant="success" size="sm">
              Primary
            </Badge>
          )}
        </div>
      ),
    },
    { id: "address", header: "Address", cell: (l) => <span className="text-muted-foreground">{address(l)}</span> },
    { id: "country", header: "Country", sortField: "country", cell: (l) => l.country },
    { id: "timezone", header: "Time zone", cell: (l) => l.timezone ?? <span className="text-muted-foreground">Default</span>, hideOnMobile: true },
    { id: "phone", header: "Phone", cell: (l) => l.phone ?? "—", hideOnMobile: true },
  ];

  return (
    <SectionCard
      title="Locations"
      description="Physical sites of your organization. The primary location is used as the main address."
      action={
        canEdit && (
          <Button size="sm" leftIcon={<Plus />} onClick={() => edit(null)}>
            Add location
          </Button>
        )
      }
    >
      <DataTable
        label="Locations"
        columns={columns}
        rows={data?.items}
        total={data?.total}
        pageCount={data?.pageCount}
        getRowId={(l) => l.id}
        state={list.state}
        onStateChange={list.set}
        onSort={list.toggleSort}
        searchPlaceholder="Search name or city"
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => refetch()}
        onRowClick={canEdit ? (l) => edit(l) : undefined}
        rowActions={
          canEdit
            ? [
                { label: "Edit", icon: <Pencil />, onSelect: (l) => edit(l) },
                { label: "Make primary", icon: <Star />, hidden: (l) => l.isPrimary, onSelect: (l) => updateLocation.mutate({ id: l.id, body: { isPrimary: true } }) },
                {
                  label: "Delete",
                  icon: <Trash2 />,
                  destructive: true,
                  separator: true,
                  onSelect: (l) =>
                    confirm({
                      title: `Delete ${l.name}?`,
                      description: l.isPrimary ? "This is the primary location. The oldest remaining location becomes primary." : undefined,
                      confirmLabel: "Delete location",
                      destructive: true,
                      onConfirm: () => removeLocation.mutateAsync(l),
                    }),
                },
              ]
            : undefined
        }
        emptyState={
          <EmptyCard
            icon={<MapPin />}
            title="No locations yet"
            description="Add your head office, branches or warehouses."
            action={
              canEdit && (
                <Button size="sm" leftIcon={<Plus />} onClick={() => edit(null)}>
                  Add location
                </Button>
              )
            }
          />
        }
      />
      <LocationDrawer open={open} onOpenChange={setOpen} location={editing} />
    </SectionCard>
  );
}
