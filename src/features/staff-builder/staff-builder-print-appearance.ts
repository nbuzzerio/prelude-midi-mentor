export type PrintAppearance = "standard" | "ink-saver";

const key = "prelude-repertoire-print-appearance-v1";

export function readPrintAppearance(): PrintAppearance {
  try { return window.localStorage.getItem(key) === "ink-saver" ? "ink-saver" : "standard"; }
  catch { return "standard"; }
}

export function rememberPrintAppearance(value: PrintAppearance): boolean {
  try { window.localStorage.setItem(key, value); return true; }
  catch { return false; }
}
