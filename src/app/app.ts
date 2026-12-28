import { createAudio } from '../audio';
import { createConfig, incomingCount, parseLayout, type GameEvent, type SwellAction } from '../core';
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
import { bestSwap, HINT_AFTER } from './hint';
import { currentDay, dailyConfig, EASED_DAY, dailySeed, dailyTheme, isLate, recordDaily, stepMonth, streaks, type Month } from './daily';
import { createVersus } from './versusFlow';
import { CODE_LETTERS, isRoomCode } from '../versus/protocol';
import { dailyView, handLabel, monthOf, resultLine, titleLine } from './dailyView';
import { postDaily, scoresUrl } from './scorePost';
import { spokenBanner } from '../render/callout';
import { vibrate } from './feedback';
import { challengeView, outcome } from './challengeView';
import { earnedLooks, GLASS_LOOKS, OUTFIT_LOOKS, ruleText, worn } from './looks';
import { createAccumulator } from './loop';
import { ghostScore, recordPace } from './ghost';
import { DAILY_PREFIX, dailyPuzzle, puzzleDayLine, puzzleShareText, puzzleStreak, type PuzzleDay } from './dailyPuzzle';
import { BEST_HANDS } from './bestHand';
import { newSeed } from './platform';
import { records } from './records';
import { nextPuzzle, unlockedPuzzles } from './puzzles';
import { createQuality, GRAPHICS, SAVER_DRAW_MS } from './quality';
import { canFullscreen, createWakeLock, toggleFullscreen } from './pwa';
import { clearRun, clearRuns, defaultProgress, loadRun, loadSave, saveRun, takeUp, writeSave, type Progress } from './save';
import { scoreSubmission } from './scoreMessage';
import { createSession, type Session } from './session';
import { formatScore, readChallenge, shareText, withoutChallenge, type Challenge, type Shared } from './share';
import { copy, hasShareSheet, share } from './shareOut';
import { atRest, canStillPass, instructionFor, newStepGame, passes, swellTargetId, type Verdict } from './tutorial';

/** The Endless twists by level, taken from the level themes. */
const TWISTS = Array.from({ length: THEMES[THEMES.length - 1]!.firstLevel }, (_, i) => themeForLevel(i + 1).twist);
const PUZZLE_THEMES: Record<PuzzleGroup, ThemeId> = {
  Shore: 'lowTide',
  Reef: 'kelpMarket',
  Deep: 'stormDrain',
  Trench: 'iceShelf',
  Harbor: 'nightHarbor',
};
/** Ticks a tutorial result stays on screen. */
const TUTORIAL_PAUSE = 100;
const BANNER_TICKS = 180;
/** A Back press this soon after a game ends is not meant for the results. */
const RESULTS_GUARD_MS = 1000;
/** The board keeps moving this long after a game, while the results come in. */
const END_BEAT_MS = 1500;
/** Behind a menu only the slow backdrop moves, so draw less often and save power. */
const MENU_DRAW_MS = 80;
/**
 * Draws are at least this far apart, which halves the work on 120 Hz screens
 * and leaves 60 to 90 Hz ones alone.
 */
const PLAY_DRAW_MS = 10;
/** With `?debug`, for machines with no GPU: `&draw=off` draws nothing and `&draw=60000` spaces draws out. */
const debugParams = new URLSearchParams(location.search);
const DEBUG_DRAW = debugParams.has('debug') ? debugParams.get('draw') : null;
const DEBUG_DRAW_MS = Number(DEBUG_DRAW) || 0;
/** The clock that says which day it is, and so which Daily Tide. */
const today = () => new Date();
const todayDay = () => currentDay(today());
/** Nothing learnt or played yet. */
const isNewcomer = (p: Progress) =>
  !p.tutorialDone && !p.bestEndless && !p.bestSprint && p.solved.length === 0 &&
  Object.keys(p.daily).length === 0 && Object.keys(p.puzzleDays).length === 0;
/** Where scores are posted, if this build posts them at all. */
const SCORES_URL = scoresUrl(import.meta.env.VITE_SCORES_URL);

/** Challenge links go to whatever address the page is served from. */
const textFor = (run: Shared, best: Parameters<typeof shareText>[1]) => shareText(run, best, location.origin + location.pathname);

