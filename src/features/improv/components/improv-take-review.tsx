import { useCallback, useRef, useState } from "react";
import { useImprovReview } from "../hooks/use-improv-review";
import type { ImprovLoadedTake } from "../improv-library";
import { IMPROV_BUTTON } from "./improv-library-view";
import type { FreeplayNotationContext } from "@/features/freeplay/freeplay-notation";
import type { ImprovTimeline } from "../improv-timeline";
import { ImprovPerformanceStaff } from "./improv-performance-staff";
import type { ImprovReplayRange, ImprovReplayTransport } from "../improv-replay";
import { useImprovInsights } from "../hooks/use-improv-insights";
import { ImprovInsights, type ImprovInsightSelection } from "./improv-insights";

function ReviewTimeline({ model, context, playing, following, position, windowChanged, navigate }: {
  model: ImprovTimeline; context: FreeplayNotationContext; playing: boolean;
  following: ImprovReplayTransport | null; position: number; windowChanged: (left: number) => void; navigate: (left: number) => void;
}) {
  const source = useCallback(() => model, [model]);
  const duration = model.elapsed(0); const maximum = Math.max(0, duration - 1000);
  return <div className="mt-3 rounded-lg border border-white/10">
    <ImprovPerformanceStaff source={source} context={context} positionMs={following ? undefined : position} replay={following} onWindowChange={windowChanged} />
    <label className="block px-3 pb-3 text-sm">Review window start: {(position / 1000).toFixed(1)} s
      <input className="mt-2 block w-full accent-sky-400" type="range" aria-label="Review time position" min="0" max={maximum} step="100" value={Math.min(maximum, position)} disabled={playing}
        aria-valuetext={`${(position / 1000).toFixed(1)} seconds into ${(duration / 1000).toFixed(1)} seconds`} onChange={e => navigate(Number(e.target.value))} />
    </label>
    <div className="flex flex-wrap gap-2 px-3 pb-3">
      <button className={IMPROV_BUTTON} disabled={playing || position === 0} onClick={() => navigate(Math.max(0, position - 10_000))}>Earlier 10 seconds</button>
      <button className={IMPROV_BUTTON} disabled={playing || position >= maximum} onClick={() => navigate(Math.min(maximum, position + 10_000))}>Later 10 seconds</button>
    </div>
    {playing && <p className="px-3 pb-3 text-xs text-zinc-400">Review window follows playback. Stop Playback to navigate manually.</p>}
  </div>;
}

type ReviewProps = Readonly<{
  take: ImprovLoadedTake | null; playing: boolean; disabled: boolean; error: string;
  context: FreeplayNotationContext;
  transport?: ImprovReplayTransport | null;
  onPlay: (range?: ImprovReplayRange) => void; onStop: () => void; onMidi: () => void;
}>;

export function ImprovTakeReview(props: ReviewProps) {
  // A new load of the same take can contain a later checkpoint. Unmount the old
  // summary, staff and insights worker together before preparing that snapshot.
  const [snapshot, setSnapshot] = useState({ take: props.take, key: 0 });
  if (snapshot.take !== props.take) {
    setSnapshot({ take: props.take, key: snapshot.key + 1 });
    return null;
  }
  return props.take ? <TakeReviewBody key={snapshot.key} {...props} take={props.take} /> : null;
}

