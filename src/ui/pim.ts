/*
 * Pim, the lighthouse keeper: a stout little fellow with a lantern for a head,
 * simple dot eyes in the light, and an oilskin coat.
 */

export const PIM_MOODS = ['idle', 'pleased', 'amazed', 'worried', 'sleepy', 'defeated'] as const;
export type PimMood = (typeof PIM_MOODS)[number];

/** What Pim says when nobody gives a line. */
export const PIM_LINES: Record<PimMood, string> = {
  idle: '',
  pleased: 'Nicely sorted.',
  amazed: 'Would you look at that!',
  worried: 'Tide’s getting high…',
  sleepy: 'Calm water…',
  defeated: 'The lamp’s gone damp.',
};

const INK = '#1d2b33';

/** What Pim wears. `extra` is drawn over the coat and head. */
export const OUTFITS = {
  oilskin: { coat: '#e3a63b', shade: '#b97a25', sheen: '#ffe3a0', fold: '#8a520f', sleeve: '#f2c568', extra: '' },
  harbor: {
    coat: '#d0493f', shade: '#9e2f2c', sheen: '#ffb3a3', fold: '#6d1512', sleeve: '#ee7a6b',
    extra: `<path d="M32 62Q50 72 68 62L67 70Q50 79 33 70ZM60 72l8 18-9 3-5-18Z" fill="#f4efe2" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="M39 67l-2 6M50 70v6M61 67l2 6M58 82l8-2" stroke="#2f5d8c" stroke-width="3"/>`,
  },
  diver: {
    coat: '#1f8f8a', shade: '#146560', sheen: '#9fe8da', fold: '#06403d', sleeve: '#43b5ac',
    extra: `<g fill="none" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"><path d="M70 30h9v26q0 6-7 6" stroke="#ff8a5c" stroke-width="5"/><path d="M29 24q10-5 21 1 11-6 21-1l-2 9q-9 5-19-2-10 7-19 2Z" fill="#9fe6ff" fill-opacity=".55"/></g>`,
  },
  captain: {
    coat: '#2b3f73', shade: '#1b2a52', sheen: '#8fa8e6', fold: '#0d1636', sleeve: '#4a63a3',
    extra: `<g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"><path d="M27 17q2-15 23-15t23 15Z" fill="#f4efe2"/><path d="M25 17h50v7H25Z" fill="#2b3f73"/><path d="M36 24q14 8 28 0Z" fill="#141c36"/><circle cx="50" cy="14" r="4" fill="#ffd655"/></g><g fill="#ffd655"><circle cx="43" cy="85" r="2.6"/><circle cx="57" cy="85" r="2.6"/><circle cx="43" cy="96" r="2.6"/><circle cx="57" cy="96" r="2.6"/></g>`,
  },
  frost: {
    coat: '#cfe6f2', shade: '#8fb6cf', sheen: '#ffffff', fold: '#47708c', sleeve: '#eef8ff',
    extra: `<g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"><path d="M28 22q1-18 22-18t22 18Z" fill="#c2455a"/><path d="M26 19h48v8H26Z" fill="#f4f8fb"/><circle cx="50" cy="4" r="6" fill="#f4f8fb"/><path d="M31 64q19 10 38 0v9q-19 9-38 0Z" fill="#f4f8fb"/></g>`,
  },
};
export type OutfitId = keyof typeof OUTFITS;
type Outfit = (typeof OUTFITS)[OutfitId];

const eyes = (left: string, right: string) =>
  `<g stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none">${left}${right}</g>`;
const dot = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}" stroke="none"/>`;
const path = (d: string) => `<path d="${d}"/>`;

const FACES: Record<PimMood, string> = {
  idle: eyes(dot(42, 41, 3.4), dot(58, 41, 3.4)) + eyes(path('M46 50Q50 52.5 54 50'), ''),
  pleased: eyes(path('M38 42Q42 36 46 42'), path('M54 42Q58 36 62 42')) + eyes(path('M44 49Q50 56 56 49'), ''),
  amazed: eyes(dot(42, 40, 4.6), dot(58, 40, 4.6)) + `<ellipse cx="50" cy="51" rx="3.6" ry="4.4" fill="${INK}"/>`,
  worried:
    eyes(dot(42, 43, 3), dot(58, 43, 3)) +
    eyes(path('M37 37L46 33'), path('M63 37L54 33')) +
    eyes(path('M44 52Q47 49 50 52T56 52'), ''),
  sleepy: eyes(path('M38 42Q42 45 46 42'), path('M54 42Q58 45 62 42')) + eyes(path('M47 51H53'), ''),
  defeated:
    eyes(path('M38 44L46 41'), path('M62 44L54 41')) + eyes(path('M44 53Q50 48 56 53'), ''),
};

const ARMS = {
  down: 'M28 72Q17 80 19 92M72 72Q83 80 81 92',
  up: 'M28 74Q12 70 11 56M72 74Q88 70 89 56',
  face: 'M28 74Q14 80 26 62M72 72Q83 80 81 92',
  droop: 'M29 76Q22 90 24 102M71 76Q78 90 76 102',
};
const ARM_FOR: Record<PimMood, keyof typeof ARMS> = {
  idle: 'down',
  pleased: 'down',
  amazed: 'up',
  worried: 'face',
  sleepy: 'droop',
  defeated: 'droop',
};

