import * as React from "react";
import { Alert, Button, FormField, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from "@wavenexa/ui-components";
import { ArrowLeft, ArrowRight, Globe } from "lucide-react";
import { AuthHeading } from "@/modules/authentication/components/auth-shell";
import { referenceApi } from "@/services/api/auth";
import type { Country, Currency, Language, TimeZone } from "@/services/api/types";
import { currencyForCountry, type OnboardingDraft } from "./draft";

type Value = OnboardingDraft["region"];
interface Reference {
  countries: Country[];
  timezones: TimeZone[];
  currencies: Currency[];
  languages: Language[];
}

/** Loaded once per page view; the API also caches these lists for a day. */
let referenceCache: Promise<Reference> | null = null;
function loadReference() {
  referenceCache ??= Promise.all([referenceApi.countries(), referenceApi.timezones(), referenceApi.currencies(), referenceApi.languages()])
    .then(([countries, timezones, currencies, languages]) => ({ countries, timezones, currencies, languages }))
    .catch((err) => {
      referenceCache = null;
      throw err;
    });
  return referenceCache;
}

function Picker<T>({
  label,
  value,
  placeholder,
  items,
  getValue,
  getLabel,
  onChange,
  description,
}: {
  label: string;
  value: string;
  placeholder: string;
  items: T[];
  getValue: (item: T) => string;
  getLabel: (item: T) => string;
  onChange: (value: string) => void;
  description?: string;
}) {
  return (
    <FormField label={label} description={description}>
      <Select value={items.some((i) => getValue(i) === value) ? value : ""} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {items.map((item) => (
            <SelectItem key={getValue(item)} value={getValue(item)}>
              {getLabel(item)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}

/** Step 2: country, time zone, currency and language. Pre-filled from the browser; all can change later. */
export function RegionStep({ value, onChange, onBack, onNext }: { value: Value; onChange: (value: Value) => void; onBack: () => void; onNext: () => void }) {
  const [ref, setRef] = React.useState<Reference | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [currencyTouched, setCurrencyTouched] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    loadReference()
      .then((r) => active && setRef(r))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);

  const set = (patch: Partial<Value>) => onChange({ ...value, ...patch });

  return (
    <>
      <AuthHeading
        icon={<Globe />}
        kicker="Regional settings"
        title="Where do you"
        highlight="do business?"
        description="Agents use this to schedule calls, quote prices and greet customers in the right language. You can change it any time in Settings."
      />
      <form
        noValidate
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          onNext();
        }}
      >
        {failed && (
          <Alert variant="warning" title="We couldn't load the region options.">
            Continue with your browser&apos;s defaults ({value.timezone}, {value.currency}) and adjust them later in Settings.
          </Alert>
        )}
        {!ref && !failed ? (
          <div className="grid gap-5 sm:grid-cols-2" aria-busy="true" aria-label="Loading region options">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="grid gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10" />
              </div>
            ))}
          </div>
        ) : ref ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <Picker
              label="Country"
              value={value.country}
              placeholder="Select country"
              items={ref.countries}
              getValue={(c) => c.code}
              getLabel={(c) => c.name}
              onChange={(country) => set({ country, ...(currencyTouched ? {} : { currency: currencyForCountry(country) }) })}
            />
            <Picker
              label="Time zone"
              value={value.timezone}
              placeholder="Select time zone"
              items={ref.timezones}
              getValue={(t) => t.code}
              getLabel={(t) => t.label}
              onChange={(timezone) => set({ timezone })}
            />
            <Picker
              label="Currency"
              value={value.currency}
              placeholder="Select currency"
              items={ref.currencies}
              getValue={(c) => c.code}
              getLabel={(c) => `${c.code} · ${c.name}`}
              onChange={(currency) => {
                setCurrencyTouched(true);
                set({ currency });
              }}
            />
            <Picker
              label="Default language"
              value={value.language}
              placeholder="Select language"
              items={ref.languages}
              getValue={(l) => l.code}
              getLabel={(l) => (l.nativeName && l.nativeName !== l.name ? `${l.name} · ${l.nativeName}` : l.name)}
              onChange={(language) => set({ language })}
            />
          </div>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button type="button" variant="ghost" size="lg" leftIcon={<ArrowLeft />} onClick={onBack} className="sm:w-auto">
            Back
          </Button>
          <Button type="submit" size="lg" className="sm:flex-1" rightIcon={<ArrowRight />} disabled={!ref && !failed}>
            Continue
          </Button>
        </div>
      </form>
    </>
  );
}
