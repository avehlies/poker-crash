/** Posting a counted Daily Tide run to Discord: which runs, what is said, and the one request. */
import type { MenuItem } from '../ui/ui';
import type { ScoreSubmission } from './scoreMessage';

const TIMEOUT_MS = 10_000;

/** The address scores are posted to, as set at build time; empty means there is no such feature. */
export function scoresUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

/** Only the counted run, begun on its own day, goes to the channel. */
export const canPost = (counted: boolean, late: boolean) => counted && !late;

/** Said before a run that will be posted. */
export const POST_NOTICE = 'Your score will post to our Discord, with no name.';

export type Outcome =
  | 'posted'
  /** The day's posts are used up. */
  | 'full'
  /** The service could not replay the run. */
  | 'unchecked'
  | 'turnedAway'
  /** Worth another try. */
  | 'unreachable';
export type PostStatus = 'posting' | Outcome;

export async function submitScore(
  url: string,
  submission: ScoreSubmission,
  fetcher: typeof fetch = fetch,
  timeout = TIMEOUT_MS,
): Promise<Outcome> {
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(submission),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(timeout),
    });
    const { status } = response;
    if (status === 429) return 'full';
    if ([400, 409, 413, 422].includes(status)) return 'unchecked';
    if (status >= 400 && status < 500) return 'turnedAway';
    // Anything but the service's own yes, such as a sign-in page on hotel Wi-Fi, is no.
    return response.ok && ((await response.json()) as { ok?: unknown }).ok === true ? 'posted' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export function statusText(status: PostStatus): string {
  return {
    posting: 'Posting to Discord…',
    posted: 'Posted to Discord.',
    full: 'Discord has had enough scores for today.',
    unchecked: 'This score couldn’t be checked, so it wasn’t posted.',
    turnedAway: 'The score service turned this one away, so it wasn’t posted.',
    unreachable: 'Couldn’t get through, so it isn’t posted yet.',
  }[status];
}

/** The results menu with a way to try again, after the sharing buttons and never first. */
export function resultItems(items: MenuItem[], status: PostStatus): MenuItem[] {
  if (status !== 'unreachable') return items;
  let at = 1;
  while (items[at]?.action === 'share' || items[at]?.action === 'copy') at++;
  // A challenge's results already have a "Try again", which plays again.
  const label = items.some((i) => i.label === 'Try again') ? 'Post again' : 'Try again';
  return [...items.slice(0, at), { action: 'discord-retry', label }, ...items.slice(at)];
}
