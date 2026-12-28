import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPWAInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const INSTALLED_STORAGE_KEY = 'pwa_app_installed_v1';

function detectStandaloneOrInstalled(): boolean {
  if (typeof window === 'undefined') return false;

  const isDisplayStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;

  const isIOSStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const isAndroidTWA =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');

  let savedInstalled = false;
  try {
    savedInstalled = window.localStorage.getItem(INSTALLED_STORAGE_KEY) === 'true';
  } catch {
    savedInstalled = false;
  }

  return isDisplayStandalone || isIOSStandalone || isAndroidTWA || savedInstalled;
}

export function captureInstallPromptEarly(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    window.__deferredPWAInstallPrompt = e as BeforeInstallPromptEvent;
    // If Chrome fires beforeinstallprompt, the app is NOT currently installed in this browser profile
    try {
      window.localStorage.removeItem(INSTALLED_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('pwa-prompt-available'));
  });

  window.addEventListener('appinstalled', () => {
    window.__deferredPWAInstallPrompt = null;
    try {
      window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('pwa-app-installed'));
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? (window.__deferredPWAInstallPrompt ?? null) : null,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneOrInstalled());
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    setIsInstalled(detectStandaloneOrInstalled());

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    // Check Chromium getInstalledRelatedApps if available
    const navWithApps = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<unknown>>;
    };
    if (typeof navWithApps.getInstalledRelatedApps === 'function') {
      navWithApps
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setIsInstalled(true);
            try {
              window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
            } catch {
              // Ignore
            }
          }
        })
        .catch(() => {
          // Ignore unsupported errors
        });
    }

    if (window.__deferredPWAInstallPrompt) {
      setDeferredPrompt(window.__deferredPWAInstallPrompt);
      setIsInstalled(false);
    }

    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        try {
          window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
        } catch {
          // Ignore
        }
      }
    };

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__deferredPWAInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
      setIsInstalled(false);
    };

    const onPromptAvailable = () => {
      if (window.__deferredPWAInstallPrompt) {
        setDeferredPrompt(window.__deferredPWAInstallPrompt);
        setIsInstalled(false);
      }
    };

    const onAppInstalled = () => {
      window.__deferredPWAInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      try {
        window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
      } catch {
        // Ignore
      }
    };

    standaloneMq.addEventListener?.('change', onDisplayModeChange);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('pwa-prompt-available', onPromptAvailable);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('pwa-app-installed', onAppInstalled);

    return () => {
      standaloneMq.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('pwa-prompt-available', onPromptAvailable);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('pwa-app-installed', onAppInstalled);
    };
  }, []);

  const install = async () => {
    const promptEvent = deferredPrompt ?? window.__deferredPWAInstallPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      window.__deferredPWAInstallPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
      try {
        window.localStorage.setItem(INSTALLED_STORAGE_KEY, 'true');
      } catch {
        // Ignore
      }
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
