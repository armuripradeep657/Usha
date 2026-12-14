export type MobileNotificationPermissionState =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

const MOBILE_ALERTS_PREF_KEY = 'ucw_mobile_alerts_enabled';

export function getMobileNotificationPermission(): MobileNotificationPermissionState {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    const perm = window.Notification.permission;
    if (perm === 'granted' || perm === 'denied' || perm === 'default') {
      return perm;
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export function isMobileAlertsUserEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(MOBILE_ALERTS_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setMobileAlertsUserEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(MOBILE_ALERTS_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      !('serviceWorker' in navigator)
    ) {
      return null;
    }

    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing && (existing.active || existing.waiting || existing.installing)) {
      return existing;
    }

    // Fallback lightweight notification worker if main PWA worker is not registered yet
    const reg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker
        .register('/sw-notifications.js', { scope: '/' })
        .catch(() => null),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500)),
    ]);
    return reg;
  } catch {
    return null;
  }
}

export async function requestMobileNotificationPermission(): Promise<MobileNotificationPermissionState> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }

    let result: NotificationPermission = window.Notification.permission;
    if (result === 'default') {
      result = await new Promise<NotificationPermission>((resolve) => {
        try {
          const maybePromise = window.Notification.requestPermission((cbResult) => {
            resolve(cbResult);
          });
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve).catch(() => resolve('default'));
          }
        } catch {
          resolve('default');
        }
      });
    }

    if (result === 'granted') {
      setMobileAlertsUserEnabled(true);
      void getActiveServiceWorkerRegistration();
    }
    return result === 'granted' || result === 'denied' || result === 'default'
      ? result
      : 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export function playNotificationChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.setValueAtTime(1174.66, now + 0.11);
    osc1.connect(gain);
    osc1.start(now);
    osc1.stop(now + 0.34);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 500);
  } catch {
    // Non-fatal if browser blocks audio before user gesture
  }
}

export async function sendDirectMobileNotification(input: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  force?: boolean;
}): Promise<boolean> {
  try {
    if (getMobileNotificationPermission() !== 'granted') {
      return false;
    }
    if (!input.force && !isMobileAlertsUserEnabled()) {
      return false;
    }

    const safeTitle = String(input.title || 'Usha Cement Work').slice(0, 120);
    const safeBody = String(input.body || '').slice(0, 260);
    const safeTag = (input.tag || `ucw-${Date.now()}`).slice(0, 64);

    // Gentle haptic vibration on mobile devices (non-fatal if unsupported)
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([120, 60, 120]);
      }
    } catch {
      // ignore vibration restriction
    }

    playNotificationChime();

    // Primary path for Android Chrome & installed PWAs: ServiceWorkerRegistration.showNotification
    // (Calling `new Notification()` directly on Android Chrome throws TypeError: Illegal constructor)
    const reg = await getActiveServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      try {
        await reg.showNotification(safeTitle, {
          body: safeBody,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: safeTag,
          silent: false,
          data: { url: input.url || '/' },
        });
        return true;
      } catch {
        // Fall through to window.Notification fallback below
      }
    }

    // Fallback for desktop browsers when no service worker is active yet
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const n = new window.Notification(safeTitle, {
          body: safeBody,
          icon: '/pwa-192x192.png',
          tag: safeTag,
        });
        n.onclick = () => {
          try {
            window.focus();
            n.close();
          } catch {
            // ignore
          }
        };
        return true;
      } catch {
        return false;
      }
    }

    return false;
  } catch {
    return false;
  }
}
