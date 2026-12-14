import { resetPracticePreferences } from "./lib/practice-preferences";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, useState } from "react";

import App from "./App";
import { version } from "../package.json";
import { RUNNING_BUILD } from "./lib/build-identity";
import { useAppMidiInput } from "./hooks/use-app-midi-input";
import { APP_UPDATES } from "./features/app-update/app-updates";
import { APP_UPDATE_STORAGE_KEY } from "./features/app-update/app-update-storage";
import type { PwaUpdateController, PwaUpdateSnapshot } from "./lib/pwa/register-service-worker";

const appStyles = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

beforeEach(() => {
  const newest = APP_UPDATES.at(-1)!;
  localStorage.setItem(APP_UPDATE_STORAGE_KEY, JSON.stringify({ id: newest.id, sequence: newest.sequence }));
});

afterEach(() => {
  cleanup();
  resetPracticePreferences();
  localStorage.removeItem(APP_UPDATE_STORAGE_KEY);
  Reflect.deleteProperty(navigator, "requestMIDIAccess");
});

type SessionProps = Readonly<{
  isFocusMode: boolean;
  onToggleFocusMode: () => void;
}>;

const appMidiNotes: string[] = [];
const audioDeparture = vi.hoisted(() => ({ guard: vi.fn(() => false) }));

function TestSession({
  isFocusMode,
  label,
  onToggleFocusMode,
}: SessionProps & Readonly<{ label: string }>) {
  const midi = useAppMidiInput({ onNotePlayed: (midiNumber) => appMidiNotes.push(`${label}:${midiNumber}`) });
  const [failed, setFailed] = useState(false);
  if (failed) throw Error("Test feature failure");
  return (
    <div>
      <button onClick={() => setFailed(true)}>Fail test feature</button>
      <span>{label}</span>
      <span>{midi.status}:{midi.deviceName}</span>
      <button onClick={() => void midi.connectMidi()} type="button">Connect test MIDI</button>
      <button onClick={onToggleFocusMode} type="button">
        {isFocusMode ? "Exit Focus Staff" : "Focus Staff"}
      </button>
    </div>
  );
}

vi.mock("./features/freeplay/freeplay-session", () => ({
  default: (props: SessionProps) => <TestSession {...props} label="Free Play session" />,
}));

vi.mock("./features/flashcards/components/flashcard-session", () => ({
  default: (props: SessionProps) => <TestSession {...props} label="Flashcard session" />,
}));

vi.mock("./features/sequences/components/sequence-session", () => ({
  default: (props: SessionProps) => <TestSession {...props} label="Sequence session" />,
}));

vi.mock("./features/ear-training/components/ear-training-session", () => ({
  default: () => <div>Ear Training session</div>,
}));

vi.mock("./features/staff-builder/components/staff-builder-session", () => ({
  default: function MockStaffBuilder({ destination, microphoneAvailable, onAudioGuardChange }: { destination: string; microphoneAvailable: boolean; onAudioGuardChange?: (guard: (() => boolean) | null) => void }) {
    useEffect(() => () => onAudioGuardChange?.(null), [onAudioGuardChange]);
    return <div className="staff-builder-study-view" data-microphone-available={microphoneAvailable}>{destination === "piece-library" ? "Saved pieces workspace" : destination === "piano-rolodex" ? "Saved passages workspace" : "Staff Builder Study View"}<button onClick={() => onAudioGuardChange?.(audioDeparture.guard)} type="button">Register recording guard</button></div>;
  },
}));

vi.mock("./features/melody/components/melody-session", () => ({
  default: () => <TestSession isFocusMode={false} label="Melody session" onToggleFocusMode={() => undefined} />,
}));

vi.mock("./features/practice-session/components/practice-session-builder", () => ({
  default: function MockPracticeSessionBuilder({ active, onActiveRunChange }: { active: boolean; onActiveRunChange?: (active: boolean) => void }) {
    const [edited, setEdited] = useState(false);
    return <div><span>Practice Sessions builder</span><button onClick={() => setEdited(true)} type="button">{edited ? "Unsaved edit retained" : "Unsaved builder control"}</button><span>{active ? "Builder active" : "Builder inactive"}</span><button onClick={() => onActiveRunChange?.(true)} type="button">Start hosted test run</button><button onClick={() => onActiveRunChange?.(false)} type="button">End hosted test run</button></div>;
  },
}));

