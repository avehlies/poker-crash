/** Turns core game events into sounds. Unknown event types are ignored. */
import type { HandType } from '../core';
import type { EffectName, PlayOptions } from './effects';

/** Any event with a `type`; extra fields are read defensively. */
export interface AudioEvent {
  type: string;
}

export interface EventSink {
  play(name: EffectName, options?: PlayOptions): void;
  setDanger(on: boolean): void;
}

const RICHNESS: Record<HandType, number> = { kind: 0, flush: 1, fullHouse: 2, straight: 3, royalFlush: 4 };

const SIMPLE: Record<string, EffectName> = {
  landed: 'land',
  moved: 'slide',
  cleared: 'clear',
  dropped: 'surgeWarning',
  rowAdded: 'rowRise',
  levelUp: 'levelUp',
  broken: 'break',
  slowStarted: 'slowStart',
  slowStart: 'slowStart',
  slowEnded: 'slowEnd',
  slowEnd: 'slowEnd',
  crashed: 'crash',
  swellReady: 'swellReady',
  surgeWarning: 'surgeWarning',
  thawed: 'thaw',
  untangled: 'untangle',
};

type Loose = Record<string, unknown>;

/** Which fanfare a `finished` event gets, or null when the run was lost. */
function finishEffect(event: Loose): EffectName | null {
  if (event.won === false || event.success === false || event.solved === false) return null;
  const words = [event.mode, event.reason, event.kind, event.result].join(' ').toLowerCase();
  if (/fail|lost|timeout|stuck|tide/.test(words)) return null;
  return /puzzle|solved/.test(words) || event.solved === true ? 'puzzleSolved' : 'sprintFinish';
}

export function playEvents(events: readonly AudioEvent[], sink: EventSink): void {
  for (const event of events) {
    const loose = event as unknown as Loose;
    const simple = Object.prototype.hasOwnProperty.call(SIMPLE, event.type) ? SIMPLE[event.type] : undefined;
    if (simple) {
      sink.play(simple);
      continue;
    }
    switch (event.type) {
      case 'matched': {
        let best: HandType | null = null;
        const hands = Array.isArray(loose.hands) ? (loose.hands as { type?: unknown }[]) : [];
        for (const hand of hands) {
          const type = hand?.type as HandType;
          if (RICHNESS[type] !== undefined && (best === null || RICHNESS[type] > RICHNESS[best])) best = type;
        }
        const chain = typeof loose.chain === 'number' ? loose.chain : 1;
        if (best) sink.play(best, { chain });
        if (chain > 1) sink.play('chain', { chain });
        break;
      }
      case 'dangerStarted':
        sink.setDanger(true);
        break;
      case 'dangerEnded':
        sink.setDanger(false);
        break;
      case 'gameOver':
        sink.setDanger(false);
        sink.play('gameOver');
        break;
      case 'finished': {
        sink.setDanger(false);
        const effect = finishEffect(loose);
        if (effect) sink.play(effect);
        break;
      }
    }
  }
}
