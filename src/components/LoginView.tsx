import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, KeyRound, Languages, Lock, LogOut, ShieldCheck } from 'lucide-react';
import {
  APP_LOGO_URL,
  COMPANY_NAME,
  COMPANY_TAGLINE,
  OWNER_EMAILS,
} from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import {
  COMPANY_TAGLINE_TE,
  resolveCompanyName,
  resolveOwnerName,
  tr,
} from '../utils/i18n';
import { AnimatedLogoWatermark } from './AnimatedLogoWatermark';
import { SafeImage } from './SafeImage';

export function LoginView() {
  const {
    firebaseUser,
    userAccount,
    isMpinLocked,
    accessDeniedReason,
    authError,
    catalogLanguage,
    toggleCatalogLanguage,
    loginWithGoogle,
    logout,
    unlockWithMpin,
  } = useApp();

  const lang = catalogLanguage;
  const [signingIn, setSigningIn] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (lockUntilMs <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockUntilMs - Date.now()) / 1000));
      setCooldownSec(rem);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockUntilMs]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await loginWithGoogle();
    } catch {
      // handled in toast
    } finally {
      setSigningIn(false);
    }
  };

  const handleMpinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSec > 0) return;
    setPinError('');
    setUnlocking(true);
    try {
      const ok = await unlockWithMpin(pin.trim());
      if (!ok) {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        if (nextFails >= 5) {
          setLockUntilMs(Date.now() + 30_000);
          setFailedAttempts(0);
          setPinError(
            tr(
              lang,
              'Too many incorrect attempts. Please wait 30 seconds.',
              'ఎక్కువసార్లు తప్పు MPIN నమోదు చేశారు. దయచేసి 30 సెకన్లు వేచి ఉండండి.',
            ),
          );
        } else {
          setPinError(
            tr(
              lang,
              `Incorrect MPIN (${5 - nextFails} attempts left).`,
              `తప్పు MPIN (${5 - nextFails} అవకాశాలు మిగిలాయి).`,
            ),
          );
        }
        setPin('');
      } else {
        setFailedAttempts(0);
        setLockUntilMs(0);
      }
    } finally {
      setUnlocking(false);
    }
  };

  const companyDisplay = resolveCompanyName(COMPANY_NAME, lang);
  const ownerDisplay = resolveOwnerName(undefined, lang);

  if (firebaseUser && userAccount && isMpinLocked) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
        {/* Centered Animated Background Watermark Logo */}
        <AnimatedLogoWatermark src={APP_LOGO_URL} />

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs p-7 shadow-xl relative z-10"
        >
          <div className="flex items-center justify-between gap-3 mb-6">
            <div className="flex items-center gap-3">
              <SafeImage
                src={APP_LOGO_URL}
                alt={companyDisplay}
                className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40 bg-[#090909]"
              />
              <div>
                <h1 className="text-lg font-bold text-[#0A2240] dark:text-white font-display">
                  {tr(lang, 'Session Locked', 'సెషన్ లాక్ చేయబడింది')}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {userAccount.displayName} · {userAccount.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void toggleCatalogLanguage()}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'te' ? 'EN' : 'తెలుగు'}
            </button>
          </div>

          <form onSubmit={handleMpinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                {tr(lang, 'Enter 4 or 6-Digit MPIN', '4 లేదా 6 అంకెల MPIN నమోదు చేయండి')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono-num tracking-[0.4em] text-center text-lg focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
              {pinError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">{pinError}</p>}
            </div>

            <button
              type="submit"
              disabled={unlocking || pin.length < 4 || cooldownSec > 0}
              className="w-full py-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold text-sm hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {cooldownSec > 0
                ? tr(lang, `Locked for ${cooldownSec}s`, `${cooldownSec} సెకన్లు వేచి ఉండండి`)
                : unlocking
                ? tr(lang, 'Verifying...', 'తనిఖీ చేస్తోంది...')
                : tr(lang, 'Unlock Workspace', 'వర్క్‌స్పేస్ తెరవండి')}
            </button>
          </form>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full mt-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr(lang, 'Sign Out & Switch Account', 'సైన్ అవుట్ & ఖాతా మార్చండి')}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] dark:bg-slate-950 flex flex-col lg:flex-row relative overflow-hidden">
      {/* Centered Animated Background Watermark Logo */}
      <AnimatedLogoWatermark src={APP_LOGO_URL} />

      {/* Left Brand Showcase */}
      <div className="lg:w-1/2 bg-gradient-to-br from-[#0A2240] via-[#0F2F57] to-[#1D4ED8] text-white p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-cyan-400/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-72 h-72 rounded-full bg-[#D4AF37]/15 blur-3xl pointer-events-none" />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="relative z-10"
        >
          <div className="flex items-start justify-between gap-4 mb-8">
            <div className="inline-flex items-center gap-4">
              <div className="p-1 rounded-2xl bg-gradient-to-br from-[#D4AF37] to-amber-200 shadow-lg">
                <SafeImage
                  src={APP_LOGO_URL}
                  alt={companyDisplay}
                  className="w-16 h-16 rounded-xl object-cover bg-[#090909]"
                />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight">
                  {companyDisplay}
                </h1>
                <p className="text-xs sm:text-sm text-[#D4AF37] font-medium">
                  {lang === 'te' ? COMPANY_TAGLINE_TE : COMPANY_TAGLINE}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void toggleCatalogLanguage()}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'te' ? 'EN' : 'తెలుగు'}
            </button>
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold font-display leading-tight max-w-lg">
            {tr(
              lang,
              'Cloud-Synchronized Billing, Inventory & Yard Operations.',
              'క్లౌడ్-సింక్ బిల్లింగ్, స్టాక్ & వ్యాపార నిర్వహణ.',
            )}
          </h2>
          <p className="mt-4 text-sm sm:text-base text-slate-200 max-w-md leading-relaxed">
            {tr(
              lang,
              "Built for Sri Hari's Usha Cement Work — instant POS billing, GST calculations, 58mm/80mm thermal receipts, UPI QR payments, and real-time multi-device cloud sync.",
              'శ్రీ హరి గారి ఉషా సిమెంట్ వర్క్స్ కోసం ప్రత్యేకంగా రూపొందించబడింది — తక్షణ బిల్లింగ్, జీఎస్‌టీ లెక్కింపు, 58మిమీ/80మిమీ థర్మల్ రసీదులు, యూపీఐ QR చెల్లింపులు మరియు రియల్-టైమ్ క్లౌడ్ సింక్.',
            )}
          </p>
        </motion.div>

        <div className="relative z-10 mt-10 grid grid-cols-2 gap-3 max-w-md text-xs text-slate-200">
          <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 p-3.5">
            <p className="font-semibold text-white">
              {tr(lang, 'Real-Time Cloud Sync', 'రియల్-టైమ్ క్లౌడ్ సింక్')}
            </p>
            <p className="mt-1 text-slate-300">
              {tr(lang, 'Mobile, tablet & office PC always in sync.', 'మొబైల్, ట్యాబ్లెట్ & కంప్యూటర్ ఎప్పుడూ సింక్‌లో ఉంటాయి.')}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 p-3.5">
            <p className="font-semibold text-white">
              {tr(lang, 'Thermal & WhatsApp', 'థర్మల్ ప్రింట్ & వాట్సాప్')}
            </p>
            <p className="mt-1 text-slate-300">
              {tr(lang, '58mm/80mm ESC/POS & instant invoice links.', '58మిమీ/80మిమీ ప్రింటింగ్ & తక్షణ పేమెంట్ లింకులు.')}
            </p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12 relative z-10">
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="max-w-md w-full rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/92 dark:bg-slate-900/92 backdrop-blur-xs p-7 sm:p-9 shadow-xl"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-cyan-400 mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>{tr(lang, 'Authorized Workspace Access', 'అధీకృత యాక్సెస్')}</span>
          </div>
          <h3 className="text-2xl font-bold text-[#0A2240] dark:text-white font-display">
            {tr(lang, 'Sign in to UCW Billing', `${companyDisplay} బిల్లింగ్‌లోకి సైన్ ఇన్ చేయండి`)}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
            {tr(lang, 'Proprietor:', 'ప్రొప్రైటర్:')}{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">{ownerDisplay}</span>
            <br />
            {tr(lang, 'Owners:', 'యజమానులు:')}{' '}
            <span className="font-mono text-xs">{OWNER_EMAILS.join(' · ')}</span>
          </p>

          {(accessDeniedReason || authError) && (
            <div className="mt-5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-700 dark:text-rose-300 space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {accessDeniedReason
                    ? tr(lang, 'Access Restricted', 'యాక్సెస్ పరిమితం')
                    : tr(lang, 'Google Sign-In Issue', 'గూగుల్ సైన్-ఇన్ సమస్య')}
                </span>
              </div>
              <p>{accessDeniedReason || authError}</p>
              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 font-semibold underline cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {tr(lang, 'Sign out', 'సైన్ అవుట్')} ({firebaseUser.email})
                </button>
              )}
            </div>
          )}

          <div className="mt-7 space-y-4">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-3.5 px-4 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold text-sm hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 transition-all shadow-md flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.24-.92 2.29-1.96 3l3.17 2.46c1.85-1.71 2.69-4.23 2.69-7.19 0-.42-.04-.84-.11-1.25z"
                />
                <path
                  fill="currentColor"
                  opacity="0.85"
                  d="M12.18 22c2.65 0 4.88-.88 6.51-2.38l-3.17-2.46c-.88.59-2.01.94-3.34.94-2.57 0-4.75-1.74-5.53-4.08H3.38v2.56C5.01 19.81 8.33 22 12.18 22z"
                />
                <path
                  fill="currentColor"
                  opacity="0.7"
                  d="M6.65 14.02c-.2-.59-.31-1.22-.31-1.87s.11-1.28.31-1.87V7.72H3.38A9.82 9.82 0 0 0 2.34 12.15c0 1.6.38 3.11 1.04 4.43l3.27-2.56z"
                />
                <path
                  fill="currentColor"
                  opacity="0.9"
                  d="M12.18 6.2c1.44 0 2.74.5 3.76 1.48l2.82-2.82C17.05 3.27 14.83 2.3 12.18 2.3 8.33 2.3 5.01 4.49 3.38 7.72l3.27 2.56c.78-2.34 2.96-4.08 5.53-4.08z"
                />
              </svg>
              <span>
                {signingIn
                  ? tr(lang, 'Connecting with Google...', 'గూగుల్‌తో కనెక్ట్ అవుతోంది...')
                  : tr(lang, 'Continue with Google', 'గూగుల్‌తో కొనసాగండి')}
              </span>
              <ArrowRight className="w-4 h-4 ml-auto" />
            </button>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed text-center">
              {tr(
                lang,
                'Protected by verified Google identity, role-based permissions, and device session auditing.',
                'ధృవీకరించబడిన గూగుల్ ఖాతా మరియు సురక్షిత పరికర తనిఖీ ద్వారా రక్షించబడింది.',
              )}
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
