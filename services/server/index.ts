import { startServer } from './server';

const port = Number(process.env.PORT) || 8080;
const server = startServer(port, process.env.SITE_DIR || 'dist');
console.log(`serving on :${port}`);
// Stop at once when a new version replaces this one; players are told the match was lost.
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => void server.stop().then(() => process.exit(0)));
