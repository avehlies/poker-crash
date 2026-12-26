/**
 * POST /daily-scores: replays a finished Daily Tide run and publishes its score.
 * The Discord Lambda (terraform/aws/lambda/daily_scores.py) reads the message.
 */
import { BEST_HAND_NAMES } from '../../src/app/bestHand';
import { currentDay, dailyConfig } from '../../src/app/daily';
import { parseInputs, replayDaily } from '../../src/app/dailyReplay';
import { isNicknameId, nickname } from '../../src/app/nickname';
import { SCORE_VERSION } from '../../src/app/scoreMessage';
import { TICKS_PER_SECOND } from '../../src/core/config';

/** A move every 4 ticks for three minutes, faster than hands go, is under 200 KB. */
export const MAX_BODY_BYTES = 256 * 1024;
const TTL_SECONDS = 3 * 86_400;
const HOUR_MS = 3_600_000;

export interface HttpEvent {
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: { http: { sourceIp: string } };
}

export interface HttpResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface Store {
  /** Adds one to a counter unless it has reached `limit`; false if it has. */
  increment(key: string, limit: number, expiresAt: number): Promise<boolean>;
  /** False if the key already exists. */
  putNew(key: string, expiresAt: number): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export interface DailyFinished {
  event_type: 'daily.finished';
  occurred_at: string;
  day: number;
  name: string;
  score: number;
  hand?: string;
  chain?: number;
  time_up: boolean;
  seconds: number;
}

export interface Deps {
  now(): Date;
  store: Store;
  publish(message: DailyFinished): Promise<void>;
  limits: { attemptsPerIp: number; postsPerDay: number };
  log(message: string): void;
}

export const LIMITS = { attemptsPerIp: 20, postsPerDay: 300 };

const reply = (statusCode: number, body: object): HttpResult => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const refuse = (statusCode: number, error: string) => reply(statusCode, { ok: false, error });

/** The body's bytes, or null if there are too many. Throws on bad base64. */
function bodyBytes({ body = '', isBase64Encoded }: HttpEvent): Uint8Array | null {
  if (body.length > (MAX_BODY_BYTES * 4) / 3 + 4) return null;
  const bytes = isBase64Encoded
    ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(body);
  return bytes.length > MAX_BODY_BYTES ? null : bytes;
}

/** Whether it is, or was within the hour offsets UTC-12..UTC+14, that day somewhere on earth. */
function isToday(day: number, now: Date): boolean {
  const dayAt = (offset: number) => {
    const there = new Date(now.getTime() + offset * HOUR_MS);
    // Noon on that calendar date, whatever zone this process runs in.
    return currentDay(new Date(there.getUTCFullYear(), there.getUTCMonth(), there.getUTCDate(), 12));
  };
  return day >= dayAt(-12) && day <= dayAt(14);
}

/** What the rate limit counts as one caller: an IPv4 address, or an IPv6 /64. */
export function ipGroup(ip: string): string {
  if (!ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1] as string;
  const [head = '', tail] = ip.split('::');
  const split = (part: string) => (part ? part.split(':') : []);
  const groups = split(head);
  if (tail !== undefined) {
    const last = split(tail);
    groups.push(...new Array<string>(Math.max(0, 8 - groups.length - last.length)).fill('0'), ...last);
  }
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createHandler({ now, store, publish, limits, log }: Deps) {
  async function submit(event: HttpEvent): Promise<HttpResult> {
    let body: Record<string, unknown>;
    try {
      const bytes = bodyBytes(event);
      if (!bytes) return refuse(413, 'too_large');
      body = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return refuse(400, 'bad_json');
    }
    if (body?.v !== SCORE_VERSION) return refuse(400, 'bad_version');
    const { day, name } = body;
    if (!Number.isInteger(day) || (day as number) < 1) return refuse(400, 'bad_day');
    if (!isNicknameId(name)) return refuse(400, 'bad_name');
    const inputs = parseInputs(body);
    if (!inputs) return refuse(400, 'bad_inputs');

    const at = now();
    if (!isToday(day as number, at)) return refuse(409, 'wrong_day');
    // Counters go by the server's date, so choosing another day resets nothing.
    const today = at.toISOString().slice(0, 10);
    const expiresAt = Math.floor(at.getTime() / 1000) + TTL_SECONDS;
    const caller = await sha256(`${today}|${ipGroup(event.requestContext.http.sourceIp)}`);
    if (!(await store.increment(`ip#${caller}`, limits.attemptsPerIp, expiresAt))) return refuse(429, 'slow_down');

    const run = replayDaily(day as number, inputs);
    if (!run) return refuse(422, 'bad_replay');
    const ok = { ok: true, score: run.score };

    // By how the game ended, so that adding inputs that do nothing does not make it a new run.
    const key = `run#${await sha256(JSON.stringify([day, run.state]))}`;
    if (!(await store.putNew(key, expiresAt))) return reply(200, ok);
    if (!(await store.increment(`total#${today}`, limits.postsPerDay, expiresAt))) {
      await store.delete(key);
      return refuse(429, 'full');
    }
    try {
      await publish({
        event_type: 'daily.finished',
        occurred_at: at.toISOString(),
        day: day as number,
        name: nickname(name),
        score: run.score,
        ...(run.hand ? { hand: BEST_HAND_NAMES[run.hand] } : {}),
        ...(run.chain > 1 ? { chain: run.chain } : {}),
        time_up: run.timeUp,
        seconds: Math.floor(Math.min(run.ticks, dailyConfig().timeLimit) / TICKS_PER_SECOND),
      });
    } catch (error) {
      log(`publish failed: ${(error as Error).name}`);
      await store.delete(key);
      return refuse(502, 'publish_failed');
    }
    return reply(202, ok);
  }

  return async (event: HttpEvent): Promise<HttpResult> => {
    try {
      return await submit(event);
    } catch (error) {
      // Only the name: messages can quote the request.
      log(`failed: ${(error as Error).name}`);
      return refuse(500, 'server');
    }
  };
}
