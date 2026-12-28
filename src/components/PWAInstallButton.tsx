import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  label = 'Install App',
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Completely hide install UI when app is already installed
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) return;
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked in some contexts
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handleClick()}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#1D2B4F] px-4 py-3 text-sm font-semibold text-white hover:bg-[#15203B] active:scale-[0.99] transition-all"
          >
            <Download className="h-4 w-4" />
            <span>{label}</span>
          </button>
          <p className="text-xs leading-relaxed text-[#555963]">
            {isInstallable
              ? 'Tap Install App to add Garment Design Catalogue directly to your Android home screen for offline use.'
              : 'Tap Install App for Android Chrome & iPhone steps to add this app to your home screen.'}
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1D2B4F]/30 bg-[#F2F4F9] px-3 py-1.5 text-xs font-semibold text-[#1D2B4F] hover:bg-[#E7EBF4] whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{label}</span>
        </button>
      )}

      {showGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install app instructions"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-[#E4E5EB] space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#14161A]">
                  Install App · ऐप इंस्टॉल करें
                </h3>
                <p className="mt-0.5 text-xs text-[#7F8594]">
                  Use completely offline from your home screen
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#555963] hover:bg-[#F1F2F6]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] p-3.5 text-sm leading-relaxed text-[#3A3E47] space-y-2">
                <p className="flex items-center gap-2 font-semibold text-[#14161A]">
                  <Share className="h-4 w-4 text-[#1D2B4F]" />
                  <span>iPhone / iPad (Safari)</span>
                </p>
                <p>1. Safari में नीचे <strong>Share</strong> बटन दबाएँ।</p>
                <p>2. <strong>Add to Home Screen</strong> चुनें।</p>
                <p>3. ऊपर <strong>Add</strong> दबाएँ।</p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F8F8FA] border border-[#E4E5EB] p-3.5 text-sm leading-relaxed text-[#3A3E47] space-y-2">
                <p className="flex items-center gap-2 font-semibold text-[#14161A]">
                  <Smartphone className="h-4 w-4 text-[#1D2B4F]" />
                  <span>Android Chrome / Edge</span>
                </p>
                {isInIframe ? (
                  <p className="text-xs text-[#92400E] bg-[#FEF3C7] rounded-lg px-2.5 py-2">
                    Preview window mein direct install popup block hota hai. Neeche se link copy karke Chrome mein alag tab mein kholen aur install karein.
                  </p>
                ) : null}
                <p>1. Open this link in <strong>Chrome</strong> (full tab).</p>
                <p>2. Tap top-right menu <strong>⋮</strong> (3 dots).</p>
                <p>3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                <p className="pt-1 text-xs text-[#555963]">
                  (Chrome में ऊपर <strong>⋮</strong> दबाएँ → <strong>Install app</strong> चुनें।)
                </p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4D7DF] bg-white px-3 text-xs font-semibold text-[#14161A] hover:bg-[#F3F4F8]"
              >
                {copied ? <Check className="h-4 w-4 text-[#047857]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Link Copied' : 'Copy App Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#1D2B4F] px-3 text-xs font-semibold text-white hover:bg-[#15203B]"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
