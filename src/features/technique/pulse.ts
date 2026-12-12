import { createMelodyBrowserAudioContext } from "@/features/melody/melody-browser-audio";
import { cleanUpMelodyScheduledClick, scheduleMelodyMetronomeClick, type MelodyScheduledClick } from "@/features/melody/melody-metronome";

// Keep the quarter-note click running after the written ending for natural
// recovery. Only the player or an interruption ends the clock.
export function pulse(bpm: number, interrupt: () => void) {
  const audio = createMelodyBrowserAudioContext();
  const beat = 60 / bpm;
  let next = -4;
  let start = Infinity;
  let timer: number | undefined;
  let stopped = false;
  const clicks = new Map<number, MelodyScheduledClick>();
  const check = () => { if (!stopped && audio.state !== "running") interrupt(); };
  function stop() {
    stopped = true;
    window.clearInterval(timer);
    audio.removeEventListener?.("statechange", check);
    clicks.forEach(cleanUpMelodyScheduledClick);
    clicks.clear();
    void audio.close?.().catch(() => {});
  }
  function schedule() {
    const now = audio.currentTime;
    clicks.forEach((click, time) => {
      if (time < now - 0.1) { cleanUpMelodyScheduledClick(click); clicks.delete(time); }
    });
    while (start + next * beat < now + 0.5) {
      const time = start + next * beat;
      if (time < now || audio.state !== "running") throw Error("Audio clock interrupted");
      clicks.set(time, scheduleMelodyMetronomeClick(audio, time, next % 4 === 0));
      next++;
    }
  }
  async function begin() {
    await audio.resume();
    if (stopped || audio.state !== "running") throw Error("Enable browser audio and try again.");
    start = audio.currentTime + 0.1 + beat * 4;
    schedule();
    audio.addEventListener?.("statechange", check);
    timer = window.setInterval(() => {
      try { schedule(); } catch { interrupt(); }
    }, 100);
    return start;
  }
  return { begin, stop, elapsed: () => (audio.currentTime - start) * 1000 };
}

// A second tab may read history but cannot record this input at the same time.
export function claimInput(input: string): Promise<() => void> {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((resolve, reject) => {
    void navigator.locks.request("prelude-technique:" + input, { ifAvailable: true }, lock => {
      if (!lock) { reject(Error("This piano is in use in another Scales & Technique tab.")); return; }
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}