function TakeReviewBody({ take, context, playing, disabled, error, onPlay, onStop, onMidi, transport }: ReviewProps & { take: ImprovLoadedTake }) {
  const { result, retry } = useImprovReview(take);
  const review = result.status === "ready" ? result.review : null;
  const summary = review?.summary;
  const insights = useImprovInsights(take);
  const [position, setPosition] = useState(0);
  const [selection, setSelection] = useState<ImprovInsightSelection | null>(null);
  const staffRegion = useRef<HTMLDivElement>(null);
  const [detached, setDetached] = useState<ImprovReplayTransport | null>(null);
  const following = transport && transport.takeId === take.record.takeId && detached !== transport ? transport : null;
  const windowChanged = useCallback((left: number) => setPosition(left), []);
  const navigate = (left: number) => {
    if (!playing && summary) { setDetached(transport ?? null); setPosition(Math.max(0, Math.min(left, summary.projectedDurationMs - 1000))); }
  };
  return <details className="rounded-xl border border-white/10 bg-white/5 p-3 lg:col-span-2" open>
    <summary className="cursor-pointer py-2 font-semibold">Review Take {take.record.number}{take.record.number === 1 ? " · Original first attempt" : ""}</summary>
    <p className="mt-2 text-sm text-zinc-300">{take.record.status === "recording" ? "Saved prefix of an unfinished capture" : take.record.status} · Descriptive observations, without a reference score or accuracy grade.</p>
    {take.record.captureFailure && <p className="mt-2 text-amber-200">Capture stopped at the unsaved-data safety limit. Review contains the committed prefix.</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button className={`${IMPROV_BUTTON} bg-sky-700`} disabled={disabled || playing} onClick={() => onPlay()}>Replay take</button>
      <button className={IMPROV_BUTTON} disabled={!playing} onClick={onStop}>Stop Playback</button>
      <button className={IMPROV_BUTTON} disabled={disabled} onClick={onMidi}>Download MIDI</button>
    </div>
    {error && <p className="mt-2 text-red-200" role="alert">{error}</p>}
    {review && summary ? <>
    <div ref={staffRegion} role="group" aria-label="Review staff and navigation">
      <ReviewTimeline model={review.model} context={context} playing={playing} following={following} position={position} windowChanged={windowChanged} navigate={navigate} />
    </div>
    <ImprovInsights state={insights} selection={selection} playing={playing} disabled={disabled} onReplay={onPlay}
      onSelect={item => {
        if (playing) return;
        setSelection(item); navigate(item.startMs);
        const region = staffRegion.current, bounds = region?.getBoundingClientRect();
        if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight)) region?.scrollIntoView?.({ block: "start", behavior: "instant" });
      }} />
    <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      <div><dt className="text-zinc-400">Musical duration</dt><dd>{(summary.projectedDurationMs / 1000).toFixed(1)} s{summary.observedBoundaryDurationMs === null ? " · uncertain end / saved prefix" : ""}</dd></div>
      <div><dt className="text-zinc-400">Actual elapsed duration</dt><dd>{summary.observedBoundaryDurationMs === null ? "Unknown end · saved prefix" : `${(summary.observedBoundaryDurationMs / 1000).toFixed(1)} s`}</dd></div>
      <div><dt className="text-zinc-400">Intentional pauses</dt><dd>{summary.pauseCount}</dd></div>
      <div><dt className="text-zinc-400">Note attacks</dt><dd>{summary.noteAttacks}</dd></div>
      <div><dt className="text-zinc-400">Pitch range (MIDI)</dt><dd>{summary.lowestPitch === null ? "No attacks" : `${summary.lowestPitch}–${summary.highestPitch}`}</dd></div>
      <div><dt className="text-zinc-400">Velocity (1–127)</dt><dd>{summary.velocity.minimum === null ? "No attacks" : `${summary.velocity.minimum}–${summary.velocity.maximum}; mean ${summary.velocity.mean!.toFixed(1)}`}</dd></div>
      <div><dt className="text-zinc-400">Pedal observations</dt><dd>{summary.pedalEvents}</dd></div>
      <div><dt className="text-zinc-400">Maximum key-down polyphony</dt><dd>{summary.maximumKeyDownPolyphony}</dd></div>
    </dl>
    <p className="mt-3 text-xs text-zinc-400">Sampled piano replay approximates the performance. Velocity is not acoustic loudness; sustain uses CC64 ≥ 64, without realistic half-pedal sound. MIDI is a musical projection; JSON preserves the full committed evidence.</p>
    <details className="mt-3 text-sm"><summary className="cursor-pointer py-2">Timing and continuity details</summary>
      <p>{summary.timingIssues.length ? `${summary.timingIssues.length} timing/uncertainty observations. Playback/export may use approximate timing.` : "Receipt timing is usable; exact physical key-contact timing remains unknown."}</p>
      <p>{summary.unreleasedAttacks} unmatched attacks; {summary.unmatchedReleases} unmatched releases. Replay/export cleanup does not add releases to captured evidence.</p>
      {summary.pauseCutoffAttacks > 0 && <p>{summary.pauseCutoffAttacks} active attacks end at an intentional pause in the musical projection. Their original MIDI releases remain unchanged.</p>}
      <p>{take.record.capture.terminal ? `Capture ended: ${take.record.capture.terminal.reason.replaceAll("-", " ")}.` : "No captured terminal boundary."} {take.record.recovery ? "Recovery/import status is separate from original boundaries." : ""}</p>
    </details>
    </> : result.status === "error" ? <div className="mt-3">
      <p role="alert" className="text-sm text-red-200">Couldn’t prepare the performance summary and staff for this take.</p>
      <button className={`${IMPROV_BUTTON} mt-2`} onClick={retry}>Retry review</button>
    </div> : <p role="status" className="mt-3 text-sm text-zinc-300">Preparing performance summary and staff…</p>}
  </details>;
}
