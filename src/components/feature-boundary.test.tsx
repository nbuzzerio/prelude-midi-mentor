import { StrictMode, useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FeatureBoundary } from "./feature-boundary";
import { retryableLazy } from "./retryable-lazy";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Broken(): never { throw new Error("private diagnostic"); }

it("contains a shell failure and offers a fresh document without navigating the current tab", () => {
  render(<FeatureBoundary name="Prelude" application><Broken /></FeatureBoundary>, { onCaughtError: () => {} });
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Prelude encountered an error" }));
  const link = screen.getByRole("link", { name: "Open Prelude in a new tab" }) as HTMLAnchorElement;
  expect([link.href, link.target, link.rel]).toEqual([location.href, "_blank", "noopener noreferrer"]);
  expect(screen.queryByText("private diagnostic")).toBeNull();
});

it("keeps focus in the foreground when a retained background feature fails", () => {
  function Host({ active }: { active: boolean }) {
    return <><input aria-label="Current edit" autoFocus /><div hidden={!active}>
      <FeatureBoundary name="Sessions" active={active}><Broken /></FeatureBoundary>
    </div></>;
  }
  const view = render(<Host active={false} />, { onCaughtError: () => {} });
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
  view.rerender(<Host active />);
  expect(document.activeElement).toBe(screen.getByRole("heading"));
});

it("recovers a post-interaction render error without resetting a sibling edit", () => {
  function Editor() {
    const [crashed, setCrashed] = useState(false);
    return crashed ? <Broken /> : <button onClick={() => setCrashed(true)}>Open editor</button>;
  }
  render(<><input aria-label="Draft" /><FeatureBoundary name="Editor"><Editor /></FeatureBoundary></>, { onCaughtError: () => {} });
  const draft = screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(draft, { target: { value: "Uncommitted" } });
  fireEvent.click(screen.getByText("Open editor"));
  expect(document.activeElement).toBe(screen.getByRole("heading"));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByRole("button", { name: "Open editor" })).toBeTruthy();
  expect(screen.getByRole("textbox")).toBe(draft);
  expect(draft.value).toBe("Uncommitted");
});

it("reinvokes a rejected loader once per deliberate retry and recovers when it resolves", async () => {
  const load = vi.fn<() => Promise<{ default: () => React.JSX.Element }>>()
    .mockRejectedValueOnce(Error("missing chunk")).mockRejectedValueOnce(Error("still missing"))
    .mockResolvedValue({ default: () => <p>Ready to study</p> });
  const View = retryableLazy(load, <p>Loading</p>);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const attempt = <StrictMode><FeatureBoundary name="Study View"><View /></FeatureBoundary></StrictMode>;
  const page = render(attempt, { onCaughtError: () => {} });
  await screen.findByText(/could not load this feature offline/i);
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Retry"));
  await screen.findByText(/could not load this feature offline/i);
  expect(load).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Retry"));
  expect(await screen.findByText("Ready to study")).toBeTruthy();
  page.rerender(<></>);
  page.rerender(attempt);
  expect(screen.getByText("Ready to study")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(3);
});
