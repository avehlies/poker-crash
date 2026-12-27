/** A versus match from the menus to the result: the room, the countdown and what is heard from the rival. */
import { createConfig, incomingCount, type GameState } from '../core';
import type { Results, Screen } from '../ui/ui';
import type { createUi } from '../ui/ui';
import {
  BOARD_MS,
  CODE_LENGTH,
  CODE_LETTERS,
  isRoomCode,
  type ErrorCode,
  type OverReason,
  type ServerMessage,
} from '../versus/protocol';
import { encodeBoard } from '../versus/snapshot';
import { createLink, serverUrl, type Link } from './versusLink';
import { createSession, type Session } from './session';

export interface VersusHost {
  ui: ReturnType<typeof createUi>;
  screen(): Screen;
  show(screen: Screen, focus?: string): void;
  /** Sets the board up for a new game and shows it. */
  play(session: Session): void;
  end(results: Results): void;
  score(): number;
  bestChain(): number;
  /** Frozen tiles have been sent this way. */
  incoming(count: number): void;
  rivalBoard(cells: string): void;
  banner(text: string): void;
  tone(name: 'menuConfirm' | 'puzzleSolved'): void;
}

const ERRORS: Record<ErrorCode, string> = {
  'no-room': 'No room has that code. Check it with your friend.',
  full: 'That room already has two players.',
  version: 'There is a new version of the game. Reload the page, then try again.',
  busy: 'The harbor is full just now. Try again in a minute.',
  'slow-down': 'Too many tries. Wait a minute, then try again.',
  'bad-message': 'Something went wrong. Try again.',
};

const EMPTY = '.'.repeat(72);

