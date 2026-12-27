/** The few Node things the server uses, so that no type package is needed. */
declare module 'node:crypto' {
  export function randomBytes(size: number): { toString(encoding: 'hex'): string };
  export function randomInt(max: number): number;
}

declare module 'node:crypto' {
  export function createHash(name: 'sha1'): { update(data: Uint8Array): { digest(encoding: 'hex'): string } };
}

declare module 'node:fs' {
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string): Uint8Array;
  export function statSync(path: string): { isDirectory(): boolean };
}

declare module 'node:zlib' {
  export function gzipSync(data: Uint8Array): Uint8Array;
}

declare module 'node:http' {
  export interface IncomingMessage {
    method?: string;
    url?: string;
    headers: Record<string, string | string[] | undefined>;
    socket: { remoteAddress?: string };
  }
  export interface ServerResponse {
    writeHead(status: number, headers: Record<string, string>): { end(body?: string | Uint8Array): void };
  }
  export interface Server {
    listen(port: number): void;
    close(done: () => void): void;
    closeAllConnections(): void;
  }
  export function createServer(listener: (request: IncomingMessage, response: ServerResponse) => void): Server;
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
