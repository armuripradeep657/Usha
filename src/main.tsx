import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Unregister stale dev service workers so mobile browsers never get stuck on cached offline/broken shells
if (import.meta.env.DEV && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        void reg.unregister();
      });
    })
    .catch(() => undefined);
}

createRoot(document.getElementById('root')!).render(<App />);
