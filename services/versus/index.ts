import { startServer } from './server';

const port = Number(process.env.PORT) || 8081;
const server = startServer(port);
console.log(`versus server on :${port}`);
// Stop at once when a new version replaces this one; players are told the match was lost.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void server.stop().then(() => process.exit(0)));
