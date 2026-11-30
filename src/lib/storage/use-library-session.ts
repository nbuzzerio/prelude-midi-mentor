import { useEffect, useState } from "react";
import { openLibrarySession, type LibrarySession, type LegacyStorage } from "./library-database";

export function useLibrarySession(legacy: LegacyStorage) {
  const [loaded, setLoaded] = useState<{ legacy: LegacyStorage; session: LibrarySession } | null>(null);
  const [diverged, setDiverged] = useState<boolean | null>(false);
  useEffect(() => {
    let disposed = false;
    let opened: LibrarySession | undefined;
    const check = () => { if (opened) setDiverged(opened.legacyChanged()); };
    void openLibrarySession(legacy).then(session => {
      if (disposed) { session.close(); return; }
      opened = session;
      setLoaded({ legacy, session });
      check();
    });
    window.addEventListener("storage", check);
    window.addEventListener("focus", check);
    return () => {
      disposed = true;
      opened?.close();
      window.removeEventListener("storage", check);
      window.removeEventListener("focus", check);
    };
  }, [legacy]);
  const session = loaded?.legacy === legacy ? loaded.session : null;
  const warning = session?.error ? "Library storage is unavailable. You can edit and download local work. " + session.error
    : diverged ? "Older library data changed after migration. Close older Prelude tabs and export any changes there separately. Your migrated library has been kept."
    : diverged === null ? "The older storage snapshot could not be checked. Your migrated library is available." : "";
  return { session, warning };
}
