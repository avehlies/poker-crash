// `npm run build:server`: the server as one file, ws included.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'services/server/index.ts',
    target: 'node22',
    outDir: 'dist-server',
    emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'index.mjs' } },
  },
});
