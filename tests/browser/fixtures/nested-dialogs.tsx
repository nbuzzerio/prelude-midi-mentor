import { useState } from "react";
import { createRoot } from "react-dom/client";
import WeeklyPracticeDialog from "../../../src/features/practice-session/components/weekly-practice-dialog";

// Chromium-only composition of two real feature dialogs. The application has no fixture route.
export default function NestedDialogs() {
  const [parent, showParent] = useState(false);
  const [child, showChild] = useState(false);
  return <main>
    <button onClick={() => showParent(true)}>Open parent</button>
    {parent && <WeeklyPracticeDialog title="Parent options" description="Parent description" onClose={() => showParent(false)}
      footer={<button onClick={() => showParent(false)}>Close parent</button>}>
      <button onClick={() => showChild(true)}>Open child</button>
      {child && <WeeklyPracticeDialog title="Child options" description="Child description" onClose={() => showChild(false)}
        footer={<button onClick={() => showChild(false)}>Close child</button>}>
        <input aria-label="Child input" />
      </WeeklyPracticeDialog>}
    </WeeklyPracticeDialog>}
  </main>;
}

createRoot(document.body.appendChild(document.createElement("div"))).render(<NestedDialogs />);