vi.mock("./components/midi/midi-diagnostic", () => ({
  default: () => <div>MIDI Diagnostic viewer</div>,
}));

describe("Remembered startup destination", () => {
  it("restores navigation after a Focus Staff crash while retaining the hidden practice owner", async () => {
    render(<App />, { onCaughtError: () => {} });
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    click("Practice Sessions"); fireEvent.click(await screen.findByRole("button", { name: "Unsaved builder control" })); click("Start hosted test run");
    click("Free Play"); click("Focus Staff"); click("Fail test feature");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Free Play encountered an error" }));
    fireEvent.keyDown(window, { key: "f" });
    expect(screen.getByRole("navigation", { name: "Prelude modes" })).toBeTruthy();
    click("Open Flashcards");
    expect(await screen.findByText("Flashcard session")).toBeTruthy();
    click("Piece Library");
    expect((await screen.findByText("Saved pieces workspace")).getAttribute("data-microphone-available")).toBe("false");
    click("Practice Sessions");
    expect(screen.getByText("Unsaved edit retained")).toBeTruthy();
    click("Free Play"); expect(screen.getByText("Free Play session")).toBeTruthy();
  });

  it("shows a quiet storage notice after a guarded preference write and clears it on reset", async () => {
    localStorage.setItem("prelude-practice-setup-destination", "unreadable");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Melody" }));
    const status = screen.getByRole("status", { name: "Practice preference storage" });
    expect(status.textContent).toContain("Reset practice preferences in Settings");
    expect(await screen.findByText("Melody session")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset practice preferences" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    expect(status.textContent).toBe("");
    expect(await screen.findByText("Melody session")).toBeTruthy();
  });
  it.each([["Flashcards", "Flashcard session"], ["Sequences", "Sequence session"]])("waits for Start before mounting restored %s", async (label, session) => {
    const first = render(<App />);
    expect(screen.getByText("Free Play session")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(await screen.findByText(session)).toBeTruthy();
    first.unmount();
    render(<App />);
    expect(screen.getByRole("heading", { name: label })).toBeTruthy();
    expect(screen.queryByText(session)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: `Start ${label}` }));
    expect(await screen.findByText(session)).toBeTruthy();
  });

  it("preserves guarded navigation and reopens the library after editing", async () => {
    const first = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Register recording guard" }));
    fireEvent.click(screen.getByRole("button", { name: "Sequences" }));
    first.unmount();
    render(<App />);
    expect(await screen.findByText("Saved pieces workspace")).toBeTruthy();
    expect(screen.queryByText("Staff Builder Study View")).toBeNull();
  });
});

