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

declare module 'iovalkey' {
  export default class Valkey {
    constructor(url: string, options?: object);
    on(event: 'error', listener: (error: Error) => void): void;
    on(event: 'message', listener: (channel: string, text: string) => void): void;
    set(key: string, value: string, ...options: (string | number)[]): Promise<string | null>;
    get(key: string): Promise<string | null>;
    del(...keys: string[]): Promise<number>;
    exists(key: string): Promise<number>;
    sadd(key: string, member: string): Promise<number>;
    srem(key: string, member: string): Promise<number>;
    smembers(key: string): Promise<string[]>;
    hmget(key: string, ...fields: string[]): Promise<(string | null)[]>;
    zremrangebyscore(key: string, min: number, max: number): Promise<number>;
    zcard(key: string): Promise<number>;
    eval(script: string, keys: number, ...args: string[]): Promise<unknown>;
    publish(channel: string, message: string): Promise<number>;
    subscribe(channel: string): Promise<unknown>;
    quit(): Promise<unknown>;
    multi(): Transaction;
  }
  interface Transaction {
    hset(key: string, field: string, value: number): Transaction;
    zadd(key: string, score: number, member: string): Transaction;
    expire(key: string, seconds: number): Transaction;
    exec(): Promise<unknown>;
  }
}
