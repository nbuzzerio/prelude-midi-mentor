import { FeatureBoundary } from "@/components/feature-boundary";
import { retryableLazy } from "@/components/retryable-lazy";
import type { StaffBuilderStudyViewProps } from "./staff-builder-study-view";

const StudyView = retryableLazy<StaffBuilderStudyViewProps>(
  () => import("./staff-builder-study-view").then(module => ({ default: module.StaffBuilderStudyView })),
  <p role="status">Opening Study View...</p>,
);

export function RecoverableStudyView(props: StaffBuilderStudyViewProps) {
  return <FeatureBoundary name="Study View" recovery="Your score is still open. Retry Study View or return to the score." exitLabel="Return to score" onExit={props.onExit}>
    <StudyView {...props} />
  </FeatureBoundary>;
}
