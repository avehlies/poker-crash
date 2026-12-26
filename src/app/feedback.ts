/** Light vibration on the phone and the controller in use. Always best effort. */

export function vibrate(ms: number, padIndex: number | null): void {
  try {
    // Browsers refuse, and complain, before the first tap or key.
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms);
  } catch {
    // Not available.
  }
  if (padIndex === null) return;
  try {
    const pad = navigator.getGamepads?.()[padIndex];
    void pad?.vibrationActuator
      ?.playEffect('dual-rumble', { duration: ms * 2, strongMagnitude: 0.2, weakMagnitude: 0.35 })
      ?.catch(() => {});
  } catch {
    // Not available.
  }
}
