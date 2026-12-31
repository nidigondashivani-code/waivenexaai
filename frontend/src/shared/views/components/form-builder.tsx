import * as React from "react";
import { Controller, useForm, type DefaultValues, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  PasswordInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
  Textarea,
  cn,
} from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { ComboBox, MultiSelect, TagInput, type PickerOption } from "./pickers";
import { MemberMultiPicker, MemberPicker } from "./member-picker";

export type FieldType =
  | "text"
  | "email"
  | "password"
  | "number"
  | "url"
  | "tel"
  | "date"
  | "datetime"
  | "color"
  | "textarea"
  | "select"
  | "combobox"
  | "multiselect"
  | "tags"
  | "switch"
  | "checkbox"
  | "member"
  | "members"
  | "custom";

export interface FieldConfig<V extends FieldValues> {
  name: Path<V>;
  label?: string;
  type: FieldType;
  placeholder?: string;
  description?: React.ReactNode;
  required?: boolean;
  options?: PickerOption[];
  /** Span both columns in a two-column form. */
  wide?: boolean;
  hidden?: (values: V) => boolean;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  autoComplete?: string;
  /** For `tags`: validate one entry. */
  validateTag?: (entry: string) => string | null;
  /** For `custom`. */
  render?: (props: { value: unknown; onChange: (v: unknown) => void; id: string; invalid: boolean }) => React.ReactNode;
}

export interface FormBuilderProps<S extends z.ZodType<FieldValues, FieldValues>> {
  schema: S;
  defaultValues: DefaultValues<z.input<S>>;
  fields: FieldConfig<z.input<S>>[];
  onSubmit: (values: z.output<S>, form: UseFormReturn<z.input<S>, unknown, z.output<S>>) => Promise<unknown> | unknown;
  /** Lets the parent render the submit button elsewhere (`form={id}`). */
  id?: string;
  columns?: 1 | 2;
  submitLabel?: string;
  /** Hide the built-in footer (when the container renders buttons). */
  hideFooter?: boolean;
  onCancel?: () => void;
  className?: string;
  /** Re-initialise when this changes (e.g. editing another record). */
  resetKey?: unknown;
  onDirtyChange?: (dirty: boolean) => void;
  onSubmittingChange?: (submitting: boolean) => void;
}

/**
 * Schema-driven form: Zod validation (same rules as the API), React Hook Form state and the design
 * system's fields, laid out from a field config. API errors show inline above the fields; per-field
 * API errors (`details.field`) attach to that field.
 */
