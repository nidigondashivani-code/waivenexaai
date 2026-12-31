import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { lazyOverlay, lazySection } from "@/shared/views/components/lazy/lazy-loaders";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <p>route error page</p> : this.props.children;
  }
}

it("downloads an overlay when it first opens, then keeps it mounted", async () => {
  const load = vi.fn(async () => ({ open }: { open: boolean }) => <p>{open ? "dialog open" : "dialog closed"}</p>);
  const Overlay = lazyOverlay(load, (p: { open: boolean }) => p.open);
  const { rerender } = render(<Overlay open={false} />);
  expect(load).not.toHaveBeenCalled();
  rerender(<Overlay open />);
  await screen.findByText("dialog open");
  rerender(<Overlay open={false} />);
  expect(screen.getByText("dialog closed")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(1);
});

it("contains a failed download to its section", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const loader = vi.fn(async () => () => <p>recovered section</p>)
    .mockRejectedValueOnce(Object.assign(new Error("Loading chunk 12 failed."), { name: "ChunkLoadError" }));
  const Section = lazySection<object>(loader);
  render(
    <RouteBoundary>
      <p>rest of the page</p>
      <Section />
    </RouteBoundary>,
  );
  await screen.findByRole("alert");
  expect(screen.getByText("rest of the page")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  await screen.findByText("recovered section");
  expect(loader).toHaveBeenCalledTimes(2);
});

it("isolates render errors to their section", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Section = lazySection<object>(async () => () => {
    throw new Error("a bug");
  });
  render(
    <RouteBoundary>
      <Section />
    </RouteBoundary>,
  );
  await screen.findByRole("alert");
  expect(screen.queryByText("route error page")).toBeNull();
});
