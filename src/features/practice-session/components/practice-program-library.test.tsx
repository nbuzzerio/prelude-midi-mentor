import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeImprovIndexedDb } from "../../improv/persistence/improv-indexeddb-fake";
import { WEEKLY_PROGRAM_EXAMPLE, createPracticeProgramLlmSpecification } from "../import/practice-program-specification";
import { IndexedDbPracticePrograms } from "../persistence/practice-program-indexeddb";
import { validatePracticeProgram } from "../practice-program-validation";
import PracticeProgramLibrary from "./practice-program-library";
import PracticeProgramImportDialog from "./practice-program-import-dialog";
import WeeklyPracticeGuideDialog from "./weekly-practice-guide-dialog";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function fixture() { const fake = new FakeImprovIndexedDb(); return { fake, createStore: () => new IndexedDbPracticePrograms(fake.factory) }; }
function paste(value: unknown = WEEKLY_PROGRAM_EXAMPLE) { fireEvent.change(screen.getByRole("textbox", { name: "Weekly program JSON" }), { target: { value: JSON.stringify(value) } }); }
async function preview() { fireEvent.click(screen.getByRole("button", { name: "Validate and preview" })); await screen.findByRole("heading", { name: "Flexible foundations" }); }

describe("weekly program foundation interface", () => {
  it("previews without saving, explicitly saves and reads immutable definitions after remount", async () => {
    const { createStore } = fixture(); const first = render(<PracticeProgramLibrary createStore={createStore} />);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste(); await preview();
    expect(await createStore().list()).toEqual([]); expect(screen.queryByRole("button", { name: /Start Weekly/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save program" })); await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toContain("Saved"); first.unmount(); render(<PracticeProgramLibrary createStore={createStore} />);
    fireEvent.click(screen.getByRole("button", { name: "View saved programs" })); fireEvent.click(await screen.findByRole("button", { name: "Flexible foundations · Revision 1" }));
    expect(await screen.findByRole("heading", { name: "Flexible foundations" })).toBeTruthy(); expect(screen.getByRole("combobox", { name: "Saved revision" })).toBeTruthy();
  });
  it("offers Close while saving and publishes the acknowledged revision after Escape", async () => {
    const { createStore, fake } = fixture(); render(<PracticeProgramLibrary createStore={createStore} />);
    const opener = screen.getByRole("button", { name: "Import Weekly Program" });
    opener.focus(); fireEvent.click(opener); paste(); await preview();
    const hold = fake.holdNextCommit();
    fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    await waitFor(() => expect(hold.ready()).toBe(true));
    const dialog = screen.getByRole("dialog");
    const label = within(dialog).getAllByRole("button").at(-1)?.textContent;
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(document.activeElement).toBe(opener);
    await act(async () => hold.release());
    await waitFor(async () => expect(await createStore().list()).toHaveLength(1));
    expect(label).toBe("Close");
    expect(await screen.findByRole("button", { name: "Flexible foundations · Revision 1" })).toBeTruthy();
  });

  it.each(["success", "failure"])("reopens the single pending save and recovers after a closed-dialog %s", async outcome => {
    const { createStore, fake } = fixture(), store = createStore(), save = vi.spyOn(store, "save");
    const previous = validatePracticeProgram({ ...WEEKLY_PROGRAM_EXAMPLE, programId: "other-program", title: "Other program" });
    if (!previous.ok) throw Error("fixture");
    await store.save(previous.value, null); save.mockClear();
    render(<PracticeProgramLibrary createStore={() => store} />);
    const opener = screen.getByRole("button", { name: "Import Weekly Program" });
    opener.focus(); fireEvent.click(opener); paste(); await preview();
    const hold = fake.holdNextCommit(), submit = screen.getByRole("button", { name: "Save program" });
    submit.focus(); fireEvent.click(submit); fireEvent.click(submit);
    await waitFor(() => expect(hold.ready()).toBe(true));
    expect(screen.getByRole("status").textContent).toContain("save will continue");
    const close = screen.getByRole("button", { name: "Close" }); expect(document.activeElement).toBe(close);
    fireEvent.click(close); expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    expect(screen.getByRole("textbox")).toHaveProperty("value", JSON.stringify(WEEKLY_PROGRAM_EXAMPLE));
    expect(screen.getByRole("button", { name: "Save program" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    const guide = screen.getByRole("button", { name: "Weekly Program AI Guide" });
    guide.focus();
    if (outcome === "failure") fake.commitError = "QuotaExceededError";
    await act(async () => hold.release());
    expect(save).toHaveBeenCalledTimes(1);
    if (outcome === "failure") {
      expect((await screen.findByRole("alert")).textContent).toContain("retained definition");
      expect(document.activeElement).toBe(guide);
      expect((await createStore().list()).map(p => p.program)).toEqual([previous.value.program]);
      opener.focus(); fireEvent.click(opener);
      expect(screen.getByRole("textbox")).toHaveProperty("value", JSON.stringify(WEEKLY_PROGRAM_EXAMPLE));
      expect(screen.getByRole("button", { name: "Save program" })).toHaveProperty("disabled", true);
      await preview(); fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    }
    expect(await screen.findByRole("button", { name: "Flexible foundations · Revision 1" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Loading definitions…")).toBeNull());
    expect(screen.getByRole("status").textContent).toContain("Saved");
    expect(document.activeElement).toBe(outcome === "success" ? guide : opener);
    expect((await createStore().list()).map(p => p.programId)).toEqual(["other-program", "piano-foundations"]);
    expect(await createStore().revisions("piano-foundations")).toHaveLength(1);
  });
  it("keeps successive imports selectable while practice uses the latest acknowledged revision", async () => {
    const { createStore } = fixture(), store = createStore();
    const first = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE);
    if (!first.ok) throw Error("fixture");
    await store.save(first.value, null);
    render(<PracticeProgramLibrary createStore={() => store} />);
    fireEvent.click(screen.getByText("View saved programs"));
    fireEvent.click(await screen.findByRole("button", { name: /Flexible foundations .* Revision 1/ }));
    const selector = await screen.findByRole("combobox", { name: "Saved revision" });
    for (const revision of [2, 3]) {
      fireEvent.click(screen.getByText("Import Weekly Program"));
      paste({ ...WEEKLY_PROGRAM_EXAMPLE, revision, instructions: "Instructions " + revision });
      const dialog = within(screen.getByRole("dialog"));
      fireEvent.click(dialog.getByText("Validate and preview"));
      fireEvent.click(await dialog.findByRole("checkbox"));
      fireEvent.click(dialog.getByText("Save program"));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      if (revision === 2) fireEvent.change(selector, { target: { value: "2" } });
    }
    expect(within(selector).getAllByRole("option").map(el => el.textContent)).toEqual(["Revision 1", "Revision 2", "Revision 3"]);
    expect(selector).toHaveProperty("value", "2");
    for (const revision of [3, 2]) {
      fireEvent.change(selector, { target: { value: String(revision) } });
      expect(within(screen.getByRole("region", { name: "Weekly program definition" })).getByText("Instructions " + revision)).toBeTruthy();
    }
    fireEvent.click(screen.getByText("Practice current revision"));
    expect((await screen.findByRole("heading", { name: "Manual V2 practice" })).parentElement?.textContent).toContain("Revision 3");
  });

  it("launches the revision another writer committed between the listing and history reads", async () => {
    const { createStore } = fixture(), reader = createStore(), writer = createStore();
    const first = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE);
    const second = validatePracticeProgram({ ...WEEKLY_PROGRAM_EXAMPLE, revision: 2 });
    if (!first.ok || !second.ok) throw Error("fixture");
    await writer.save(first.value, null);
    render(<PracticeProgramLibrary createStore={() => reader} />);
    fireEvent.click(screen.getByText("View saved programs"));
    const program = await screen.findByText("Flexible foundations · Revision 1");
    const revisions = reader.revisions.bind(reader);
    vi.spyOn(reader, "revisions").mockImplementationOnce(async id => {
      await writer.save(second.value, 1, true);
      return revisions(id);
    });
    fireEvent.click(program);
    const selector = await screen.findByRole("combobox", { name: "Saved revision" });
    expect(within(selector).getAllByRole("option").map(option => option.textContent)).toEqual(["Revision 1", "Revision 2"]);
    selector.focus(); fireEvent.change(selector, { target: { value: "1" } });
    expect(document.activeElement).toBe(selector);
    expect(selector).toHaveProperty("value", "1");
    fireEvent.click(screen.getByText("Practice current revision"));
    expect((await screen.findByRole("heading", { name: "Manual V2 practice" })).parentElement?.textContent).toContain("Flexible foundations · Revision 2");
    expect(program.textContent).toContain("Revision 2");
    writer.close();
  });

  it.each(["first load", "same program", "different program"])("keeps acknowledged revisions through a delayed history read (%s)", async initial => {
    const { createStore } = fixture(), store = createStore();
    const first = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE);
    const other = validatePracticeProgram({ ...WEEKLY_PROGRAM_EXAMPLE, programId: "other", title: "Other program" });
    if (!first.ok || !other.ok) throw Error("fixture");
    await store.save(first.value, null);
    await store.save(other.value, null);
    render(<PracticeProgramLibrary createStore={() => store} />);
    fireEvent.click(screen.getByText("View saved programs"));
    const program = await screen.findByText("Flexible foundations · Revision 1");
    if (initial !== "first load") {
      fireEvent.click(initial === "same program" ? program : screen.getByText("Other program · Revision 1"));
      await screen.findByRole("combobox", { name: "Saved revision" });
    }
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const revisions = store.revisions.bind(store);
    let captured!: () => void;
    const snapshotReady = new Promise<void>(resolve => { captured = resolve; });
    vi.spyOn(store, "revisions").mockImplementationOnce(async id => {
      const snapshot = await revisions(id);
      captured(); await pending;
      return snapshot;
    });
    fireEvent.click(program);
    await snapshotReady;
    const opener = screen.getByRole("button", { name: "Import Weekly Program" });
    const list = vi.spyOn(store, "list");
    for (const revision of [2, 3]) {
      fireEvent.click(opener); paste({ ...WEEKLY_PROGRAM_EXAMPLE, revision, instructions: "Imported revision " + revision });
      const dialog = within(screen.getByRole("dialog"));
      fireEvent.click(dialog.getByText("Validate and preview"));
      fireEvent.click(await dialog.findByRole("checkbox"));
      fireEvent.click(dialog.getByText("Save program"));
      await screen.findByText("Flexible foundations · Revision " + revision);
      await waitFor(() => expect(list).toHaveBeenCalledTimes(revision - 1));
      await expect(list.mock.results.at(-1)!.value).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ programId: first.value.programId, revision })]));
      if (initial === "same program" && revision === 2) {
        fireEvent.change(screen.getByLabelText("Saved revision"), { target: { value: "2" } });
      }
      if (initial === "different program") {
        expect(within(screen.getByLabelText("Saved revision")).getAllByRole("option")).toHaveLength(1);
        expect(screen.getByRole("heading", { name: "Other program" })).toBeTruthy();
      }
    }
    opener.focus();
    await act(async () => release());
    const selector = screen.getByRole("combobox", { name: "Saved revision" });
    expect(document.activeElement).toBe(opener);
    expect(within(selector).getAllByRole("option").map(option => option.textContent)).toEqual(["Revision 1", "Revision 2", "Revision 3"]);
    expect(selector).toHaveProperty("value", initial === "same program" ? "2" : "1");
    for (const revision of [3, 2, 1]) {
      fireEvent.change(selector, { target: { value: String(revision) } });
      const detail = within(screen.getByRole("region", { name: "Weekly program definition" }));
      expect(detail.getByRole("heading", { name: "Flexible foundations" })).toBeTruthy();
      if (revision > 1) expect(detail.getByText("Imported revision " + revision)).toBeTruthy();
    }
    fireEvent.click(screen.getByText("Practice current revision"));
    expect((await screen.findByRole("heading", { name: "Manual V2 practice" })).parentElement?.textContent).toContain("Flexible foundations · Revision 3");
    fireEvent.click(screen.getByText("Back to definitions"));
    fireEvent.click(screen.getByText("Other program · Revision 1"));
    await screen.findByRole("heading", { name: "Other program" });
    expect(within(screen.getByLabelText("Saved revision")).getAllByRole("option")).toHaveLength(1);
  });

  it.each([false, true])("reconciles a newer commit while preserving the viewed revision and focus (switch programs %s)", async switchProgram => {
    const { createStore } = fixture(), store = createStore();
    for (const input of [WEEKLY_PROGRAM_EXAMPLE, { ...WEEKLY_PROGRAM_EXAMPLE, programId: "other", title: "Other program" }]) {
      const parsed = validatePracticeProgram(input); if (!parsed.ok) throw Error("fixture");
      await store.save(parsed.value, null);
    }
    render(<PracticeProgramLibrary createStore={() => store} />);
    fireEvent.click(screen.getByText("View saved programs"));
    fireEvent.click(await screen.findByText("Flexible foundations · Revision 1"));
    await screen.findByRole("combobox", { name: "Saved revision" });
    const opener = screen.getByRole("button", { name: "Import Weekly Program" });
    opener.focus(); fireEvent.click(opener); paste({ ...WEEKLY_PROGRAM_EXAMPLE, revision: 2 });
    fireEvent.click(screen.getByText("Validate and preview"));
    fireEvent.click(await within(screen.getByRole("dialog")).findByRole("checkbox"));
    // Hold the save before it acquires a transaction so independent reads can complete.
    const commit = store.save.bind(store);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    vi.spyOn(store, "save").mockImplementation(async (...args) => { await gate; return commit(...args); });
    fireEvent.click(screen.getByText("Save program")); fireEvent.click(screen.getByText("Close"));
    fireEvent.click(opener); expect(screen.getByRole("textbox")).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByText("Close"));
    if (switchProgram) {
      fireEvent.click(screen.getByText("Other program · Revision 1"));
      await screen.findByRole("heading", { name: "Other program" });
    }
    const selector = screen.getByRole("combobox", { name: "Saved revision" });
    selector.focus();
    vi.spyOn(store, "list").mockRejectedValueOnce(Error("Refresh unavailable"));
    await act(async () => release());
    await screen.findByText("Refresh unavailable");
    expect(screen.getByText("Flexible foundations · Revision 2")).toBeTruthy();
    expect(document.activeElement).toBe(selector);
    expect(selector).toHaveProperty("value", "1");
    expect(within(selector).getAllByRole("option")).toHaveLength(switchProgram ? 1 : 2);
    fireEvent.click(screen.getByText("Practice current revision"));
    expect((await screen.findByRole("heading", { name: "Manual V2 practice" })).parentElement?.textContent).toContain(switchProgram ? "Other program · Revision 1" : "Flexible foundations · Revision 2");
  });

  it("distinguishes a committed import from a failed listing and keeps the program available", async () => {
    const { createStore } = fixture(), store = createStore();
    vi.spyOn(store, "list").mockRejectedValueOnce(Error("Program listing unavailable."));
    render(<PracticeProgramLibrary createStore={() => store} />);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste(); await preview();
    fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Program listing unavailable");
    expect(screen.getByRole("status").textContent).toContain("Saved");
    fireEvent.click(screen.getByRole("button", { name: "Flexible foundations · Revision 1" }));
    expect(await screen.findByRole("combobox", { name: "Saved revision" })).toBeTruthy();
    expect(await store.revisions("piano-foundations")).toHaveLength(1);
  });

  it("keeps Cancel unsaved and restores the import trigger focus", async () => {
    const { createStore } = fixture(); render(<PracticeProgramLibrary createStore={createStore} />);
    const trigger = screen.getByRole("button", { name: "Import Weekly Program" }); fireEvent.click(trigger); paste(); await preview();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" })); expect(await createStore().list()).toEqual([]); expect(document.activeElement).toBe(trigger);
  });
  it("rejects invalid JSON with field-level errors and disables saving", async () => {
    const { createStore } = fixture(); render(<PracticeProgramLibrary createStore={createStore} />);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste({ ...WEEKLY_PROGRAM_EXAMPLE, attempts: [] });
    fireEvent.click(screen.getByRole("button", { name: "Validate and preview" })); expect((await screen.findByRole("alert")).textContent).toContain("program.attempts");
    expect((screen.getByRole("button", { name: "Save program" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows identical imports as no-ops and rejects conflicting revisions", async () => {
    const { createStore } = fixture(); const parsed = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE); if (!parsed.ok) throw Error("fixture"); await createStore().save(parsed.value, null);
    render(<PracticeProgramLibrary createStore={createStore} />); fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste(); await preview();
    expect(screen.getByText(/identical revision is already saved/)).toBeTruthy(); expect((screen.getByRole("button", { name: "Save program" }) as HTMLButtonElement).disabled).toBe(true);
    paste({ ...WEEKLY_PROGRAM_EXAMPLE, title: "Conflicting content" }); fireEvent.click(screen.getByRole("button", { name: "Validate and preview" })); expect((await screen.findByRole("alert")).textContent).toContain("different content");
  });
  it("requires a newer-revision checkbox and offers earlier immutable definitions", async () => {
    const { createStore } = fixture(); const parsed = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE); if (!parsed.ok) throw Error("fixture"); await createStore().save(parsed.value, null);
    render(<PracticeProgramLibrary createStore={createStore} />); fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste({ ...WEEKLY_PROGRAM_EXAMPLE, revision: 2 }); await preview();
    const save = screen.getByRole("button", { name: "Save program" }) as HTMLButtonElement; expect(save.disabled).toBe(true);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("checkbox")); expect(save.disabled).toBe(false); fireEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull()); fireEvent.click(await screen.findByRole("button", { name: "Flexible foundations · Revision 2" }));
    const revisions = await screen.findByRole("combobox", { name: "Saved revision" }); expect(within(revisions).getAllByRole("option")).toHaveLength(2);
    fireEvent.change(revisions, { target: { value: "1" } }); expect(screen.getByText(/piano-foundations · Revision 1/)).toBeTruthy();
  });
  it("retains JSON after quota failure, requires fresh review and allows retry", async () => {
    const { createStore, fake } = fixture(); render(<PracticeProgramLibrary createStore={createStore} />); fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste(); await preview();
    fake.commitError = "QuotaExceededError"; fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    expect((await screen.findByRole("alert")).textContent).toContain("storage failed"); expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(JSON.stringify(WEEKLY_PROGRAM_EXAMPLE)); expect(await createStore().list()).toEqual([]);
    await preview(); fireEvent.click(screen.getByRole("button", { name: "Save program" })); await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("ignores stale review callbacks after cancellation/unmount", async () => {
    const { createStore } = fixture(); const store = createStore(); const parsed = validatePracticeProgram(WEEKLY_PROGRAM_EXAMPLE); if (!parsed.ok) throw Error("fixture");
    let resolve!: (value: Awaited<ReturnType<typeof store.review>>) => void;
    vi.spyOn(store, "review").mockImplementation(() => new Promise(done => { resolve = done; }));
    const onSubmit = vi.fn(); const view = render(<PracticeProgramImportDialog store={store} onClose={vi.fn()} onSubmit={onSubmit} />); paste(); fireEvent.click(screen.getByRole("button", { name: "Validate and preview" })); view.unmount();
    await act(async () => resolve({ kind: "new", currentRevision: null, candidate: parsed.value })); expect(onSubmit).not.toHaveBeenCalled(); expect(await createStore().list()).toEqual([]);
  });
  it("permits an explicitly requested transaction to finish after closing without a stale save callback", async () => {
    const { createStore, fake } = fixture(); const store = createStore(), list = vi.spyOn(store, "list");
    const view = render(<PracticeProgramLibrary createStore={() => store} />);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" }));
    paste(); await preview(); const hold = fake.holdNextCommit();
    fireEvent.click(screen.getByRole("button", { name: "Save program" }));
    await waitFor(() => expect(hold.ready()).toBe(true)); view.unmount();
    await act(async () => hold.release()); await waitFor(async () => expect(await createStore().list()).toHaveLength(1));
    expect(list).not.toHaveBeenCalled();
  });
  it("isolates Strict Mode store lifetimes and opens storage only on explicit user action", async () => {
    const { createStore, fake } = fixture(); const create = vi.fn(createStore); const view = render(<StrictMode><PracticeProgramLibrary createStore={create} /></StrictMode>);
    expect(create).toHaveBeenCalledTimes(2); expect(fake.openedNames).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Import Weekly Program" })); paste(); await preview(); fireEvent.click(screen.getByRole("button", { name: "Save program" })); await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    view.unmount(); expect(await createStore().list()).toHaveLength(1);
  });
  it("reads file text and rejects oversized files before reading", async () => {
    const { createStore } = fixture(); render(<PracticeProgramImportDialog store={createStore()} onClose={vi.fn()} onSubmit={vi.fn()} />);
    const file = new File(["{}"], "program.json", { type: "application/json" }); Object.defineProperty(file, "text", { value: async () => JSON.stringify(WEEKLY_PROGRAM_EXAMPLE) });
    fireEvent.change(screen.getByLabelText("Upload weekly program JSON"), { target: { files: [file] } }); await waitFor(() => expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toContain("piano-foundations")); await preview();
    const read = vi.fn(); const large = new File(["x".repeat(262145)], "large.json"); Object.defineProperty(large, "text", { value: read });
    fireEvent.change(screen.getByLabelText("Upload weekly program JSON"), { target: { files: [large] } }); expect((await screen.findByRole("alert")).textContent).toContain("256 KiB"); expect(read).not.toHaveBeenCalled();
  });
  it("copies the version-2 contract independently of legacy guidance", async () => {
    const writeText = vi.fn(async () => undefined); render(<WeeklyPracticeGuideDialog onClose={vi.fn()} writeText={writeText} version={2} />);
    expect(screen.getByRole("heading", { name: "Generate a weekly program with AI" })).toBeTruthy(); fireEvent.click(screen.getByRole("button", { name: "Copy for AI" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(createPracticeProgramLlmSpecification())); expect(screen.getByText(/using Import Weekly Program/)).toBeTruthy();
  });
});
