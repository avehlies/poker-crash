/**
 * What the game and the versus server say to each other over the websocket. Each
 * player's board is played on their own device; the server pairs two players by
 * a room code, passes attacks and board pictures between them and says who won.
 */

/** Raised when a message changes, so that an old cached game asks to be reloaded. */
export const PROTOCOL = 1;

/** No vowels, so that a code never spells a word, and nothing easily misread. */
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_LENGTH = 4;

export const COUNTDOWN_MS = 3000;
/** A seat is kept this long for a player whose connection dropped. */
export const AWAY_MS = 15_000;
/** A player whose game sends no board for this long (hidden, or frozen) loses. */
export const IDLE_MS = 12_000;
/** The game sends its board this often while playing. */
export const BOARD_MS = 200;

export type ErrorCode = 'no-room' | 'full' | 'version' | 'busy' | 'slow-down' | 'bad-message';

export type ClientMessage =
  | { t: 'create'; v: number }
  | { t: 'join'; v: number; code: string }
  | { t: 'resume'; v: number; code: string; token: string }
  /** Ready for another game, after one has ended. */
  | { t: 'ready' }
  | { t: 'attack'; count: number }
  | { t: 'board'; cells: string; incoming: number; score: number }
  /** This player's tide reached the top. */
  | { t: 'lost' }
  | { t: 'leave' };

export type OverReason = 'topped' | 'left' | 'idle';

export type ServerMessage =
  | { t: 'room'; code: string; token: string }
  | { t: 'start'; seed: number; countdownMs: number }
  | { t: 'attack'; count: number }
  | { t: 'board'; cells: string; incoming: number; score: number }
  /** `wins` are yours then theirs, since the room opened. */
  | { t: 'over'; won: boolean; reason: OverReason; wins: [number, number] }
  | { t: 'peer'; state: 'away' | 'back' | 'gone' }
  /** The other player is ready for another game. */
  | { t: 'ready' }
  | { t: 'error'; code: ErrorCode };

export function isRoomCode(value: unknown): value is string {
  return typeof value === 'string' && value.length === CODE_LENGTH && [...value].every((c) => CODE_LETTERS.includes(c));
}
