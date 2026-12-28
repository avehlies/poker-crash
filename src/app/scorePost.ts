/** Sends a counted Daily Tide run to the score service. The game shows nothing of it. */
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

/** Only the counted run, begun on its own day, is sent. */
export const canPost = (counted: boolean, late: boolean) => counted && !late;

/** Before each further try. */
const RETRY_MS = [5_000, 30_000];

/** One request. False if it is worth another try: no answer, or a failure of the service. */
export async function submitScore(
  url: string,
  submission: ScoreSubmission,
  fetcher: typeof fetch = fetch,
  timeout = TIMEOUT_MS,
): Promise<boolean> {
  try {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(submission),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(timeout),
    });
    if (response.status >= 400 && response.status < 500) return true;
    // Anything but the service's own yes, such as a sign-in page on hotel Wi-Fi, is no.
    return response.ok && ((await response.json()) as { ok?: unknown }).ok === true;
  } catch {
    return false;
  }
}

/** Posts in the background, trying again a little later if need be. */
export async function postScore(url: string, submission: ScoreSubmission, fetcher: typeof fetch = fetch, waits = RETRY_MS) {
  for (const wait of [...waits, null]) {
    if (await submitScore(url, submission, fetcher)) return;
    if (wait !== null) await new Promise((done) => setTimeout(done, wait));
  }
}

/** Posts a finished Daily Tide, if this build posts scores and the run is one that counts. */
export function postDaily(
  url: string,
  counted: boolean,
  late: boolean,
  submission: () => ScoreSubmission,
  post: (url: string, submission: ScoreSubmission) => Promise<void> = postScore,
) {
  if (url && canPost(counted, late)) void post(url, submission());
}
