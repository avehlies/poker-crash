/** The versus websocket server: `GET /ws` to play, `GET /healthz` for the deployment. */
import { randomBytes, randomInt } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { createRooms, parseMessage, type Connection } from './rooms';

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

export function startServer(port: number) {
  const rooms = createRooms({ random: (bound) => randomInt(bound), token: () => randomBytes(16).toString('hex') });
  const http = createServer((request, response) => {
    const ok = request.url === '/healthz';
    response.writeHead(ok ? 200 : 404, { 'content-type': 'text/plain' }).end(ok ? 'ok\n' : 'not found\n');
  });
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
      if (message) rooms.message(connection, message);
      else connection.send({ t: 'error', code: 'bad-message' });
    });
    socket.on('close', () => {
      const left = (addresses.get(address) ?? 1) - 1;
      if (left > 0) addresses.set(address, left);
      else addresses.delete(address);
      rooms.closed(connection);
    });
  });

  const sweep = setInterval(() => rooms.sweep(), 1000);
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
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      await new Promise<void>((done) => http.close(() => done()));
    },
  };
}
