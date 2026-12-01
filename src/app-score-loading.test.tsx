import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "./App";
import { APP_UPDATE_STORAGE_KEY } from "./features/app-update/app-update-storage";
import { APP_UPDATES } from "./features/app-update/app-updates";
import { resetPracticePreferences } from "./lib/practice-preferences";

const scoreModule = vi.hoisted(() => ({
  started: Promise.withResolvers<void>(),
  ready: Promise.withResolvers<void>(),
  views: vi.fn(({ destination, visit }: { destination: string; visit: number }) => <p>{destination}, visit {visit}</p>),
}));
vi.mock("./features/freeplay/freeplay-session", () => ({ default: () => <p>Free Play keyboard</p> }));
vi.mock("./features/staff-builder/components/staff-builder-session", async () => {
  scoreModule.started.resolve();
  await scoreModule.ready.promise;
  return { default: scoreModule.views };
});

afterEach(() => {
  cleanup();
  resetPracticePreferences();
  localStorage.removeItem(APP_UPDATE_STORAGE_KEY);
});

it("first renders the shared score module with the latest destination and visit after navigating away and back", async () => {
  const { id, sequence } = APP_UPDATES.at(-1)!;
  localStorage.setItem(APP_UPDATE_STORAGE_KEY, JSON.stringify({ id, sequence }));
  render(<App />);
  const open = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  open("Piece Library");
  await scoreModule.started.promise;
  expect(screen.getByText("Opening score workspace…")).toBeTruthy();
  open("Free Play");
  expect(screen.getByText("Free Play keyboard")).toBeTruthy();
  open("Staff Builder");
  open("Piano Rolodex");
  open("Piano Rolodex");
  expect(scoreModule.views).not.toHaveBeenCalled();

  await act(async () => { scoreModule.ready.resolve(); await vi.dynamicImportSettled(); });
  expect(screen.getByText("piano-rolodex, visit 1")).toBeTruthy();
  expect(scoreModule.views.mock.calls[0]?.[0]).toMatchObject({ destination: "piano-rolodex", visit: 1 });
});
