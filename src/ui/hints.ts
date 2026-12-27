/** The one-line reminder of the controls that apply right now. */
import type { Device } from '../input/types';

export type PlayMode = 'endless' | 'sprint' | 'daily' | 'puzzle' | 'tutorial' | 'versus';

export function hintText(device: Device, playing: boolean, mode: PlayMode, swell: boolean): string {
  const pointer = device === 'touch' || device === 'mouse';
  if (!playing) {
    if (device === 'keyboard') return 'Arrows: choose · Enter: confirm · Esc: back';
    if (device === 'gamepad') return 'Stick / D-pad: choose · A: confirm · B: back';
    return device === 'touch' ? 'Tap to choose' : 'Click to choose';
  }
  const parts: string[] = [];
  const tide = mode === 'endless' || mode === 'sprint' || mode === 'daily' || mode === 'versus';
  if (pointer) {
    parts.push('Drag a tile sideways');
    if (tide) parts.push('Hold Raise');
    if (swell) parts.push(`Break, then ${device === 'touch' ? 'tap' : 'click'} a tile`);
  } else if (device === 'keyboard') {
    parts.push('Arrows: cursor', 'A / D: slide');
    if (tide) parts.push('Shift or Space: raise');
    if (swell) parts.push(tide ? 'Q / W / E: break, slow, crash' : 'Q: break');
    if (mode === 'puzzle') parts.push('U: undo', 'R: reset', 'H: hint');
    parts.push('Esc / P: pause');
  } else {
    parts.push('Stick / D-pad: cursor', 'Right stick or X / B: slide');
    if (tide) parts.push('RT / RB: raise');
    if (swell) parts.push(tide ? 'Y: break · LB: slow · LT: crash' : 'Y: break');
    if (mode === 'puzzle') parts.push('Y: undo', 'LB: hint', 'View: reset');
    if (mode === 'tutorial') parts.push('View: skip');
    parts.push('Start: pause');
  }
  return parts.join(' · ');
}
