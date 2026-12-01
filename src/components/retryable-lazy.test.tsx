import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FeatureBoundary } from "./feature-boundary";
import { retryableLazy } from "./retryable-lazy";

afterEach(cleanup);

function Feature({ name }: { name: string }) {
  return <p>{name}</p>;
}

type Module = { default: typeof Feature };

it("shares one import between simultaneous StrictMode mounts and renders each mount's own props", async () => {
  const pending = Promise.withResolvers<Module>();
  const load = vi.fn(() => pending.promise);
  const View = retryableLazy(load, <p>Opening</p>);
  render(<StrictMode><View name="First" /><View name="Second" /></StrictMode>);

  await act(async () => {});
  expect(screen.getAllByText("Opening")).toHaveLength(2);
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve({ default: Feature }));
  expect(screen.getByText("First")).toBeTruthy();
  expect(screen.getByText("Second")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(1);
});

it.each(["resolve", "reject"] as const)("keeps the current destination when an abandoned import settles (%s)", async outcome => {
  const pending = Promise.withResolvers<Module>();
  const loadedView = vi.fn(Feature);
  const load = vi.fn<() => Promise<Module>>(() => Promise.resolve({ default: loadedView })).mockImplementationOnce(() => pending.promise);
  const View = retryableLazy(load, <p>Opening</p>);
  const page = render(<View name="Abandoned" />);
  await act(async () => {});
  expect(load).toHaveBeenCalledTimes(1);
  page.rerender(<input aria-label="Current draft" defaultValue="My work" />);
  const draft = screen.getByRole("textbox");
  await act(async () => {
    if (outcome === "resolve") pending.resolve({ default: loadedView });
    else pending.reject(Error("Missing chunk"));
  });
  expect(screen.getByRole("textbox")).toBe(draft);
  expect(loadedView).not.toHaveBeenCalled();
  expect(load).toHaveBeenCalledTimes(1);

  await act(async () => page.rerender(<View name="Returned" />));
  expect(screen.getByText("Returned")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(outcome === "resolve" ? 1 : 2);
});

it("reattaches to a pending import and recovers its rejection only after explicit Retry in StrictMode", async () => {
  const original = Promise.withResolvers<Module>();
  const retry = Promise.withResolvers<Module>();
  const load = vi.fn(() => retry.promise).mockImplementationOnce(() => original.promise);
  const View = retryableLazy(load, <p>Opening</p>);
  function Route({ name }: { name?: string }) {
    return <StrictMode><input aria-label="Preset" /><FeatureBoundary name="Feature">
      {name && <View name={name} />}
    </FeatureBoundary></StrictMode>;
  }
  const page = render(<Route name="First visit" />, { onCaughtError: () => {} });
  const preset = screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(preset, { target: { value: "Unsaved" } });
  await act(async () => {});
  page.rerender(<Route />);
  await act(async () => page.rerender(<Route name="Second visit" />));
  expect(screen.getByText("Opening")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(1);

  await act(async () => original.reject(Error("Missing chunk")));
  const button = screen.getByRole("button", { name: "Retry" });
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByText("Opening")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => retry.resolve({ default: Feature }));
  expect(screen.getByText("Second visit")).toBeTruthy();
  expect(screen.getByRole("textbox")).toBe(preset);
  expect(preset.value).toBe("Unsaved");
  expect(load).toHaveBeenCalledTimes(2);
});
