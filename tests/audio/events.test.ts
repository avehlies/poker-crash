import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../../src/audio/effects';
import { playEvents, type AudioEvent } from '../../src/audio/events';

function map(...events: object[]) {
  const log: string[] = [];
  playEvents(events as AudioEvent[], {
    play: (name, o) => log.push(o?.chain && o.chain > 1 ? `${name}@${o.chain}` : name),
    setDanger: (on) => log.push(`danger:${on}`),
  });
  return log;
}

describe('event mapping', () => {
  it('plays the richest hand, plus a chain note', () => {
    expect(map({ type: 'matched', chain: 1, hands: [{ type: 'flush' }, { type: 'straight' }] })).toEqual(['straight']);
    expect(map({ type: 'matched', chain: 3, hands: [{ type: 'kind' }] })).toEqual(['kind@3', 'chain@3']);
  });

  it('maps current and planned events', () => {
    const types = ['moved', 'landed', 'cleared', 'rowAdded', 'levelUp', 'broken', 'slowStarted', 'slowEnded', 'crashed', 'swellReady', 'surgeWarning', 'thawed', 'untangled'];
    const sounds = map(...types.map((type) => ({ type })));
    expect(sounds).toHaveLength(types.length);
    for (const s of sounds) expect(EFFECTS).toHaveProperty(s);
    expect(map({ type: 'dangerStarted' }, { type: 'dangerEnded' })).toEqual(['danger:true', 'danger:false']);
    expect(map({ type: 'gameOver' })).toEqual(['danger:false', 'gameOver']);
  });

  it('picks a finishing fanfare', () => {
    expect(map({ type: 'finished' })).toEqual(['danger:false', 'sprintFinish']);
    expect(map({ type: 'finished', mode: 'puzzle' })).toEqual(['danger:false', 'puzzleSolved']);
    expect(map({ type: 'finished', won: false })).toEqual(['danger:false']);
  });

  it('ignores unknown and odd events', () => {
    expect(map({ type: 'somethingNew' }, { type: 'toString' }, { type: 'matched' }, { type: 'chainEnded' })).toEqual([]);
  });
});
