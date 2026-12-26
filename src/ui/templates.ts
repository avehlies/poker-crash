/** Static markup of the page. All text here is the game's own. */

import { LOGO } from './logo';

const keeper = (where: string) =>
  `<div class="keeper keeper-${where}"><div class="pim-slot"></div><p class="pim-line"></p></div>`;

const icon = (d: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** The Swell powers and what they cost on the meter. */
export const SWELL_COSTS = { break: 200, slow: 350, crash: 1000 } as const;

const power = (name: keyof typeof SWELL_COSTS, label: string, d: string) =>
  `<button type="button" class="power" data-action="swell-${name}" disabled>${icon(d)}<span>${label}</span><small>${SWELL_COSTS[name]}</small></button>`;

const panel = (screen: string, label: string, body: string) =>
  `<section class="panel" data-screen="${screen}" role="dialog" aria-label="${label}" hidden>${body}</section>`;

const button = (action: string, text: string) => `<button type="button" data-action="${action}">${text}</button>`;

/** Rank 0..4 (10..A) followed by suit s h d c, as in the tests. */
const HANDS: [string, string, string, string][] = [
  ['Three of a kind', 'Ks Kh Kd', '100', 'three kings'],
  ['Four / five+ of a kind', 'Qs Qh Qd Qc', '400 / 1000', 'four queens'],
  ['Flush (4+, one suit)', 'Ah Th Kh Jh', '200+', 'four hearts'],
  ['Full house', 'Js Jh Jd Ac Ad', '500', 'three jacks and two aces'],
  ['Straight (in order)', 'Ts Jh Qd Kc As', '1500', 'ten to ace'],
  ['Royal flush', 'Ts Js Qs Ks As', '10000', 'ten to ace in spades'],
];

const handRows = HANDS.map(
  ([name, cards, points, spoken]) =>
    `<tr><th scope="row">${name}</th><td><span class="example" role="img" aria-label="${spoken}" data-cards="${cards}"></span></td><td>${points}</td></tr>`,
).join('');

const stat = (id: string, name: string) => `<div class="stat ${id}"><dt>${name}</dt><dd id="${id}">0</dd></div>`;

export const PAGE = `
<header class="hud">
  <div class="pim-slot" id="pim-hud"></div>
  <dl>${stat('score', 'Score')}${stat('level', 'Level')}${stat('chain', 'Chain')}${stat('best', 'Best')}</dl>
  <div class="status">
    <p class="pim-line"></p>
    <span id="timer" role="timer" aria-label="Time left" hidden></span>
    <span id="goal" hidden></span>
    <p id="last-hand"></p>
  </div>
</header>
<div class="board" id="board" aria-label="Game board"></div>
<div class="controls">
  <div class="swell-meter" role="meter" aria-label="Swell" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0">
    <span class="swell-fill"></span>
    <i style="left:20%"></i><i style="left:35%"></i><i style="left:100%"></i>
    <b>Swell</b>
  </div>
  ${power('break', 'Break', 'M5 4h14l-1 16H6ZM13 4l-3 7 4 2-3 7')}
  ${power('slow', 'Slow', 'M3 9q4.5-4 9 0t9 0M3 16q4.5-3 9 0t9 0')}
  ${power('crash', 'Crash', 'M3 19c2-9 8-15 14-13 5 2 4 9-1 8M3 19q5-4 9 0t9 0')}
  <button type="button" id="raise">Raise</button>
  <button type="button" id="pause" data-action="pause">Pause</button>
  <p class="hint"></p>
</div>
<div class="overlay" id="overlay">
  ${panel(
    'title',
    'Title',
    `<h1>${LOGO}</h1>
     ${keeper('title')}
     <p>The tide is bringing in sea glass. Slide it into poker hands before it reaches the top.</p>
     ${button('play', 'Play')}${button('howto', 'How to play')}
     <p class="best-line"></p>`,
  )}
  ${panel(
    'howto',
    'How to play',
    `<h2>How to play</h2>
     <p>Slide tiles sideways. Line them up across or up and down.</p>
     <table><thead><tr><th scope="col">Hand</th><th scope="col">Example</th><th scope="col">Points</th></tr></thead><tbody>${handRows}</tbody></table>
     <p>Hands made by falling tiles start a chain and multiply their points. Tiles resting in the top row give you two seconds to clear them.</p>
     ${button('back', 'Back')}`,
  )}
  ${panel(
    'paused',
    'Paused',
    `<h2>Paused</h2>${button('resume', 'Resume')}${button('howto', 'How to play')}${button('restart', 'Restart')}${button('quit', 'Quit to title')}`,
  )}
  ${panel(
    'over',
    'Game over',
    `<h2>The tide won</h2>
     ${keeper('over')}
     <dl class="results">${stat('final-score', 'Score')}${stat('final-chain', 'Best chain')}${stat('final-level', 'Level')}${stat('final-best', 'Best score')}</dl>
     ${button('restart', 'Play again')}${button('quit', 'Title')}`,
  )}
  <p class="hint"></p>
</div>
<p class="sr-only" id="announce" role="status" aria-live="polite"></p>
`;
