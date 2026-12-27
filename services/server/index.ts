import { startServer } from './server';

const port = Number(process.env.PORT) || 8080;
const server = await startServer(port, process.env.SITE_DIR || 'dist', process.env.VALKEY_URL);
console.log(`serving on :${port}`);
// Stop at once when a new version replaces this one; players reconnect and carry on.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void server.stop().then(() => process.exit(0)));
