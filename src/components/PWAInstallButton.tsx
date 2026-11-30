import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { tr } from '../utils/i18n';

interface PWAInstallButtonProps {
  variant?: 'card' | 'compact';
  collapsed?: boolean;
}

export function PWAInstallButton({
  variant = 'card',
  collapsed = false,
}: PWAInstallButtonProps) {
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const { canInstall, isInstalled, isIOS, isAndroid, installApp } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Suppress completely when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  // Only show when natively installable (Android/Desktop) or on iOS/Android mobile browser
  if (!canInstall && !isIOS && !isAndroid) {
    return null;
  }

  const handleAction = async () => {
    if (canInstall) {
      const accepted = await installApp();
      if (!accepted && isAndroid) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const buttonLabel = isIOS
    ? tr(lang, 'Install on iPhone / iPad', 'iPhone / iPad లో ఇన్‌స్టాల్')
    : tr(lang, 'Install App', 'యాప్ ఇన్‌స్టాల్ చేయండి');

  const compactLabel = isIOS
    ? tr(lang, 'Install iOS App', 'iOS యాప్ ఇన్‌స్టాల్')
    : tr(lang, 'Install App', 'యాప్ ఇన్‌స్టాల్');

  return (
    <>
      {variant === 'card' ? (
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-4 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-blue-100 text-[#0A2240] dark:bg-cyan-950/60 dark:text-cyan-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0A2240] dark:text-white font-display truncate">
                {buttonLabel}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isIOS
                  ? tr(
                      lang,
                      'Add Usha Cement Work to your iOS Home Screen for full-screen native access.',
                      'ఫుల్-స్క్రీన్ యాప్ కోసం మీ iPhone హోమ్ స్క్రీన్‌కు జోడించండి.',
                    )
                  : tr(
                      lang,
                      'Install on your Android phone or desktop for fast full-screen offline-ready billing.',
                      'వేగవంతమైన ఫుల్-స్క్రీన్ బిల్లింగ్ కోసం మీ ఫోన్ లేదా కంప్యూటర్‌లో ఇన్‌స్టాల్ చేయండి.',
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAction()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold shrink-0 cursor-pointer hover:opacity-95 transition-opacity"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tr(lang, 'Install', 'ఇన్‌స్టాల్')}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleAction()}
          title={collapsed ? compactLabel : undefined}
          className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0A2240] dark:text-cyan-300 bg-white/80 dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700 hover:bg-[#EFE9DF] dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">{compactLabel}</span>}
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowGuideModal(false)}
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
                    {isIOS
                      ? tr(lang, 'Install on iPhone / iPad', 'iPhone / iPad లో ఇన్‌స్టాల్ చేయండి')
                      : tr(lang, 'Install on Android', 'ఆండ్రాయిడ్‌లో ఇన్‌స్టాల్ చేయండి')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tr(lang, 'Usha Cement Work · v1.0.0', 'ఉషా సిమెంట్ వర్క్స్ · v1.0.0')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label={tr(lang, 'Close', 'మూసివేయి')}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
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
            ) : (
              <ol className="space-y-3 text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/70 border border-[#EAE2D7] dark:border-slate-700">
                  <span className="w-6 h-6 rounded-full bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#0A2240] dark:text-white">
                      {tr(lang, 'Tap the browser menu (⋮)', 'బ్రౌజర్ మెనూ (⋮) నొక్కండి')}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tr(
                        lang,
                        'Open the 3-dot menu at the top-right corner of Chrome on Android.',
                        'Chrome పై కుడి మూలలో ఉన్న మూడు చుక్కల మెనూను తెరవండి.',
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
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      {tr(lang, 'Tap "Install app" or "Add to Home screen"', '"Install app" నొక్కండి')}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tr(
                        lang,
                        'Confirm Install to launch Usha Cement Work as a native full-screen app.',
                        'ఇన్‌స్టాల్ నిర్ధారించి ఫుల్-స్క్రీన్ యాప్‌గా వాడుకోండి.',
                      )}
                    </p>
                  </div>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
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
