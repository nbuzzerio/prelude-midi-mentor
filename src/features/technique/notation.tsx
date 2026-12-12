import { memo, useLayoutEffect, useRef } from "react";
import { Accidental, Formatter, Renderer, Stave, StaveNote, Voice } from "vexflow";
import { useNotationFontsReady } from "@/components/notation/use-notation-fonts-ready";
import { pitch, type Exercise, type Setup } from "./exercise";

type Props = { exercise: Exercise; setup: Setup; current: number };
const size = 6;
const width = 450;

// Each system has its own clef, signature and accidental memory. Keep the
// already engraved next line when it becomes the playing line.
const System = memo(function System({ exercise, setup, start, current }: Props & { start: number }) {
  const container = useRef<HTMLDivElement>(null);
  const ready = useNotationFontsReady();
  useLayoutEffect(() => {
    const host = container.current;
    if (!host || !ready) return;
    const notes = exercise.targets.slice(start, start + size);
    const middle = notes.reduce((sum, n) => sum + n.midiNumber, 0) / notes.length;
    const clef = middle >= 60 ? "treble" : "bass";
    const shift = middle >= 94 ? 2 : middle >= 82 ? 1 : middle <= 25 ? -2 : middle <= 37 ? -1 : 0;
    const instruction = ["15mb", "8vb", "", "8va", "15ma"][shift + 2];
    host.replaceChildren();
    const renderer = new Renderer(host, Renderer.Backends.SVG);
    renderer.resize(width, 220);
    const context = renderer.getContext();
    const stave = new Stave(8, 70, width - 16).addClef(clef).addKeySignature(exercise.signature);
    stave.setContext(context).draw();
    const duration = !setup.guided || setup.subdivision === 1 ? "q" : setup.subdivision === 2 ? "8" : "16";
    const symbols = notes.map(t => new StaveNote({
      clef, duration, autoStem: true,
      keys: [t.name.replace("♯", "#").replace("♭", "b").toLowerCase() + "/" + (t.octave - shift)],
    }));
    const voice = new Voice().setMode(Voice.Mode.SOFT).addTickables(symbols);
    Accidental.applyAccidentals([voice], exercise.signature);
    const space = width - stave.getNoteStartX() - 28;
    new Formatter().joinVoices([voice]).format([voice], space * notes.length / size);
    voice.draw(context, stave);
    const svg = host.querySelector("svg")!;
    const boxes = symbols.map(symbol => symbol.getBoundingBox());
    const top = Math.min(86, ...boxes.map(box => box.y));
    const bottom = Math.max(154, ...boxes.map(box => box.y + box.h));
    function label(text: string, x: number, y: number) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", "text");
      node.setAttribute("x", String(x));
      node.setAttribute("y", String(y));
      node.setAttribute("text-anchor", "middle");
      node.setAttribute("font-size", "19");
      node.setAttribute("font-weight", "bold");
      node.textContent = text;
      svg.append(node);
    }
    if (instruction) label(instruction, 34, top - 7);
    symbols.forEach((symbol, i) => {
      const x = symbol.getAbsoluteX() + 6;
      const cursor = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      cursor.setAttribute("x", String(x - 15));
      cursor.setAttribute("y", String(top - 3));
      cursor.setAttribute("width", "30");
      cursor.setAttribute("height", String(bottom - top + 6));
      cursor.setAttribute("rx", "5");
      cursor.dataset.target = String(i + start);
      svg.prepend(cursor);
      if (notes[i].finger) label(String(notes[i].finger), x, setup.hand === "Right" ? top - 7 : bottom + 21);
    });
    svg.setAttribute("viewBox", "0 " + (top - 32) + " " + width + " " + (bottom - top + 64));
    svg.removeAttribute("width");
    svg.removeAttribute("height");
  }, [ready, exercise, setup, start]);
  useLayoutEffect(() => {
    container.current?.querySelectorAll<SVGRectElement>("[data-target]").forEach(node => {
      node.classList.toggle("tc-current", Number(node.dataset.target) === current);
    });
  }, [current, ready, exercise, setup, start]);
  const notes = exercise.targets.slice(start, start + size);
  return <div role="img" ref={container} aria-label={"Notes " + (start + 1) + " to " + (start + notes.length) + ", " +
    notes.map(t => pitch(t) + (t.finger ? " finger " + t.finger : "")).join(", ")} />;
});

export function Notation({ exercise, setup, current }: Props) {
  const first = Math.floor(Math.min(current, exercise.targets.length - 1) / size) * size;
  return <div className="tc-paper">
    {[first, first + size].filter(start => start < exercise.targets.length).map(start =>
      <System key={start} exercise={exercise} setup={setup} start={start} current={start === first ? current : -1} />)}
  </div>;
}
