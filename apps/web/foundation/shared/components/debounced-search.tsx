"use client";

import * as React from "react";
import { SearchInput } from "@wavenexa/ui-components";

export interface DebouncedSearchProps extends Omit<React.ComponentProps<typeof SearchInput>, "value" | "defaultValue" | "onChange"> {
  /** The applied search. Changing it from outside (e.g. "Reset filters") updates the field. */
  value: string;
  onSearch: (value: string) => void;
  delayMs?: number;
}

/**
 * Search box that keeps keystrokes to itself and reports the text once typing pauses, so the table
 * and page around it render once per search instead of once per key.
 */
export function DebouncedSearch({ value, onSearch, delayMs = 300, ...props }: DebouncedSearchProps) {
  const [text, setText] = React.useState(value);
  const [applied, setApplied] = React.useState(value);
  if (value !== applied) {
    setApplied(value);
    setText(value);
  }

  const latest = React.useRef(onSearch);
  React.useEffect(() => {
    latest.current = onSearch;
  }, [onSearch]);

  React.useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => latest.current(text), delayMs);
    return () => clearTimeout(timer);
  }, [text, value, delayMs]);

  return <SearchInput {...props} value={text} onChange={(e) => setText(e.target.value)} />;
}
