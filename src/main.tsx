import { render } from 'preact';
import '@fontsource/saira-condensed/latin-500.css';
import '@fontsource/saira-condensed/latin-600.css';
import '@fontsource/saira-condensed/latin-700.css';
import '@fontsource/saira-condensed/latin-800.css';
import './ui/style.css';
import { App } from './ui/App';
render(<App />, document.getElementById('app')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Store what this first visit loaded, so the app opens without a signal next time.
  navigator.serviceWorker.ready.then(async () => { const c = await caches.open('app-v1'); await c.addAll(['./', ...new Set(performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && u.includes('/assets/')))]); }).catch(() => {});
}
