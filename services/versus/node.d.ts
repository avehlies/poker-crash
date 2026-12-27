/** The few Node things the server uses, so that no type package is needed. */
declare module 'node:crypto' {
  export function randomBytes(size: number): { toString(encoding: 'hex'): string };
  export function randomInt(max: number): number;
}

declare module 'node:http' {
  export interface IncomingMessage {
    url?: string;
    headers: Record<string, string | string[] | undefined>;
    socket: { remoteAddress?: string };
  }
  export interface Server {
    listen(port: number): void;
    close(done: () => void): void;
  }
  export function createServer(
    listener: (request: IncomingMessage, response: { writeHead(status: number, headers: Record<string, string>): { end(body: string): void } }) => void,
  ): Server;
}

declare module 'ws' {
  import type { IncomingMessage, Server } from 'node:http';
  export interface WebSocket {
    readonly readyState: number;
    readonly OPEN: number;
    send(data: string): void;
    close(code?: number): void;
    terminate(): void;
    ping(): void;
    on(event: 'message', listener: (data: unknown) => void): void;
    on(event: 'pong' | 'close' | 'error', listener: () => void): void;
  }
  export class WebSocketServer {
    constructor(options: { server: Server; path: string; maxPayload: number });
    readonly clients: Set<WebSocket>;
    on(event: 'connection', listener: (socket: WebSocket, request: IncomingMessage) => void): void;
    close(): void;
  }
}