describe("App focus mode", () => {
  it.each([["Piece Library", "Saved pieces workspace"], ["Piano Rolodex", "Saved passages workspace"]])("opens %s directly and honors its departure guard", async (label, content) => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start hosted test run" }));
    const link = screen.getByRole("button", { name: label });
    fireEvent.click(link);
    expect(link.getAttribute("aria-pressed")).toBe("true");
    expect((await screen.findByText(content)).getAttribute("data-microphone-available")).toBe("false");
    fireEvent.click(await screen.findByRole("button", { name: "Register recording guard" }));
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    expect(link.getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByText(content)).toBeTruthy();
  });
  it("opens Exports settings without remounting the feature or retained builder, preserving recording guard ownership", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Settings" }), { key: "f" });
    expect(screen.getByRole("navigation", { name: "Prelude modes" }).hidden).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unsaved builder control" }));
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Register recording guard" }));
    const host=screen.getByText("Staff Builder Study View").closest("div");
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByRole("dialog", { name: "Settings" })).toBeTruthy();
    expect(screen.getByText("Staff Builder Study View").closest("div")).toBe(host);
    fireEvent.click(screen.getByRole("button", { name: "Close Settings" }));
    expect(screen.getByText("Unsaved edit retained")).toBeTruthy();
    audioDeparture.guard.mockClear(); fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(audioDeparture.guard).toHaveBeenCalledOnce(); expect(await screen.findByText("Staff Builder Study View")).toBeTruthy();
    audioDeparture.guard.mockClear();
  });
  it("excludes Improv while the retained hosted Practice Session is active", async () => {
    // Await the actual lazy module; cold feature compilation is not an exclusion timeout.
    await import("./features/improv/components/improv-workspace");
    render(<App />); fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start hosted test run" })); fireEvent.click(screen.getByRole("button", { name: "Improv" }));
    expect(await screen.findByText(/Finish or end the active Practice Session/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start Take" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" })); expect(screen.getByText("Practice Sessions builder")).toBeTruthy();
  });
  it("guards top-level mode changes while temporary performance audio belongs to Staff Builder", async () => {
    audioDeparture.guard.mockReturnValue(false);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Register recording guard" }));
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(await screen.findByText("Staff Builder Study View")).toBeTruthy();
    expect(audioDeparture.guard).toHaveBeenCalledTimes(1);
    audioDeparture.guard.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(screen.getByText("Free Play session")).toBeTruthy();
    audioDeparture.guard.mockReset();
    audioDeparture.guard.mockReturnValue(false);
  });
  it("mounts first-use What's New without allowing its keys to change the background mode", () => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function(this: HTMLDialogElement) { this.setAttribute("open", ""); } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function(this: HTMLDialogElement) { this.removeAttribute("open"); } });
    try {
      localStorage.removeItem(APP_UPDATE_STORAGE_KEY);
      render(<App />);
      const modal = screen.getByRole("dialog", { name: "What's New in Prelude" });
      fireEvent.keyDown(modal, { key: "f" });
      expect(screen.getByRole("navigation", { name: "Prelude modes" }).hidden).toBe(false);
      fireEvent.keyDown(modal, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Free Play" }));
    } finally {
      cleanup(); Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal"); Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    }
  });
  it("keeps the hidden Practice Session host and current feature mounted when updates arrive or are deferred", async () => {
    let snapshot: PwaUpdateSnapshot = { updateId: 0, available: false, activated: false, updating: false, error: null };
    const listeners = new Set<() => void>();
    const controller: PwaUpdateController = { getSnapshot: () => snapshot, subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, requestReload: vi.fn(async () => {}), checkForUpdates: vi.fn(async () => {}), dispose: vi.fn() };
    render(<App pwaUpdate={controller} />);
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Unsaved builder control" }));
    const edited = screen.getByRole("button", { name: "Unsaved edit retained" });
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    const practiceControl = screen.getByRole("button", { name: "Focus Staff" });
    act(() => { snapshot = { ...snapshot, updateId: 1, available: true }; listeners.forEach((listener) => listener()); });
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    act(() => { snapshot = { ...snapshot, activated: true }; listeners.forEach((listener) => listener()); });
    expect(screen.getByRole("button", { name: "Focus Staff" })).toBe(practiceControl);
    expect(screen.getByRole("button", { name: "Update ready" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    expect(screen.getByRole("button", { name: "Unsaved edit retained" })).toBe(edited);
    expect(controller.requestReload).not.toHaveBeenCalled();
  });
  it("keeps the tuner standalone and blocks capture while a hidden hosted run remains active", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start hosted test run" }));
    fireEvent.click(screen.getByRole("button", { name: "Chromatic Tuner" }));
    expect(await screen.findByRole("heading", { name: "Chromatic Tuner" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start Listening" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(screen.getByRole("button", { name: "End hosted test run" }));
    fireEvent.click(screen.getByRole("button", { name: "Chromatic Tuner" }));
    expect(screen.getByRole("button", { name: "Start Listening" }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(screen.queryByRole("heading", { name: "Chromatic Tuner" })).toBeNull();
  });
  it("passes the same hosted-run exclusion to acoustic Piece Practice through Staff Builder", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start hosted test run" }));
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    expect((await screen.findByText("Staff Builder Study View")).getAttribute("data-microphone-available")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    fireEvent.click(screen.getByRole("button", { name: "End hosted test run" }));
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder" }));
    expect((await screen.findByText("Staff Builder Study View")).getAttribute("data-microphone-available")).toBe("true");
  });
  it("keeps one connected MIDI lifecycle while routing attacks only to the active top-level mode", async () => {
    appMidiNotes.length = 0;
    let messageListener: ((event: MIDIMessageEvent) => void) | null = null;
    const input = {
      name: "Persistent Keys",
      addEventListener: vi.fn((type: string, listener: EventListenerOrEventListenerObject) => {
        if (type === "midimessage") messageListener = listener as (event: MIDIMessageEvent) => void;
      }),
      removeEventListener: vi.fn(),
    } as unknown as MIDIInput;
    const access = {
      inputs: new Map([["keys", input]]),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as MIDIAccess;
    const requestMIDIAccess = vi.fn(async () => access);
    Object.defineProperty(navigator, "requestMIDIAccess", { configurable: true, value: requestMIDIAccess });

    render(<App />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Connect test MIDI" })); });
    expect(await screen.findByText("connected:Persistent Keys")).toBeTruthy();
    expect(requestMIDIAccess).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Sequences" }));
    expect(await screen.findByText("connected:Persistent Keys")).toBeTruthy();
    act(() => messageListener?.({ data: Uint8Array.from([0x90, 60, 100]) } as MIDIMessageEvent));
    expect(appMidiNotes).toEqual(["Sequence session:60"]);

    fireEvent.click(screen.getByRole("button", { name: "Ear Training" }));
    await screen.findByText("Ear Training session");
    act(() => messageListener?.({ data: Uint8Array.from([0x90, 62, 100]) } as MIDIMessageEvent));
    expect(appMidiNotes).toEqual(["Sequence session:60"]);
    fireEvent.click(screen.getByRole("button", { name: "Flashcards" }));
    expect(await screen.findByText("connected:Persistent Keys")).toBeTruthy();
    act(() => messageListener?.({ data: Uint8Array.from([0x90, 64, 100]) } as MIDIMessageEvent));
    expect(appMidiNotes).toEqual(["Sequence session:60", "Flashcard session:64"]);
    expect(requestMIDIAccess).toHaveBeenCalledTimes(1);
    expect(input.addEventListener).toHaveBeenCalledTimes(1);
  });

  it("orders modes with compact visual labels and full accessible names", async () => {
    render(<App />);
    const navigation = screen.getByRole("navigation", { name: "Prelude modes" });
    expect(within(navigation).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent?.trim())).toEqual([
      "Free Play", "Daily Fundamentals", "Scales & Technique", "Piece Library", "Piano Rolodex", "Improv", "Staff Builder", "Practice Sessions", "Flashcards", "Sequences", "Ear Training", "Melody", "Chromatic Tuner", "MIDI Diagnostic", "MIDI piano", "Settings",
    ]);
    expect(within(screen.getByRole("button", { name: "Staff Builder" })).getByText("Staff")).toBeTruthy();
    expect(within(screen.getByRole("button", { name: "Ear Training" })).getByText("Ear")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Flashcards" }).classList.contains("prelude-mode-group-start")).toBe(true);
    expect(screen.getByRole("button", { name: "Free Play" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Sequences" }));
    expect(await screen.findByText("Sequence session")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sequences" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("exposes the package version in the persistent mode navigation", () => {
    render(<App />);
    const navigation = screen.getByRole("navigation", { name: "Prelude modes" });
    const versionLabel = within(navigation).getByLabelText(`Prelude v${version}`);
    expect(versionLabel.textContent).toBe(`Prelude v${version}`);
    expect(versionLabel.getAttribute("title")).toBe(`Prelude v${version}`);
    const diagnostic = within(navigation).getByLabelText("Running build");
    expect(diagnostic.textContent).toBe(`${RUNNING_BUILD.label}. ${RUNNING_BUILD.detail}`);
    expect(diagnostic.getAttribute("title")).toBe(RUNNING_BUILD.detail);
    const details = diagnostic.closest("details")!;
    expect(details.open).toBe(false);
    fireEvent.click(within(details).getByText("Build details"));
    expect(details.open).toBe(true);
  });

  it("shares focus state between the visible control and keyboard shortcut", () => {
    render(<App />);

    const modeNavigation = screen.getByRole("button", {
      name: "Free Play",
    }).parentElement;

    fireEvent.click(screen.getByRole("button", { name: "Focus Staff" }));

    expect(modeNavigation?.hidden).toBe(true);
    expect(
      screen.getByRole("button", { name: "Exit Focus Staff" }),
    ).toBeTruthy();

    fireEvent.keyDown(window, { key: "f" });

    expect(modeNavigation?.hidden).toBe(false);
    expect(screen.getByRole("button", { name: "Focus Staff" })).toBeTruthy();
  });

  it("mounts Ear Training as a fourth mode and suppresses Focus Staff", async () => {
    render(<App />);

    const modeNavigation = screen.getByRole("button", {
      name: "Free Play",
    }).parentElement;

    fireEvent.click(screen.getByRole("button", { name: "Focus Staff" }));

    expect(screen.getByRole("button", { name: "Exit Focus Staff" })).toBeTruthy();
    expect(modeNavigation?.hidden).toBe(true);

    fireEvent.click(
      screen.getByRole("button", { name: "Ear Training", hidden: true }),
    );

    expect(await screen.findByText("Ear Training session")).toBeTruthy();
    expect(modeNavigation?.hidden).toBe(false);
    expect(screen.queryByRole("button", { name: "Exit Focus Staff" })).toBeNull();

    fireEvent.keyDown(window, { key: "f" });

    expect(await screen.findByText("Ear Training session")).toBeTruthy();
    expect(modeNavigation?.hidden).toBe(false);
    expect(screen.queryByRole("button", { name: "Exit Focus Staff" })).toBeNull();
  });

  it("mounts Staff Builder as a fifth mode, exits Focus Staff, and suppresses F", async () => {
    render(<App />);
    const modeNavigation = screen.getByRole("button", { name: "Free Play" }).parentElement;
    fireEvent.click(screen.getByRole("button", { name: "Focus Staff" }));
    fireEvent.click(screen.getByRole("button", { name: "Staff Builder", hidden: true }));
    expect(await screen.findByText("Staff Builder Study View")).toBeTruthy();
    expect(modeNavigation?.hidden).toBe(false);
    expect(appStyles).toMatch(/body:has\(\.staff-builder-study-view\) \.prelude-mode-nav\s*\{\s*visibility: hidden;/);
    fireEvent.keyDown(window, { key: "f" });
    expect(modeNavigation?.hidden).toBe(false);
    expect(screen.queryByRole("button", { name: "Exit Focus Staff" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(screen.getByText("Free Play session")).toBeTruthy();
  });

  it("mounts Melody as a sixth mode without changing adjacent modes", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Melody" }));
    expect(await screen.findByText("Melody session")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sequences" }));
    expect(await screen.findByText("Sequence session")).toBeTruthy();
  });

  it("mounts MIDI Diagnostic as an ordinary mode and unmounts it when leaving", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "MIDI Diagnostic" }));
    expect(await screen.findByText("MIDI Diagnostic viewer")).toBeTruthy();
    expect(screen.getByRole("button", { name: "MIDI Diagnostic" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Free Play" }));
    expect(screen.queryByText("MIDI Diagnostic viewer")).toBeNull();
  });

  it("mounts the Practice Sessions builder on first entry and retains it hidden on departure", async () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: "Unsaved builder control" })).toBeNull();
    expect(screen.queryByText("Practice Sessions builder")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    expect(await screen.findByRole("button", { name: "Unsaved builder control" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Unsaved builder control" }));
    expect(screen.getByText("Builder active")).toBeTruthy();
    expect(screen.queryByText("Free Play session")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sequences" }));
    expect(screen.queryByRole("button", { name: "Unsaved builder control" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unsaved edit retained" })).toBeNull();
    expect(screen.getByText("Builder inactive")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Practice Sessions" }));
    expect(screen.getByRole("button", { name: "Unsaved edit retained" })).toBeTruthy();
  });
});
