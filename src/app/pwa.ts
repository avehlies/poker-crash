/** Offline install, fullscreen and keeping the screen awake: all optional. */

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Relative to the page, so a sub-path such as /poker-crash/ works. A new
  // version waits until every tab of the old one is closed.
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

export const canFullscreen = () => !!document.fullscreenEnabled;

export function toggleFullscreen(): void {
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  void done?.catch(() => {});
}

export function createWakeLock() {
  let lock: WakeLockSentinel | null = null;
  let wanted = false;
  let asking = false;

  async function update() {
    if (!wanted) {
      void lock?.release().catch(() => {});
      lock = null;
      return;
    }
    if (asking || (lock && !lock.released) || document.hidden || !('wakeLock' in navigator)) return;
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Refused, for example on low battery.
    }
    asking = false;
    if (!wanted) void update();
  }

  document.addEventListener('visibilitychange', () => void update());
  return {
    set(on: boolean) {
      if (on === wanted) return;
      wanted = on;
      void update();
    },
  };
}
