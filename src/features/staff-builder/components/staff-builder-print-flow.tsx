import { notationRangeNotice } from "../staff-builder-validation";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useNotationFontsReady } from "@/components/notation/use-notation-fonts-ready";
import { useBrowserPrint } from "@/hooks/use-browser-print";
import { printFilenameTitle } from "@/lib/files/print-filename";
import type { StaffBuilderScore } from "../staff-builder-types";
import { StaffBuilderPrintOptions, type StaffBuilderPrintRequest } from "./staff-builder-print-options";
import { StaffBuilderPrintScore } from "./staff-builder-print-score";

export function StaffBuilderPrintFlow({ onClose, score }: Readonly<{ onClose: () => void; score: StaffBuilderScore }>) {
  const [request, setRequest] = useState<StaffBuilderPrintRequest | null>(null);
  const fontsReady = useNotationFontsReady();
  useBrowserPrint(request !== null && fontsReady, onClose, printFilenameTitle(score.title, "piece"));

  return request
    ? createPortal(<StaffBuilderPrintScore {...request} score={score} />, document.body)
    : <StaffBuilderPrintOptions measureCount={score.measures.length} onCancel={onClose} onPrint={setRequest} rangeNotice={indexes => notationRangeNotice(score, indexes)} />;
}
