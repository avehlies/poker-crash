/** Static markup of the page. All text here is the game's own. */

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
  <dl>${stat('score', 'Score')}${stat('level', 'Level')}${stat('chain', 'Chain')}${stat('best', 'Best')}</dl>
  <p id="last-hand"></p>
</header>
<div class="board" id="board" aria-label="Game board"></div>
<div class="controls">
  <button type="button" id="raise">Raise</button>
  <button type="button" id="pause" data-action="pause">Pause</button>
  <p class="hint"></p>
</div>
<div class="overlay" id="overlay">
  ${panel(
    'title',
    'Title',
    `<h1>Poker Crash</h1>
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
     <dl class="results">${stat('final-score', 'Score')}${stat('final-chain', 'Best chain')}${stat('final-level', 'Level')}${stat('final-best', 'Best score')}</dl>
     ${button('restart', 'Play again')}${button('quit', 'Title')}`,
  )}
  <p class="hint"></p>
</div>
<p class="sr-only" id="announce" role="status" aria-live="polite"></p>
`;