const EXTRAS: Partial<Record<PimMood, string>> = {
  pleased: '<path d="M14 36l-8-3M16 22l-6-7M86 36l8-3M84 22l6-7" stroke="#ffe7a3" stroke-width="3" stroke-linecap="round"/>',
  amazed:
    '<path d="M16 40H3M18 24l-10-8M82 24l10-8M84 40h13M50 2v0" stroke="#ffe7a3" stroke-width="3.5" stroke-linecap="round"/>',
  worried: '<path d="M80 26q7 10 0 13t0-13" fill="#8fd4e6" stroke="#1d2b33" stroke-width="1.5"/>',
  sleepy: '<path d="M76 24h9l-9 10h9M89 10h7l-7 7h7" fill="none" stroke="#e9fbf6" stroke-width="2.6" stroke-linejoin="round"/>',
};

function arms(mood: PimMood, outfit: Outfit): string {
  const d = ARMS[ARM_FOR[mood]];
  const hands = [...d.matchAll(/M[\d .]+Q[\d .]+ (\d+) (\d+)/g)]
    .map(
      ([, x, y]) =>
        `<circle cx="${x}" cy="${y}" r="5.5" fill="#2f5661" stroke="${INK}" stroke-width="2"/><circle cx="${Number(x) - 1.6}" cy="${Number(y) - 1.8}" r="1.7" fill="#9fd0d4" opacity=".75"/>`,
    )
    .join('');
  const sleeve = (stroke: string, width: number) =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  // A lighter line along the top of each sleeve.
  const lit = `<path d="${d}" transform="translate(0 -1.8)" fill="none" stroke="${outfit.sleeve}" stroke-width="3" stroke-linecap="round"/>`;
  return sleeve(INK, 13) + sleeve(outfit.shade, 9) + lit + hands;
}

/*
 * Shading is flat translucent shapes, not gradients: the figure is on the page
 * several times, and gradient ids would clash with copies that are hidden.
 */

/** The lamp light spreading, brightest nearest the glass. */
const halo = (strength: number) =>
  [44, 37, 30, 24]
    .map((r) => `<circle cx="50" cy="40" r="${r}" fill="#ffe49a" opacity="${strength}"/>`)
    .join('');

/** The whole figure in one mood, as inline SVG. */
export function pimSvg(mood: PimMood, id: OutfitId = 'oilskin'): string {
  const outfit = OUTFITS[id];
  const glow = mood === 'defeated' ? '#b9c3b6' : mood === 'sleepy' || mood === 'worried' ? '#f3cd83' : '#ffe49a';
  const strength = mood === 'defeated' ? 0 : mood === 'sleepy' || mood === 'worried' ? 0.06 : 0.12;
  return `<svg class="pim" data-mood="${mood}" viewBox="0 0 100 124" aria-hidden="true" focusable="false">
  ${halo(strength)}
  <ellipse cx="50" cy="120" rx="33" ry="4" fill="#021620" opacity=".25"/>
  <g stroke="${INK}" stroke-width="2.5" stroke-linejoin="round">
    <path d="M32 107h15v10q0 3-4 3H28q-3-8 4-13ZM68 107H53v10q0 3 4 3h15q3-8-4-13Z" fill="#2f4752"/>
    <path d="M34 67Q50 62 66 67Q80 86 80 108Q66 114 50 112Q34 114 20 108Q20 86 34 67Z" fill="${outfit.coat}"/>
    <path d="M66 68Q80 86 80 108Q70 113 58 113Q72 98 66 68Z" fill="${outfit.fold}" opacity=".35" stroke="none"/>
    <path d="M32 76Q24 90 24 104" fill="none" stroke="${outfit.sheen}" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>
    <path d="M50 74V111" fill="none" stroke="${outfit.shade}"/>
    <path d="M33 66L50 70L41 80ZM67 66L50 70L59 80Z" fill="${outfit.shade}"/>
    <path d="M45 85h10M45 96h10" stroke="#2f4752" stroke-width="4" stroke-linecap="round"/>
    <path d="M25 99h13M62 99h13" fill="none" stroke="${outfit.shade}"/>
    <path d="M29 112h9M57 112h9" fill="none" stroke="#7fa2ab" stroke-width="2" stroke-linecap="round"/>
    <g class="pim-head"${mood === 'defeated' || mood === 'sleepy' ? ' transform="rotate(7 50 62)"' : ''}>
      <path d="M42 14Q42 6 50 6T58 14" fill="none" stroke-width="3.5"/>
      <path d="M26 24L36 13H64L74 24Z" fill="#2f5661"/>
      <path d="M30 24H70L67 60H33Z" fill="${glow}"/>
      <g stroke="none" fill="#fff"><ellipse cx="50" cy="42" rx="15" ry="17" opacity=".28"/><ellipse cx="50" cy="42" rx="10" ry="11" opacity=".22"/></g>
      <path d="M33 25H67L66.6 30H33.4Z" fill="#8a520f" opacity=".3" stroke="none"/>
      <path d="M35 27L37 57M65 27L63 57" fill="none" stroke="#2f5661" stroke-width="3"/>
      <path d="M28 60H72L68 68H32Z" fill="#2f5661"/>
      <path d="M32 22L38 16H58M33 63.5H52" fill="none" stroke="#9fd0d4" stroke-width="2" stroke-linecap="round"/>
      <g stroke="none">${FACES[mood]}</g>
    </g>
  </g>
  ${arms(mood, outfit)}
  ${outfit.extra}
  ${EXTRAS[mood] ?? ''}
</svg>`;
}
