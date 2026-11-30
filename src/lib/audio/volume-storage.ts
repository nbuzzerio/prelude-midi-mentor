/** Volume remains usable for this tab when browser storage is blocked. */
export function readVolume(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw === null ? fallback : Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  } catch { return fallback; }
}

export function rememberVolume(key: string, value: number) {
  try { window.localStorage.setItem(key, String(value)); } catch { /* The active volume is held in memory. */ }
}
