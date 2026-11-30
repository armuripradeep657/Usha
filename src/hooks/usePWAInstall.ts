import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __ucwDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isMobile: false, isIOS: false, isAndroid: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobile =
    isIOS ||
    isAndroid ||
    /Mobi|Mobile/i.test(ua) ||
    (typeof window !== 'undefined' && window.innerWidth < 768);
  return { isMobile, isIOS, isAndroid };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__ucwDeferredInstallPrompt || null : null,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(checkIsStandalone);
  const [platform, setPlatform] = useState(detectPlatform);

  useEffect(() => {
    setPlatform(detectPlatform());
    setIsInstalled(checkIsStandalone());

    if (window.__ucwDeferredInstallPrompt) {
      setDeferredPrompt(window.__ucwDeferredInstallPrompt);
    }

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleMqChange = () => setIsInstalled(checkIsStandalone());
    mq.addEventListener?.('change', handleMqChange);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const evt = e as BeforeInstallPromptEvent;
      window.__ucwDeferredInstallPrompt = evt;
      setDeferredPrompt(evt);
    };
    const handleGlobalReady = () => {
      if (window.__ucwDeferredInstallPrompt) {
        setDeferredPrompt(window.__ucwDeferredInstallPrompt);
      }
    };
    const handleAppInstalled = () => {
      window.__ucwDeferredInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('ucw-pwa-install-ready', handleGlobalReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('ucw-pwa-installed', handleAppInstalled);
    return () => {
      mq.removeEventListener?.('change', handleMqChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('ucw-pwa-install-ready', handleGlobalReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('ucw-pwa-installed', handleAppInstalled);
    };
  }, []);

  const installApp = async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || window.__ucwDeferredInstallPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      window.__ucwDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      return true;
    }
    return false;
  };

  return {
    canInstall: Boolean(deferredPrompt || (typeof window !== 'undefined' && window.__ucwDeferredInstallPrompt)) && !isInstalled,
    isInstalled,
    isMobile: platform.isMobile,
    isIOS: platform.isIOS,
    isAndroid: platform.isAndroid,
    installApp,
  };
}
