import { describe, expect, it } from 'vitest';
import { findHands, findHandsInLine } from '../../src/core';
import { parseLine } from './helpers';

const hands = (text: string) =>
  findHandsInLine(parseLine(text)).map((h) => [h.type, h.start, h.length, h.points]);

describe('kind', () => {
  it('scores maximal runs of three, four and five or more', () => {
    expect(hands('Ts Th Td .. .. ..')).toEqual([['kind', 0, 3, 100]]);
    expect(hands('.. Ks Kh Kd Kc ..')).toEqual([['kind', 1, 4, 400]]);
    expect(hands('As Ah Ad Ac As ..')).toEqual([['kind', 0, 5, 1000]]);
    expect(hands('As Ah Ad Ac As Ah')).toEqual([['kind', 0, 6, 1000]]);
  });
  it('rejects pairs and broken runs', () => {
    expect(hands('Ts Th .. Td Jc Js')).toEqual([]);
    expect(hands('Ts Th Jd Td Qc Qs')).toEqual([]);
  });
});

describe('flush', () => {
  it('needs four of a suit and adds 100 per extra card', () => {
    expect(hands('Th Qh Th Ah .. ..')).toEqual([['flush', 0, 4, 200]]);
    expect(hands('.. Th Qh Th Ah Qh')).toEqual([['flush', 1, 5, 300]]);
    expect(hands('Th Qh Th Ah Qh Th')).toEqual([['flush', 0, 6, 400]]);
  });
  it('rejects three of a suit or a broken run', () => {
    expect(hands('Th Qh Th As Ah Qh')).toEqual([]);
    expect(hands('Th Qh .. Th Ah ..')).toEqual([]);
  });
});

describe('full house', () => {
  it('accepts AAABB and AABBB and swallows the inner triple', () => {
    expect(hands('Ts Th Td Js Jh ..')).toEqual([['fullHouse', 0, 5, 500]]);
    expect(hands('.. Ts Th Jd Js Jh')).toEqual([['fullHouse', 1, 5, 500]]);
  });
  it('rejects ungrouped ranks', () => {
    expect(hands('Ts Jh Td Js Th ..')).toEqual([]);
    expect(hands('Ts Th Jd Js Th ..')).toEqual([]);
  });
});

describe('straight and royal flush', () => {
  it('scores in either direction', () => {
    expect(hands('Ts Jh Qd Kc As ..')).toEqual([['straight', 0, 5, 1500]]);
    expect(hands('.. As Kh Qd Jc Ts')).toEqual([['straight', 1, 5, 1500]]);
  });
  it('rejects a gap or wrong order', () => {
    expect(hands('Ts Jh Kd Qc As ..')).toEqual([]);
    expect(hands('Ts Jh Qd Kc .. As')).toEqual([]);
  });
  it('royal flush replaces both the straight and the inner flush', () => {
    expect(hands('Ts Js Qs Ks As ..')).toEqual([['royalFlush', 0, 5, 10000]]);
    expect(hands('.. Ac Kc Qc Jc Tc')).toEqual([['royalFlush', 1, 5, 10000]]);
  });
});

describe('containment', () => {
  it('drops a hand inside a more valuable one', () => {
    expect(hands('Th Th Th Th .. ..')).toEqual([['kind', 0, 4, 400]]);
    expect(hands('Th Th Th Th Th ..')).toEqual([['kind', 0, 5, 1000]]);
  });
  it('keeps partly overlapping hands', () => {
    expect(hands('Ts Th Td Tc Jc Jc')).toEqual([
      ['kind', 0, 4, 400],
      ['fullHouse', 1, 5, 500],
    ]);
  });
  it('keeps an equally valuable containing hand and the hand inside it', () => {
    expect(hands('Ah Ah Kh Kh Kh Kh').map((h) => h[0])).toEqual(['kind', 'flush', 'fullHouse']);
  });
});

describe('board', () => {
  it('lets one tile take part in a row hand and a column hand', () => {
    // Bottom row first: the T of hearts is shared.
    const cells = [...parseLine('Th Ts Td'), ...parseLine('Tc Jh Qs'), ...parseLine('Td Ks Ah')];
    const found = findHands(cells, 3, 3);
    expect(found.map((h) => h.cells.map((c) => `${c.col},${c.row}`))).toEqual([
      ['0,0', '1,0', '2,0'],
      ['0,0', '0,1', '0,2'],
    ]);
  });
});
