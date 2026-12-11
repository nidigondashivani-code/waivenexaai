import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { OtpInput } from "@wavenexa/ui-components";

function Harness({ onComplete }: { onComplete: (v: string) => void }) {
  const [value, setValue] = React.useState("");
  return (
    <>
      <OtpInput value={value} onChange={setValue} onComplete={onComplete} />
      <output data-testid="value">{value}</output>
    </>
  );
}

afterEach(cleanup);

describe("OtpInput", () => {
  it("fills all boxes from a pasted code and fires onComplete", () => {
    const onComplete = vi.fn();
    render(<Harness onComplete={onComplete} />);
    fireEvent.change(screen.getByLabelText("Character 1 of 6"), { target: { value: "482913" } });
    expect(screen.getByTestId("value").textContent).toBe("482913");
    expect(onComplete).toHaveBeenCalledWith("482913");
  });

  it("ignores non-digits and supports backspace", () => {
    render(<Harness onComplete={() => {}} />);
    const first = screen.getByLabelText("Character 1 of 6");
    fireEvent.change(first, { target: { value: "a" } });
    expect(screen.getByTestId("value").textContent).toBe("");
    fireEvent.change(first, { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Character 2 of 6"), { target: { value: "3" } });
    expect(screen.getByTestId("value").textContent).toBe("73");
    fireEvent.keyDown(screen.getByLabelText("Character 3 of 6"), { key: "Backspace" });
    expect(screen.getByTestId("value").textContent).toBe("7");
  });
});
