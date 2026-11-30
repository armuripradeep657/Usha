import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  // Unregister stale dev service workers so mobile browsers never get stuck on cached dev shells
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        void reg.unregister();
      });
    })
    .catch(() => undefined);
} else if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        // Silently check for background app updates hourly without disrupting active billing
        setInterval(() => {
          void registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError() {
      // Non-fatal in restricted/private browsing contexts
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
