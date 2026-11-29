import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { APP_LOGO_URL, COMPANY_NAME } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { resolveCompanyName, tr } from '../utils/i18n';
import { SafeImage } from './SafeImage';

const DISMISS_KEY = 'ucw_mobile_install_dismissed_v1';

export function PWAInstallPopup() {
  const { canInstall, isInstalled, isMobile, isIOS, installApp } = usePWAInstall();
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;

  const [open, setOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isInstalled) {
      setOpen(false);
      return;
    }
    if (!isMobile && !canInstall) return;

    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // ignore storage failure
    }

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [canInstall, isInstalled, isMobile]);

  const handleDismiss = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleInstallClick = async () => {
    if (!canInstall) return;
    setInstalling(true);
    try {
      const accepted = await installApp();
      if (accepted) {
        setOpen(false);
      }
    } finally {
      setInstalling(false);
    }
  };

  if (isInstalled || !open) return null;

  const appTitle = resolveCompanyName(COMPANY_NAME, lang);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4 no-print"
      >
        <motion.div
          initial={{ y: 48, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 48, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-[#EAE2D7] dark:border-slate-800 shadow-2xl overflow-hidden"
        >
          <div className="bg-gradient-to-r from-[#0A2240] to-[#1D4ED8] text-white p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="p-0.5 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-amber-200 shrink-0 shadow-md">
                <SafeImage
                  src={APP_LOGO_URL}
                  alt={appTitle}
                  className="w-14 h-14 rounded-[14px] object-cover bg-[#090909]"
                />
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  <Smartphone className="w-3 h-3" />
                  {tr(lang, 'Mobile App Version', 'మొబైల్ యాప్ వెర్షన్')}
                </span>
                <h3 className="text-base font-extrabold font-display truncate">{appTitle}</h3>
                <p className="text-xs text-slate-200 truncate">
                  {tr(
                    lang,
                    'Install directly — open outside Chrome',
                    'నేరుగా యాప్‌గా ఇన్‌స్టాల్ చేసుకోండి',
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={tr(lang, 'Close install prompt', 'మూసివేయి')}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                lang,
                'Install UCW Billing on your phone home screen to launch directly in full-screen mobile app mode without browser tabs or address bars.',
                'బ్రౌజర్ ట్యాబ్‌లు లేకుండా నేరుగా మొబైల్ యాప్ మాదిరిగా పూర్తి-స్క్రీన్‌లో తెరవడానికి మీ ఫోన్ హోమ్ స్క్రీన్‌లో ఇన్‌స్టాల్ చేయండి.',
              )}
            </p>

            {canInstall ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#0A2240] to-[#1D4ED8] dark:from-cyan-500 dark:to-blue-500 text-white dark:text-slate-950 font-bold text-sm shadow-lg hover:opacity-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {installing
                  ? tr(lang, 'Installing App...', 'యాప్ ఇన్‌స్టాల్ అవుతోంది...')
                  : tr(lang, 'Download & Install Mobile App', 'మొబైల్ యాప్ డౌన్‌లోడ్ & ఇన్‌స్టాల్')}
              </button>
            ) : isIOS ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2.5 text-xs">
                <p className="font-bold text-[#0A2240] dark:text-white">
                  {tr(lang, 'Install on iPhone / iPad (2 quick steps):', 'iPhone / iPad లో ఇన్‌స్టాల్ విధానం:')}
                </p>
                <ol className="space-y-2 text-slate-600 dark:text-slate-300 list-decimal pl-4">
                  <li className="leading-relaxed">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {tr(lang, 'Tap the Share icon', 'క్రింద ఉన్న Share ఐకాన్‌ను నొక్కండి')}{' '}
                      <Share className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-cyan-400 inline" />
                    </span>{' '}
                    {tr(lang, 'in Safari toolbar.', 'సఫారి టూల్‌బార్‌లో నొక్కండి.')}
                  </li>
                  <li className="leading-relaxed">
                    {tr(
                      lang,
                      'Scroll down and tap "Add to Home Screen" — then open the app icon from your home screen.',
                      '"Add to Home Screen" ఎంచుకుని, మీ హోమ్ స్క్రీన్ నుండి నేరుగా యాప్ తెరవండి.',
                    )}
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2.5 text-xs">
                <p className="font-bold text-[#0A2240] dark:text-white">
                  {tr(lang, 'Install on Android Phone (2 quick steps):', 'Android ఫోన్‌లో ఇన్‌స్టాల్ విధానం:')}
                </p>
                <ol className="space-y-2 text-slate-600 dark:text-slate-300 list-decimal pl-4">
                  <li className="leading-relaxed">
                    {tr(lang, 'Tap the Chrome menu', 'Chrome పైభాగంలో ఉన్న')}{' '}
                    <MoreVertical className="w-3.5 h-3.5 inline text-[#1D4ED8] dark:text-cyan-400" />{' '}
                    {tr(lang, 'at the top-right corner.', 'బటన్‌ను నొక్కండి.')}
                  </li>
                  <li className="leading-relaxed">
                    {tr(
                      lang,
                      'Tap "Install app" or "Add to Home screen" to launch UCW Billing as a standalone mobile app.',
                      '"Install app" లేదా "Add to Home screen" నొక్కి నేరుగా మొబైల్ యాప్‌గా వాడండి.',
                    )}
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {tr(lang, 'Continue in Browser for Now', 'ప్రస్తుతానికి బ్రౌజర్‌లో కొనసాగండి')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
