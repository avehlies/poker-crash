/** Static markup of the page. All text here is the game's own. */

import { CODE_LENGTH, CODE_LETTERS } from '../versus/protocol';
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

const button = (action: string, text: string, extra = '') =>
  `<button type="button" data-action="${action}"${extra}>${text}</button>`;

const slider = (name: string, label: string) =>
  `<label class="setting">${label}<input type="range" data-setting="${name}" min="0" max="100" step="10" aria-label="${label} volume" /></label>`;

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

/** Action, then touch or mouse, keyboard and controller. */
const CONTROLS: [string, string, string, string][] = [
  ['Slide', 'Drag a tile', 'Arrows, then A / D', 'Stick, then X / B or right stick'],
  ['Raise', 'Hold Raise', 'Shift or Space', 'RT or RB'],
  ['Break', 'Break, then a tile', 'Q', 'Y'],
  ['Slow', 'Slow', 'W', 'LB'],
  ['Crash', 'Crash', 'E', 'LT'],
  ['Pause', 'Pause', 'Esc or P', 'Start'],
  ['Undo, hint, reset', 'Buttons', 'U, H, R', 'Y, LB, View'],
];

const controlRows = CONTROLS.map(
  ([name, ...cells]) => `<tr><th scope="row">${name}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`,
).join('');

const TIPS: [string, string][] = [
  ['Don’t reach the top', 'A tile resting in the top row gives you two seconds to clear it.'],
  ['Chain', 'Hands made by falling tiles multiply their points.'],
  ['Swell', 'Clearing fills it. Break (200) removes a tile, Slow (350) holds the tide for 8 seconds, Crash (1000) washes away two rows.'],
  ['Kelp and ice', 'Kelp holds a tile still and ice keeps it out of hands, until a hand clears right beside it.'],
  ['Storm Drain', 'Every so often the tide surges.'],
  ['Versus', 'Four or five of a kind, flushes and bigger hands, two hands at once and chains send frozen tiles to your rival. What you send first cancels what is coming for you.'],
];

const tips = TIPS.map(([term, text]) => `<div><dt>${term}</dt><dd>${text}</dd></div>`).join('');

const stat = (id: string, name: string) => `<div class="stat ${id}"><dt>${name}</dt><dd id="${id}">0</dd></div>`;

