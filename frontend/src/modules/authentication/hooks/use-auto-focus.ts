import * as React from "react";

/**
 * Whether to focus the first field on arrival. Not on phones: the card is below the marketing content
 * there, so focusing would scroll past it and open the keyboard.
 */
export function useAutoFocus(): boolean {
  const [autoFocus] = React.useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 48rem)").matches);
  return autoFocus;
}