export function FormBuilder<S extends z.ZodType<FieldValues, FieldValues>>({
  schema,
  defaultValues,
  fields,
  onSubmit,
  id,
  columns = 1,
  submitLabel = "Save",
  hideFooter,
  onCancel,
  className,
  resetKey,
  onDirtyChange,
  onSubmittingChange,
}: FormBuilderProps<S>) {
  type In = z.input<S>;
  const form = useForm<In, unknown, z.output<S>>({ resolver: zodResolver(schema as never) as never, defaultValues, mode: "onTouched" });
  const [formError, setFormError] = React.useState<string | null>(null);
  const values = form.watch();

  React.useEffect(() => {
    form.reset(defaultValues);
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  React.useEffect(() => onDirtyChange?.(form.formState.isDirty), [form.formState.isDirty, onDirtyChange]);
  React.useEffect(() => onSubmittingChange?.(form.formState.isSubmitting), [form.formState.isSubmitting, onSubmittingChange]);

  const submitting = React.useRef(false);
  const submit = form.handleSubmit(async (data) => {
    if (submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      await onSubmit(data, form);
    } catch (err) {
      const api = err instanceof ApiError ? err : null;
      const field = api?.details?.field;
      if (typeof field === "string" && fields.some((f) => f.name === field)) {
        form.setError(field as Path<In>, { message: api!.message });
      } else {
        setFormError(api?.message ?? "We could not confirm the save. Check the record before submitting again.");
      }
    } finally {
      submitting.current = false;
    }
  });

  return (
    <form id={id} onSubmit={submit} noValidate className={cn("grid gap-5", className)}>
      {formError && (
        <Alert variant="destructive" title="Couldn't save">
          {formError}
        </Alert>
      )}
      <div className={cn("grid gap-5", columns === 2 && "sm:grid-cols-2")}>
        {fields
          .filter((f) => !f.hidden?.(values as In))
          .map((f) => (
            <Controller
              key={f.name}
              control={form.control}
              name={f.name}
              render={({ field, fieldState }) => {
                const fid = `${id ?? "form"}-${f.name}`;
                const invalid = !!fieldState.error;
                const control = renderControl(f, field.value, field.onChange, field.onBlur, fid, invalid);
                const inline = f.type === "switch" || f.type === "checkbox";
                return (
                  <div className={cn(columns === 2 && (f.wide || f.type === "textarea") && "sm:col-span-2")}>
                    {inline ? (
                      <div className="flex items-start justify-between gap-4 rounded-xl border border-border p-3.5">
                        <div className="grid gap-0.5">
                          <label htmlFor={fid} className="text-sm font-semibold">
                            {f.label}
                          </label>
                          {f.description && <p className="text-xs text-muted-foreground">{f.description}</p>}
                        </div>
                        {control}
                      </div>
                    ) : (
                      <FormField label={f.label} description={f.description} error={fieldState.error?.message} required={f.required} htmlFor={fid}>
                        {control as React.ReactElement<Record<string, unknown>>}
                      </FormField>
                    )}
                  </div>
                );
              }}
            />
          ))}
      </div>
      {!hideFooter && (
        <div className="flex justify-end gap-2">
          {onCancel && (
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" loading={form.formState.isSubmitting}>
            {submitLabel}
          </Button>
        </div>
      )}
    </form>
  );
}

function renderControl<V extends FieldValues>(
  f: FieldConfig<V>,
  value: unknown,
  onChange: (v: unknown) => void,
  onBlur: () => void,
  id: string,
  invalid: boolean,
): React.ReactNode {
  const common = { id, disabled: f.disabled, "aria-invalid": invalid || undefined } as const;
  switch (f.type) {
    case "textarea":
      return <Textarea {...common} rows={f.rows ?? 3} placeholder={f.placeholder} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />;
    case "password":
      return <PasswordInput {...common} placeholder={f.placeholder} autoComplete={f.autoComplete ?? "new-password"} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />;
    case "number":
      return (
        <Input
          {...common}
          type="number"
          inputMode="decimal"
          min={f.min}
          max={f.max}
          step={f.step}
          placeholder={f.placeholder}
          value={value === null || value === undefined || Number.isNaN(value) ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          onBlur={onBlur}
        />
      );
    case "color":
      return (
        <div className="flex items-center gap-2">
          <input type="color" aria-label={`${f.label} picker`} value={(value as string) || "#2563eb"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="size-10 shrink-0 cursor-pointer rounded-lg border border-input bg-surface p-1" />
          <Input {...common} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} className="font-mono uppercase" maxLength={7} />
        </div>
      );
    case "select":
      return (
        <Select value={(value as string) ?? ""} onValueChange={onChange} disabled={f.disabled}>
          <SelectTrigger id={id} aria-invalid={invalid || undefined}>
            <SelectValue placeholder={f.placeholder ?? "Select…"} />
          </SelectTrigger>
          <SelectContent>
            {(f.options ?? []).map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "combobox":
      return <ComboBox {...common} options={f.options ?? []} value={value as string | null} onChange={onChange} placeholder={f.placeholder} />;
    case "multiselect":
      return <MultiSelect {...common} options={f.options ?? []} value={(value as string[]) ?? []} onChange={onChange} placeholder={f.placeholder} />;
    case "tags":
      return <TagInput id={id} aria-invalid={invalid || undefined} value={(value as string[]) ?? []} onChange={onChange} placeholder={f.placeholder} validate={f.validateTag} />;
    case "member":
      return <MemberPicker {...common} value={value as string | null} onChange={onChange} placeholder={f.placeholder} />;
    case "members":
      return <MemberMultiPicker {...common} value={(value as string[]) ?? []} onChange={onChange} placeholder={f.placeholder} />;
    case "switch":
      return <Switch id={id} checked={!!value} onCheckedChange={onChange} disabled={f.disabled} />;
    case "checkbox":
      return <Checkbox id={id} checked={!!value} onCheckedChange={(c) => onChange(c === true)} disabled={f.disabled} />;
    case "custom":
      return f.render?.({ value, onChange, id, invalid }) ?? null;
    default:
      return (
        <Input
          {...common}
          type={f.type === "datetime" ? "datetime-local" : f.type}
          placeholder={f.placeholder}
          autoComplete={f.autoComplete}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      );
  }
}

interface ContainerProps<S extends z.ZodType<FieldValues, FieldValues>> extends Omit<FormBuilderProps<S>, "id" | "hideFooter" | "onCancel"> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Content above the form (e.g. a warning). */
  intro?: React.ReactNode;
}

function useContainerForm(open: boolean, onOpenChange: (o: boolean) => void) {
  const id = React.useId().replace(/:/g, "");
  const [dirty, setDirty] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const close = React.useCallback(
    (next: boolean) => {
      if (!next && submitting) return;
      if (!next && dirty && !window.confirm("Discard your changes?")) return;
      onOpenChange(next);
    },
    [dirty, submitting, onOpenChange],
  );
  React.useEffect(() => {
    if (!open) setDirty(false);
  }, [open]);
  return { id: `f${id}`, close, setDirty, setSubmitting, submitting };
}

/** Create / edit form in a right-hand drawer (the default for record forms). */
export function FormDrawer<S extends z.ZodType<FieldValues, FieldValues>>({ open, onOpenChange, title, description, intro, submitLabel = "Save", ...form }: ContainerProps<S>) {
  const c = useContainerForm(open, onOpenChange);
  return (
    <Sheet open={open} onOpenChange={c.close}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-5 scrollbar-thin">
          {intro && <div className="mb-5">{intro}</div>}
          {open && <FormBuilder {...form} id={c.id} hideFooter onDirtyChange={c.setDirty} onSubmittingChange={c.setSubmitting} />}
        </div>
        <SheetFooter className="flex-row justify-end border-t border-border">
          <Button variant="outline" onClick={() => c.close(false)} disabled={c.submitting}>
            Cancel
          </Button>
          <Button type="submit" form={c.id} loading={c.submitting}>
            {submitLabel}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** Short forms in a centered dialog. */
export function FormDialog<S extends z.ZodType<FieldValues, FieldValues>>({
  open,
  onOpenChange,
  title,
  description,
  intro,
  submitLabel = "Save",
  size = "md",
  fixedHeight = false,
  ...form
}: ContainerProps<S> & { size?: "sm" | "md" | "lg"; fixedHeight?: boolean }) {
  const c = useContainerForm(open, onOpenChange);
  const body = (
    <>
      {intro}
      {open && <FormBuilder {...form} id={c.id} hideFooter onDirtyChange={c.setDirty} onSubmittingChange={c.setSubmitting} />}
    </>
  );
  return (
    <Dialog open={open} onOpenChange={c.close}>
      <DialogContent size={size} className={fixedHeight ? "h-[min(54rem,calc(100dvh-2rem))] grid-rows-[auto_minmax(0,1fr)_auto] overflow-y-hidden [scrollbar-gutter:auto] max-sm:gap-3" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {fixedHeight ? (
          <div className="relative -mx-2 grid content-start gap-5 overflow-y-auto overscroll-contain px-2 py-1 scrollbar-thin [scrollbar-gutter:stable]">
            {body}
          </div>
        ) : body}
        <DialogFooter className={fixedHeight ? "flex-row flex-wrap justify-end" : undefined}>
          <Button variant="outline" onClick={() => c.close(false)} disabled={c.submitting}>
            Cancel
          </Button>
          <Button type="submit" form={c.id} loading={c.submitting}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
