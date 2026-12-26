import { startApp } from './app/app';
import './ui/styles.css';
import { registerServiceWorker } from './app/pwa';

const root = document.querySelector<HTMLElement>('#app');
registerServiceWorker();
if (root) {
  startApp(root).then(
    (api) => {
      // Hooks for tests, only in development or with ?debug.
      if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
        (window as unknown as { __pokerCrash: typeof api }).__pokerCrash = api;
      }
    },
    (error: unknown) => {
      console.error(error);
      root.textContent = 'Poker Crash needs WebGL, which this browser could not start.';
    },
  );
}
