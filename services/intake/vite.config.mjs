// `npm run build:intake`: one ESM file for the Lambda. Its runtime provides the AWS SDK.
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'services/intake/index.ts',
    target: 'node24',
    outDir: 'terraform/aws/.build/intake',
    emptyOutDir: true,
    rolldownOptions: { external: /^@aws-sdk\//, output: { entryFileNames: 'index.mjs' } },
  },
});
