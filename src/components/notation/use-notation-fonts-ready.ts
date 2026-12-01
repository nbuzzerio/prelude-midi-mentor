import { useLayoutEffect, useState } from "react";

// VexFlow starts loading its embedded faces at module evaluation. A staff
// measured before the music/text faces settle needs one new geometry snapshot.
function fontsSettled() {
  return typeof document === "undefined" || !document.fonts || !Array.from(document.fonts).some(face =>
    (face.family === "Bravura" || face.family === "Academico") && face.status === "loading");
}

export function useNotationFontsReady() {
  const [ready, setReady] = useState(fontsSettled);
  useLayoutEffect(() => {
    if (ready) return;
    const fonts = document.fonts;
    const check = () => { if (fontsSettled()) setReady(true); };
    fonts.addEventListener("loadingdone", check);
    fonts.addEventListener("loadingerror", check);
    check();
    return () => {
      fonts.removeEventListener("loadingdone", check);
      fonts.removeEventListener("loadingerror", check);
    };
  }, [ready]);
  return ready;
}