export const PAGE = `
<header class="hud">
  <div class="pim-slot" id="pim-hud"></div>
  <figure id="rival" aria-label="Your rival’s board"><canvas width="96" height="192"></canvas><figcaption>Rival</figcaption></figure>
  <dl>${stat('score', 'Score')}${stat('level', 'Level')}${stat('chain', 'Chain')}${stat('best', 'Best')}</dl>
  <div class="status">
    <p class="pim-line"></p>
    <span id="timer" role="timer" aria-label="Time left" hidden></span>
    <p id="last-hand"></p>
  </div>
  <section id="coach" aria-label="Goal">
    <h2 id="coach-title"></h2>
    <p id="coach-text"></p>
    <div class="coach-pim"><div class="pim-slot"></div><p class="pim-line" aria-live="polite"></p></div>
  </section>
</header>
<div class="board" id="board" role="region" aria-label="Game board"><div id="guide" aria-hidden="true" hidden><i></i><b></b></div><p id="banner" role="status" hidden></p></div>
<div class="controls">
  <div class="swell-meter" role="meter" aria-label="Swell" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0">
    <span class="swell-fill"></span>
    <i style="left:20%"></i><i style="left:35%"></i><i style="left:100%"></i>
    <b>Swell</b>
  </div>
  ${power('break', 'Break', 'M5 4h14l-1 16H6ZM13 4l-3 7 4 2-3 7')}
  ${power('slow', 'Slow', 'M3 9q4.5-4 9 0t9 0M3 16q4.5-3 9 0t9 0')}
  ${power('crash', 'Crash', 'M3 19c2-9 8-15 14-13 5 2 4 9-1 8M3 19q5-4 9 0t9 0')}
  ${button('undo', 'Undo', ' class="for-puzzle"')}${button('reset', 'Reset', ' class="for-puzzle"')}${button('hint', 'Hint', ' class="for-puzzle"')}
  ${button('prev', 'Back', ' class="for-tutorial"')}${button('skip', 'Skip', ' class="for-tutorial"')}
  <button type="button" id="raise">Raise</button>
  <button type="button" id="pause" data-action="pause">Pause</button>
  <p class="hint"></p>
</div>
<div class="note" id="rotate" hidden><span>Tiles are bigger upright: turn your phone.</span>${button('dismiss-rotate', 'OK')}</div>
<p class="note" id="soundhint" hidden>Press a key or click for sound</p>
<div class="overlay" id="overlay">
  ${panel(
    'title',
    'Title',
    `<h1>${LOGO}</h1>
     ${keeper('title')}
     <p class="tagline">The tide is bringing in sea glass. Slide it into poker hands before it reaches the top.</p>
     <div class="menu">
       ${button('daily', '<span id="daily-name">Daily Tide</span><small id="daily-line"></small>', ' class="lead"')}
       ${button('endless', 'Endless')}${button('sprint', 'Sprint (3 min)')}
       ${button('puzzles', 'Puzzles<small id="puzzles-line" aria-hidden="true">New daily puzzle</small>')}${button('learn', '<span id="learn-name">Learn</span><small id="learn-line" hidden>Eight short steps, no timer</small>', ' id="learn"')}
       ${button('howto', 'How to play')}${button('settings', 'Settings')}
       ${button('looks', 'Looks')}${button('records', 'Records')}
       ${button('versus', 'Versus<small>Play a friend</small>')}
     </div>
     <p class="best-line"></p>`,
  )}
  ${panel(
    'versus',
    'Versus',
    `<h2>Versus</h2>
     <p>Play a friend, each on your own screen. Big hands and chains drop frozen tiles on the other board. Last one above the tide wins.</p>
     <p id="versus-error" role="alert" hidden></p>
     <div class="menu">${button('versus-create', 'Create a room', ' class="lead"')}${button('versus-join', 'Join a room')}${button('back', 'Back')}</div>`,
  )}
  ${panel(
    'join',
    'Join a room',
    `<h2>Join a room</h2>
     <p id="join-slots" class="code" aria-live="polite">${'<span></span>'.repeat(CODE_LENGTH)}</p>
     <p id="join-error" role="alert" hidden></p>
     <div class="keypad">${[...CODE_LETTERS].map((l) => button(`key-${l}`, l)).join('')}</div>
     <div class="menu">${button('versus-enter', 'Join', ' class="lead" disabled')}${button('key-delete', 'Delete')}${button('back', 'Back')}</div>`,
  )}
  ${panel(
    'room',
    'Your room',
    `<h2>Your room</h2>
     <p id="room-code" class="code" aria-live="polite"></p>
     <p id="room-state" aria-live="polite"></p>
     <div class="menu">${button('versus-invite', 'Send invite', ' class="lead" disabled')}${button('back', 'Cancel')}</div>
     <div class="shared"></div>`,
  )}
  ${panel(
    'howto',
    'How to play',
    `<h2>How to play</h2>
     <div class="how">
       <p>Slide tiles sideways to make a hand, across or up and down. The hand washes away.</p>
       <table><thead><tr><th scope="col">Hand</th><th scope="col">Example</th><th scope="col">Points</th></tr></thead><tbody>${handRows}</tbody></table>
     </div>
     <div class="how">
       <dl class="tips">${tips}</dl>
       <table class="controls-table"><caption>Controls</caption><thead><tr><th scope="col">Do</th><th scope="col">Touch, mouse</th><th scope="col">Keys</th><th scope="col">Controller</th></tr></thead><tbody>${controlRows}</tbody></table>
     </div>
     ${button('back', 'Back')}`,
  )}
  ${panel(
    'settings',
    'Settings',
    `<h2>Settings</h2>
     ${slider('music', 'Music')}${slider('effects', 'Effects')}
     <div class="menu">
       ${button('toggle-muted', '')}${button('toggle-reducedMotion', '')}
       ${button('toggle-highContrast', '')}${button('toggle-hand', '')}
       ${button('toggle-vibration', '')}${button('toggle-graphics', '')}
       ${button('fullscreen', 'Fullscreen')}${button('reset-progress', 'Reset progress')}${button('back', 'Back')}
     </div>`,
  )}
  ${panel(
    'confirm',
    'Reset progress?',
    `<h2>Reset progress?</h2><p>Best scores, solved puzzles, Daily Tide results, streaks, earned looks and the tutorial mark will be washed away. Settings stay.</p>
     ${button('back', 'Keep them')}${button('confirm-reset', 'Yes, reset')}`,
  )}
  ${panel('records', 'Records', `<h2>Records</h2><div id="records"></div>${button('back', 'Back')}`)}
  ${panel(
    'looks',
    'Looks',
    `<h2>Looks</h2>
     <h3>Tile glass</h3><div id="glass-looks" class="looks"></div>
     <h3>Pim</h3><div id="outfit-looks" class="looks outfits"></div>
     ${button('back', 'Back')}`,
  )}
  ${panel('puzzles', 'Puzzles', `<h2>Puzzles</h2><div class="menu">${button('today-puzzle', '<span id="puzzle-day-name">Daily Puzzle</span><small id="puzzle-day-line"></small>', ' id="today-puzzle" class="lead"')}</div><p id="puzzle-count"></p><p id="puzzle-name" aria-hidden="true"></p><div id="puzzle-grid"></div>${button('back', 'Back')}`)}
  ${panel(
    'daily',
    'Daily Tide',
    `<div class="daily-info">
       <h2 id="daily-title"></h2>
       <p id="daily-date"></p>
       <p id="daily-state" aria-live="polite"></p>
       <div class="daily-actions">
         ${button('daily-play', 'Play', ' id="daily-play" class="lead"')}${button('daily-share', 'Share', ' id="daily-share" hidden')}${button('daily-copy', 'Copy text', ' id="daily-copy" hidden')}
       </div>
       <div class="shared"></div>
       <dl class="results" id="daily-stats"></dl>
     </div>
     <div class="calendar">
       <div class="month">
         ${button('month-prev', '‹', ' aria-label="Previous month"')}<h3 id="month-name"></h3>${button('month-next', '›', ' aria-label="Next month"')}
       </div>
       <div class="week" aria-hidden="true">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}</div>
       <div class="week" id="days"></div>
     </div>
     ${button('back', 'Back')}`,
  )}
  ${panel('paused', 'Paused', `<h2 id="paused-title">Paused</h2><p id="paused-note" hidden>The tide keeps rising while this is open.</p><div class="menu" id="pause-menu"></div>
     <table class="cheatsheet"><caption>Hands</caption><tbody>${handRows}</tbody></table>`)}
  ${panel(
    'over',
    'Results',
    `<h2 id="over-title"></h2>
     ${keeper('over')}
     <dl class="results" id="results"></dl>
     <p id="unlocked" hidden></p>
     <div class="menu" id="over-menu"></div>
     <div id="over-next"></div>
     <div class="shared"></div>`,
  )}
  ${panel(
    'challenge',
    'A friend’s challenge',
    `<h2>A friend sent you a tide</h2>
     ${keeper('challenge')}
     <p id="challenge-what"></p>
     <dl class="results challenge-score"><div class="stat"><dt>Score to beat</dt><dd id="challenge-target"></dd></div></dl>
     <p id="challenge-rule"></p>
     <div class="menu">
       ${button('challenge-play', 'Take it on', ' id="challenge-play" class="lead"')}
       ${button('howto', 'How to play')}${button('quit', 'Title')}
     </div>`,
  )}
  <p class="hint"></p>
</div>
<p class="sr-only" id="announce" role="status" aria-live="polite"></p>
`;
