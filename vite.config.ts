import { defineConfig } from 'vite';
import { serviceWorker } from './tools/sw/plugin.ts';

// A relative base lets the build be served from any folder.
export default defineConfig({ base: './', plugins: [serviceWorker()] });
