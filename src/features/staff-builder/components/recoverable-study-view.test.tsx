import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FeatureImportError } from "@/components/retryable-lazy";
import { createStaffBuilderScore } from "../staff-builder-score";
import { RecoverableStudyView } from "./recoverable-study-view";

afterEach(() => {
  cleanup();
  vi.doUnmock("./staff-builder-study-view");
});

it("keeps the requested score pending, reports a rejected import and loads the real Study View on Retry", async () => {
  const started = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<never>();
  vi.doMock("./staff-builder-study-view", () => {
    started.resolve();
    return pending.promise;
  });
  const score = createStaffBuilderScore({
    title: "Cold Study", tempoBpm: 96, initialKeySignatureId: "c-major", initialTimeSignature: "4/4",
  });
  const onExit = vi.fn();
  const caught = vi.fn();
  render(<RecoverableStudyView score={score} visibleAnnotationLayers={new Set()}
    onLayerVisibilityChange={vi.fn()} onShowAllAnnotationLayers={vi.fn()} onHideAllAnnotationLayers={vi.fn()}
    onExit={onExit} />, { onCaughtError: caught });
  await started.promise;
  expect(screen.getByRole("status").textContent).toBe("Opening Study View...");
  expect(screen.queryByRole("region", { name: score.title })).toBeNull();
  expect(screen.queryByRole("button", { name: "Exit Study View" })).toBeNull();

  const fault = Error("Study chunk unavailable");
  await act(async () => { pending.reject(fault); });
  const recovery = within(await screen.findByRole("region", { name: "Study View recovery" }));
  expect(caught).toHaveBeenCalledOnce();
  expect(caught.mock.calls[0]![0]).toBeInstanceOf(FeatureImportError);
  expect(document.activeElement).toBe(recovery.getByRole("heading", { name: "Study View encountered an error" }));
  expect(onExit).not.toHaveBeenCalled();

  vi.doUnmock("./staff-builder-study-view");
  fireEvent.click(recovery.getByRole("button", { name: "Retry" }));
  await act(async () => { await vi.dynamicImportSettled(); });
  const study = within(await screen.findByRole("region", { name: score.title }));
  expect(study.getByRole("heading", { name: score.title, level: 1 })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Study View recovery" })).toBeNull();
  const exit = study.getByRole("button", { name: "Exit Study View" });
  expect(document.activeElement).toBe(exit);
  fireEvent.click(exit);
  expect(onExit).toHaveBeenCalledOnce();
  expect(caught).toHaveBeenCalledOnce();
});
