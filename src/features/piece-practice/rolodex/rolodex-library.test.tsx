import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RolodexLibrary } from "./rolodex-library";
import { createEntry } from "./rolodex-model";
import { testScore } from "../continuous/continuous-test-fixtures";
import type { RolodexEntry, RolodexStore } from "./rolodex-types";
import { createPiecePracticeRun, piecePracticeRunStore } from "../persistence/piece-practice-runs";
import { createPiecePracticeSession, skipCurrentPiecePracticeTarget } from "../piece-practice-session";
import { projectStaffBuilderPieceForPractice } from "../piece-practice-projection";
import { rolodexSuggestions } from "./rolodex-suggestions";
vi.mock("../continuous/continuous-score", () => ({ ContinuousScore: () => <div>Frozen notation</div> }));
vi.mock("../persistence/piece-practice-runs", async original => ({ ...await original<object>(), piecePracticeRunStore: { list: vi.fn(async () => []) } }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("compact Rolodex library", () => {
  const entry = createEntry(testScore(), "piano");
  function store(): RolodexStore {
    return { readAcceptance: async () => null, list: vi.fn(async () => ({ entries: [entry], unavailableCount: 0 })), save: vi.fn(async e => ({ entry: e, duplicate: false })),
      remove: vi.fn(async () => {}), importEntries: vi.fn(async () => {}), acknowledge: vi.fn(async () => {}) };
  }
  function completed() {
    const score = testScore("4/4", 1), projected = projectStaffBuilderPieceForPractice(score);
    if (!projected.ok) throw Error("fixture");
    const session = createPiecePracticeSession(projected.piece, { startMeasureIndex: 0, startedAtMs: 0 });
    if (!session.ok) throw Error("fixture");
    return createPiecePracticeRun(score, skipCurrentPiecePracticeTarget(projected.piece, session.state, 100).state, 200);
  }
  it("returns focus to the library heading after canceling a manual draft without saving", async () => {
    const s = store();
    render(<RolodexLibrary sources={[]} initialDraft={entry} store={s} onExit={vi.fn()} />);
    fireEvent.click(screen.getByText("Cancel"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Practice Rolodex" }));
    await screen.findByText("Practice Now");
    expect(s.save).not.toHaveBeenCalled();
  });
  it("offers only unsaved suggestions, keeps dismissal across reload and restores focus", async () => {
    const run = completed(), s = store();
    vi.mocked(piecePracticeRunStore.list).mockResolvedValue([run]);
    s.list = vi.fn(async () => ({ entries: [], unavailableCount: 0 }));
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("No passages in this view.");
    fireEvent.click(screen.getByText("Optional suggestions from saved pitch-first practice"));
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    fireEvent.click(await screen.findByText("Save Suggested Passage to Rolodex"));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Save to Practice Rolodex" }));
    expect(s.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Cancel"));
    expect(document.activeElement).toBe(screen.getByText("Load Saved Suggestions"));
    fireEvent.click(screen.getByText("Dismiss Suggestion"));
    expect(screen.queryByText("Save Suggested Passage to Rolodex")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("Load Saved Suggestions"));
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    await screen.findByText("No retained completed-run recommendations.");
    expect(s.save).not.toHaveBeenCalled();
  });
  it("confirms an attributable suggestion, preserves its serialized source and suppresses it after saving", async () => {
    const run = completed(), s = store();
    const durable: string[] = [];
    s.list = async () => ({ entries: durable.map(raw => JSON.parse(raw)), unavailableCount: 0 });
    s.save = vi.fn(async entry => { durable.push(JSON.stringify(entry)); return { entry, duplicate: false }; });
    vi.mocked(piecePracticeRunStore.list).mockResolvedValue([run]);
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("No passages in this view.");
    fireEvent.click(screen.getByText("Optional suggestions from saved pitch-first practice"));
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    fireEvent.click(await screen.findByText("Save Suggested Passage to Rolodex"));
    fireEvent.click(screen.getByLabelText(/I confirm/)); fireEvent.click(screen.getByText("Save Passage"));
    await screen.findByText("Passage saved locally.");
    await waitFor(() => expect(screen.queryByText("Save Suggested Passage to Rolodex")).toBeNull());
    expect(s.save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(durable[0])).toMatchObject({ score: run.sourceScore, measureIds: ["m0"], evidence: rolodexSuggestions([run])[0].evidence });
    expect(run.status).toBe("completed");
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    await screen.findByText("No retained completed-run recommendations.");
  });
  it("clears old offers on a failed evidence reload and never saves", async () => {
    const s = store(); s.list = async () => ({ entries: [], unavailableCount: 0 });
    vi.mocked(piecePracticeRunStore.list).mockResolvedValueOnce([completed()]).mockRejectedValueOnce(Error("Read failed"));
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("No passages in this view.");
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    await screen.findByText("Save Suggested Passage to Rolodex");
    fireEvent.click(screen.getByText("Load Saved Suggestions"));
    await screen.findByText(/Saved recommendations are unavailable/);
    expect(screen.queryByText("Save Suggested Passage to Rolodex")).toBeNull(); expect(s.save).not.toHaveBeenCalled();
  });
  it("finds and prepares frozen music after original deletion", async () => {
    render(<RolodexLibrary sources={[]} store={store()} onExit={vi.fn()} />);
    await screen.findByText("1 active passage");
    expect(screen.getByText(/Original piece unavailable/)).toBeTruthy();
    fireEvent.click(screen.getByText("Practice Now"));
    expect(screen.getByText(/Music comes from the saved snapshot/)).toBeTruthy();
    expect((screen.getByText("Prepare Saved Passage") as HTMLButtonElement).disabled).toBe(true);
  });
  it("keeps the selected Rolodex filter and restores focus after direct frozen-passage practice", async () => {
    const s = store();
    const view = render(<RolodexLibrary direct practiceAvailable={false} sourcesUnavailable sources={[]} store={s} onExit={vi.fn()} />);
    const opener = await screen.findByRole<HTMLButtonElement>("button", { name: "Practice Now" });
    expect(opener.disabled).toBe(true);
    expect(screen.getByText(/Frozen Rolodex passages are still accessible/)).toBeTruthy();
    view.rerender(<RolodexLibrary direct sourcesUnavailable sources={[]} store={s} onExit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Instrument filter"), { target: { value: "piano" } });
    fireEvent.click(opener);
    expect(screen.getByText(/Music comes from the saved snapshot/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Return to Rolodex" }));
    expect(screen.getByRole("heading", { level: 1, name: "Piano Rolodex" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>("Instrument filter").value).toBe("piano");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Practice Now" })));
    expect(s.acknowledge).not.toHaveBeenCalled();
  });
  it("keeps violin-only practice unavailable", async () => {
    const s = store(); s.list = async () => ({ entries: [createEntry(testScore(), "violin")], unavailableCount: 0 });
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("Practice Now");
    expect((screen.getByText("Practice Now") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Edit eligibility and select Piano explicitly/)).toBeTruthy();
  });
  it("focuses the heading after pausing the only active passage", async () => {
    const s = store();
    vi.mocked(s.list).mockResolvedValueOnce({ entries: [entry], unavailableCount: 0 })
      .mockResolvedValue({ entries: [{ ...entry, status: "paused" }], unavailableCount: 0 });
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    const pause = await screen.findByText("Pause");
    fireEvent.click(screen.getByText("Manage passage")); pause.focus(); fireEvent.click(pause);
    await screen.findByText("No passages in this view.");
    expect(document.activeElement?.tagName).toBe("H1");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Practice Rolodex" }));
    expect(screen.getByRole("status").textContent).toBe("Passage paused. Find it under Paused.");
  });

  it.each([
    ["Pause", 0, 1], ["Archive", 1, 2], ["Remove", 2, 1], ["Reactivate", 1, 2], ["Resume", 0, 1],
  ] as const)("moves focus after %s at index %i to the surviving row %i", async (action, index, next) => {
    const status = action === "Reactivate" ? "archived" : action === "Resume" ? "paused" : "needs-practice";
    const original = [0, 1, 2].map(i => ({ ...entry, id: "row-" + i, nickname: "Row " + i, status } as const));
    let rows: RolodexEntry[] = [...original];
    const s = store();
    s.list = async () => ({ entries: rows, unavailableCount: 0 });
    s.save = async (candidate, expected) => {
      expect(expected).toBe(original[index].revision);
      rows = rows.map(row => row.id === candidate.id ? { ...row, status: candidate.status } : row);
      return { entry: candidate, duplicate: false };
    };
    s.remove = async id => { rows = rows.filter(row => row.id !== id); };
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    const filter = screen.getByLabelText<HTMLSelectElement>("Status filter");
    if (status !== "needs-practice") fireEvent.change(filter, { target: { value: status } });
    const row = (await screen.findByRole("heading", { name: "Row " + index })).closest("li")!;
    fireEvent.click(within(row).getByText("Manage passage"));
    const opener = within(row).getByText(action);
    opener.focus(); fireEvent.click(opener);
    await waitFor(() => expect(row.isConnected).toBe(false));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Manage passage Row " + next);
    expect(filter.value).toBe(status === "needs-practice" ? "active" : status);
    expect(rows.filter(row => row.id !== original[index].id)).toEqual(original.filter((_, i) => i !== index));
  });

  it.each(["stay", "move focus", "change filter", "leave"])("waits for both save and list acknowledgments with user intent to %s", async intent => {
    const s = store();
    let acknowledge!: () => void, refresh!: () => void;
    s.save = vi.fn<RolodexStore["save"]>(candidate => new Promise(resolve => { acknowledge = () => resolve({ entry: candidate, duplicate: false }); }));
    vi.mocked(s.list).mockImplementationOnce(async () => ({ entries: [entry], unavailableCount: 0 }))
      .mockImplementationOnce(() => new Promise(resolve => { refresh = () => resolve({ entries: [{ ...entry, status: "paused" }], unavailableCount: 0 }); }));
    let guard: (() => boolean) | null = null;
    const view = render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} onGuardChange={next => { guard = next; }} />);
    fireEvent.click(await screen.findByText("Manage passage"));
    const filter = screen.getByLabelText("Status filter");
    fireEvent.change(filter, { target: { value: "all" } });
    const pause = screen.getByText("Pause");
    pause.focus(); fireEvent.click(pause); fireEvent.click(pause);
    expect(s.save).toHaveBeenCalledTimes(1); expect(guard!()).toBe(false);
    expect(document.activeElement).toBe(pause);
    expect(screen.queryByText("Passage paused.", { exact: false })).toBeNull();
    await act(async () => acknowledge());
    expect(document.activeElement).toBe(pause); expect(guard!()).toBe(false);
    if (intent === "move focus") screen.getByText("Filter passages").focus();
    if (intent === "change filter") { filter.focus(); fireEvent.change(filter, { target: { value: "active" } }); }
    if (intent === "leave") {
      view.unmount(); render(<button>Destination</button>); screen.getByText("Destination").focus();
    }
    await act(async () => refresh());
    if (intent === "stay") expect(document.activeElement).toBe(screen.getByText("Resume"));
    if (intent === "move focus") expect(document.activeElement).toBe(screen.getByText("Filter passages"));
    if (intent === "change filter") expect(document.activeElement).toBe(filter);
    if (intent === "leave") expect(document.activeElement).toBe(screen.getByText("Destination"));
    else expect(guard!()).toBe(true);
  });

  it("reports a committed removal separately from a failed list refresh and retries only the read", async () => {
    const s = store();
    vi.mocked(s.list).mockResolvedValueOnce({ entries: [entry], unavailableCount: 0 }).mockRejectedValueOnce(Error("read failed")).mockRejectedValueOnce(Error("read failed again"))
      .mockResolvedValue({ entries: [], unavailableCount: 0 });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    fireEvent.click(await screen.findByText("Manage passage"));
    const remove = screen.getByText("Remove"); remove.focus(); fireEvent.click(remove);
    expect((await screen.findByRole("alert")).textContent).toContain("Passage removed. The list could not refresh.");
    for (const label of ["Practice Now", "Edit Range / Settings", "Export Passage", "Export Rolodex"]) expect(screen.getByText(label)).toHaveProperty("disabled", true);
    expect(document.activeElement).toBe(remove);
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(remove); expect(s.remove).toHaveBeenCalledTimes(1);
    const retry = screen.getByText("Retry Load"); retry.focus(); fireEvent.click(retry);
    await waitFor(() => expect(retry.getAttribute("aria-disabled")).toBe("false"));
    expect(screen.getByRole("alert").textContent).toContain("Passage removed.");
    expect(document.activeElement).toBe(retry); fireEvent.click(retry);
    await screen.findByText("No passages in this view.");
    expect(screen.getByRole("status").textContent).toBe("Passage removed.");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(s.remove).toHaveBeenCalledTimes(1); expect(s.list).toHaveBeenCalledTimes(4);
  });

  it("keeps the failed opener focused and reloads a competing revision without replaying its write", async () => {
    const s = store();
    vi.mocked(s.save).mockRejectedValueOnce(Error("This passage changed in another tab. Reload before editing."));
    vi.mocked(s.list).mockResolvedValueOnce({ entries: [entry], unavailableCount: 0 })
      .mockResolvedValue({ entries: [{ ...entry, nickname: "Concurrent revision", revision: entry.revision + 1 }], unavailableCount: 0 });
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    fireEvent.click(await screen.findByText("Manage passage"));
    const pause = screen.getByText("Pause"); pause.focus(); fireEvent.click(pause);
    expect((await screen.findByRole("alert")).textContent).toContain("changed in another tab");
    expect(document.activeElement).toBe(pause); expect(screen.queryByRole("status")).toBeNull();
    const reload = screen.getByText("Reload passages"); reload.focus(); fireEvent.click(reload);
    await screen.findByRole("heading", { name: "Concurrent revision" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Manage passage Concurrent revision");
    expect(s.save).toHaveBeenCalledTimes(1);
  });

  it("preserves failed changes and retries the exact mutation", async () => {
    const s = store(), save = vi.fn<RolodexStore["save"]>().mockRejectedValueOnce(Error("Quota failed")).mockImplementation(async e => ({ entry: e, duplicate: false }));
    s.save = save;
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("Prioritize"); fireEvent.click(screen.getByText("Prioritize"));
    await screen.findByText("Quota failed");
    fireEvent.click(screen.getByText("Retry Rolodex Change"));
    await screen.findByText("Passage prioritized.");
    expect(save.mock.calls[1]![0]).toBe(save.mock.calls[0]![0]);
  });
  it("requires explicit confirmation before removal", async () => {
    const s = store(), confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    await screen.findByText("Remove"); fireEvent.click(screen.getByText("Remove"));
    expect(s.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true); fireEvent.click(screen.getByText("Remove"));
    await waitFor(() => expect(s.remove).toHaveBeenCalledWith(entry.id, entry.revision));
  });
  it("shows preserved unreadable records without fabricating entries", async () => {
    const s = store(); s.list = async () => ({ entries: [], unavailableCount: 1 });
    render(<RolodexLibrary sources={[]} store={s} onExit={vi.fn()} />);
    expect(await screen.findByText(/1 corrupt or unsupported records/)).toBeTruthy();
    expect(screen.queryByText("Practice Now")).toBeNull();
  });
});
