import { createAudio } from '../audio';
import { createConfig, parseLayout, type GameEvent, type SwellAction } from '../core';
import { createGamepadInput, type PadSnapshot } from '../input/gamepad';
import { isRaiseKey, keyAction } from '../input/keyboard';
import { listenPointer } from '../input/pointer';
import type { Action, Context, Device } from '../input/types';
import { PUZZLES, type Puzzle, type PuzzleGroup } from '../levels/puzzles';
import { THEMES, themeForLevel, type ThemeId } from '../levels/themes';
import { TUTORIAL } from '../levels/tutorial';
import { createScene, handName } from '../render/scene';
import type { PlayMode } from '../ui/hints';
import { createUi, type MenuItem, type Screen } from '../ui/ui';
import { currentDay, dailyConfig, dailySeed, dailyTheme, isLate, recordDaily, stepMonth, streaks, type Month } from './daily';
import { dailyView, handLabel, monthOf, resultLine, titleLine } from './dailyView';
import { canPost, dealNickname, resultItems, scoresUrl, statusText, submitScore, type PostStatus } from './discord';
import { nickname } from './nickname';
import { vibrate } from './feedback';
import { challengeView, outcome, tooFarAhead } from './challengeView';
import { createAccumulator } from './loop';
import { newSeed } from './platform';
import { nextPuzzle, unlockedPuzzles } from './puzzles';
import { canFullscreen, createWakeLock, toggleFullscreen } from './pwa';
import { clearRun, clearRuns, defaultProgress, loadRun, loadSave, saveRun, writeSave } from './save';
import { scoreSubmission } from './scoreMessage';
import { createSession, type Session } from './session';
import { challengeUrl, formatScore, readChallenge, shareText, withoutChallenge, type Challenge } from './share';
import { share } from './shareOut';
import { atRest, canStillPass, instructionFor, newStepGame, passes, swellTargetId, type Verdict } from './tutorial';

/** The Endless twists by level, taken from the level themes. */
const TWISTS = Array.from({ length: THEMES[THEMES.length - 1]!.firstLevel }, (_, i) => themeForLevel(i + 1).twist);
const PUZZLE_THEMES: Record<PuzzleGroup, ThemeId> = {
  Shore: 'lowTide',
  Reef: 'kelpMarket',
  Deep: 'stormDrain',
  Trench: 'iceShelf',
};
/** Ticks a tutorial result stays on screen. */
const TUTORIAL_PAUSE = 100;
const BANNER_TICKS = 180;
/** A Back press this soon after a game ends is not meant for the results. */
const RESULTS_GUARD_MS = 600;
/** Behind a menu only the slow backdrop moves, so draw less often and save power. */
const MENU_DRAW_MS = 80;
/** With `?debug`, `&draw=60000` spaces out all drawing, for machines with no GPU. */
const debugParams = new URLSearchParams(location.search);
const DEBUG_DRAW_MS = debugParams.has('debug') ? Number(debugParams.get('draw')) || 0 : 0;
/** The clock that says which day it is, and so which Daily Tide. */
const today = () => new Date();
const todayDay = () => currentDay(today());
/** Where scores are posted, if this build posts them at all. */
const SCORES_URL = scoresUrl(import.meta.env.VITE_SCORES_URL);

/** A link to a challenge on whatever address the page is served from, and the words around it. */
const textFor = (made: Challenge, best: Parameters<typeof shareText>[1]) =>
  shareText(made, best, challengeUrl(location.origin + location.pathname, made));

