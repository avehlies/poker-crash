/**
 * The connection to the versus server. A dropped connection is reopened and the
 * seat reclaimed for as long as the server keeps it.
 */
import { AWAY_MS, PROTOCOL, type ClientMessage, type ServerMessage } from '../versus/protocol';

export interface LinkHandlers {
  message(message: ServerMessage): void;
  /** The connection dropped and is being retried, or is back. */
  away(away: boolean): void;
  /** It could not be opened, or could not be got back. */
  lost(): void;
}

const RETRY_MS = 1000;

/** The server is at `ws` beside the page, wherever that is served from. */
export function serverUrl(page: string): string {
  const url = new URL('ws', page);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = url.hash = '';
  return url.href;
}

export function createLink(url: string, first: { t: 'create' } | { t: 'join'; code: string }, handlers: LinkHandlers) {
  let socket: WebSocket;
  let seat: { code: string; token: string } | null = null;
  let closed = false;
  let awaySince = 0;
  let timer = 0;
  /** What must not be lost while the connection is down. */
  const waiting: ClientMessage[] = [];

  const write = (message: ClientMessage) => socket.send(JSON.stringify(message));

  function open() {
    socket = new WebSocket(url);
    socket.onopen = () => {
      if (seat) write({ t: 'resume', v: PROTOCOL, ...seat });
      else write({ ...first, v: PROTOCOL });
      for (const message of waiting.splice(0)) write(message);
      if (awaySince) {
        awaySince = 0;
        handlers.away(false);
      }
    };
    socket.onmessage = (event) => {
      if (closed) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.t === 'room') seat = { code: message.code, token: message.token };
      handlers.message(message);
    };
    socket.onclose = () => {
      if (closed) return;
      // Without a seat there is nothing to come back to.
      if (!seat || (awaySince && Date.now() - awaySince >= AWAY_MS)) {
        closed = true;
        handlers.lost();
        return;
      }
      if (!awaySince) {
        awaySince = Date.now();
        handlers.away(true);
      }
      timer = window.setTimeout(open, RETRY_MS);
    };
  }

  open();

  return {
    send(message: ClientMessage) {
      if (closed) return;
      if (socket.readyState === WebSocket.OPEN) write(message);
      // A board picture is stale by the time it could be sent.
      else if (message.t !== 'board') waiting.push(message);
    },
    /** Gives up the seat. */
    close() {
      if (closed) return;
      closed = true;
      window.clearTimeout(timer);
      if (socket.readyState === WebSocket.OPEN) write({ t: 'leave' });
      socket.close();
    },
  };
}

export type Link = ReturnType<typeof createLink>;
