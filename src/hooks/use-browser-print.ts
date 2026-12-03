import { useEffect, useRef } from "react";

let titleOwner: { token: symbol; original: string; applied: string } | null = null;

/** Runs the browser print lifecycle after feature-owned printable content has mounted. */
export function useBrowserPrint(active: boolean, onComplete: () => void, suggestedTitle?: string) {
  const completeRef = useRef(onComplete);
  const titleRef = useRef(suggestedTitle);
  useEffect(() => { completeRef.current = onComplete; }, [onComplete]);
  useEffect(() => { titleRef.current = suggestedTitle; }, [suggestedTitle]);
  useEffect(() => {
    if (!active) return;
    let completed = false;
    const token = Symbol("print");
    const restore = () => {
      if (titleOwner?.token !== token) return;
      if (document.title === titleOwner.applied) document.title = titleOwner.original;
      titleOwner = null;
    };
    const finish = () => {
      if (completed) return;
      completed = true;
      window.clearTimeout(printTimer);
      restore();
      completeRef.current();
    };
    const media = window.matchMedia?.("print");
    // Some browsers return from print() immediately. Only resume on evidence
    // that preview ended or the user is interacting with the app again.
    const resume = () => { if (!media?.matches) finish(); };
    const mediaChange = (event: MediaQueryListEvent) => { if (!event.matches) finish(); };
    window.addEventListener("afterprint", finish, { once: true });
    window.addEventListener("pagehide", finish);
    window.addEventListener("pageshow", finish);
    document.addEventListener("freeze", finish);
    media?.addEventListener?.("change", mediaChange);
    const printTimer = window.setTimeout(() => {
      if (completed) return;
      const title = titleRef.current;
      if (title) {
        const original = titleOwner && document.title === titleOwner.applied ? titleOwner.original : document.title;
        titleOwner = { token, original, applied: title };
        document.title = title;
      }
      try { window.print(); } catch { finish(); }
      if (!completed) {
        window.addEventListener("pointerdown", resume, true);
        window.addEventListener("keydown", resume, true);
      }
    }, 0);
    return () => {
      completed = true;
      window.clearTimeout(printTimer);
      window.removeEventListener("pointerdown", resume, true);
      window.removeEventListener("keydown", resume, true);
      window.removeEventListener("afterprint", finish);
      window.removeEventListener("pagehide", finish);
      window.removeEventListener("pageshow", finish);
      document.removeEventListener("freeze", finish);
      media?.removeEventListener?.("change", mediaChange);
      restore();
    };
  }, [active]);
}
