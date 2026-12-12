import { useLayoutEffect, useRef, useState } from "react";
import { useAppMidiInput } from "@/hooks/use-app-midi-input";
import type { MidiInputInfo } from "@/lib/midi/midi-transport";
import { calibrate, type Report } from "@/lib/technique/assessment";
import { archive, readCalibration, recover, save, saveCalibration } from "./history";
import { prepare, recorder, type PerformanceRecord, type Reason, type Take } from "./performance";
import { claimInput, pulse } from "./pulse";
import type { Setup } from "./exercise";

type Owner = {
  input: MidiInputInfo;
  release?: () => void;
  clock?: ReturnType<typeof pulse>;
  practice?: Take;
  sample?: ReturnType<typeof recorder>;
  frame?: number;
  count?: number;
};
type Screen = { kind: "setup" } | { kind: "starting" } | { kind: "calibrate"; velocities: number[] }
  | { kind: "playing"; take: Take; report: Report; count: number }
  | { kind: "review"; record: PerformanceRecord; archived: boolean } | { kind: "history"; records: PerformanceRecord[] };

export function usePerformance() {
  const [screen, show] = useState<Screen>({ kind: "setup" });
  const [issue, warn] = useState("");
  const [storage, status] = useState("saved");
  const [choice, select] = useState("");
  const owner = useRef<Owner | null>(null);
  const generation = useRef(0);

  function close(reason: Reason) {
    const current = owner.current;
    if (!current) return;
    owner.current = null;
    if (current.frame !== undefined) cancelAnimationFrame(current.frame);
    window.clearInterval(current.count);
    current.clock?.stop();
    current.release?.();
    if (current.practice) {
      const record = current.practice.finish(reason);
      show({ kind: "review", record, archived: false });
      status("saving");
      const token = ++generation.current;
      void save(record).then(async result => {
        if (result === "saved") show(view => view.kind === "review" && view.record.id === record.id
          ? { ...view, archived: true } : view);
        const state = result === "saved" ? await recover() : result;
        if (generation.current === token) status(state);
      });
    } else {
      show({ kind: "setup" });
      if (reason === "Input disconnected") warn(reason + ". Connect and start again.");
    }
  }
  function retry() {
    const token = ++generation.current;
    void recover().then(result => { if (generation.current === token) status(result); });
  }

  const midi = useAppMidiInput({
    onOwnershipChange: active => { if (!active) close("Left practice"); },
    onInputConnectionChange: change => {
      if (change.state === "disconnected" && change.input.id === owner.current?.input.id) close("Input disconnected");
    },
    onRawMessage: raw => {
      const current = owner.current;
      if (!current || document.hidden || raw.input.id !== current.input.id) return;
      const { sample, practice: take, clock } = current;
      if (sample) {
        const event = sample.receive(raw);
        if (event === "full") { close("Evidence limit"); return; }
        if (event !== "attack") return;
        const velocities = sample.attacks.map(a => a.velocity);
        if (velocities.length < 9) { show({ kind: "calibrate", velocities }); return; }
        const calibration = calibrate(raw.input.id!, Date.now(), velocities);
        close("Stopped");
        if (!calibration) { warn("Levels overlapped. Try calibration again with three distinct, comfortable levels."); return; }
        try { saveCalibration(calibration); }
        catch { warn("Calibration could not be saved. Check site storage."); }
        return;
      }
      if (!take) return;
      const event = take.capture.receive(raw, clock?.elapsed());
      if (event === "full") { close("Evidence limit"); return; }
      if (!event || event === "pedal" || current.frame !== undefined) return;
      current.frame = requestAnimationFrame(() => {
        current.frame = undefined;
        if (current === owner.current) show({ kind: "playing", take, report: take.report(), count: 0 });
      });
    },
  });
  const inputs = midi.connectedInputs.filter(i => i.id);
  const input = inputs.find(i => i.id === choice) ?? inputs[0];

  useLayoutEffect(() => {
    retry();
    const leave = () => close("Left practice");
    const hide = () => { if (document.hidden) leave(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      leave();
    };
  }, []);

  async function start(setup?: Setup, inherited?: () => void) {
    if (!input?.id || owner.current || document.hidden) { inherited?.(); return; }
    const current: Owner = { input, release: inherited };
    owner.current = current;
    warn("");
    show({ kind: "starting" });
    try {
      if (setup?.guided) current.clock = pulse(setup.bpm, () => {
        if (owner.current === current) close("Audio interrupted");
      });
      const release = inherited ?? await claimInput(input.id);
      if (owner.current !== current) { release(); return; }
      current.release = release;
      if (!setup) {
        current.sample = recorder(input, performance.now(), new Set());
        show({ kind: "calibrate", velocities: [] });
        return;
      }
      const audioStart = current.clock ? await current.clock.begin() : null;
      if (owner.current !== current) return;
      const state = midi.snapshotInput?.(input.id);
      if (!state) throw Error("Piano state unavailable. Reconnect MIDI and try again.");
      const take = prepare(setup, input, readCalibration(input.id), state, performance.now(), audioStart);
      current.practice = take;
      const report = take.report();
      show({ kind: "playing", take, report, count: current.clock ? 4 : 0 });
      if (current.clock) {
        let previous = 4;
        current.count = window.setInterval(() => {
          if (owner.current !== current) return;
          const count = Math.max(0, Math.min(4, Math.ceil(-current.clock!.elapsed() * setup.bpm / 60000)));
          if (count !== previous) show(screen => screen.kind === "playing" ? { ...screen, count } : screen);
          previous = count;
          if (!count) window.clearInterval(current.count);
        }, 40);
      }
    } catch (error) {
      if (owner.current !== current) return;
      close("Stopped");
      warn(error instanceof Error ? error.message : "Could not start. Check browser audio and MIDI.");
    }
  }
  function restart() {
    const current = owner.current;
    if (!current?.practice || current.input.id !== input?.id) return;
    // Keep exclusive ownership across the boundary, but replace every
    // capture buffer, callback token, clock and timestamp cutoff.
    const release = current.release;
    current.release = undefined;
    close("Restarted");
    void start(current.practice.setup, release);
  }
  async function history() {
    warn("");
    const token = ++generation.current;
    const result = await recover();
    if (generation.current !== token || owner.current) return;
    status(result);
    try {
      const records = await archive.recent();
      if (generation.current === token && !owner.current) show({ kind: "history", records });
    } catch { warn("Could not open history. Check site storage and try again."); }
  }
  return { screen, show, start, restart, close, issue, storage, retry, history, midi, input, inputs, select };
}
