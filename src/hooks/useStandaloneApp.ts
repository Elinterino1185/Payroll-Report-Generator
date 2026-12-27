import { useCallback, useEffect, useState } from 'react';

export type ConnectionMode = 'offline' | 'online';

const STORAGE_CONNECTION_MODE = 'payroll_reports_connection_mode_v1';
export const APP_VERSION = '1.0.2';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface DesktopUpdateStatusEvent {
  status: 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error';
  version?: string;
  percent?: number;
  downloaded?: boolean;
  message: string;
}

export interface DesktopBridge {
  isDesktop?: boolean;
  version?: string;
  checkForUpdates?: () => Promise<{
    available: boolean;
    downloaded?: boolean;
    error?: boolean;
    version?: string;
    message: string;
  }>;
  downloadUpdate?: () => Promise<{
    ok: boolean;
    alreadyDownloaded?: boolean;
    version?: string;
    error?: string;
  }>;
  quitAndInstallUpdate?: () => void;
  signInWithGoogleDesktop?: (options?: {
    scopes?: string[];
    loginHint?: string;
  }) => Promise<{
    ok: boolean;
    cancelled?: boolean;
    idToken?: string;
    accessToken?: string;
    email?: string;
    error?: string;
  }>;
  onUpdateStatus?: (callback: (payload: DesktopUpdateStatusEvent) => void) => () => void;
  onToggleMotherConsole?: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    desktopApp?: DesktopBridge;
  }
}

export function useStandaloneApp() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isDesktopShell, setIsDesktopShell] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONNECTION_MODE);
      if (saved === 'offline' || saved === 'online') return saved;
      return typeof navigator !== 'undefined' && navigator.onLine
        ? 'online'
        : 'offline';
    } catch {
      return 'online';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONNECTION_MODE, connectionMode);
    } catch {
      // Ignore
    }
  }, [connectionMode]);

  useEffect(() => {
    const desktopDetected = Boolean(window.desktopApp?.isDesktop);
    setIsDesktopShell(desktopDetected);

    const standaloneMatch =
      desktopDetected ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    setIsInstalled(standaloneMatch);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const installStandaloneApp = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const effectiveOnline = connectionMode === 'online' && browserOnline;

  return {
    appVersion: window.desktopApp?.version || APP_VERSION,
    isDesktopShell,
    isInstalled,
    isInstallable: Boolean(deferredPrompt),
    isIOS,
    browserOnline,
    connectionMode,
    effectiveOnline,
    setConnectionMode,
    installStandaloneApp,
  };
}
