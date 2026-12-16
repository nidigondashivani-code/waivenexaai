import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MultiSelect } from "@/foundation/shared/components/pickers";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("selects several options, with valid HTML (no button inside a button)", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const options = [
    { value: "asha", label: "Asha" },
    { value: "ben", label: "Ben" },
  ];
  function Field() {
    const [value, setValue] = useState<string[]>([]);
    return <MultiSelect options={options} value={value} onChange={setValue} />;
  }
  render(<Field />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Select…" }));
  await user.click(screen.getByRole("option", { name: "Asha" }));
  await user.click(screen.getByRole("option", { name: "Ben" }));
  expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "true"]);
  await user.click(screen.getByRole("option", { name: "Asha" }));
  expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "true"]);
  expect(document.querySelector("button button")).toBeNull();
  expect(error).not.toHaveBeenCalled();
});
