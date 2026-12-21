"use client";

import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Eye, EyeOff, Search } from "lucide-react";
import { cn } from "../lib/utils";

export const inputVariants = cva(
  [
    "flex w-full min-w-0 rounded-lg border border-input bg-surface text-foreground shadow-xs outline-none",
    "transition-[border-color,box-shadow,background-color] duration-150",
    "placeholder:text-ink-400 dark:placeholder:text-ink-500",
    "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/15 aria-invalid:focus-visible:ring-destructive/20",
    "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
    "file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-semibold file:text-foreground",
  ],
  {
    variants: {
      size: {
        sm: "h-8 px-2.5 text-xs",
        md: "h-10 px-3 text-sm",
        lg: "h-12 px-4 text-sm",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">, VariantProps<typeof inputVariants> {
  /** Icon or element rendered inside the field, before the text. */
  startAdornment?: React.ReactNode;
  /** Icon or element rendered inside the field, after the text. */
  endAdornment?: React.ReactNode;
  invalid?: boolean;
  /** Class for the wrapper when adornments are used. */
  wrapperClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, wrapperClassName, size, type = "text", startAdornment, endAdornment, invalid, ...props }, ref) => {
    const input = (
      <input
        ref={ref}
        type={type}
        aria-invalid={invalid || props["aria-invalid"] || undefined}
        className={cn(inputVariants({ size }), startAdornment && "pl-9", endAdornment && "pr-10 max-sm:pr-12", className)}
        {...props}
      />
    );
    if (!startAdornment && !endAdornment) return input;
    return (
      <div className={cn("relative flex min-w-0 w-full max-w-full items-center", wrapperClassName)}>
        {startAdornment && (
          <span className="pointer-events-none absolute left-3 flex items-center text-muted-foreground [&_svg]:size-4">{startAdornment}</span>
        )}
        {input}
        {endAdornment && <span className="absolute right-2 flex items-center text-muted-foreground [&_svg]:size-4">{endAdornment}</span>}
      </div>
    );
  },
);
Input.displayName = "Input";

/** Password field with a show/hide toggle. */
export const PasswordInput = React.forwardRef<HTMLInputElement, Omit<InputProps, "type" | "endAdornment">>((props, ref) => {
  const [visible, setVisible] = React.useState(false);
  return (
    <Input
      ref={ref}
      type={visible ? "text" : "password"}
      autoComplete="current-password"
      endAdornment={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="grid size-7 max-sm:size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      }
      {...props}
    />
  );
});
PasswordInput.displayName = "PasswordInput";

/** Search field with leading icon and optional keyboard-shortcut hint. */
export const SearchInput = React.forwardRef<HTMLInputElement, Omit<InputProps, "type" | "startAdornment"> & { shortcut?: React.ReactNode }>(
  ({ shortcut, endAdornment, ...props }, ref) => (
    <Input ref={ref} type="search" startAdornment={<Search />} endAdornment={endAdornment ?? shortcut} {...props} />
  ),
);
SearchInput.displayName = "SearchInput";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || props["aria-invalid"] || undefined}
      className={cn(inputVariants(), "field-sizing-content h-auto min-h-20 resize-y py-2.5 leading-relaxed", className)}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