export function createVersus(host: VersusHost) {
  const { ui } = host;
  let link: Link | null = null;
  let code = '';
  let typed = '';
  /** A game is being played: the board runs even behind a menu. */
  let playing = false;
  let startAt = 0;
  let counted = 0;
  let sentAt = 0;
  let sent = 0;
  let wins: [number, number] = [0, 0];
  /** The rival's board as last heard. */
  let rival = EMPTY;
  let peerReady = false;
  let ready = false;

  function leave() {
    link?.close();
    link = null;
    playing = false;
    startAt = 0;
    code = '';
  }

  /** Back to the screen a room is made or joined from, saying why. */
  function fail(message: string) {
    const joining = host.screen() === 'join';
    leave();
    if (joining) {
      ui.joinCode(typed, message);
      return;
    }
    host.show('versus', 'versus-create');
    ui.versusError(message);
  }

  function connect(first: { t: 'create' } | { t: 'join'; code: string }) {
    link?.close();
    wins = [0, 0];
    link = createLink(serverUrl(location.href), first, {
      message: receive,
      away(away) {
        if (playing) host.banner(away ? 'Reconnecting…' : 'Back in the match');
        else if (host.screen() === 'room') ui.room(code, away ? 'Reconnecting…' : 'Waiting for your friend…');
      },
      lost() {
        if (host.screen() === 'over') {
          link = null;
          ui.resultLine('The connection to your rival is gone.', null);
        } else fail('Couldn’t reach the versus server. Check your connection.');
      },
    });
  }

  function start(seed: number, countdownMs: number) {
    playing = true;
    startAt = performance.now() + countdownMs;
    counted = 0;
    sentAt = 0;
    sent = 0;
    rival = EMPTY;
    peerReady = ready = false;
    const config = createConfig({ sharedRows: true, versus: true });
    host.play(createSession({ seed, config }));
    host.rivalBoard(rival);
  }

  const REASONS: Record<OverReason, [won: string, lost: string]> = {
    topped: ['The tide reached your rival first.', 'The tide reached you first.'],
    left: ['Your rival left the match.', 'You were gone too long.'],
    idle: ['Your rival’s game stopped.', 'Your game was hidden too long.'],
  };

  function over(won: boolean, reason: OverReason, score: [number, number]) {
    wins = score;
    playing = false;
    startAt = 0;
    const line = REASONS[reason][won ? 0 : 1];
    const chain = host.bestChain();
    host.tone('puzzleSolved');
    host.end({
      title: won ? 'You win!' : 'You lose',
      mood: won ? 'amazed' : 'defeated',
      line,
      stats: [
        ['Score', host.score()],
        ['Tiles sent', sent],
        ['Best chain', chain > 1 ? `×${chain}` : '–'],
        ['Wins', wins.join('–')],
      ],
      items: [
        ...(reason === 'left' && won ? [] : [{ action: 'versus-rematch', label: 'Rematch' }]),
        { action: 'quit', label: 'Leave' },
      ],
      announce: `${won ? 'You win.' : 'You lose.'} ${line}`,
    });
  }

  function receive(message: ServerMessage) {
    switch (message.t) {
      case 'room':
        code = message.code;
        if (host.screen() === 'room') ui.room(code, 'Waiting for your friend…');
        break;
      case 'start':
        start(message.seed, message.countdownMs);
        break;
      case 'attack':
        if (playing) host.incoming(message.count);
        break;
      case 'board':
        rival = message.cells;
        host.rivalBoard(rival);
        break;
      case 'over':
        over(message.won, message.reason, message.wins);
        break;
      case 'ready':
        peerReady = true;
        if (!ready) ui.resultLine('Your rival wants a rematch!', { label: 'Rematch', disabled: false });
        break;
      case 'peer':
        if (message.state === 'gone') {
          // Any game in play has already been won.
          link?.close();
          link = null;
          if (host.screen() === 'over') ui.resultLine('Your rival has left.', null);
        } else if (playing) host.banner(message.state === 'away' ? 'Rival reconnecting…' : 'Rival is back');
        break;
      case 'error':
        // Mid-match, a missing room means the server started again and forgot it.
        fail(playing && message.code === 'no-room' ? 'The match was lost: the versus server restarted.' : ERRORS[message.code]);
        break;
    }
  }

  const type = (next: string) => {
    typed = next.slice(0, CODE_LENGTH);
    ui.joinCode(typed);
  };

  function openJoin(prefill = '') {
    typed = isRoomCode(prefill) ? prefill : '';
    ui.joinCode(typed);
    host.show('join', typed ? 'versus-enter' : `key-${CODE_LETTERS[0]}`);
  }

  return {
    openJoin,
    get playing() {
      return playing;
    },
    get code() {
      return code;
    },
    get wins() {
      return wins;
    },
    /** A letter of a room code, from the keypad or a keyboard. */
    letter(letter: string) {
      if (typed.length >= CODE_LENGTH || !CODE_LETTERS.includes(letter)) return;
      type(typed + letter);
      if (typed.length === CODE_LENGTH) ui.focus('versus-enter');
    },
    /** True if there was a letter to take back. */
    erase(): boolean {
      if (!typed) return false;
      type(typed.slice(0, -1));
      return true;
    },

    action(name: string) {
      if (name === 'versus') {
        ui.versusError('');
        host.show('versus', 'versus-create');
      } else if (name === 'versus-create') {
        code = '';
        ui.versusError('');
        ui.room('', 'Opening a room…');
        host.show('room');
        connect({ t: 'create' });
      } else if (name === 'versus-join') openJoin();
      else if (name === 'versus-enter') {
        if (typed.length < CODE_LENGTH) return;
        ui.joinCode(typed);
        connect({ t: 'join', code: typed });
      } else if (name === 'versus-rematch') {
        if (ready || !link) return;
        ready = true;
        link.send({ t: 'ready' });
        if (!peerReady) ui.resultLine('Waiting for your rival…', { label: 'Waiting…', disabled: true });
      } else if (name === 'key-delete') this.erase();
      else if (name.startsWith('key-')) this.letter(name.slice(4));
    },

    /** Call every frame. False while the countdown holds the board still. */
    ready(now: number): boolean {
      if (!playing || !startAt) return true;
      const left = Math.ceil((startAt - now) / 1000);
      if (left > 0) {
        if (left !== counted) {
          counted = left;
          host.banner(String(left));
          host.tone('menuConfirm');
        }
        return false;
      }
      startAt = 0;
      host.banner('Go!');
      return true;
    },

    /** After each tick of a match: now and then the board goes to the rival. */
    sync(state: GameState) {
      const now = performance.now();
      if (!playing || now - sentAt < BOARD_MS) return;
      sentAt = now;
      link?.send({ t: 'board', cells: encodeBoard(state), incoming: incomingCount(state), score: state.score });
    },

    attack(count: number) {
      sent += count;
      link?.send({ t: 'attack', count });
    },

    /** The tide has reached the top here. The server says who won. */
    topped() {
      link?.send({ t: 'lost' });
    },

    leave,
  };
}
