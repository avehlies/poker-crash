import { defineConfig } from 'vite';
import { serviceWorker } from './tools/sw/plugin.ts';

// A relative base lets the build be served from any folder.
// Versus needs the game's server beside Vite: `npm run build:server && PORT=8081 npm start`.
const proxy = { '/ws': { target: 'ws://localhost:8081', ws: true } };
export default defineConfig({ base: './', plugins: [serviceWorker()], server: { proxy }, preview: { proxy } });
