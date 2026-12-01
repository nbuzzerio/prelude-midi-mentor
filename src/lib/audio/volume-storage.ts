/** Volume remains usable for this tab when browser storage is blocked. */
export function readVolume(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw?.trim() ? Number(raw) : fallback;
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  } catch { return fallback; }
}

export function rememberVolume(key: string, value: number) {
  let storage: Storage;
  try { storage = window.localStorage; } catch { return "unavailable"; }
  try { storage.setItem(key, String(value)); return "saved"; } catch { return "write-failed"; }
}
