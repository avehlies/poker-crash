/**
 * The built game, served from memory: it is a handful of small files, read once
 * at start. Only those files can be asked for.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  webmanifest: 'application/manifest+json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  ico: 'image/x-icon',
  txt: 'text/plain; charset=utf-8',
};
const COMPRESSED = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;

interface File {
  body: Uint8Array;
  gzipped: Uint8Array | null;
  headers: Record<string, string>;
}

function load(root: string, path: string, files: Map<string, File>) {
  for (const name of readdirSync(root + path)) {
    const at = `${path}/${name}`;
    if (statSync(root + at).isDirectory()) {
      load(root, at, files);
      continue;
    }
    const body = readFileSync(root + at);
    const type = TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream';
    files.set(at, {
      body,
      gzipped: COMPRESSED.test(type) && body.length >= 1024 ? gzipSync(body) : null,
      headers: {
        'content-type': type,
        // Files under assets/ carry a content hash, so they can be kept for good.
        // The rest is always checked, so that a new version is noticed.
        'cache-control': at.startsWith('/assets/') ? 'public, max-age=31536000' : 'no-cache',
        etag: `"${createHash('sha1').update(body).digest('hex')}"`,
      },
    });
  }
}

/** Answers for the files under `root`, and `/healthz`. A missing folder serves no files. */
export function createStatic(root: string) {
  const files = new Map<string, File>();
  try {
    load(root, '', files);
  } catch {
    console.warn(`no site in ${root}; serving only /healthz and /ws`);
  }

  return (request: IncomingMessage, response: ServerResponse) => {
    const common = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
    const refuse = (status: number, text: string) =>
      response.writeHead(status, { ...common, 'content-type': 'text/plain' }).end(text);
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(405, 'not allowed\n');
    const path = (request.url ?? '/').split('?')[0]!;
    if (path === '/healthz') return refuse(200, 'ok\n');
    const file = files.get(path.endsWith('/') ? `${path}index.html` : path);
    if (!file) return refuse(404, 'not found\n');
    const headers: Record<string, string> = { ...common, ...file.headers };
    if (file.gzipped) headers.vary = 'Accept-Encoding';
    if (request.headers['if-none-match'] === file.headers.etag) return response.writeHead(304, headers).end();
    const zip = file.gzipped && String(request.headers['accept-encoding'] ?? '').includes('gzip');
    const body = zip ? file.gzipped! : file.body;
    if (zip) headers['content-encoding'] = 'gzip';
    headers['content-length'] = String(body.length);
    response.writeHead(200, headers).end(request.method === 'HEAD' ? undefined : body);
  };
}
