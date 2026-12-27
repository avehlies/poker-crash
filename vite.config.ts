import { defineConfig } from 'vite';
import { serviceWorker } from './tools/sw/plugin.ts';

// A relative base lets the build be served from any folder.
// In development the versus server runs beside Vite: `npm run build:versus && npm run start:versus`.
const proxy = { '/ws': { target: 'ws://localhost:8081', ws: true } };
export default defineConfig({ base: './', plugins: [serviceWorker()], server: { proxy }, preview: { proxy } });
