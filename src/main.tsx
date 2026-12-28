import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { captureInstallPromptEarly } from './hooks/usePWAInstall';
import './index.css';

// Capture install prompt before React mounts so it is never missed
captureInstallPromptEarly();

// Register service worker for complete offline usage after initial load
registerSW({
  immediate: true,
});

createRoot(document.getElementById('root')!).render(<App />);
