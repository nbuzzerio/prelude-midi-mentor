import { act, cleanup, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PracticeNote, PracticeTarget, SequenceTarget } from "@/types/practice";
import { SEQUENCE_DEFAULT_TIMING } from "@/lib/music/sequence-timing";

import MusicStaff from "./music-staff";

const mocks = vi.hoisted(() => ({
  renderGrandStaffHeldNotes: vi.fn(),
  renderPracticeTarget: vi.fn(),
  renderSequenceTarget: vi.fn(),
}));

vi.mock("@/lib/music/vexflow", () => ({
  renderGrandStaffHeldNotes: mocks.renderGrandStaffHeldNotes,
  renderPracticeTarget: mocks.renderPracticeTarget,
  renderSequenceTarget: mocks.renderSequenceTarget,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const B_FLAT: PracticeNote = { midiNumber: 70, name: "B♭", octave: 4 };
const C: PracticeNote = { midiNumber: 60, name: "C", octave: 4 };
const F_SHARP: PracticeNote = { midiNumber: 66, name: "F♯", octave: 4 };

const PRACTICE_TARGET: PracticeTarget = {
  clef: "treble",
  name: { primary: "C" },
  notes: [C],
};

const SEQUENCE_TARGET: SequenceTarget = {
  clef: "treble",
  name: { primary: "Ascending fifth" },
  steps: [
    { durationTicks: 480, notes: [C] },
    { durationTicks: 480, notes: [{ midiNumber: 67, name: "G", octave: 4 }] },
  ],
  timing: SEQUENCE_DEFAULT_TIMING,
};

describe("MusicStaff Free Play rendering", () => {
  it("reuses notation through presentation changes and remeasures once when its pending font settles", () => {
    const face = { family: "Bravura", status: "loading" };
    const fonts = Object.assign(new EventTarget(), { [Symbol.iterator]: () => [face].values() });
    const add = vi.spyOn(fonts, "addEventListener");
    const remove = vi.spyOn(fonts, "removeEventListener");
    const previous = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    try {
      const view = (mobile: boolean) => <StrictMode><MusicStaff practiceTarget={PRACTICE_TARGET} isMobilePlayMode={mobile} /></StrictMode>;
      const page = render(view(false));
      const count = mocks.renderPracticeTarget.mock.calls.length;
      page.rerender(view(true));
      expect(mocks.renderPracticeTarget).toHaveBeenCalledTimes(count);
      face.status = "loaded";
      act(() => { fonts.dispatchEvent(new Event("loadingdone")); });
      expect(mocks.renderPracticeTarget).toHaveBeenCalledTimes(count + 1);
      expect(remove.mock.calls).toEqual(add.mock.calls);
      page.unmount();
      face.status = "loading";
      render(view(false)).unmount();
      expect(remove.mock.calls).toEqual(add.mock.calls);
    } finally {
      if (previous) Object.defineProperty(document, "fonts", previous);
      else Reflect.deleteProperty(document, "fonts");
    }
  });
  it("forwards authoritative notes and a selected signature exactly", () => {
    render(
      <MusicStaff
        heldNotes={[B_FLAT]}
        keySignatureId="f-major"
        mode="freeplay"
      />,
    );

    expect(mocks.renderGrandStaffHeldNotes).toHaveBeenCalledWith(
      expect.any(HTMLDivElement),
      [B_FLAT],
      "f-major",
    );
    expect(
      screen.getByLabelText("Grand staff showing B♭4 (MIDI note 70)"),
    ).toBeTruthy();
  });

  it("forwards undefined for No Key", () => {
    render(<MusicStaff heldNotes={[C]} mode="freeplay" />);

    expect(mocks.renderGrandStaffHeldNotes).toHaveBeenCalledWith(
      expect.any(HTMLDivElement),
      [C],
      undefined,
    );
  });

  it("uses written sharp names and deterministic MIDI ordering in its label", () => {
    render(
      <MusicStaff heldNotes={[F_SHARP, C]} mode="freeplay" />,
    );

    expect(
      screen.getByLabelText(
        "Grand staff showing C4 (MIDI note 60), F♯4 (MIDI note 66)",
      ),
    ).toBeTruthy();
  });

  it("uses the empty Free Play wording", () => {
    render(<MusicStaff heldNotes={[]} mode="freeplay" />);

    expect(
      screen.getByLabelText("Grand staff showing no currently held notes"),
    ).toBeTruthy();
  });

  it("redraws when written notes or the signature changes", () => {
    const view = render(
      <MusicStaff heldNotes={[F_SHARP]} keySignatureId="g-major" mode="freeplay" />,
    );

    view.rerender(
      <MusicStaff heldNotes={[B_FLAT]} keySignatureId="f-major" mode="freeplay" />,
    );

    expect(mocks.renderGrandStaffHeldNotes).toHaveBeenCalledTimes(2);
    expect(mocks.renderGrandStaffHeldNotes).toHaveBeenLastCalledWith(
      expect.any(HTMLDivElement),
      [B_FLAT],
      "f-major",
    );
  });

  it("preserves the Free Play Focus Staff classes", () => {
    render(<MusicStaff heldNotes={[]} isFocusMode mode="freeplay" />);

    expect(
      screen.getByLabelText("Grand staff showing no currently held notes").className,
    ).toContain("music-staff-freeplay");
  });

  it("applies Free Play Mobile Play scaling only while active", () => {
    const view = render(<MusicStaff heldNotes={[]} mode="freeplay" />);
    const staff = screen.getByLabelText("Grand staff showing no currently held notes");
    expect(staff.className).not.toContain("scale-[300%]");

    view.rerender(<MusicStaff heldNotes={[]} isMobilePlayMode mode="freeplay" />);
    expect(staff.className).toContain("scale-[300%]");
    expect(staff.className).not.toContain("scale-[175%]");
  });
});

describe("MusicStaff graded rendering", () => {
  it("keeps Practice rendering unchanged", () => {
    render(<MusicStaff practiceTarget={PRACTICE_TARGET} />);

    expect(mocks.renderPracticeTarget).toHaveBeenCalledWith(
      expect.any(HTMLDivElement),
      PRACTICE_TARGET,
    );
    expect(mocks.renderGrandStaffHeldNotes).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Musical staff showing/).dataset.practiceTargetPresentation).toBe("single-note");
  });

  it("marks chord notation separately without applying the marker to Sequence", () => {
    const triad = { ...PRACTICE_TARGET, notes: [C, { midiNumber: 64, name: "E", octave: 4 }, { midiNumber: 67, name: "G", octave: 4 }] } satisfies PracticeTarget;
    const view = render(<MusicStaff practiceTarget={triad} />);
    expect(screen.getByLabelText(/Musical staff showing/).dataset.practiceTargetPresentation).toBe("chord");
    view.unmount();

    render(<MusicStaff currentStepIndex={0} firstVisibleStepIndex={0} lastVisibleStepIndex={1} sequenceTarget={SEQUENCE_TARGET} showWholeSequence={false} />);
    expect(screen.getByLabelText(/Musical staff showing/).hasAttribute("data-practice-target-presentation")).toBe(false);
  });

  it("keeps Sequence rendering unchanged", () => {
    render(
      <MusicStaff
        currentStepIndex={1}
        firstVisibleStepIndex={0}
        lastVisibleStepIndex={1}
        sequenceTarget={SEQUENCE_TARGET}
        showWholeSequence={false}
      />,
    );

    expect(mocks.renderSequenceTarget).toHaveBeenCalledWith(
      expect.any(HTMLDivElement),
      SEQUENCE_TARGET,
      1,
      {
        firstVisibleStepIndex: 0,
        lastVisibleStepIndex: 1,
        showWholeSequence: false,
      },
    );
    expect(mocks.renderGrandStaffHeldNotes).not.toHaveBeenCalled();
  });

  it("keeps Sequence sizing independent from graded-staff Mobile Play scaling", () => {
    const practice = render(
      <MusicStaff isMobilePlayMode practiceTarget={PRACTICE_TARGET} />,
    );
    expect(screen.getByLabelText(/Musical staff showing/).className).toContain(
      "scale-[175%]",
    );
    practice.unmount();

    render(
      <MusicStaff
        currentStepIndex={0}
        firstVisibleStepIndex={0}
        isMobilePlayMode
        lastVisibleStepIndex={1}
        sequenceTarget={SEQUENCE_TARGET}
        showWholeSequence={false}
      />,
    );
    const sequenceStaff = screen.getByLabelText(/Musical staff showing/);
    expect(sequenceStaff.className).toContain("sequence-notation");
    expect(sequenceStaff.className).not.toContain("scale-[115%]");
    expect(sequenceStaff.className).not.toContain("h-[200%]");
    expect(sequenceStaff.getAttribute("data-sequence-presentation")).toBe(
      "measure",
    );
  });

  it("does not leak Mobile Play scaling into normal graded staffs", () => {
    render(<MusicStaff practiceTarget={PRACTICE_TARGET} />);
    const staff = screen.getByLabelText(/Musical staff showing/);
    expect(staff.className).not.toContain("scale-[175%]");
    expect(staff.className).not.toContain("scale-[115%]");
  });
});
