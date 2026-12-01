import { useRef, useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ModalDialog } from "./modal-dialog";

afterEach(cleanup);

function ExportFlow() {
  const [report, showReport] = useState(false);
  const [download, showDownload] = useState(false);
  const [exported, setExported] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const filename = useRef<HTMLInputElement>(null);
  return <main>
    <button onClick={() => showReport(true)}>Report options</button>
    {report && <ModalDialog labelledBy="report" describedBy="contents" className="" initialFocus={heading} onDismiss={() => showReport(false)}>
      <h2 id="report" ref={heading} tabIndex={-1}>Report</h2><p id="contents">Choose report content.</p>
      <button onClick={() => showReport(false)}>Close report</button>
      {!exported && <button onClick={() => showDownload(true)}>Download report</button>}
      {download && <ModalDialog labelledBy="download" describedBy="filename-help" className="" initialFocus={filename} onDismiss={() => showDownload(false)}>
        <h2 id="download">Download</h2><p id="filename-help">Choose a name.</p><input aria-label="Filename" ref={filename} />
        <button onClick={() => { setExported(true); showDownload(false); }}>Save</button>
      </ModalDialog>}
    </ModalDialog>}
  </main>;
}

it("isolates nested Escape and shortcuts, and restores each opener across repeated visits", () => {
  const shortcut = vi.fn();
  window.addEventListener("keydown", shortcut);
  try {
    render(<ExportFlow />);
    const opener = screen.getByRole("button", { name: "Report options" });
    for (let i = 0; i < 2; i++) {
      opener.focus(); fireEvent.click(opener);
      const heading = screen.getByRole("heading", { name: "Report" });
      expect(document.activeElement).toBe(heading);
      fireEvent.keyDown(heading, { key: "Tab", shiftKey: true });
      const download = screen.getByRole("button", { name: "Download report" });
      expect(document.activeElement).toBe(download);
      fireEvent.click(download);
      const name = screen.getByRole("textbox", { name: "Filename" });
      expect(document.activeElement).toBe(name);
      fireEvent.keyDown(name, { key: "f" });
      fireEvent.keyDown(name, { key: "Escape" });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      expect(document.activeElement).toBe(download);
      fireEvent.keyDown(download, { key: "Escape", repeat: true });
      expect(screen.getByRole("dialog", { name: "Report" })).toBeTruthy();
      fireEvent.keyDown(download, { key: "Escape" });
      expect(document.activeElement).toBe(opener);
    }
    expect(shortcut).not.toHaveBeenCalled();
  } finally { window.removeEventListener("keydown", shortcut); }
});

it("returns to a surviving parent action when a successful export removes its opener", async () => {
  render(<ExportFlow />);
  fireEvent.click(screen.getByRole("button", { name: "Report options" }));
  const download = screen.getByRole("button", { name: "Download report" });
  download.focus(); fireEvent.click(download);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.queryByRole("button", { name: "Download report" })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close report" })));
});

it("returns to a surviving workspace action when saving empties the opener's section", async () => {
  function Backup() {
    const [state, setState] = useState("ready");
    const submit = useRef<HTMLButtonElement>(null);
    return <main>
      <button>Return to library</button>
      <section>{state !== "saved" && <button onClick={() => setState("open")}>Export local copy</button>}</section>
      {state === "open" && <ModalDialog labelledBy="backup" describedBy="help" initialFocus={submit} className="">
        <h2 id="backup">Export local copy</h2><p id="help">Save your copy.</p>
        <button ref={submit} onClick={() => setState("saved")}>Save</button>
      </ModalDialog>}
    </main>;
  }
  render(<Backup />);
  const opener = screen.getByRole("button", { name: "Export local copy" });
  opener.focus(); fireEvent.click(opener);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Return to library" })));
});
