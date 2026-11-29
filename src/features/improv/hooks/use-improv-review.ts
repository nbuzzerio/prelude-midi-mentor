import { useEffect, useState } from "react";
import { IMPROV_LIBRARY_LIMITS, type ImprovLoadedTake } from "../improv-library";
import type { summarizeImprovTake } from "../improv-performance";
import { prepareImprovReview, type ImprovTimeline } from "../improv-timeline";

type Review = { model: ImprovTimeline; summary: ReturnType<typeof summarizeImprovTake> };
type ReviewState = { status: "ready"; review: Review } | { status: "loading" | "error" };

/** The review body is keyed to one immutable load, including reloads of the same take. */
export function useImprovReview(take: ImprovLoadedTake) {
  const [result, setResult] = useState<ReviewState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let chunks: ReturnType<typeof prepareImprovReview> | null = prepareImprovReview(take);
    let timer: ReturnType<typeof setTimeout>;
    function advance() {
      if (!chunks) return;
      try {
        const deadline = performance.now() + 6;
        do {
          const step = chunks.next();
          if (step.done) {
            chunks = null;
            setResult({ status: "ready", review: step.value });
            return;
          }
        } while (performance.now() < deadline);
      } catch {
        chunks = null;
        setResult({ status: "error" });
        return;
      }
      timer = setTimeout(advance, 0);
    }
    // Let controls mount first. Small takes can finish in the initial effect.
    if (take.record.committedEventWatermark <= IMPROV_LIBRARY_LIMITS.chunkEvents) advance();
    else timer = setTimeout(advance, 0);
    return () => { clearTimeout(timer); chunks = null; };
  }, [take, attempt]);
  function retry() {
    setResult({ status: "loading" });
    setAttempt(previous => previous + 1);
  }
  return { result, retry };
}
