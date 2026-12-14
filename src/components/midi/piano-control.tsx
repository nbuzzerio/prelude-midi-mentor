import { useContext, useEffect, useRef, useState } from "react";
import type { usePiano } from "@/hooks/use-piano";
import { eligiblePianos } from "@/lib/midi/piano-preference";
import { AppMidiContext } from "./midi-context";

const button = "min-h-11 rounded border border-zinc-500 bg-zinc-800 px-3 py-2 text-white hover:bg-zinc-700";

export function PianoButton({ label = "MIDI piano" }: { label?: string }) {
  const midi = useContext(AppMidiContext);
  return <button type="button" className={button + " shrink-0 prelude-mode-button"} aria-haspopup="dialog"
    onClick={midi?.piano?.open}>{label}</button>;
}

export function PianoDialog({ piano }: { piano: ReturnType<typeof usePiano> }) {
  const { connectedInputs: inputs, observe, status, error, connectMidi } = useContext(AppMidiContext)!;
  const { preference, locked, choose, input, show } = piano;
  const dialog = useRef<HTMLDialogElement>(null);
  const [last, setLast] = useState("");
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  useEffect(() => {
    if (locked) return;
    return observe?.({
      onInputConnectionChange: () => setLast(""),
      onRawMessage: ({ input: port, bytes, sourceTimeStampMs, receivedAtMs }) => {
        if (!bytes || bytes.length !== 3 || (bytes[0] & 240) !== 144 || !bytes[2]) return;
        const stamp = sourceTimeStampMs === null ? "unavailable" : sourceTimeStampMs.toFixed(1) + " ms";
        const warning = sourceTimeStampMs !== null && sourceTimeStampMs <= 1 && receivedAtMs > 100
          ? " This timestamp may be too early for grading. Check another key." : "";
        setLast(`Last note from ${port.name ?? "Unnamed"} · ${port.id || "no ID"} · source ${stamp} · received ${receivedAtMs.toFixed(1)} ms${warning}`);
      },
    });
  }, [locked, observe]);
  const eligible = eligiblePianos(inputs);
  return <dialog ref={dialog} aria-labelledby="piano-title" onCancel={() => show(false)}
    className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] overflow-auto rounded-xl border border-zinc-600 bg-zinc-900 p-5 text-white backdrop:bg-black/70">
    <div className="grid gap-4 break-words">
      <h2 className="text-xl font-bold" id="piano-title">MIDI piano</h2>
      {status !== "connected" && <><p>Plug in your piano and allow MIDI in the browser’s site settings. Reconnect the cable if it is missing.</p>
        <button type="button" className={button} disabled={status === "connecting"} onClick={() => void connectMidi()}>Connect MIDI</button></>}
      {error && <p role="alert">{error}</p>}
      {preference.input && !input && <p role="alert">The saved piano ({preference.input.name} · {preference.input.id}) is unavailable or its identity changed. Reconnect it or choose its current port. No other port has been substituted.</p>}
      {locked ? <p role="status">Piano locked. Finish or leave the current exercise or recording before changing inputs.</p>
        : <><p>One piano may have several ports. Outside a performance, play a key and choose the port shown below. Open activities still receive notes.</p>
          <p className="rounded bg-zinc-800 p-3 text-sm" role="status">{last || "Waiting for a piano key…"}</p></>}
      <label className="grid min-w-0 gap-1">Physical MIDI Input
        <select className={button + " w-full min-w-0"} value={input?.id ?? ""} disabled={locked || !eligible.length} onChange={e => {
          const selected = eligible.find(i => i.id === e.target.value);
          if (selected) choose(selected);
        }}>
          <option disabled value="">Select a physical MIDI input</option>
          {inputs.map((port, index) => <option key={index} value={port.id ?? ""} disabled={!eligible.includes(port)}>
            {port.name ?? "Unnamed MIDI input"} · {port.id || "browser identity unavailable"}
          </option>)}
        </select>
      </label>
      {inputs.length > eligible.length && <p>Ports without a unique browser ID cannot be selected. Reconnect the piano and check the ports again.</p>}
      {preference.status === "write-failed" && input && !locked &&
        <button type="button" className={button} onClick={() => choose(input)}>Retry saving piano</button>}
      {preference.message ? <p role="alert">{preference.message}</p> : input && <p>Remembered on this device.</p>}
      <p className="text-sm text-zinc-300">Activities that use one piano share this choice. Free Play and other multi-input activities still listen to all ports.</p>
      <button type="button" className={button} onClick={() => show(false)}>Close piano settings</button>
    </div>
  </dialog>;
}
