/** The whole deployment: the built game, `/ws` for versus matches and `/healthz`. */
import { randomBytes, randomInt } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { createMemoryBackend } from './backend';
import { createRooms, parseMessage, type Connection } from './rooms';
import { createStatic } from './static';
import { createValkeyBackend } from './valkey';

const MAX_PER_ADDRESS = 20;
const MAX_CONNECTIONS = 1500;
/** A game sends about 10 messages a second. */
const MAX_PER_SECOND = 40;
/** Cloudflare drops a socket that is quiet for 100 seconds. */
const PING_MS = 20_000;

/** Behind Cloudflare, then Traefik or nginx, the socket's own address is a proxy's. */
function addressOf(request: IncomingMessage): string {
  const header = request.headers['cf-connecting-ip'] ?? request.headers['x-forwarded-for'];
  const first = (Array.isArray(header) ? header[0] : header)?.split(',')[0]?.trim();
  return first || request.socket.remoteAddress || 'unknown';
}

/** With no `valkey` address the rooms are this process's own. */
export async function startServer(port: number, site: string, valkey?: string) {
  const backend = valkey ? createValkeyBackend(valkey) : createMemoryBackend();
  const rooms = await createRooms({
    backend,
    replica: randomBytes(8).toString('hex'),
    random: (bound) => randomInt(bound),
    token: () => randomBytes(16).toString('hex'),
  });
  /** Closings still being written, so that a stop can wait for them. */
  const closing = new Set<Promise<unknown>>();
  const http = createServer(createStatic(site));
  const sockets = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 });
  const addresses = new Map<string, number>();
  const alive = new WeakSet<WebSocket>();

  sockets.on('connection', (socket, request) => {
    const address = addressOf(request);
    const open = addresses.get(address) ?? 0;
    socket.on('error', () => socket.terminate());
    if (open >= MAX_PER_ADDRESS || sockets.clients.size > MAX_CONNECTIONS) return socket.close(1013);
    addresses.set(address, open + 1);
    alive.add(socket);
    const connection: Connection = {
      address,
      send: (message) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
      },
      close: () => socket.close(),
    };
    let second = 0;
    let count = 0;
    socket.on('pong', () => alive.add(socket));
    socket.on('message', (data) => {
      const now = Math.floor(Date.now() / 1000);
      if (now !== second) [second, count] = [now, 0];
      if (++count > MAX_PER_SECOND) return socket.terminate();
      let value: unknown;
      try {
        value = JSON.parse(String(data));
      } catch {
        return socket.terminate();
      }
      const message = parseMessage(value);
      if (message) void rooms.message(connection, message);
      else connection.send({ t: 'error', code: 'bad-message' });
    });
    socket.on('close', () => {
      const left = (addresses.get(address) ?? 1) - 1;
      if (left > 0) addresses.set(address, left);
      else addresses.delete(address);
      const done = rooms.closed(connection).finally(() => closing.delete(done));
      closing.add(done);
    });
  });

  const sweep = setInterval(() => void rooms.sweep().catch((error) => console.error(`sweep: ${error}`)), 1000);
  const ping = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.delete(socket)) socket.terminate();
      else socket.ping();
    }
  }, PING_MS);
  http.listen(port);

  return {
    http,
    async stop() {
      clearInterval(sweep);
      clearInterval(ping);
      const open = [...sockets.clients].map((socket) => new Promise<void>((done) => socket.on('close', done)));
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      // Each seat is marked as away before leaving, so its player can take it up on another replica.
      await Promise.all(open);
      await Promise.all(closing);
      // Do not wait long on a Valkey that is not answering.
      await Promise.race([backend.close(), new Promise((done) => setTimeout(done, 1000))]);
      // Idle keep-alive connections would otherwise hold up the close.
      http.closeAllConnections();
      await new Promise<void>((done) => http.close(() => done()));
    },
  };
}
