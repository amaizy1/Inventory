import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  LogOut,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { checkServerAuthStatus, loginWithServer } from '../utils/adminAuth';

interface AdminAuthModalProps {
  open: boolean;
  isAuthenticated: boolean;
  adminUsername: string;
  onClose: () => void;
  onAuthenticated: (username: string) => void;
  onLogout: () => void;
  onOpenSettings: () => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  isAuthenticated,
  adminUsername,
  onClose,
  onAuthenticated,
  onLogout,
  onOpenSettings,
}) => {
  const [checking, setChecking] = useState(true);
  const [serverReachable, setServerReachable] = useState(true);
  const [isConfigured, setIsConfigured] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<number>(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    setShowPassword(false);

    if (isAuthenticated) {
      setChecking(false);
      return;
    }

    let cancelled = false;
    setChecking(true);
    void checkServerAuthStatus()
      .then((status) => {
        if (cancelled) return;
        setServerReachable(status.reachable);
        setIsConfigured(status.configured);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelled = true;
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isAuthenticated]);

  useEffect(() => {
    if (!open || lockedUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockedUntil) {
        setLockedUntil(0);
        setError(null);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [open, lockedUntil]);

  if (!open) return null;

  const lockRemainingSec = Math.max(0, Math.ceil((lockedUntil - nowMs) / 1000));
  const isLocked = lockRemainingSec > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setError(null);

    if (!username.trim() || !password) {
      setError('Enter both User ID and Password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithServer({ username, password });
      if (!res.ok) {
        if (res.configured === false) {
          setIsConfigured(false);
        }
        if (res.lockedUntil && res.lockedUntil > Date.now()) {
          setLockedUntil(res.lockedUntil);
          setNowMs(Date.now());
        }
        setError(res.error || 'Invalid User ID or Password.');
        return;
      }
      setLockedUntil(0);
      setPassword('');
      onAuthenticated(res.username || username.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isAuthenticated ? 'Owner Account' : 'Owner Login'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white border border-[#E4E5EB] shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
                isAuthenticated ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-[#EEF2FF] text-[#1D2B4F]'
              }`}
            >
              {isAuthenticated ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#14161A] truncate">
                {isAuthenticated ? 'Owner Logged In' : 'Owner Login'}
              </h2>
              <p className="text-xs text-[#7F8594]">
                {isAuthenticated
                  ? `Signed in as ${adminUsername}`
                  : 'Only the store owner can add designs or open settings'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#555963] hover:bg-[#F1F2F6] shrink-0"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isAuthenticated ? (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-[#F8F8FA] px-4 text-sm font-semibold text-[#14161A] hover:bg-[#EEF2FA] transition-colors"
            >
              <Settings className="h-4 w-4 text-[#1D2B4F]" />
              <span>Open Settings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] transition-colors"
            >
              <LogOut className="h-4 w-4" />
              <span>Lock &amp; Logout</span>
            </button>
            <p className="text-[11px] text-[#7F8594] text-center">
              Auto-locks on page reload or after 15 minutes idle.
            </p>
          </div>
        ) : checking ? (
          <div className="py-8 flex justify-center">
            <div className="h-6 w-6 rounded-full border-2 border-[#D4D7DF] border-t-[#1D2B4F] animate-spin" />
          </div>
        ) : !serverReachable ? (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-xs leading-relaxed text-[#92400E] space-y-1.5">
            <p className="font-bold">Login server unavailable</p>
            <p>
              Owner sign-in requires the live app server. Customers can still browse designs, share
              products, and place WhatsApp orders — no visitor can create an account or edit
              designs.
            </p>
          </div>
        ) : !isConfigured ? (
          <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-xs leading-relaxed text-[#92400E] space-y-2">
            <p className="font-bold">Owner credentials not set yet</p>
            <p>
              Public account creation is disabled so nobody else can claim this app. Set these two
              variables in <strong>Vercel → Settings → Environment Variables</strong> (or AI Studio{' '}
              <strong>Secrets</strong>):
            </p>
            <div className="rounded-lg bg-white/80 border border-[#FDE68A] px-2.5 py-2 font-mono text-[11px] text-[#78350F]">
              <div>ADMIN_USERNAME</div>
              <div>ADMIN_PASSWORD</div>
            </div>
            <p>Save them, redeploy/reload this app, and sign in here.</p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#555963] mb-1">
                Owner User ID
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F8594]" />
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your User ID"
                  className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] pl-9 pr-3 text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/15"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#555963] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F8594]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your password"
                  className="w-full min-h-[44px] rounded-xl border border-[#D4D7DF] pl-9 pr-11 text-sm font-medium text-[#14161A] focus:border-[#1D2B4F] focus:outline-none focus:ring-2 focus:ring-[#1D2B4F]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#7F8594] hover:bg-[#F1F2F6]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <p className="flex items-start gap-1.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 text-xs font-medium text-[#B91C1C]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting || isLocked}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 text-sm font-bold text-white hover:bg-[#15203B] disabled:opacity-50 transition-colors"
            >
              <LogIn className="h-4 w-4" />
              <span>
                {isLocked
                  ? `Locked (${lockRemainingSec}s)`
                  : submitting
                    ? 'Verifying...'
                    : 'Login'}
              </span>
            </button>

            <p className="text-[11px] leading-relaxed text-[#7F8594] text-center">
              Self-registration is disabled. Credentials are verified privately on the server.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
