/** Writes dist/sw.js with the list of built files to keep for offline play. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'poker-crash-service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const hash = createHash('sha256');
      const files: string[] = [];
      for (const [name, item] of Object.entries(bundle)) {
        // The game asks for WebGL, so Pixi's other renderers are never loaded.
        if (/(WebGPU|Canvas)Renderer-/.test(name)) continue;
        files.push(name);
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const name of readdirSync(publicDir)) {
        // Only link previews fetch this, never the game.
        if (name === 'share.jpg') continue;
        files.push(name);
        hash.update(name).update(readFileSync(`${publicDir}/${name}`));
      }
      const template = readFileSync(new URL('./tools/sw/sw.js', `file://${process.cwd()}/`), 'utf8');
      const list = JSON.stringify(files.sort().map((name) => `./${name}`));
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const VERSION = '${hash.update(template).digest('hex').slice(0, 12)}';\nconst FILES = ${list};\n${template}`,
      });
    },
  };
}
