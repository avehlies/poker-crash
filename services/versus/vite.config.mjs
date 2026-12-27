// `npm run build:versus`: the server as one file, ws included.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'services/versus/index.ts',
    target: 'node22',
    outDir: 'dist-versus',
    emptyOutDir: true,
    rolldownOptions: { output: { entryFileNames: 'index.mjs' } },
  },
});
