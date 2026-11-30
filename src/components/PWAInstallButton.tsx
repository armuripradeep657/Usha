import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { tr } from '../utils/i18n';

interface PWAInstallButtonProps {
  variant?: 'card' | 'compact' | 'pill';
  collapsed?: boolean;
}

export function PWAInstallButton({
  variant = 'card',
  collapsed = false,
}: PWAInstallButtonProps) {
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const { canInstall, isInstalled, isIOS, installApp } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  // Suppress completely when already installed as a standalone app
  if (isInstalled) {
    return null;
  }

  // Only show when direct native install is ready (Android / Desktop Chrome / Edge) or on iOS Safari
  // Never show a "press 3 dots" manual modal on Android/Desktop!
  if (!canInstall && !isIOS) {
    return null;
  }

  const handleInstallClick = async () => {
    if (canInstall) {
      setInstalling(true);
      try {
        await installApp();
      } finally {
        setInstalling(false);
      }
      return;
    }
    // Only iOS Safari requires Safari Share → Add to Home Screen because iOS does not support beforeinstallprompt
    if (isIOS) {
      setShowIosGuide(true);
    }
  };

  const buttonLabel = isIOS && !canInstall
    ? tr(lang, 'Add to iPhone / iPad', 'iPhone / iPad లో ఇన్‌స్టాల్')
    : tr(lang, 'Install App', 'యాప్ ఇన్‌స్టాల్ చేయండి');

  const compactLabel = installing
    ? tr(lang, 'Installing...', 'ఇన్‌స్టాల్ అవుతోంది...')
    : isIOS && !canInstall
    ? tr(lang, 'Install on iOS', 'iOS లో ఇన్‌స్టాల్')
    : tr(lang, 'Install App', 'యాప్ ఇన్‌స్టాల్');

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-amber-100 text-[#8F6820] dark:bg-cyan-950/60 dark:text-cyan-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display truncate">
                {buttonLabel}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isIOS && !canInstall
                  ? tr(
                      lang,
                      'Add Usha Cement Work to your iOS Home Screen for full-screen native access.',
                      'ఫుల్-స్క్రీన్ యాప్ కోసం మీ iPhone హోమ్ స్క్రీన్‌కు జోడించండి.',
                    )
                  : tr(
                      lang,
                      'Direct one-tap installation for full-screen offline-ready billing.',
                      'ఒకే ట్యాప్‌తో నేరుగా మీ ఫోన్ లేదా కంప్యూటర్‌లో ఇన్‌స్టాల్ చేయండి.',
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleInstallClick()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-60 transition-opacity"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {installing
                ? tr(lang, 'Installing...', 'ఇన్‌స్టాల్ అవుతోంది...')
                : tr(lang, 'Install', 'ఇన్‌స్టాల్')}
            </span>
          </button>
        </div>
      ) : variant === 'pill' ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleInstallClick()}
          className="px-3 py-2 rounded-xl border border-[#D4AF37]/60 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm text-[#7A5A1E] dark:text-[#E5C165] text-xs font-bold flex items-center gap-1.5 shadow-xs hover:bg-[#FAF3E3] dark:hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="whitespace-nowrap">{compactLabel}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleInstallClick()}
          title={collapsed ? compactLabel : undefined}
          className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0A2240] dark:text-cyan-300 bg-white/80 dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700 hover:bg-[#EFE9DF] dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">{compactLabel}</span>}
        </button>
      )}

      {/* iOS Safari-only install sheet (Android/Desktop always triggers direct native prompt) */}
      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 p-5 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0A2240] dark:bg-cyan-500/20 text-white dark:text-cyan-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
                    {tr(lang, 'Install on iPhone / iPad', 'iPhone / iPad లో ఇన్‌స్టాల్ చేయండి')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tr(lang, 'Usha Cement Work · v1.0.0', 'ఉషా సిమెంట్ వర్క్స్ · v1.0.0')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label={tr(lang, 'Close', 'మూసివేయి')}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700">
                <span className="w-6 h-6 rounded-full bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="space-y-0.5">
                  <p className="font-bold text-[#0A2240] dark:text-white flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                    {tr(lang, 'Tap the Share button in Safari', 'Safari లో షేర్ (Share) బటన్ నొక్కండి')}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                    {tr(
                      lang,
                      'Look at the bottom toolbar (iPhone) or top address bar (iPad) in Safari.',
                      'Safari క్రింది భాగంలో ఉన్న షేర్ ఐకాన్‌ను ఎంచుకోండి.',
                    )}
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700">
                <span className="w-6 h-6 rounded-full bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="space-y-0.5">
                  <p className="font-bold text-[#0A2240] dark:text-white flex items-center gap-1.5">
                    <PlusSquare className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                    {tr(lang, 'Tap "Add to Home Screen"', '"Add to Home Screen" నొక్కండి')}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                    {tr(
                      lang,
                      'Scroll down the Share sheet, select Add to Home Screen, then tap Add.',
                      'షేర్ మెనూలో క్రిందికి స్క్రోల్ చేసి Add to Home Screen ఎంచుకుని Add నొక్కండి.',
                    )}
                  </p>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold text-xs cursor-pointer"
            >
              {tr(lang, 'Got It', 'అర్థమైంది')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
