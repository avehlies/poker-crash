/*
 * The "Poker Crash" wordmark. Every letter is our own centre line path, drawn
 * on a 100 unit high grid and stroked in layers: a soft shadow, a dark rim, a
 * thick glass edge, a face lit from above and a shine along its upper side.
 */

const LETTERS = {
  P: ['M6 100V6H30C70 6 70 58 30 58H6', 62],
  O: ['M34 5C62 5 66 28 66 52S60 95 34 95 4 76 4 50 8 5 34 5Z', 68],
  K: ['M6 4V100M56 6L8 58M26 42L60 98', 62],
  E: ['M52 6H6V95H54M6 49H42', 56],
  R: ['M6 100V6H30C66 6 66 54 30 54H6M30 54L58 98', 60],
  C: ['M62 17C36 -6 4 9 4 50S36 108 64 82', 66],
  A: ['M4 98L31 6Q34 0 38 6L66 98M16 68H53', 68],
  S: ['M54 14C36 -3 6 4 8 27S56 46 57 70 22 108 4 86', 60],
  H: ['M6 4V98M54 4V98M6 52H54', 60],
} as const;

type Letter = keyof typeof LETTERS;

/** A gradient down a letter. In user units, since a straight stroke has no box. */
const shade = (id: string, top: string, middle: string, bottom: string, from = 0, to = 104) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${from}" x2="0" y2="${to}"><stop stop-color="${top}"/><stop offset=".5" stop-color="${middle}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;

/** Places a word; `lift` and `tilt` let the letters ride a swell. */
function word(text: string, x: number, y: number, scale: number, lift: number[], tilt: number[], fill: string, edge: string) {
  let at = 0;
  const glyphs = [...text].map((char, i) => {
    const [d, width] = LETTERS[char as Letter];
    const place = `translate(${at} ${lift[i]}) rotate(${tilt[i]} ${width / 2} 50)`;
    at += width + 22;
    return { d, place };
  });
  const layer = (stroke: string, size: number, dx: number, dy: number, opacity = 1) =>
    glyphs
      .map(
        (g) =>
          `<path d="${g.d}" transform="translate(${dx} ${dy}) ${g.place}" fill="none" stroke="${stroke}" stroke-width="${size}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}"/>`,
      )
      .join('');
  const layers =
    layer('#021620', 38, 0, 11, 0.28) +
    layer('#04202c', 33, 0, 5) +
    layer('#04202c', 30, 0, 0) +
    layer(edge, 18, 0, 2.5) +
    layer(`url(#${fill})`, 17, 0, -0.5) +
    layer('url(#logo-shine)', 4, -2.5, -3.5);
  return `<g transform="translate(${x} ${y}) scale(${scale})">${layers}</g>`;
}

export const LOGO = `<svg class="logo" viewBox="0 0 440 262" role="img" aria-label="Poker Crash" focusable="false">
  <defs><linearGradient id="logo-shine" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="80"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>${shade('logo-sand', '#fffbe0', '#fbe9a4', '#eeb857')}${shade('logo-foam', '#ffffff', '#dcfbf2', '#83d6c9')}${shade('logo-wave', '#5fd0c4', '#2f9c9c', '#136174', 170, 260)}</defs>
  ${word('POKER', 66, 16, 0.76, [6, 0, -3, 0, 7], [-6, -2, 0, 3, 7], 'logo-sand', '#b9822f')}
  <path d="M6 224C40 196 70 190 110 204S180 232 232 214 318 180 356 154C386 132 430 140 434 176 436 198 414 210 398 200 414 196 416 172 396 168 374 166 366 190 378 210 390 232 414 236 434 228 404 258 340 256 290 244 228 230 190 262 130 248 82 236 46 220 6 224Z" fill="url(#logo-wave)" stroke="#04202c" stroke-width="6" stroke-linejoin="round"/>
  <path d="M22 219C52 204 76 202 110 214S188 242 240 224 318 190 362 160C386 146 418 150 424 172" fill="none" stroke="#e9fbf6" stroke-width="6" stroke-linecap="round"/>
  ${word('CRASH', 26, 116, 0.98, [6, 9, 7, -3, -16], [-4, 3, 2, -5, -9], 'logo-foam', '#3f9a98')}
  <path d="M88 236Q128 254 168 240M262 236Q296 240 322 232" fill="none" stroke="#a6e3d8" stroke-width="4" stroke-linecap="round"/>
  <g fill="#e9fbf6"><circle cx="420" cy="132" r="5"/><circle cx="434" cy="148" r="3"/><circle cx="404" cy="126" r="2.5"/><circle cx="14" cy="206" r="3.5"/></g>
</svg>`;