export async function startApp(root: HTMLElement) {
  // Read once, then taken off the address so that a reload does not bring it back.
  const incoming = readChallenge(location.search);
  const invite = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? null;
  if (incoming !== null || invite !== null) {
    // Edited as text, so that the other parameters stay exactly as they were.
    const rest = withoutChallenge(location.search).replace(/^\?/, '').split('&').filter((p) => p && !p.startsWith('room='));
    history.replaceState(history.state, '', location.pathname + (rest.length ? `?${rest.join('&')}` : '') + location.hash);
  }
  const { save } = loadSave();
  writeSave(save);
  const audio = createAudio();
  const wakeLock = createWakeLock();
  const accumulator = createAccumulator();
  const quality = createQuality();

  let screen: Screen = 'title';
  let device: Device = 'keyboard';
  let mode: PlayMode = 'endless';
  let session: Session;
  let puzzle: Puzzle | null = null;
  /** Set while the puzzle is the day's: its number and fewest moves. */
  let puzzleDay: { day: number; par: number } | null = null;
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
  /** The tick of the last hand made, or of the start, for the Daily Tide's nudge. */
  let handTick = 0;
  /** This run's score as it grows, and the ghost it is racing. */
  let pace: number[] = [];
  let ghost: { who: string; pace: readonly number[]; final: number } | null = null;
  /** The best score this run has yet to beat, or 0 for none. */
  let toBeat = 0;
  /** What the results' share button sends; empty for no score. */
  let resultText = '';
  /** Goes up whenever what is on screen changes, so a late share says nothing. */
  let view = 0;
  let sharing = false;
  const tutorial = { index: 0, verdict: 'playing' as Verdict, wait: 0, target: null as number | null, dirty: false };
  /** Where "Back" leaves How to play and Settings for. */
  const from: { howto: Screen; settings: Screen } = { howto: 'title', settings: 'title' };
  let armed = false;
  let theme: ThemeId = 'lowTide';
  let bannerTicks = 0;
  let pimTicks = 0;
  let rotateTicks = 600;
  let overAt = 0;
  /** The looks already earned when this game began. */
  let had: string[] = [];
  let loopPaused = false;

  const ui = createUi(root, onUiAction, (name, value) => {
    save.settings[name] = value;
    changeSettings();
    if (name === 'effects') audio.play('menuMove');
  });
  const scene = await createScene(ui.board, 6, 12);
  const context = (): Context => (screen === 'playing' ? 'game' : 'menu');

  // Held raise, per source.
  const raiseKeys = new Set<string>();
  let raisePointer: number | null = null;
  let raisePad = false;
  const versus = createVersus({
    ui,
    screen: () => screen,
    show,
    play(made) {
      challenge = null;
      ghost = null;
      begin('versus', made);
      setTheme('lowTide');
      ui.setPim('idle', 'Send them something cold.');
      play();
    },
    end,
    score: () => session.state.score,
    bestChain: () => session.bestChain,
    incoming(count) {
      session.receive(count);
      ui.say(`${count} frozen tiles coming.`);
    },
    rivalBoard: (cells) => ui.rivalBoard(cells, worn(GLASS_LOOKS, save.settings.glass, save.progress)),
    banner(text) {
      ui.banner(text);
      bannerTicks = BANNER_TICKS / 2;
    },
    tone: (name) => audio.play(name),
  });
  /** A match goes on behind its menus: nobody can hold the rival's tide still. */
  const behindMenu = () => screen === 'paused' || screen === 'howto' || screen === 'settings' || screen === 'confirm';
  const running = () => screen === 'playing' || (versus.playing && behindMenu());
  const tide = () => mode === 'endless' || mode === 'sprint' || mode === 'daily' || mode === 'versus';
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

  const lessonStep = () => Math.min(save.progress.lesson, TUTORIAL.length - 1);

  function show(next: Screen, focus?: string) {
    screen = next;
    view++;
    sharing = false;
    accumulator.reset();
    releaseHolds();
    setArmed(false);
    root.classList.toggle('veiled', next !== 'playing' && next !== 'over');
    if (next === 'title') {
      refreshDailyButton();
      ui.newcomer(isNewcomer(save.progress), lessonStep(), TUTORIAL.length);
    }
    ui.show(next, focus);
    wakeLock.set(next === 'playing' || versus.playing);
    if (next === 'paused' && !versus.playing) audio.pause();
    else if (!document.hidden) audio.resume();
  }

  // Settings and progress ------------------------------------------------------

  function applySettings() {
    const s = save.settings;
    audio.setVolumes({ music: s.music / 100, effects: s.effects / 100 });
    audio.mute(s.muted);
    scene.setReducedMotion(s.reducedMotion === 'system' ? null : s.reducedMotion === 'on');
    scene.setHighContrast(s.highContrast);
    applyLooks();
    quality.choose(s.graphics);
    scene.setQuality(quality.tier);
    ui.settings(s, canFullscreen());
  }

  function changeSettings() {
    applySettings();
    writeSave(save);
  }

  function applyLooks() {
    const { settings, progress } = save;
    scene.setGlass(worn(GLASS_LOOKS, settings.glass, progress));
    ui.setOutfit(worn(OUTFIT_LOOKS, settings.outfit, progress));
  }

  function showLooks() {
    const { settings, progress } = save;
    const cards = <Id extends string>(looks: typeof GLASS_LOOKS | typeof OUTFIT_LOOKS, chosen: Id) =>
      looks.map((look) => {
        const { id, name, earned } = look;
        return { id, name, rule: ruleText(look, progress), open: earned(progress), chosen: id === chosen };
      });
    ui.looks(
      cards(GLASS_LOOKS, worn(GLASS_LOOKS, settings.glass, progress)),
      cards(OUTFIT_LOOKS, worn(OUTFIT_LOOKS, settings.outfit, progress)),
    );
  }

  /** The day's record, made on first use. */
  const puzzleRecord = (day: number): PuzzleDay =>
    (save.progress.puzzleDays[day] ??= { moves: 0, solved: false, hint: false });

  function refreshPuzzleDay() {
    const day = todayDay();
    const record = save.progress.puzzleDays[day];
    ui.dailyPuzzle(day, puzzleDayLine(record, dailyPuzzle(day).par), !record?.solved);
  }

  function refreshMenus() {
    refreshPuzzleDay();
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

  function renderDaily() {
    const { selected, month } = page;
    const run = save.progress.daily[selected] ? null : loadRun(selected);
    const view = dailyView(save.progress.daily, { today: page.today, selected, month, run });
    ui.daily(view, hasShareSheet());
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
    const month = stepMonth(page.month, delta, page.today);
    if (!month) return;
    page.month = month;
    renderDaily();
    // Stay on the arrow, unless that was the last month its way.
    const [same, other] = delta < 0 ? ['month-prev', 'month-next'] : ['month-next', 'month-prev'];
    ui.focus(stepMonth(month, delta, page.today) ? same : other);
  }

  /** The page was hidden, perhaps over midnight. */
  function refreshDay() {
    if (screen === 'title' || screen === 'puzzles') refreshPuzzleDay();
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
    had = earnedLooks(save.progress);
    bannerTicks = pimTicks = 0;
    leftDaily = null;
    passed = !!challenge && session.state.score > challenge.score;
    toBeat = challenge ? 0 : next === 'endless' ? save.progress.bestEndless : next === 'sprint' ? save.progress.bestSprint : 0;
    handTick = session.state.tick;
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
    const seed = challenge ? challenge.seed : newSeed();
    // Race the friend if the link brought their pace, else your own best.
    const { bestSprint, bestEndless, sprintPace, endlessPace } = save.progress;
    const own = next === 'sprint' ? { pace: sprintPace, final: bestSprint } : { pace: endlessPace, final: bestEndless };
    pace = [];
    ghost = challenge
      ? challenge.pace
        ? { who: 'Friend', pace: challenge.pace, final: challenge.score }
        : null
      : own.pace.length
        ? { who: 'Best run', ...own }
        : null;
    begin(next, createSession({ seed, config }));
    setTheme('lowTide');
    play();
  }

  /** The first finished run of a day counts; an unfinished one is resumed. Later runs are practice. */
  function startDaily(day: number) {
    const practice = !!save.progress.daily[day];
    const run = practice ? null : loadRun(day);
    Object.assign(daily, { day, practice, late: run ? run.late : isLate(day, todayDay()) });
    const { state, commands, ticks, bestChain, bestHand, stretches } = run ?? {};
    const config = dailyConfig(day);
    begin('daily', createSession({ seed: dailySeed(day), config, state, commands, ticks, bestChain, bestHand, stretches }));
    setTheme(dailyTheme(day));
    play();
  }

  /** Keeps the counted run, to be resumed after a reload or a quit. */
  function keepRun() {
    if (mode !== 'daily' || daily.practice || session.state.over) return;
    const { state, bestChain, bestHand, stretches } = session;
    const { commands, ticks } = session.replay;
    saveRun(daily.day, { state, commands, ticks, bestChain, bestHand, stretches, late: daily.late });
  }

  function startPuzzle(id: string) {
    if (id.startsWith(DAILY_PREFIX)) {
      const day = Number(id.slice(DAILY_PREFIX.length));
      const made = dailyPuzzle(day);
      puzzle = made.puzzle;
      puzzleDay = { day, par: made.par };
    } else {
      puzzle = PUZZLES.find((p) => p.id === id) ?? PUZZLES[0]!;
      puzzleDay = null;
    }
    const config = createConfig({ mode: 'puzzle', moveLimit: puzzle.moveLimit });
    begin(
      'puzzle',
      createSession({ seed: 1, config, layout: parseLayout(puzzle.layout), cursor: { col: 2, row: 0 } }),
    );
    setTheme(puzzleDay ? dailyTheme(puzzleDay.day) : PUZZLE_THEMES[puzzle.group]);
    ui.setPim('idle', 'Still water. Take your time.');
    play();
  }

  function startStep(index: number) {
    const step = TUTORIAL[index]!;
    const state = newStepGame(step);
    Object.assign(tutorial, { index, verdict: 'playing', wait: 0, target: swellTargetId(step, state), dirty: false });
    if (save.progress.lesson !== index) {
      save.progress.lesson = index;
      writeSave(save);
    }
    begin('tutorial', createSession({ seed: 1, state, cursor: { col: 2, row: 0 } }));
    setTheme('lowTide');
    ui.setPim('idle', step.pim);
    play();
  }

  function restart() {
    if (mode === 'puzzle') startPuzzle(puzzle!.id);
    else if (mode === 'tutorial') startStep(tutorial.index);
    else if (mode === 'daily') startDaily(daily.day);
    else if (mode !== 'versus') startRun(mode);
  }

  function quit(to: 'title' | 'puzzles' | 'daily' = 'title') {
    const last = screen === 'challenge' ? 'daily' : ['versus', 'join', 'room'].includes(screen) ? 'versus' : mode;
    versus.leave();
    ui.banner(null);
    // Its screen opens on today anyway, so only an earlier tide needs remembering. pause() has kept the run.
    if (last === 'daily' && (screen === 'paused' || screen === 'over') && daily.day !== todayDay()) leftDaily = daily.day;
    challenge = null;
    setTheme('lowTide');
    audio.setDanger(false);
    audio.setIntensity(0);
    refreshMenus();
    ui.setPim('idle', 'Hello! Mind the tide.');
    if (to === 'puzzles') show('puzzles', puzzleDay ? 'today-puzzle' : puzzle?.id);
    else if (to === 'daily') openDaily();
    else show('title', last === 'tutorial' ? 'learn' : last === 'puzzle' ? 'puzzles' : last);
  }

  // A friend's challenge and sharing -------------------------------------------

  function openChallenge(made: Challenge) {
    challenge = made;
    ui.challenge(challengeView(made));
    ui.setPim('idle', 'This one washed up with your name on it.');
    show('challenge', 'challenge-play');
  }

  /** Today's streak, to go with today's tide. */
  const shareStreak = (day: number) => (day === todayDay() ? streaks(save.progress.daily, day).current : 0);

  function dailyText(day: number) {
    const result = save.progress.daily[day];
    if (!result || result.score <= 0) return '';
    return textFor({ mode: 'daily', day, score: result.score }, { ...result, streak: shareStreak(day) });
  }

  async function offer(text: string, via = share) {
    if (!text || sharing) return;
    sharing = true;
    ui.clearShare();
    const asked = view;
    const done = await via(text);
    sharing = false;
    if (asked !== view) return;
    if (done === 'copied') ui.copied();
    else if (done === 'failed') ui.copyByHand(text, device === 'touch' || device === 'mouse');
  }

  function skipStep() {
    if (tutorial.index + 1 < TUTORIAL.length) startStep(tutorial.index + 1);
    else finishTutorial();
  }

  // Ending games ---------------------------------------------------------------

  function end(results: Parameters<typeof ui.results>[0]) {
    overAt = performance.now();
    writeSave(save);
    ui.results(results);
    const found = earnedLooks(save.progress).filter((name) => !had.includes(name));
    ui.unlocked(found);
    ui.banner(null);
    show('over');
  }

  function finishTutorial() {
    save.progress.tutorialDone = true;
    save.progress.lesson = 0;
    end({
      title: 'You’re ready!',
      mood: 'amazed',
      // The lessons run in still water, so this is where the tide is explained.
      line: 'Now the tide rises. Clear hands before the glass reaches the top!',
      stats: [],
      items: [
        { action: 'endless', label: 'Play Endless' },
        { action: 'daily', label: 'Daily Tide' },
        { action: 'puzzles', label: 'Puzzles' },
        { action: 'quit', label: 'Title' },
      ],
      announce: 'Tutorial complete.',
    });
  }

  /** The sharing buttons of a results menu: a copy button too where Share opens the share sheet. */
  const shareItems = (label: string): MenuItem[] => [
    { action: 'share', label },
    ...(hasShareSheet() ? [{ action: 'copy', label: 'Copy text' }] : []),
  ];

  /** Feats that unlock looks, kept from every finished run. */
  function recordFeats() {
    const p = save.progress;
    p.bestChain = Math.max(p.bestChain, session.bestChain);
    const hand = session.bestHand;
    if (hand && (!p.bestHand || BEST_HANDS.indexOf(hand) > BEST_HANDS.indexOf(p.bestHand))) p.bestHand = hand;
  }

  function finishRun(sprintDone: boolean) {
    recordFeats();
    const { score, level, cleared } = session.state;
    const runMode = mode === 'sprint' ? 'sprint' : 'endless';
    const key = runMode === 'sprint' ? 'bestSprint' : 'bestEndless';
    const beaten = score > save.progress[key];
    if (beaten) {
      save.progress[key] = score;
      save.progress[`${runMode}Pace`] = [...pace];
    }
    const best = save.progress[key];
    const chain = session.bestChain > 1 ? `×${session.bestChain}` : '–';
    const title = sprintDone ? 'Time!' : 'The tide won';
    resultText =
      score > 0
        ? textFor(
            { mode: runMode, seed: session.replay.seed, score, pace },
            { hand: session.bestHand, chain: session.bestChain, stretches: session.survived },
          )
        : '';
    const items: MenuItem[] = [
      { action: 'restart', label: 'Play again' },
      ...(resultText ? shareItems('Challenge a friend') : []),
      { action: 'quit', label: 'Title' },
    ];
    const results: Parameters<typeof ui.results>[0] = {
      title,
      mood: sprintDone ? 'amazed' : 'defeated',
      // With no hand made yet, a tip is worth more than a verdict.
      line: !session.bestHand
        ? 'Tip: three of a rank in a line makes a hand.'
        : beaten
          ? 'A new best!'
          : sprintDone
            ? 'Fine sorting.'
            : 'The lamp’s gone damp.',
      stats: [
        ['Score', formatScore(score)],
        ['Best chain', chain],
        mode === 'sprint' ? ['Tiles cleared', cleared] : ['Level', level],
        ['Best score', formatScore(best)],
      ],
      items,
      announce: `${sprintDone ? 'Time is up.' : 'Game over.'} Score ${score}, best score ${best}.`,
    };
    end(challenge ? against(results, score, challenge.score) : results);
  }

  /** The results of a run that answered a friend's score. */
  function against(results: Parameters<typeof ui.results>[0], score: number, target: number) {
    const { beaten, title, mood, line } = outcome(score, target, results.title);
    const again: MenuItem = { action: 'restart', label: 'Try again' };
    const back = resultText ? shareItems('Send it back') : [];
    return {
      title,
      mood,
      line,
      stats: [...results.stats, ['To beat', formatScore(target)] as [string, string]],
      items: [...(beaten ? [...back, again] : [again, ...back]), { action: 'quit', label: 'Title' }],
      announce: `${results.announce} ${title} ${line}`,
    };
  }

  /** Today's Daily Puzzle or Daily Tide, whichever the game just ended was not, if it is unplayed. */
  function nextDaily(from: 'tide' | 'puzzle'): MenuItem | undefined {
    const day = todayDay();
    if (from === 'tide') {
      return save.progress.puzzleDays[day]?.solved ? undefined : { action: 'next-puzzle', label: 'Next: today’s Daily Puzzle' };
    }
    return save.progress.daily[day] ? undefined : { action: 'next-tide', label: 'Next: today’s Daily Tide' };
  }

  function finishDaily(timeUp: boolean) {
    recordFeats();
    const { day, late } = daily;
    const { score } = session.state;
    const { bestChain: chain, bestHand: hand, survived: stretches } = session;
    const results = save.progress.daily;
    const counted = recordDaily(results, day, { score, chain, hand, stretches }, late) === 'counted';
    clearRun(day);
    const standing = results[day]!.score;
    const { current } = streaks(results, todayDay());
    resultText = dailyText(day);
    const items: MenuItem[] = [
      { action: 'daily-calendar', label: 'Calendar' },
      { action: 'restart', label: 'Practice this tide' },
      { action: 'quit', label: 'Title' },
    ];
    // First after the run that counts, else second.
    if (resultText) items.splice(counted ? 0 : 1, 0, ...shareItems('Share'));
    end({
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
      next: nextDaily('tide'),
      announce: `${timeUp ? 'Time is up.' : 'Game over.'} Score ${formatScore(score)}. ${
        counted ? `Daily Tide ${day} recorded.` : `Practice; your daily score is ${formatScore(standing)}.`
      }`,
    });
    postDaily(SCORES_URL, counted, late, () => scoreSubmission(day, session.replay));
  }

  function finishPuzzle(solved: boolean) {
    const current = puzzle!;
    if (puzzleDay) return finishDailyPuzzle(solved, puzzleDay);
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

  function finishDailyPuzzle(solved: boolean, { day, par }: { day: number; par: number }) {
    const record = puzzleRecord(day);
    const counted = solved && !record.solved;
    if (counted) record.solved = true;
    const streak = day === todayDay() ? puzzleStreak(save.progress.puzzleDays, day) : 0;
    resultText = record.solved ? puzzleShareText(day, record, par, streak) : '';
    const list = { action: 'list', label: 'Puzzle list' };
    const again = { action: 'restart', label: solved ? 'Play again' : 'Retry' };
    end({
      title: solved ? 'Solved!' : 'Out of moves',
      mood: solved ? (record.moves <= par ? 'amazed' : 'pleased') : 'worried',
      line: !solved
        ? 'Set them out again. Your moves are still counting.'
        : !counted
          ? 'Practice: your first solve stands.'
          : record.moves <= par
            ? 'Right on par. Not a drop wasted.'
            : 'Every last piece, washed away.',
      stats: [
        ['Moves taken', record.moves],
        ['Par', par],
        ...(solved && streak >= 2 ? [['Streak', streak] as [string, number]] : []),
      ],
      items: solved
        ? [...(resultText ? shareItems('Share') : []), again, list]
        : [again, { action: 'undo', label: 'Undo last move' }, list],
      next: solved ? nextDaily('puzzle') : undefined,
      announce: solved ? `Daily Puzzle ${day} solved.` : 'Out of moves.',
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
        if (puzzleDay && !puzzleRecord(puzzleDay.day).solved) {
          puzzleRecord(puzzleDay.day).hint = true;
          writeSave(save);
        }
        if (screen !== 'playing') play();
      }
    } else if (mode === 'tutorial') {
      if (name === 'skip') skipStep();
      else if (name === 'prev' && tutorial.index > 0) startStep(tutorial.index - 1);
    }
  }

  function pauseItems(): MenuItem[] {
    if (versus.playing) {
      return [
        { action: 'resume', label: 'Resume' },
        { action: 'howto', label: 'How to play' },
        { action: 'settings', label: 'Settings' },
        { action: 'quit', label: 'Leave match' },
      ];
    }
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
    ui.pauseMenu(pauseItems(), versus.playing);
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
    // A newcomer carries on from the step they left.
    else if (name === 'learn') startStep(isNewcomer(save.progress) ? lessonStep() : 0);
    else if (name === 'daily' || name === 'next-tide') openDaily();
    else if (name === 'next-puzzle') startPuzzle(`${DAILY_PREFIX}${todayDay()}`);
    else if (name === 'versus-invite') void offer(`Poker Crash 🌊 Play me! Room ${versus.code}\n${location.origin}${location.pathname}?room=${versus.code}`);
    else if (name.startsWith('versus') || name.startsWith('key-')) versus.action(name);
    else if (name === 'daily-play') startDaily(page.selected);
    else if (name === 'daily-calendar') quit('daily');
    else if (name === 'daily-share') void offer(dailyText(page.selected));
    else if (name === 'daily-copy') void offer(dailyText(page.selected), copy);
    else if (name === 'share') void offer(resultText);
    else if (name === 'copy') void offer(resultText, copy);
    else if (name === 'challenge-play') startRun(challenge!.mode);
    else if (name === 'month-prev' || name === 'month-next') turnMonth(name === 'month-prev' ? -1 : 1);
    else if (name.startsWith('day-')) {
      selectDay(Number(name.slice('day-'.length)));
      ui.focus('daily-play');
    }
    else if (name === 'records') {
      ui.records(records(save.progress, PUZZLES.length));
      show('records');
    } else if (name === 'looks') {
      showLooks();
      show('looks', `glass-${worn(GLASS_LOOKS, settings.glass, save.progress)}`);
    } else if (name.startsWith('glass-') || name.startsWith('outfit-')) {
      const id = name.slice(name.indexOf('-') + 1);
      if (name.startsWith('glass-')) settings.glass = GLASS_LOOKS.find((l) => l.id === id)!.id;
      else settings.outfit = OUTFIT_LOOKS.find((l) => l.id === id)!.id;
      changeSettings();
      showLooks();
      ui.focus(name);
    } else if (name === 'puzzles') {
      refreshMenus();
      const unsolved = PUZZLES.find((p) => !save.progress.solved.includes(p.id));
      show('puzzles', unsolved?.id);
    } else if (name === 'today-puzzle') startPuzzle(`${DAILY_PREFIX}${todayDay()}`);
    else if (name.startsWith('puzzle-')) startPuzzle(name);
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
      applyLooks();
      refreshMenus();
      show('settings', 'reset-progress');
    } else if (name.startsWith('toggle-')) {
      if (name === 'toggle-muted') settings.muted = !settings.muted;
      else if (name === 'toggle-highContrast') settings.highContrast = !settings.highContrast;
      else if (name === 'toggle-vibration') settings.vibration = !settings.vibration;
      else if (name === 'toggle-graphics') settings.graphics = GRAPHICS[(GRAPHICS.indexOf(settings.graphics) + 1) % GRAPHICS.length]!;
      else if (name === 'toggle-hand') settings.hand = settings.hand === 'right' ? 'left' : 'right';
      else {
        const next = { system: 'on', on: 'off', off: 'system' } as const;
        settings.reducedMotion = next[settings.reducedMotion];
      }
      changeSettings();
    }
  }

  function back() {
    if (screen === 'howto') show(from.howto, 'howto');
    else if (screen === 'settings') show(from.settings, 'settings');
    else if (screen === 'confirm') show('settings', 'reset-progress');
    else if (screen === 'puzzles') quit();
    else if (screen === 'looks') show('title', 'looks');
    else if (screen === 'records') show('title', 'records');
    else if (screen === 'daily') show('title', 'daily');
    else if (screen === 'challenge' || screen === 'versus') quit();
    else if (screen === 'join' || screen === 'room') {
      versus.leave();
      versus.action('versus');
    }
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
      // The controller's B takes back a letter before it leaves the code.
      if (!(pad && screen === 'join' && versus.erase())) back();
    }
  }

  // Each tick --------------------------------------------------------------------

  function updateHud() {
    const { state } = session;
    ui.setSwell(state.swell);
    if (mode === 'puzzle') {
      const left = puzzle!.moveLimit - state.moves;
      const number = PUZZLES.indexOf(puzzle!) + 1;
      ui.coach(
        puzzleDay ? puzzle!.name : `Puzzle ${number} · ${puzzle!.name}`,
        `Clear every tile · ${left} ${left === 1 ? 'move' : 'moves'} left${puzzleDay ? ` · par ${puzzleDay.par}` : ''}`,
      );
      ui.setCanUndo(session.canUndo);
    } else if (mode === 'tutorial') {
      const step = TUTORIAL[tutorial.index]!;
      ui.coach(
        `${tutorial.index + 1} of ${TUTORIAL.length} · ${step.title}`,
        instructionFor(step, device),
      );
      ui.setCanGoBack(tutorial.index > 0);
    } else if (mode === 'versus') {
      const incoming = incomingCount(state);
      ui.hud({ score: state.score, level: state.level, chain: state.chain, best: 0, versus: { incoming, wins: versus.wins } });
    } else {
      const { bestEndless, bestSprint } = save.progress;
      const best = mode === 'daily' ? (save.progress.daily[daily.day]?.best ?? 0) : mode === 'sprint' ? bestSprint : bestEndless;
      const rival =
        ghost && (mode === 'sprint' || mode === 'endless')
          ? { who: ghost.who, score: ghostScore(ghost.pace, mode, state.tick, ghost.final) }
          : undefined;
      ui.hud({
        rival,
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
        // A longer buzz the longer the chain.
        buzz(Math.min(60, 15 * event.chain));
      } else if (event.type === 'attack') {
        versus.attack(event.count);
        ui.banner(`${event.count} sent!`);
        bannerTicks = BANNER_TICKS / 2;
      } else if (event.type === 'dropped') {
        ui.say(`${event.ids.length} frozen tiles dropped on your board.`);
        buzz(40);
      } else if (event.type === 'broken' || event.type === 'crashed') buzz(30);
      else if (event.type === 'dangerStarted') {
        ui.setPim('worried');
        ui.say('Danger: the tide is at the top. Clear the top row.');
        pimTicks = 0;
        buzz(40);
      } else if (event.type === 'dangerEnded') {
        ui.setPim('idle');
        ui.say('The top row is clear.');
      }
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
    const moves = session.state.moves;
    const events = session.tick(raiseHeld());
    const { state } = session;
    if (mode === 'sprint' || mode === 'endless') recordPace(pace, mode, state.tick, state.score);
    // Counted as they are made, so that resets and reloads cannot take them back.
    if (mode === 'puzzle' && puzzleDay && state.moves > moves) {
      const record = puzzleRecord(puzzleDay.day);
      if (!record.solved) {
        record.moves += state.moves - moves;
        writeSave(save);
      }
    }
    // Drawn on the canvas, so also spoken. Danger, below, has the last word.
    const called = scene.sync(state, events);
    // Late in finding a hand on an eased Daily Tide, one that is there to be made lights up.
    if (events.some((e) => e.type === 'matched')) handTick = state.tick;
    const idle = mode === 'daily' && daily.day >= EASED_DAY && state.tick - handTick >= HINT_AFTER;
    // Looking tries every swap, so it is done a few times a second, and when the board changes.
    if (!idle || state.over) scene.setHint(null);
    else if (events.length > 0 || state.tick % 15 === 0) scene.setHint(bestSwap(state));
    if (called) ui.say(spokenBanner(called));
    // The last seconds of a timed game are heard as well as seen.
    const left = state.config.timeLimit - state.tick;
    if (state.config.mode === 'sprint' && (left === 600 || left === 180 || left === 120 || left === 60)) audio.play('menuConfirm');
    if (session.blocked) {
      scene.bump(session.blocked.id, session.blocked.dir);
      audio.play('blocked');
    }
    audio.handleEvents(events);
    react(events);
    // The score to pass: a friend's, or your own best when racing its ghost.
    const mark = challenge ? challenge.score : ghost && (mode === 'sprint' || mode === 'endless') ? ghost.final : null;
    if (mark !== null && !passed && state.score > mark) {
      passed = true;
      ui.banner(challenge ? 'You’ve passed your friend!' : 'A new best!');
      ui.setPim('amazed');
      bannerTicks = pimTicks = BANNER_TICKS;
    }
    // It waits its turn, so that it does not talk over the hand that did it.
    if (toBeat > 0 && state.score > toBeat && !state.over && !scene.announcing) {
      toBeat = 0;
      scene.celebrate({ title: 'New best!', detail: formatScore(state.score), heat: 2 });
      audio.play('sprintFinish');
      ui.say('A new best score.');
      ui.setPim('amazed');
      pimTicks = BANNER_TICKS;
    }
    if (bannerTicks > 0 && --bannerTicks === 0) ui.banner(null);
    if (pimTicks > 0 && --pimTicks === 0) ui.setPim(state.danger === null ? 'idle' : 'worried');
    if (rotateTicks > 0) rotateTicks--;
    let highest = state.board.length - 1;
    while (highest >= 0 && !state.board[highest]) highest--;
    const height = tide() ? (Math.floor(highest / state.config.columns) + 1) / state.config.rows : 0;
    // A chain brings in more of the band, short of the level that means danger.
    audio.setIntensity(Math.max(height, Math.min(0.95, height + (state.chain - 1) * 0.25)));
    updateHud();
    for (const event of events) {
      if (event.type === 'gameOver' && mode === 'versus') {
        recordFeats();
        writeSave(save);
        versus.topped();
      } else if (event.type === 'gameOver') (mode === 'daily' ? finishDaily : finishRun)(false);
      else if (event.type === 'finished') {
        if (mode === 'puzzle') finishPuzzle(event.reason === 'solved');
        else (mode === 'daily' ? finishDaily : finishRun)(true);
      }
    }
    if (mode === 'tutorial' && screen === 'playing') judge(events);
    if (mode === 'versus') versus.sync(state);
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
    if (screen === 'join') {
      const letter = event.code.startsWith('Key') ? event.code.slice(3) : '';
      if (event.code === 'Backspace' || (letter && CODE_LETTERS.includes(letter))) {
        event.preventDefault();
        if (letter) versus.letter(letter);
        else versus.erase();
        return;
      }
    }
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
    release: () => session?.release(),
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
      if (screen !== 'paused' || versus.playing) audio.resume();
    }
  });
  window.addEventListener('blur', () => {
    releaseHolds();
    // A match cannot be paused, so looking away for a moment leaves the board up.
    if (!versus.playing) pause();
  });

  // Another tab, or the installed app beside the browser, saved something. Take it up,
  // or the next save here would undo it and offer a finished Daily Tide again.
  window.addEventListener('storage', (event) => {
    if (!takeUp(save, event.key)) return;
    applySettings();
    refreshMenus();
    if (screen === 'title') refreshDailyButton();
    else if (screen === 'daily') renderDaily();
  });

  // Loop ---------------------------------------------------------------------

  /** Points at the lesson's tile until the player has acted on the step. */
  function guide() {
    if (screen !== 'playing' || mode !== 'tutorial' || tutorial.verdict !== 'playing') return ui.guide(null);
    const { state } = session;
    const step = TUTORIAL[tutorial.index]!;
    const move = step.solution[0];
    const at = step.swellTarget ?? move;
    if (!at || state.moves > 0 || state.broken > 0) return ui.guide(null);
    const g = scene.geometry(1);
    ui.guide({
      x: Math.round(g.x + at.col * g.cell),
      y: Math.round(g.waterline - (at.row + 1 + g.offset) * g.cell),
      size: g.cell,
      dir: step.swellTarget ? 0 : move!.dir,
    });
  }

  const phoneOnItsSide = window.matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 520px)');
  let last = performance.now();
  let drawnAt = -Infinity;
  let drawnScreen: Screen | null = null;
  /** The last frame drew nothing, so this one's timing shows the display's own pace. */
  let rested = false;
  function frame(now: number) {
    const elapsed = now - last;
    last = now;
    if (rested) quality.idle(elapsed);
    rested = true;
    pollGamepads(now);
    const counting = !versus.ready(now);
    if (running() && !counting && !loopPaused) {
      for (let n = accumulator.advance(elapsed); n > 0 && running(); n--) tick();
    } else if (counting) accumulator.reset();
    const playing = screen === 'playing';
    ui.note('rotate', playing && !save.progress.rotateDismissed && rotateTicks > 0 && phoneOnItsSide.matches);
    ui.note('soundhint', playing && device === 'gamepad' && audio.status() === 'locked');
    requestAnimationFrame(frame);
    // A new screen or size is drawn at once.
    const resized = scene.resize();
    guide();
    if (DEBUG_DRAW === 'off') return;
    const playDraw = save.settings.graphics === 'saver' ? SAVER_DRAW_MS : PLAY_DRAW_MS;
    const ending = screen === 'over' && now - overAt < END_BEAT_MS;
    const wait = Math.max(playing || ending ? playDraw : MENU_DRAW_MS, DEBUG_DRAW_MS);
    if (!resized && screen === drawnScreen && now - drawnAt < wait) return;
    rested = false;
    if (!playing || resized || screen !== drawnScreen) quality.interrupt();
    else if (!DEBUG_DRAW_MS && quality.drawn(now - drawnAt)) scene.setQuality(quality.tier);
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
  if (invite !== null && isRoomCode(invite)) {
    ui.setPim('idle', 'A friend is waiting. Join when you’re ready.');
    versus.openJoin(invite);
  } else if (incoming && incoming !== 'unknown') openChallenge(incoming);
  else {
    const fresh = isNewcomer(save.progress);
    const hello = fresh ? 'Hello! New here? I’ll show you the ropes.' : 'Hello! Mind the tide.';
    ui.setPim('idle', incoming === null ? hello : 'That link’s been in the water too long. I can’t read it.');
    show('title', fresh ? 'learn' : save.progress.daily[todayDay()] ? 'endless' : 'daily');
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
    getRoom: () => versus.code,
    step: (ticks = 1) => {
      for (let i = 0; i < ticks && running(); i++) tick();
    },
  };
}

export type DebugApi = Awaited<ReturnType<typeof startApp>>;
