"""Check production Chromium output from --repertoire-print. No application DOM required."""
import re
import sys
from pathlib import Path

import numpy as np
import pdfplumber
import pypdfium2
from pypdf import PdfReader


def inspect(file, expected, page_count, title="Lesson etude", lyric_measure=17):
    reader = PdfReader(file)
    raster = pypdfium2.PdfDocument(file)
    geometry, systems, dark = [], [], 0
    landscape = "landscape" in file.name
    paper = (595.3, 841.9) if "a4" in file.name else (612, 792)
    if landscape:
        paper = paper[::-1]
    with pdfplumber.open(file) as vector:
        assert len(vector.pages) == page_count, (file, len(vector.pages))
        for i, (page, pdf_page) in enumerate(zip(vector.pages, reader.pages)):
            text = pdf_page.extract_text()
            measures = [int(n) for n in re.findall(r"Measure (\d+)", text)]
            assert measures and (title in text) == (i == 0), (file, i, text)
            assert text.count("Sing") == int(lyric_measure in measures), (file, i, "split lyric")
            assert max(abs(a-b) for a, b in zip((page.width, page.height), paper)) < 1, (file, paper)
            # Each row has a bass and treble clef. None may land on a page without its measure labels.
            rows = sum(c["text"] == "\ue050" for c in page.chars)
            assert rows == sum(c["text"] == "\ue062" for c in page.chars), (file, i)
            assert rows == (len(measures) + 3) // 4 + int(expected == [3, 4, 17, 18]), (file, i, measures, rows)
            assert page.lines and page.curves and not page.images, (file, "notation is not vector")
            notes = [c for c in page.chars if c["text"] in ("\ue0a2", "\ue0a3", "\ue0a4")]
            target = 89 if "ink" in file.name or file.name.startswith("short-") else 0
            assert notes and all(all(round(v * 255) == target for v in c["non_stroking_color"]) for c in notes)
            systems.extend(measures)
            geometry.append([(kind, o.get("text"), o.get("path"), o.get("linewidth"), o.get("fill"), o.get("stroke"),
                              o["x0"], o["x1"], o["top"], o["bottom"])
                             for kind in ("char", "line", "rect", "curve") for o in page.objects.get(kind, [])])
            image = np.asarray(raster[i].render(scale=2).to_pil().convert("L"))
            ink = 255 - image
            y, x = np.nonzero(ink > 8)
            # 12 mm = 34 pt. Allow 1 pt for antialiasing and paper rounding.
            assert min(x.min(), y.min(), image.shape[1]-1-x.max(), image.shape[0]-1-y.max()) >= 66, (file, i, "margin")
            dark += int(ink.sum())
    assert systems == expected, (file, systems)
    return geometry, dark


def main(folder):
    for size in ("letter", "a4"):
        for orientation in ("portrait", "landscape"):
            pair = [inspect(folder / f"after-study-{size}-{orientation}-{mode}.pdf", list(range(1, 25)),
                            3 if (size, orientation) == ("a4", "landscape") else 2) for mode in ("standard", "ink")]
            assert pair[0][0] == pair[1][0], "PDF glyph or path geometry changed"
            reduction = 1 - pair[1][1] / pair[0][1]
            assert 0 < reduction < 1
            print(f"{size} {orientation}: identical vector geometry, {reduction:.1%} lower summed grayscale darkness at 144 dpi")
    inspect(folder / "after-builder-letter-portrait-standard.pdf", list(range(1, 25)), 2)
    for mode, end in (("ink", 4), ("standard", 8)):
        inspect(folder / f"after-study-letter-portrait-{mode}-1-{end}.pdf", list(range(1, end+1)), 1)
        inspect(folder / f"short-{end}.pdf", list(range(1, end+1)), 1, f"Study in {end} bars", 1)
    inspect(folder / "after-study-a4-portrait-ink-3-4_17-18.pdf", [3, 4, 17, 18], 1)
    print("14 PDFs passed page, margin, system, lyric, vector and measure-order checks.")


def baseline(folder):
    for entry, blanks in (("study", 1), ("builder", 2)):
        file = folder / f"before-{entry}-letter-portrait-standard.pdf"
        raster = pypdfium2.PdfDocument(file)
        assert len(raster) == blanks + 2
        for i in range(blanks):
            assert raster[i].render(scale=2).to_pil().convert("L").getextrema() == (255, 255)
        pages = PdfReader(file).pages
        for i, measures in enumerate((range(1, 17), range(17, 25))):
            assert list(measures) == list(map(int, re.findall(r"Measure (\d+)", pages[blanks+i].extract_text())))
        print(f"{entry}: {blanks} white opening sheet(s), then measures 1-16 and 17-24")


if __name__ == "__main__":
    (baseline if "--baseline" in sys.argv[2:] else main)(Path(sys.argv[1]))
