import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer } from '../../services/server/server';

// The server's own source folder stands in for a built site.
const PORT = 8093;
let server: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => {
  server = await startServer(PORT, 'public');
});
afterAll(() => server.stop());

const get = (path: string, init?: RequestInit) => fetch(`http://localhost:${PORT}${path}`, init);

describe('the game server', () => {
  it('serves the site’s files and nothing else', async () => {
    const image = await get('/share.jpg?x=1');
    expect([image.status, image.headers.get('content-type'), image.headers.get('cache-control')]).toEqual([200, 'image/jpeg', 'no-cache']);
    const again = await get('/share.jpg', { headers: { 'if-none-match': image.headers.get('etag')! } });
    expect(again.status).toBe(304);
    expect((await get('/%2e%2e/package.json')).status).toBe(404);
    expect((await get('/share.jpg', { method: 'POST' })).status).toBe(405);
    expect(await (await get('/healthz')).text()).toBe('ok\n');
  });
});
