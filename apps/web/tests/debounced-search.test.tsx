import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DebouncedSearch } from "@/foundation/shared/components/debounced-search";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const box = () => screen.getByLabelText<HTMLInputElement>("Search");
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });

it("reports the text once typing pauses", () => {
  const onSearch = vi.fn();
  render(<DebouncedSearch aria-label="Search" value="" onSearch={onSearch} />);
  for (const text of ["a", "as", "asha"]) {
    type(text);
    act(() => void vi.advanceTimersByTime(100));
  }
  expect(onSearch).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(300));
  expect(onSearch.mock.calls).toEqual([["asha"]]);
});

it("follows a reset from outside and drops the pending search", () => {
  const onSearch = vi.fn();
  const { rerender } = render(<DebouncedSearch aria-label="Search" value="asha" onSearch={onSearch} />);
  type("asha k");
  rerender(<DebouncedSearch aria-label="Search" value="" onSearch={onSearch} />);
  expect(box().value).toBe("");
  act(() => void vi.advanceTimersByTime(1000));
  expect(onSearch).not.toHaveBeenCalled();
});
