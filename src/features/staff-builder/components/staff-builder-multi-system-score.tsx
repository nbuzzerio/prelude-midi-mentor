import { memo, useLayoutEffect, useRef } from "react";
import { useNotationFontsReady } from "@/components/notation/use-notation-fonts-ready";
import type { StaffBuilderScore } from "../staff-builder-types";
import { renderStaffBuilderSystem, type StaffBuilderSystemRenderResult } from "../notation/render-staff-builder-system";
import { projectStaffBuilderMeasure } from "../notation/staff-builder-notation";
import type { StaffBuilderScoreDocumentLayout } from "../notation/staff-builder-system-layout";

export type StaffBuilderMultiSystemScoreProps = Readonly<{
  score: StaffBuilderScore;
  layout: StaffBuilderScoreDocumentLayout;
  onRenderResultsChange?: (results: readonly StaffBuilderSystemRenderResult[]) => void;
  showMeasureNumbers?: boolean;
  measureNumberLaneHeight?: number;
  measureNumberTop?: number;
  documentHeight?: number;
  documentWidth?: number;
  visualOffset?: Readonly<{ x: number; y: number }>;
}>;

const SEMANTIC_ONLY_STYLE = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0, 0, 0, 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const;

export const StaffBuilderMultiSystemScore = memo(function StaffBuilderMultiSystemScore({ score, layout, documentHeight = layout.height, documentWidth = layout.width, measureNumberLaneHeight = 0, measureNumberTop, onRenderResultsChange, showMeasureNumbers = false, visualOffset = { x: 0, y: 0 } }: StaffBuilderMultiSystemScoreProps) {
  const visual = useRef<HTMLDivElement>(null);
  const fontsReady = useNotationFontsReady();
  const report = useRef(onRenderResultsChange);
  useLayoutEffect(() => { report.current = onRenderResultsChange; }, [onRenderResultsChange]);
  useLayoutEffect(() => {
    if (!visual.current) return;
    const containers = visual.current.querySelectorAll<HTMLDivElement>(":scope > [data-staff-builder-system]");
    // Anchors are local to each SVG. Positioning the document or print labels
    // changes the surrounding DOM and does not change these coordinates.
    const results = layout.systems.map((system, i) => renderStaffBuilderSystem(containers[i], score, system));
    report.current?.(results);
    return () => containers.forEach(container => container.replaceChildren());
  }, [layout, score, fontsReady]);
  return (
    <div data-staff-builder-score-document style={{ position: "relative", width: documentWidth, height: documentHeight }}>
      <div aria-hidden="true" ref={visual}>
        {layout.systems.map(system => <div key={system.systemIndex} data-staff-builder-system={system.systemIndex}
          style={{ position: "absolute", left: system.x + visualOffset.x, top: system.y + visualOffset.y, width: system.width, height: system.height }} />)}
        {showMeasureNumbers && layout.systems.flatMap((system) => system.measures.map((measure) => <span className="staff-builder-printed-measure-number" data-measure-number-lane="bottom" key={measure.measureId} style={{ left: system.x + visualOffset.x + measure.x + 4, top: measureNumberTop ?? system.y + visualOffset.y + system.height - measureNumberLaneHeight }}>Measure {measure.measureIndex + 1}</span>))}
      </div>

      <section aria-label={`${score.title} score`} data-staff-builder-score-semantics style={SEMANTIC_ONLY_STYLE}>
        <h2>{score.title}</h2>
        {layout.systems.map((system) => (
          <section aria-labelledby={`staff-builder-system-${system.systemIndex}`} key={system.systemIndex}>
            <h3 id={`staff-builder-system-${system.systemIndex}`}>System {system.systemIndex + 1}</h3>
            <ol>
              {system.measures.map((placement) => {
                const projection = projectStaffBuilderMeasure(score, placement.measureIndex);
                const eventIds = new Set(score.measures[placement.measureIndex]?.events.map(({ id }) => id) ?? []);
                const lyricCues = score.annotations.filter((annotation): annotation is Extract<typeof annotation, { kind: "lyric-cue" }> => annotation.kind === "lyric-cue" && annotation.anchor.kind === "event" && eventIds.has(annotation.anchor.eventId));
                return (
                  <li key={placement.measureId}>
                    <p>Measure {projection.measureNumber}</p>
                    <p>Treble: {projection.summary.treble}</p>
                    <p>Bass: {projection.summary.bass}</p>
                    {lyricCues.map((cue) => <p key={cue.id}>Lyric cue: {cue.text}</p>)}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </section>
    </div>
  );
});
