/** The words and calendar of the Daily Tide screens. Pure. */
import type { CalendarDay, DailyView } from '../ui/ui';
import { formatTime } from '../ui/time';
import { BEST_HAND_NAMES, type BestHand } from './bestHand';
import { dateOfDay, isLate, monthDays, stepMonth, streaks, type DailyResult, type Month } from './daily';
import type { DailyRun } from './save';
import { formatScore } from './share';

const inEnglish = (day: number, options: Intl.DateTimeFormatOptions) => dateOfDay(day).toLocaleDateString('en-US', options);

export const monthOf = (day: number): Month => {
  const date = dateOfDay(day);
  return { year: date.getFullYear(), month: date.getMonth() };
};

export function handLabel(hand: BestHand | null): string {
  if (!hand) return '–';
  const name = BEST_HAND_NAMES[hand];
  return name[0]!.toUpperCase() + name.slice(1);
}

/** Under the title button's name; the arguments are today's. */
export function titleLine(result: DailyResult | undefined, waiting: boolean, streak: number): string {
  if (!result) return waiting ? 'Your run is waiting' : 'Today’s three-minute run';
  return `${formatScore(result.score)} today${streak >= 2 ? ` · ${streak}-day streak` : ''}`;
}

/** What Pim says of a finished run. */
export function resultLine(counted: boolean, late: boolean, streak: number, standing: number): string {
  if (!counted) return `Just practice. Your ${formatScore(standing)} still stands.`;
  if (late) return 'An old tide, sorted at last.';
  return streak >= 2 ? `${streak} days running. The lamp’s lit.` : 'That’s today’s tide in the books.';
}

function stateLine(result: DailyResult | undefined, run: DailyRun | null, missed: boolean): string {
  if (result) {
    const parts = [`${formatScore(result.score)} points`];
    if (result.hand) parts.push(`best hand: ${BEST_HAND_NAMES[result.hand]}`);
    if (result.chain >= 2) parts.push(`best chain ×${result.chain}`);
    if (result.best > result.score) parts.push(`personal best ${formatScore(result.best)}`);
    if (result.late) parts.push('played later');
    return parts.join(' · ');
  }
  if (run) {
    const left = formatTime(run.state.config.timeLimit - run.state.tick);
    return `Your run is waiting: ${left} left, ${formatScore(run.state.score)} points so far.`;
  }
  return missed
    ? 'You missed this one. Playing it now won’t mend a streak.'
    : 'Three minutes. Everyone gets the same tiles today.';
}

export interface DailyPage {
  today: number;
  selected: number;
  month: Month;
  /** The latest day open in the calendar: tomorrow, once a friend's link has opened it. */
  last?: number;
  /** The unfinished run of the selected day. */
  run: DailyRun | null;
  /** What to say of posting a run of the selected day, if one would be posted. */
  notice?: string;
}

export function dailyView(results: Record<string, DailyResult>, { today, selected, month, last = today, run, notice = '' }: DailyPage): DailyView {
  const result = results[selected];
  const { current, longest, played } = streaks(results, today);
  const { blanks, days } = monthDays(month.year, month.month);
  return {
    title: `Daily Tide #${selected}`,
    date: inEnglish(selected, { weekday: 'long', month: 'long', day: 'numeric' }),
    line: stateLine(result, run, selected < today),
    play: result ? 'Play again for practice' : run ? 'Resume' : selected < today ? 'Play this tide' : 'Play',
    share: !!result && result.score > 0,
    notice: !result && !(run ? run.late : isLate(selected, today)) ? notice : '',
    stats: [
      ['Streak', current],
      ['Longest', longest],
      ['Days played', played],
    ],
    month: {
      name: new Date(month.year, month.month, 1, 12).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      prev: stepMonth(month, -1, last) !== null,
      next: stepMonth(month, 1, last) !== null,
      blanks,
      days: days.map((day, i): CalendarDay => {
        const open = day >= 1 && day <= last;
        const entry = open ? results[day] : undefined;
        const state = !open ? 'off' : !entry ? 'missed' : entry.late ? 'late' : 'played';
        const label = [new Date(month.year, month.month, i + 1, 12).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })];
        if (open) {
          label.push(`Daily Tide ${day}`);
          if (entry) label.push(entry.late ? 'played late' : 'played', `${formatScore(entry.score)} points`);
          else label.push('not played');
          if (day === today) label.push('today');
        }
        return { day, date: i + 1, state, today: day === today, selected: day === selected, label: label.join(', ') };
      }),
    },
  };
}