export async function startApp(root: HTMLElement) {
  // Read once, then taken off the address so that a reload does not bring it back.
  const incoming = readChallenge(location.search);
  if (incoming !== null) {
    history.replaceState(history.state, '', location.pathname + withoutChallenge(location.search) + location.hash);
  }
  const { save, first } = loadSave();
  writeSave(save);
  const audio = createAudio();
  const wakeLock = createWakeLock();
  const accumulator = createAccumulator();

  let screen: Screen = 'title';
  let device: Device = 'keyboard';
  let mode: PlayMode = 'endless';
  let session: Session;
  let puzzle: Puzzle | null = null;
  /** The Daily Tide being played. `late` is fixed when its counted run starts. */
  const daily = { day: 1, practice: false, late: false };
  /** The Daily Tide screen: its day and month, and the day it took for today. */
  const page: { selected: number; month: Month; today: number } = { selected: 1, month: monthOf(1), today: 1 };
  /** An earlier Daily Tide just left, which its screen opens on next. */
  let leftDaily: number | null = null;
  /** The friend's challenge on screen or being played, until the title. */
  let challenge: Challenge | null = null;
  /** Its score has been passed in this game. */
  let passed = false;
  /** What the results' share button sends; empty for no score. */
  let resultText = '';
  /** Goes up whenever what is on screen changes, so a late share says nothing. */
  let view = 0;
  let sharing = false;
  /** The run on the results screen, if it may be posted to Discord. */
  let post: { day: number; replay: Session['replay']; name: number; status: PostStatus | null } | null = null;
  /** The results menu without the Discord item. */
  let resultMenu: MenuItem[] = [];
  /** The question about posting: where it was asked from and the name it offers. */
  const consent: { from: 'over' | 'settings'; name: number } = { from: 'over', name: 0 };
  const tutorial = { index: 0, verdict: 'playing' as Verdict, wait: 0, target: null as number | null, dirty: false };
  /** Where "Back" leaves How to play and Settings for. */
  const from: { howto: Screen; settings: Screen } = { howto: 'title', settings: 'title' };
  let armed = false;
  let theme: ThemeId = 'lowTide';
  let bannerTicks = 0;
  let pimTicks = 0;
  let rotateTicks = 600;
  let overAt = 0;
  let loopPaused = false;

  const ui = createUi(root, onUiAction, (name, value) => {
    save.settings[name] = value;
    applySettings();
    if (name === 'effects') audio.play('menuMove');
  });
  const scene = await createScene(ui.board, 6, 12);
  const context = (): Context => (screen === 'playing' ? 'game' : 'menu');

  // Held raise, per source.
  const raiseKeys = new Set<string>();
  let raisePointer: number | null = null;
  let raisePad = false;
  const tide = () => mode === 'endless' || mode === 'sprint' || mode === 'daily';
  const raiseHeld = () => tide() && (raiseKeys.size > 0 || raisePointer !== null || raisePad);

  function releaseHolds() {
    raiseKeys.clear();
    releaseRaiseButton();
    pointer.cancel();
  }

  function setArmed(value: boolean) {
    armed = value;
    ui.setArmed(value);
  }

  function show(next: Screen, focus?: string) {
    screen = next;
    view++;
    sharing = false;
    accumulator.reset();
    releaseHolds();
    setArmed(false);
    root.classList.toggle('veiled', next !== 'playing' && next !== 'over');
    if (next === 'title') refreshDailyButton();
    ui.show(next, focus);
    wakeLock.set(next === 'playing');
    if (next === 'paused') audio.pause();
    else if (!document.hidden) audio.resume();
  }

  // Settings and progress ------------------------------------------------------

  function applySettings() {
    const s = save.settings;
    audio.setVolumes({ music: s.music / 100, effects: s.effects / 100 });
    audio.mute(s.muted);
    scene.setReducedMotion(s.reducedMotion === 'system' ? null : s.reducedMotion === 'on');
    scene.setHighContrast(s.highContrast);
    ui.settings(s, canFullscreen(), !!SCORES_URL);
    writeSave(save);
  }

  function refreshMenus() {
    const { bestEndless, bestSprint, solved } = save.progress;
    ui.bestLine(bestEndless, bestSprint, solved.length, PUZZLES.length);
    const open = unlockedPuzzles(PUZZLES, solved);
    ui.puzzles(
      PUZZLES.map((p, i) => ({
        id: p.id,
        name: p.name,
        group: p.group,
        number: i + 1,
        open: open.has(p.id),
        solved: solved.includes(p.id),
      })),
    );
  }

  // Daily Tide screen ----------------------------------------------------------

  function refreshDailyButton() {
    const day = todayDay();
    const results = save.progress.daily;
    const result = results[day];
    ui.dailyButton(day, titleLine(result, !result && !!loadRun(day), streaks(results, day).current));
  }

  /** Tomorrow opens once a friend's link has started it. */
  function lastDay() {
    const next = page.today + 1;
    return save.progress.daily[next] || loadRun(next) ? next : page.today;
  }

  function renderDaily() {
    const { selected, month } = page;
    const run = save.progress.daily[selected] ? null : loadRun(selected);
    ui.daily(dailyView(save.progress.daily, { today: page.today, selected, month, last: lastDay(), run }));
  }

  function selectDay(day: number) {
    page.selected = day;
    page.month = monthOf(day);
    view++;
    ui.clearShare();
    renderDaily();
  }

  function openDaily() {
    page.today = todayDay();
    selectDay(leftDaily ?? page.today);
    leftDaily = null;
    show('daily', 'daily-play');
  }

  function turnMonth(delta: -1 | 1) {
    const month = stepMonth(page.month, delta, lastDay());
    if (!month) return;
    page.month = month;
    renderDaily();
    // Stay on the arrow, unless that was the last month its way.
    const [same, other] = delta < 0 ? ['month-prev', 'month-next'] : ['month-next', 'month-prev'];
    ui.focus(stepMonth(month, delta, lastDay()) ? same : other);
  }

  /** The page was hidden, perhaps over midnight. */
  function refreshDay() {
    if (screen === 'title') refreshDailyButton();
    else if (screen === 'daily' && todayDay() !== page.today) {
      const wasToday = page.selected === page.today;
      page.today = todayDay();
      selectDay(wasToday ? page.today : page.selected);
      ui.focus('daily-play');
    }
  }

  // Starting games -------------------------------------------------------------

  function setTheme(id: ThemeId) {
    theme = id;
    scene.setTheme(id);
    audio.setTheme(id);
  }

  const hasSwell = () => tide() || (mode === 'tutorial' && TUTORIAL[tutorial.index]!.requires === 'swell');

  function begin(next: PlayMode, made: Session) {
    mode = next;
    session = made;
    bannerTicks = pimTicks = 0;
    leftDaily = null;
    passed = !!challenge && session.state.score > challenge.score;
    scene.reset(session.state);
    ui.setMode(mode, hasSwell());
    ui.banner(null);
    ui.lastHand('');
    ui.clearAnnouncement();
    audio.setDanger(false);
    ui.setPim('idle', '');
  }

  function play() {
    updateHud();
    show('playing');
  }

  function startRun(next: 'endless' | 'sprint') {
    // Rows that depend only on the seed, so a friend can be dealt the same tiles.
    const config = createConfig({
      sharedRows: true,
      ...(next === 'endless' ? { twistByLevel: [...TWISTS] } : { mode: 'sprint' }),
    });
    const seed = challenge && challenge.mode !== 'daily' ? challenge.seed : newSeed();
    begin(next, createSession({ seed, config }));
    setTheme('lowTide');
    play();
  }

  /** The first finished run of a day counts; an unfinished one is resumed. Later runs are practice. */
  function startDaily(day: number) {
    const practice = !!save.progress.daily[day];
    const run = practice ? null : loadRun(day);
    Object.assign(daily, { day, practice, late: run ? run.late : isLate(day, todayDay()) });
    const { state, commands, ticks, bestChain, bestHand } = run ?? {};
    const config = dailyConfig();
    begin('daily', createSession({ seed: dailySeed(day), config, state, commands, ticks, bestChain, bestHand }));
    setTheme(dailyTheme(day));
    play();
  }

  /** Keeps the counted run, to be resumed after a reload or a quit. */
  function keepRun() {
    if (mode !== 'daily' || daily.practice || session.state.over) return;
    const { state, bestChain, bestHand } = session;
    const { commands, ticks } = session.replay;
    saveRun(daily.day, { state, commands, ticks, bestChain, bestHand, late: daily.late });
  }

  function startPuzzle(id: string) {
    puzzle = PUZZLES.find((p) => p.id === id) ?? PUZZLES[0]!;
    const config = createConfig({ mode: 'puzzle', moveLimit: puzzle.moveLimit });
    begin(
      'puzzle',
      createSession({ seed: 1, config, layout: parseLayout(puzzle.layout), cursor: { col: 2, row: 0 } }),
    );
    setTheme(PUZZLE_THEMES[puzzle.group]);
    ui.setPim('idle', 'Still water. Take your time.');
    play();
  }

  function startStep(index: number) {
    const step = TUTORIAL[index]!;
    const state = newStepGame(step);
    Object.assign(tutorial, { index, verdict: 'playing', wait: 0, target: swellTargetId(step, state), dirty: false });
    begin('tutorial', createSession({ seed: 1, state, cursor: { col: 2, row: 0 } }));
    setTheme('lowTide');
    ui.setPim('idle', step.pim);
    play();
  }

  function restart() {
    if (mode === 'puzzle') startPuzzle(puzzle!.id);
    else if (mode === 'tutorial') startStep(tutorial.index);
    else if (mode === 'daily') startDaily(daily.day);
    else startRun(mode);
  }

  function quit(to: 'title' | 'puzzles' | 'daily' = 'title') {
    const last = screen === 'challenge' ? 'daily' : mode;
    // Its screen opens on today anyway, so only an earlier tide needs remembering. pause() has kept the run.
    if (last === 'daily' && (screen === 'paused' || screen === 'over') && daily.day !== todayDay()) leftDaily = daily.day;
    challenge = null;
    setTheme('lowTide');
    audio.setDanger(false);
    audio.setIntensity(0);
    refreshMenus();
    ui.setPim('idle', 'Hello! Mind the tide.');
    if (to === 'puzzles') show('puzzles', puzzle?.id);
    else if (to === 'daily') openDaily();
    else show('title', last === 'tutorial' ? 'learn' : last === 'puzzle' ? 'puzzles' : last);
  }

  // A friend's challenge and sharing -------------------------------------------

  function openChallenge(made: Challenge) {
    challenge = made;
    const played = made.mode === 'daily' && !!save.progress.daily[made.day];
    const waiting = made.mode === 'daily' && !!loadRun(made.day);
    ui.challenge(challengeView(made, played, waiting));
    ui.setPim('idle', 'This one washed up with your name on it.');
    show('challenge', 'challenge-play');
  }

  function takeOn() {
    if (challenge?.mode === 'daily') startDaily(challenge.day);
    else if (challenge) startRun(challenge.mode);
  }

  function dailyText(day: number) {
    const result = save.progress.daily[day];
    return result && result.score > 0 ? textFor({ mode: 'daily', day, score: result.score }, result) : '';
  }

  async function offer(text: string) {
    if (!text || sharing) return;
    sharing = true;
    ui.clearShare();
    const asked = view;
    const done = await share(text);
    sharing = false;
    if (asked !== view) return;
    if (done === 'copied') ui.copied();
    else if (done === 'failed') ui.copyByHand(text, device === 'touch' || device === 'mouse');
  }

  function skipStep() {
    if (tutorial.index + 1 < TUTORIAL.length) startStep(tutorial.index + 1);
    else finishTutorial();
  }

  // Posting to Discord ---------------------------------------------------------

  function showPost() {
    if (!post) return;
    ui.postStatus(statusText(post.status, post.name));
    ui.resultMenu(resultItems(resultMenu, post.status));
  }

  function sendPost() {
    const mine = post;
    const name = save.settings.nickname;
    if (!mine || name === null) return;
    Object.assign(mine, { name, status: 'posting' });
    showPost();
    void submitScore(SCORES_URL, scoreSubmission(mine.day, name, mine.replay)).then((status) => {
      mine.status = status;
      // Another game or screen may be up by now.
      if (post === mine && screen === 'over') showPost();
    });
  }

  function openConsent(asked: 'over' | 'settings') {
    consent.from = asked;
    consent.name = save.settings.nickname ?? dealNickname(null);
    ui.discordQuestion(asked === 'over', nickname(consent.name));
    // Not on the button that agrees, where a second hurried press would land.
    show('discord', 'back');
  }

  /** Back to where the question was asked, having agreed or not. */
  function closeConsent(agreed: boolean) {
    if (agreed) {
      Object.assign(save.settings, { discord: 'on', nickname: consent.name });
      applySettings();
    }
    if (consent.from === 'settings') return show('settings', 'discord-setting');
    show('over', agreed ? 'daily-calendar' : 'discord');
    if (agreed) sendPost();
  }

  // Ending games ---------------------------------------------------------------

  function end(results: Parameters<typeof ui.results>[0]) {
    overAt = performance.now();
    writeSave(save);
    post = null;
    resultMenu = results.items;
    ui.results(results);
    ui.banner(null);
    show('over');
  }

  function finishTutorial() {
    save.progress.tutorialDone = true;
    end({
      title: 'You’re ready!',
      mood: 'amazed',
      line: 'That’s everything. The tide is all yours.',
      stats: [],
      items: [
        { action: 'endless', label: 'Play Endless' },
        { action: 'quit', label: 'Title' },
      ],
      announce: 'Tutorial complete.',
    });
  }

  /** A finished tide, against the friend's score if there is one. */
  function endRun(
    results: Parameters<typeof ui.results>[0],
    score: number,
    calendar: MenuItem[],
  ) {
    if (!challenge) return end(results);
    const { beaten, title, mood, line } = outcome(score, challenge.score, results.title);
    const again: MenuItem = { action: 'restart', label: 'Try again' };
    const back: MenuItem[] = resultText ? [{ action: 'share', label: 'Send it back' }] : [];
    end({
      title,
      mood,
      line,
      stats: [...results.stats, ['To beat', formatScore(challenge.score)]],
      items: [...(beaten ? [...back, again] : [again, ...back]), { action: 'quit', label: 'Title' }, ...calendar],
      announce: `${results.announce} ${title} ${line}`,
    });
  }

  function finishRun(sprintDone: boolean) {
    const { score, level, cleared } = session.state;
    const runMode = mode === 'sprint' ? 'sprint' : 'endless';
    const key = runMode === 'sprint' ? 'bestSprint' : 'bestEndless';
    const beaten = score > save.progress[key];
    if (beaten) save.progress[key] = score;
    const best = save.progress[key];
    const chain = session.bestChain > 1 ? `×${session.bestChain}` : '–';
    const title = sprintDone ? 'Time!' : 'The tide won';
    resultText =
      score > 0
        ? textFor({ mode: runMode, seed: session.replay.seed, score }, { hand: session.bestHand, chain: session.bestChain })
        : '';
    const items: MenuItem[] = [
      { action: 'restart', label: 'Play again' },
      ...(resultText ? [{ action: 'share', label: 'Challenge a friend' }] : []),
      { action: 'quit', label: 'Title' },
    ];
    endRun(
      {
        title,
        mood: sprintDone ? 'amazed' : 'defeated',
        line: beaten ? 'A new best!' : sprintDone ? 'Fine sorting.' : 'The lamp’s gone damp.',
        stats: [
          ['Score', formatScore(score)],
          ['Best chain', chain],
          mode === 'sprint' ? ['Tiles cleared', cleared] : ['Level', level],
          ['Best score', formatScore(best)],
        ],
        items,
        announce: `${sprintDone ? 'Time is up.' : 'Game over.'} Score ${score}, best score ${best}.`,
      },
      score,
      [],
    );
  }

  function finishDaily(timeUp: boolean) {
    const { day, late } = daily;
    const { score } = session.state;
    const { bestChain: chain, bestHand: hand } = session;
    const results = save.progress.daily;
    const counted = recordDaily(results, day, { score, chain, hand }, late) === 'counted';
    clearRun(day);
    const standing = results[day]!.score;
    const { current } = streaks(results, todayDay());
    // A friend's score is answered with the run just played, even in practice; otherwise the counted one is shared.
    resultText =
      challenge && !counted
        ? score > 0
          ? textFor({ mode: 'daily', day, score }, { hand, chain, practice: true })
          : ''
        : dailyText(day);
    const calendar: MenuItem = { action: 'daily-calendar', label: 'Calendar' };
    const items: MenuItem[] = [calendar, { action: 'restart', label: 'Practice this tide' }, { action: 'quit', label: 'Title' }];
    // First after the run that counts, else second.
    if (resultText) items.splice(counted ? 0 : 1, 0, { action: 'share', label: 'Share' });
    endRun({
      title: timeUp ? 'Time!' : 'The tide won',
      mood: timeUp ? 'amazed' : 'defeated',
      line: resultLine(counted, late, current, standing),
      stats: [
        ['Score', formatScore(score)],
        ['Best hand', handLabel(hand)],
        ['Best chain', chain > 1 ? `×${chain}` : '–'],
        counted ? ['Streak', current] : ['Your daily score', formatScore(standing)],
      ],
      items,
      announce: `${timeUp ? 'Time is up.' : 'Game over.'} Score ${formatScore(score)}. ${
        counted ? `Daily Tide ${day} recorded.` : `Practice; your daily score is ${formatScore(standing)}.`
      }`,
    }, score, [calendar]);
    if (SCORES_URL && canPost(counted, late)) {
      post = { day, replay: session.replay, name: 0, status: null };
      if (save.settings.discord === 'on') sendPost();
      else showPost();
    }
  }

  function finishPuzzle(solved: boolean) {
    const current = puzzle!;
    if (solved && !save.progress.solved.includes(current.id)) save.progress.solved.push(current.id);
    const next = solved ? nextPuzzle(PUZZLES, save.progress.solved, current.id) : null;
    const items: MenuItem[] = solved
      ? [
          ...(next ? [{ action: 'next', label: 'Next' }] : []),
          { action: 'restart', label: 'Retry' },
          { action: 'list', label: 'Puzzle list' },
        ]
      : [
          { action: 'restart', label: 'Retry' },
          { action: 'undo', label: 'Undo last move' },
          { action: 'list', label: 'Puzzle list' },
        ];
    end({
      title: solved ? 'Solved!' : 'Out of moves',
      mood: solved ? 'pleased' : 'worried',
      line: solved ? 'Every last piece, washed away.' : 'Some glass is left. Try another way.',
      stats: [
        ['Moves', `${session.state.moves} of ${current.moveLimit}`],
        ['Score', session.state.score],
      ],
      items,
      announce: solved ? `${current.name} solved.` : 'Out of moves.',
    });
  }

  // Actions ----------------------------------------------------------------------

  function useSwell(power: SwellAction, at?: { col: number; row: number }) {
    const { state } = session;
    const cost = state.config[`${power}Cost`];
    if (!hasSwell() || state.swell < cost || (mode === 'tutorial' && tutorial.verdict !== 'playing')) return;
    session.swell(power, at);
  }

  function undo() {
    if (mode !== 'puzzle' || !session.undo()) return;
    scene.reset(session.state);
    ui.setPim('idle', 'As it was.');
    play();
  }

  function tool(name: 'undo' | 'reset' | 'hint' | 'prev' | 'skip') {
    if (mode === 'puzzle') {
      if (name === 'undo') undo();
      else if (name === 'reset') startPuzzle(puzzle!.id);
      else if (name === 'hint') {
        ui.setPim('idle', puzzle!.hint);
        if (screen !== 'playing') play();
      }
    } else if (mode === 'tutorial') {
      if (name === 'skip') skipStep();
      else if (name === 'prev' && tutorial.index > 0) startStep(tutorial.index - 1);
    }
  }

  function pauseItems(): MenuItem[] {
    const own: MenuItem[] =
      mode === 'puzzle'
        ? [
            { action: 'undo', label: 'Undo', disabled: !session.canUndo },
            { action: 'hint', label: 'Hint' },
            { action: 'reset', label: 'Reset' },
          ]
        : mode === 'tutorial'
          ? [
              { action: 'prev', label: 'Previous step', disabled: tutorial.index === 0 },
              { action: 'skip', label: 'Skip step' },
            ]
          : mode === 'daily' && !daily.practice
            ? []
            : [{ action: 'restart', label: 'Restart' }];
    return [
      { action: 'resume', label: 'Resume' },
      ...own,
      { action: 'howto', label: 'How to play' },
      { action: 'settings', label: 'Settings' },
      { action: 'quit', label: mode === 'daily' && !daily.practice ? 'Save and quit' : 'Quit to title' },
    ];
  }

  function pause() {
    if (screen !== 'playing') return;
    keepRun();
    ui.pauseMenu(pauseItems());
    show('paused');
  }

  function onUiAction(name: string) {
    const settings = save.settings;
    if (name === 'swell-break') {
      if (screen === 'playing') setArmed(!armed);
      return;
    }
    if (name === 'swell-slow' || name === 'swell-crash') {
      setArmed(false);
      useSwell(name === 'swell-slow' ? 'slow' : 'crash');
      return;
    }
    if (name === 'dismiss-rotate') {
      save.progress.rotateDismissed = true;
      writeSave(save);
      return;
    }
    if (screen !== 'playing') audio.play(name === 'back' ? 'menuBack' : 'menuConfirm');
    if (name === 'endless' || name === 'sprint') startRun(name);
    else if (name === 'learn') startStep(0);
    else if (name === 'daily') openDaily();
    else if (name === 'daily-play') startDaily(page.selected);
    else if (name === 'daily-calendar') quit('daily');
    else if (name === 'daily-share') void offer(dailyText(page.selected));
    else if (name === 'share') void offer(resultText);
    else if (name === 'challenge-play') takeOn();
    else if (name === 'discord') openConsent('over');
    else if (name === 'discord-setting') {
      if (settings.discord !== 'on') openConsent('settings');
      else {
        settings.discord = 'off';
        applySettings();
      }
    } else if (name === 'discord-name') {
      consent.name = dealNickname(consent.name);
      ui.discordName(consent.from === 'over', nickname(consent.name));
    } else if (name === 'discord-agree') closeConsent(true);
    else if (name === 'discord-retry') {
      sendPost();
      ui.focus('daily-calendar');
    }
    else if (name === 'month-prev' || name === 'month-next') turnMonth(name === 'month-prev' ? -1 : 1);
    else if (name.startsWith('day-')) {
      selectDay(Number(name.slice('day-'.length)));
      ui.focus('daily-play');
    }
    else if (name === 'puzzles') {
      refreshMenus();
      const unsolved = PUZZLES.find((p) => !save.progress.solved.includes(p.id));
      show('puzzles', unsolved?.id);
    } else if (name.startsWith('puzzle-')) startPuzzle(name);
    else if (name === 'next') startPuzzle(nextPuzzle(PUZZLES, save.progress.solved, puzzle!.id) ?? puzzle!.id);
    else if (name === 'list') quit('puzzles');
    else if (name === 'restart') restart();
    else if (name === 'pause') pause();
    else if (name === 'resume') show('playing');
    else if (name === 'quit') quit();
    else if (name === 'undo' || name === 'reset' || name === 'hint' || name === 'prev' || name === 'skip') tool(name);
    else if (name === 'howto' || name === 'settings') {
      from[name] = screen;
      show(name);
    } else if (name === 'back') back();
    else if (name === 'fullscreen') toggleFullscreen();
    else if (name === 'reset-progress') show('confirm');
    else if (name === 'confirm-reset') {
      save.progress = { ...defaultProgress(), rotateDismissed: save.progress.rotateDismissed };
      writeSave(save);
      clearRuns();
      refreshMenus();
      show('settings', 'reset-progress');
    } else if (name.startsWith('toggle-')) {
      if (name === 'toggle-muted') settings.muted = !settings.muted;
      else if (name === 'toggle-highContrast') settings.highContrast = !settings.highContrast;
      else if (name === 'toggle-vibration') settings.vibration = !settings.vibration;
      else if (name === 'toggle-hand') settings.hand = settings.hand === 'right' ? 'left' : 'right';
      else {
        const next = { system: 'on', on: 'off', off: 'system' } as const;
        settings.reducedMotion = next[settings.reducedMotion];
      }
      applySettings();
    }
  }

  function back() {
    if (screen === 'howto') show(from.howto, 'howto');
    else if (screen === 'settings') show(from.settings, 'settings');
    else if (screen === 'confirm') show('settings', 'reset-progress');
    else if (screen === 'discord') closeConsent(false);
    else if (screen === 'puzzles') quit();
    else if (screen === 'daily') show('title', 'daily');
    else if (screen === 'challenge') quit();
    else if (screen === 'paused') show('playing');
    else if (screen === 'over' && performance.now() - overAt >= RESULTS_GUARD_MS) {
      quit(mode === 'puzzle' ? 'puzzles' : 'title');
    }
  }

  /** May the player move tiles just now? */
  const canSlide = () =>
    mode !== 'tutorial' || (tutorial.verdict === 'playing' && TUTORIAL[tutorial.index]!.requires !== 'swell');

  function handle(action: Action, pad = false) {
    if (action.type === 'pause') {
      if (screen === 'playing') pause();
      else if (screen === 'paused') show('playing');
    } else if (screen === 'playing') {
      if (action.type === 'cursor') {
        session.moveCursor(action.dir);
        audio.play('cursor');
      } else if (action.type === 'slide') {
        if (canSlide()) session.slideSelected(action.dir);
      } else if (action.type === 'swell') {
        // Puzzles have no Swell, so the controller's buttons do puzzle things there.
        if (mode === 'puzzle') {
          if (pad && action.power !== 'crash') tool(action.power === 'break' ? 'undo' : 'hint');
        } else useSwell(action.power);
      } else if (action.type === 'tool') {
        if (action.name !== 'view') tool(action.name);
        else tool(mode === 'tutorial' ? 'skip' : 'reset');
      }
    } else if (action.type === 'nav') {
      ui.navigate(action.dir);
      audio.play('menuMove');
    } else if (action.type === 'confirm') ui.confirm();
    else if (action.type === 'back') {
      audio.play('menuBack');
      back();
    }
  }

  // Each tick --------------------------------------------------------------------

  function updateHud() {
    const { state } = session;
    ui.setSwell(state.swell);
    if (mode === 'puzzle') {
      const left = puzzle!.moveLimit - state.moves;
      const number = PUZZLES.indexOf(puzzle!) + 1;
      ui.coach(`Puzzle ${number} · ${puzzle!.name}`, `Clear every tile · ${left} ${left === 1 ? 'move' : 'moves'} left`);
      ui.setCanUndo(session.canUndo);
    } else if (mode === 'tutorial') {
      const step = TUTORIAL[tutorial.index]!;
      ui.coach(
        `${tutorial.index + 1} of ${TUTORIAL.length} · ${step.title}`,
        instructionFor(step, device),
      );
      ui.setCanGoBack(tutorial.index > 0);
    } else {
      const { bestEndless, bestSprint } = save.progress;
      const best = mode === 'daily' ? (save.progress.daily[daily.day]?.best ?? 0) : mode === 'sprint' ? bestSprint : bestEndless;
      ui.hud({
        score: state.score,
        level: state.level,
        chain: state.chain,
        best: challenge ? challenge.score : Math.max(best, state.score),
        target: !!challenge,
      });
      if (mode !== 'endless') ui.setTimer(state.config.timeLimit - state.tick);
    }
  }

  function react(events: GameEvent[]) {
    const buzz = (ms: number) => {
      if (save.settings.vibration) vibrate(ms, device === 'gamepad' ? gamepads.activeIndex : null);
    };
    for (const event of events) {
      if (event.type === 'matched') {
        const points = event.hands.reduce((sum, hand) => sum + hand.points, 0);
        const names = event.hands.map(handName).join(' + ');
        ui.lastHand(`${names} +${points}${event.chain > 1 ? ` (chain ×${event.chain})` : ''}`);
        if (tide()) {
          ui.setPim(event.chain > 1 || points >= 500 ? 'amazed' : 'pleased');
          pimTicks = 150;
        }
        buzz(15);
      } else if (event.type === 'broken' || event.type === 'crashed') buzz(30);
      else if (event.type === 'dangerStarted') {
        ui.setPim('worried');
        pimTicks = 0;
        buzz(40);
      } else if (event.type === 'dangerEnded') ui.setPim('idle');
      else if (event.type === 'gameOver') buzz(80);
      else if (event.type === 'levelUp' && mode === 'endless') {
        const next = themeForLevel(event.level);
        if (next.id !== theme) {
          setTheme(next.id);
          ui.banner(`${next.name} · level ${event.level}`);
          bannerTicks = BANNER_TICKS;
        }
      }
    }
  }

  function judge(events: GameEvent[]) {
    const step = TUTORIAL[tutorial.index]!;
    if (tutorial.verdict === 'playing') {
      if (events.some((e) => e.type === 'moved' || e.type === 'broken')) tutorial.dirty = true;
      if (passes(step, events, tutorial.target)) {
        tutorial.verdict = 'passed';
        tutorial.wait = TUTORIAL_PAUSE;
        ui.setPim('pleased', 'Lovely. That’s the way!');
        audio.play('puzzleSolved');
      } else if (tutorial.dirty && atRest(session.state)) {
        tutorial.dirty = false;
        if (canStillPass(step, session.state)) return;
        tutorial.verdict = 'retry';
        tutorial.wait = TUTORIAL_PAUSE;
        ui.setPim('worried', 'Not quite. Let’s set them out again.');
      }
    } else if (atRest(session.state) && --tutorial.wait <= 0) {
      if (tutorial.verdict === 'retry') startStep(tutorial.index);
      else skipStep();
    }
  }

  function tick(): void {
    const events = session.tick(raiseHeld());
    const { state } = session;
    scene.sync(state, events);
    audio.handleEvents(events);
    react(events);
    if (challenge && !passed && state.score > challenge.score) {
      passed = true;
      ui.banner('You’ve passed your friend!');
      ui.setPim('amazed');
      bannerTicks = pimTicks = BANNER_TICKS;
    }
    if (bannerTicks > 0 && --bannerTicks === 0) ui.banner(null);
    if (pimTicks > 0 && --pimTicks === 0) ui.setPim(state.danger === null ? 'idle' : 'worried');
    if (rotateTicks > 0) rotateTicks--;
    let highest = state.board.length - 1;
    while (highest >= 0 && !state.board[highest]) highest--;
    audio.setIntensity(tide() ? (Math.floor(highest / state.config.columns) + 1) / state.config.rows : 0);
    updateHud();
    for (const event of events) {
      if (event.type === 'gameOver') (mode === 'daily' ? finishDaily : finishRun)(false);
      else if (event.type === 'finished') {
        if (mode === 'puzzle') finishPuzzle(event.reason === 'solved');
        else (mode === 'daily' ? finishDaily : finishRun)(true);
      }
    }
    if (mode === 'tutorial' && screen === 'playing') judge(events);
  }

  // Devices ------------------------------------------------------------------

  function setDevice(next: Device) {
    if (next === device) return;
    device = next;
    ui.setDevice(next);
    if (session && mode === 'tutorial') updateHud();
  }

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    setDevice('keyboard');
    const where = context();
    if (where === 'game' && isRaiseKey(event.code)) {
      event.preventDefault();
      if (!event.repeat) raiseKeys.add(event.code);
      return;
    }
    const press = event.code === 'Enter' || event.code === 'Space';
    // A key still held from the last screen, or still being tapped to raise, must
    // not press this screen's button.
    const early = screen === 'over' && event.code === 'Space' && performance.now() - overAt < RESULTS_GUARD_MS;
    if (press && (event.repeat || early)) event.preventDefault();
    const action = keyAction(event.code, event.repeat, where);
    if (!action) return;
    event.preventDefault();
    handle(action);
  });
  window.addEventListener('keyup', (event) => raiseKeys.delete(event.code));

  window.addEventListener('pointerdown', (event) => setDevice(event.pointerType === 'mouse' ? 'mouse' : 'touch'), true);

  const pointer = listenPointer(ui.board, {
    state: () => (screen === 'playing' ? session.state : null),
    geometry: () => scene.geometry(accumulator.alpha),
    tap: (col, row) => {
      if (!armed) return false;
      if (session.state.board[row * session.state.config.columns + col]) {
        useSwell('break', { col, row });
        setArmed(false);
      }
      return true;
    },
    select: (col, row) => session.select({ col, row }),
    slideTo: (slide) => {
      if (canSlide()) session.slideTo(slide);
    },
  });

  const raiseButton = ui.raiseButton;
  function releaseRaiseButton() {
    raisePointer = null;
    raiseButton.classList.remove('held');
  }
  raiseButton.addEventListener('pointerdown', (event) => {
    if (screen !== 'playing' || event.button !== 0) return;
    event.preventDefault();
    raisePointer = event.pointerId;
    raiseButton.setPointerCapture(event.pointerId);
    raiseButton.classList.add('held');
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    raiseButton.addEventListener(type, (event) => {
      if (event.pointerId === raisePointer) releaseRaiseButton();
    });
  }
  raiseButton.addEventListener('contextmenu', (event) => event.preventDefault());

  const gamepads = createGamepadInput();
  function pollGamepads(now: number) {
    let pads: PadSnapshot[] = [];
    try {
      pads = [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => !!p && p.connected);
    } catch {
      // Blocked by a permissions policy: play without a controller.
    }
    const frame = gamepads.poll(pads, now, context(), screen);
    raisePad = frame.raise;
    if (frame.activity) {
      setDevice('gamepad');
      audio.unlock();
    }
    if (frame.lost) pause();
    for (const action of frame.actions) handle(action, true);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause();
      audio.pause();
    } else {
      refreshDay();
      if (screen !== 'paused') audio.resume();
    }
  });
  window.addEventListener('blur', () => {
    releaseHolds();
    pause();
  });

  // Loop ---------------------------------------------------------------------

  const phoneOnItsSide = window.matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 520px)');
  let last = performance.now();
  let drawnAt = -Infinity;
  let drawnScreen: Screen | null = null;
  function frame(now: number) {
    const elapsed = now - last;
    last = now;
    pollGamepads(now);
    if (screen === 'playing' && !loopPaused) {
      for (let n = accumulator.advance(elapsed); n > 0 && screen === 'playing'; n--) tick();
    }
    const playing = screen === 'playing';
    ui.note('rotate', playing && !save.progress.rotateDismissed && rotateTicks > 0 && phoneOnItsSide.matches);
    ui.note('soundhint', playing && device === 'gamepad' && audio.status() === 'locked');
    requestAnimationFrame(frame);
    // A new screen or size is drawn at once.
    const resized = scene.resize();
    const wait = Math.max(playing ? 0 : MENU_DRAW_MS, DEBUG_DRAW_MS);
    if (!resized && screen === drawnScreen && now - drawnAt < wait) return;
    drawnAt = now;
    drawnScreen = screen;
    // Under a finger the cursor only marks the tile being dragged, or the one to break.
    const target = mode === 'tutorial' ? TUTORIAL[tutorial.index]!.swellTarget : undefined;
    let cursor = !playing ? null : device !== 'touch' || pointer.dragging ? session.cursor : null;
    if (playing && device === 'touch' && target && tutorial.verdict === 'playing') cursor = target;
    scene.draw(session.state, playing && !loopPaused ? accumulator.alpha : 1, cursor, now);
  }

  // A board to draw behind the title.
  session = createSession({ seed: newSeed() });
  scene.reset(session.state);
  applySettings();
  setTheme('lowTide');
  setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard');
  refreshMenus();
  const stale = incoming !== null && incoming !== 'unknown' && tooFarAhead(incoming, todayDay());
  if (incoming && incoming !== 'unknown' && !stale) openChallenge(incoming);
  else {
    const hello = first ? 'Hello! New here? Try Learn.' : 'Hello! Mind the tide.';
    const trouble = stale ? 'That tide hasn’t come in yet.' : 'That link’s been in the water too long. I can’t read it.';
    ui.setPim('idle', incoming === null ? hello : trouble);
    show('title', first ? 'learn' : save.progress.daily[todayDay()] ? 'endless' : 'daily');
  }
  requestAnimationFrame(frame);

  return {
    getState: () => session.state,
    getReplay: () => session.replay,
    getCursor: () => session.cursor,
    getScreen: () => screen,
    getGeometry: () => scene.geometry(1),
    getSave: () => save,
    getMode: () => mode,
    getDaily: () => ({ day: daily.day, practice: daily.practice }),
    getTutorial: () => ({ index: tutorial.index, verdict: tutorial.verdict }),
    /** Reads the controllers as if a frame came at this time. */
    pollPads: (now: number) => pollGamepads(now),
    pauseLoop: (paused: boolean) => {
      loopPaused = paused;
    },
    step: (ticks = 1) => {
      for (let i = 0; i < ticks && screen === 'playing'; i++) tick();
    },
  };
}

export type DebugApi = Awaited<ReturnType<typeof startApp>>;
