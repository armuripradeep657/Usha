import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import {
  Delete,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { APP_LOGO_URL, COMPANY_NAME } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { resolveCompanyName, tr } from '../utils/i18n';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

const GOLDEN_PARTICLES = [
  { left: '14%', top: '16%', size: 5, delay: 0 },
  { left: '84%', top: '14%', size: 6, delay: 0.4 },
  { left: '24%', top: '34%', size: 4, delay: 0.8 },
  { left: '76%', top: '32%', size: 5, delay: 0.2 },
  { left: '10%', top: '56%', size: 6, delay: 1.1 },
  { left: '89%', top: '52%', size: 4, delay: 0.6 },
  { left: '34%', top: '10%', size: 4, delay: 1.4 },
  { left: '66%', top: '12%', size: 5, delay: 0.9 },
  { left: '18%', top: '80%', size: 5, delay: 0.3 },
  { left: '82%', top: '82%', size: 6, delay: 1.2 },
];

function GoogleMark() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.76H1.39v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.39 14.33a7.2 7.2 0 0 1 0-4.66V6.57H1.39a12 12 0 0 0 0 10.86l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.57l4 3.1A7.16 7.16 0 0 1 12 4.75z"
      />
    </svg>
  );
}

function getStoredMpinLength(uid?: string | null): number {
  if (!uid || typeof window === 'undefined') return 4;
  try {
    const raw = Number(window.localStorage.getItem(`ucw_mpin_len_${uid}`));
    if (raw === 5 || raw === 6) return raw;
  } catch {
    // ignore storage errors
  }
  return 4;
}

export function LoginView() {
  const {
    firebaseUser,
    userAccount,
    isMpinLocked,
    accessDeniedReason,
    authError,
    theme,
    catalogLanguage,
    toggleTheme,
    toggleCatalogLanguage,
    loginWithGoogle,
    logout,
    unlockWithMpin,
  } = useApp();

  const lang = catalogLanguage;
  const [googleSigningIn, setGoogleSigningIn] = useState(false);

  // MPIN-First Unlock State
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const expectedPinLen = getStoredMpinLength(firebaseUser?.uid);
  const isMpinMode = Boolean(firebaseUser && userAccount && isMpinLocked);

  // Interactive 3D Pointer Tilt Physics
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const smoothX = useSpring(rawX, { stiffness: 120, damping: 18, mass: 0.6 });
  const smoothY = useSpring(rawY, { stiffness: 120, damping: 18, mass: 0.6 });
  const cardRotateY = useTransform(smoothX, [-0.5, 0.5], [-6, 6]);
  const cardRotateX = useTransform(smoothY, [-0.5, 0.5], [6, -6]);
  const emblemRotateY = useTransform(smoothX, [-0.5, 0.5], [-14, 14]);
  const emblemRotateX = useTransform(smoothY, [-0.5, 0.5], [12, -12]);

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawX.set(Math.max(-0.5, Math.min(0.5, nx)));
    rawY.set(Math.max(-0.5, Math.min(0.5, ny)));
  };

  const handleStagePointerLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  useEffect(() => {
    if (!isMpinLocked) {
      setPin('');
      setPinError('');
    }
  }, [isMpinLocked]);

  useEffect(() => {
    if (lockUntilMs <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const tick = () => {
      setCooldownSec(Math.max(0, Math.ceil((lockUntilMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockUntilMs]);

  const verifyMpinValue = useCallback(
    async (candidate: string) => {
      if (cooldownSec > 0 || unlocking || candidate.length < 4) return;
      setPinError('');
      setUnlocking(true);
      try {
        const ok = await unlockWithMpin(candidate);
        if (!ok) {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          setPinShakeKey((k) => k + 1);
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
          setPin('');
        }
      } finally {
        setUnlocking(false);
      }
    },
    [cooldownSec, failedAttempts, lang, unlockWithMpin, unlocking],
  );

  const handlePadDigit = useCallback(
    (digit: string) => {
      if (unlocking || cooldownSec > 0) return;
      setPinError('');
      setPin((prev) => {
        if (prev.length >= 6) return prev;
        const next = prev + digit;
        if (next.length === expectedPinLen) {
          window.setTimeout(() => {
            void verifyMpinValue(next);
          }, 90);
        }
        return next;
      });
    },
    [cooldownSec, expectedPinLen, unlocking, verifyMpinValue],
  );

  const handlePadBackspace = useCallback(() => {
    if (unlocking) return;
    setPinError('');
    setPin((prev) => prev.slice(0, -1));
  }, [unlocking]);

  const handlePadClear = useCallback(() => {
    if (unlocking) return;
    setPinError('');
    setPin('');
  }, [unlocking]);

  // Hardware keyboard support on MPIN Unlock screen
  useEffect(() => {
    if (!isMpinMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handlePadDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePadBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handlePadClear();
      } else if (e.key === 'Enter' && pin.length >= 4) {
        e.preventDefault();
        void verifyMpinValue(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePadBackspace, handlePadClear, handlePadDigit, isMpinMode, pin, verifyMpinValue]);

  const handleGoogleSignIn = () => {
    setGoogleSigningIn(true);
    // Invoke loginWithGoogle immediately inside click handler to keep mobile browser user-gesture intact
    void loginWithGoogle()
      .catch(() => {
        // Error surfaced cleanly via inline authError banner
      })
      .finally(() => {
        setGoogleSigningIn(false);
      });
  };

  const companyDisplay = resolveCompanyName(COMPANY_NAME, lang);
  const displayedError = accessDeniedReason || authError;

  const renderGoldenMedallion = (compact = false) => (
    <motion.div
      style={{
        rotateX: emblemRotateX,
        rotateY: emblemRotateY,
        transformStyle: 'preserve-3d',
      }}
      animate={{ y: [-4, 3, -4] }}
      transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
      className={`relative flex flex-col items-center justify-center ${compact ? 'mb-2' : 'mb-4'}`}
    >
      <div
        className={`relative flex items-center justify-center ${
          compact ? 'w-32 h-32 sm:w-36 sm:h-36' : 'w-44 h-44 sm:w-48 sm:h-48'
        }`}
      >
        {/* Outer Glowing 3D Golden Halo Ring */}
        <motion.div
          aria-hidden="true"
          animate={{ rotateZ: 360 }}
          transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-0 rounded-full border-2 border-[#E2BC60]/80 shadow-[0_0_32px_rgba(212,175,55,0.48),inset_0_0_20px_rgba(246,219,144,0.35)]"
        />
        {/* Inner Counter-Rotating Dashed Halo */}
        <motion.div
          aria-hidden="true"
          animate={{ rotateZ: -360 }}
          transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-2.5 rounded-full border border-dashed border-[#C69B46]/60"
        />

        {/* Circular Sculpted Medallion Frame */}
        <div
          className={`relative z-10 rounded-full p-1 bg-gradient-to-br from-[#F3D786] via-[#C69B46] to-[#7A5616] shadow-[0_14px_36px_rgba(143,107,36,0.42)] ${
            compact ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-36 h-36 sm:w-40 sm:h-40'
          }`}
        >
          <div className="w-full h-full rounded-full overflow-hidden bg-[#090909] ring-1 ring-amber-200/40">
            <SafeImage
              src={APP_LOGO_URL}
              alt={companyDisplay}
              loading="eager"
              fetchPriority="high"
              className="w-full h-full object-cover scale-[1.03]"
            />
          </div>
        </div>
      </div>

      <p className="mt-2.5 text-xs sm:text-sm font-extrabold tracking-[0.18em] uppercase text-[#7A5B22] dark:text-[#ECCB73] font-display text-center">
        {companyDisplay}
      </p>
    </motion.div>
  );

  return (
    <div
      onPointerMove={handleStagePointerMove}
      onPointerLeave={handleStagePointerLeave}
      className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_top,#FFFDF8_0%,#F4EFE6_52%,#ECE4D5_100%)] dark:bg-[radial-gradient(ellipse_at_top,#131B2E_0%,#090E1A_55%,#05070E_100%)] flex flex-col items-center justify-center px-4 py-8 sm:py-10 relative overflow-hidden [perspective:1400px]"
    >
      {/* Top-Right Controls: Direct Install App (when ready), Theme, & Language */}
      <div className="fixed top-3.5 right-3.5 z-40 flex items-center gap-1.5">
        <PWAInstallButton variant="pill" />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={tr(lang, 'Toggle Theme', 'థీమ్ మార్చు')}
          className="p-2 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 backdrop-blur-sm text-[#7A5A1E] dark:text-[#E5C165] shadow-xs hover:bg-[#FAF3E3] dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => void toggleCatalogLanguage()}
          className="px-3 py-2 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 backdrop-blur-sm text-[#7A5A1E] dark:text-[#E5C165] text-xs font-bold flex items-center gap-1.5 shadow-xs hover:bg-[#FAF3E3] dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5" />
          {lang === 'te' ? 'EN' : 'తెలుగు'}
        </button>
      </div>

      {/* Subtle Ambient Architectural Craft Vignettes (Desktop Side Depth — 3D Floating Planes) */}
      <motion.div
        aria-hidden="true"
        animate={{ y: [-8, 8, -8], rotateY: [10, 14, 10] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="hidden xl:block absolute left-8 top-1/2 -translate-y-1/2 w-60 h-80 rounded-[28px] overflow-hidden border border-[#D4AF37]/30 shadow-2xl opacity-35 dark:opacity-25 pointer-events-none"
      >
        <img
          src="/src/assets/images/login_cement_craft_1796049010258.jpg"
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-tr from-[#F4EFE6]/70 via-transparent to-[#D4AF37]/15 dark:from-[#070B14]/80" />
      </motion.div>

      <motion.div
        aria-hidden="true"
        animate={{ y: [8, -8, 8], rotateY: [-10, -14, -10] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="hidden xl:block absolute right-8 top-1/2 -translate-y-1/2 w-60 h-80 rounded-[28px] overflow-hidden border border-[#D4AF37]/30 shadow-2xl opacity-35 dark:opacity-25 pointer-events-none"
      >
        <img
          src="/src/assets/images/login_tulsi_monolith_1796049011134.jpg"
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-tl from-[#F4EFE6]/70 via-transparent to-[#D4AF37]/15 dark:from-[#070B14]/80" />
      </motion.div>

      {/* Radiant Rotating Golden Sunburst Rays Centered Behind Emblem */}
      <div
        aria-hidden="true"
        className="absolute -top-28 left-1/2 -translate-x-1/2 w-[780px] h-[780px] opacity-45 dark:opacity-25 pointer-events-none ucw-gold-rays"
      />

      {/* Warm Golden Aura Halo Behind Centerpiece */}
      <div
        aria-hidden="true"
        className="absolute top-6 left-1/2 -translate-x-1/2 w-[360px] h-[360px] rounded-full bg-[radial-gradient(circle,rgba(235,198,108,0.44)_0%,rgba(212,175,55,0.14)_46%,transparent_72%)] blur-2xl pointer-events-none"
      />

      {/* Floating 3D Golden Dust Particles */}
      {GOLDEN_PARTICLES.map((p, idx) => (
        <motion.span
          key={idx}
          aria-hidden="true"
          style={{ left: p.left, top: p.top, width: p.size, height: p.size }}
          animate={{
            y: [-12, 12, -12],
            x: [idx % 2 === 0 ? -5 : 5, idx % 2 === 0 ? 5 : -5, idx % 2 === 0 ? -5 : 5],
            opacity: [0.22, 0.9, 0.22],
            scale: [0.85, 1.3, 0.85],
          }}
          transition={{
            duration: 3.6 + (idx % 4) * 0.65,
            repeat: Infinity,
            delay: p.delay,
            ease: 'easeInOut',
          }}
          className="absolute rounded-full bg-[#D8B254] shadow-[0_0_12px_rgba(212,175,55,0.85)] pointer-events-none"
        />
      ))}

      {/* 3D Interactive Tilt Stage */}
      <motion.div
        style={{
          rotateX: cardRotateX,
          rotateY: cardRotateY,
          transformStyle: 'preserve-3d',
        }}
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[380px] relative z-20 flex flex-col items-center"
      >
        {/* ============================================================
            MODE 1: MPIN-ONLY UNLOCK SCREEN
            (Shown automatically on every app open once MPIN is enabled —
            never asks to sign in with Google again and again!)
           ============================================================ */}
        {isMpinMode && userAccount ? (
          <div className="w-full flex flex-col items-center">
            {renderGoldenMedallion(true)}

            <div className="text-center mb-4">
              <h1 className="text-2xl font-extrabold tracking-[0.06em] text-[#7A5B22] dark:text-[#ECCB73] font-display leading-tight">
                {tr(lang, 'ENTER MPIN', 'MPIN నమోదు చేయండి')}
              </h1>
              <p className="text-xs font-semibold text-[#6B5B45] dark:text-slate-300 mt-1 flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{userAccount.displayName}</span>
              </p>
            </div>

            {/* Glowing Golden MPIN Indicator Dots */}
            <motion.div
              key={pinShakeKey}
              animate={pinShakeKey > 0 ? { x: [0, -10, 10, -7, 7, 0] } : { x: 0 }}
              transition={{ duration: 0.36 }}
              className="flex items-center justify-center gap-3.5 my-2"
            >
              {Array.from({ length: Math.max(expectedPinLen, pin.length) }).map((_, idx) => {
                const filled = idx < pin.length;
                return (
                  <motion.div
                    key={idx}
                    animate={filled ? { scale: [1, 1.24, 1.08] } : { scale: 1 }}
                    transition={{ duration: 0.16 }}
                    className={`w-4 h-4 rounded-full border-2 transition-colors ${
                      filled
                        ? 'bg-gradient-to-br from-[#D4AF37] to-[#8C661E] border-[#9A7125] shadow-[0_0_16px_rgba(212,175,55,0.85)]'
                        : 'bg-white/80 dark:bg-slate-900/80 border-[#C69B46]/65'
                    }`}
                  />
                );
              })}
            </motion.div>

            {/* Status / Error Line */}
            <div className="min-h-[22px] mt-1 mb-3 text-center">
              {unlocking ? (
                <p className="text-xs font-bold text-[#8F6B24] dark:text-[#ECCB73]">
                  {tr(lang, 'Unlocking...', 'అన్‌లాక్ అవుతోంది...')}
                </p>
              ) : cooldownSec > 0 ? (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                  {tr(lang, `Locked for ${cooldownSec}s`, `${cooldownSec} సెకన్లు వేచి ఉండండి`)}
                </p>
              ) : pinError ? (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{pinError}</p>
              ) : (
                <p className="text-[11px] text-[#8C7B63] dark:text-slate-400">
                  {tr(
                    lang,
                    `Enter your ${expectedPinLen}-digit MPIN to continue`,
                    `కొనసాగడానికి మీ ${expectedPinLen} అంకెల MPIN నమోదు చేయండి`,
                  )}
                </p>
              )}
            </div>

            {/* Tactile 3D Golden Numeric Keypad */}
            <div className="w-full max-w-[300px] grid grid-cols-3 gap-3 mb-4">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <motion.button
                  key={digit}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  disabled={unlocking || cooldownSec > 0}
                  onClick={() => handlePadDigit(digit)}
                  className="h-14 rounded-2xl border border-[#D4AF37]/50 bg-white/90 dark:bg-slate-900/90 hover:bg-[#FFF9EB] dark:hover:bg-slate-800 text-xl font-extrabold font-mono-num text-[#5E4312] dark:text-[#F0D17B] shadow-[0_6px_18px_rgba(122,91,34,0.12)] active:shadow-inner transition-colors disabled:opacity-40 cursor-pointer"
                >
                  {digit}
                </motion.button>
              ))}

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={unlocking || pin.length === 0}
                onClick={handlePadClear}
                className="h-14 rounded-2xl border border-[#DFD2B8] dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-xs font-bold text-[#8C7B63] dark:text-slate-400 hover:text-[#7A5B22] dark:hover:text-[#ECCB73] disabled:opacity-40 cursor-pointer"
              >
                {tr(lang, 'Clear', 'క్లియర్')}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={unlocking || cooldownSec > 0}
                onClick={() => handlePadDigit('0')}
                className="h-14 rounded-2xl border border-[#D4AF37]/50 bg-white/90 dark:bg-slate-900/90 hover:bg-[#FFF9EB] dark:hover:bg-slate-800 text-xl font-extrabold font-mono-num text-[#5E4312] dark:text-[#F0D17B] shadow-[0_6px_18px_rgba(122,91,34,0.12)] active:shadow-inner transition-colors disabled:opacity-40 cursor-pointer"
              >
                0
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={unlocking || pin.length === 0}
                onClick={handlePadBackspace}
                aria-label={tr(lang, 'Backspace', 'తొలగించు')}
                className="h-14 rounded-2xl border border-[#DFD2B8] dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 text-[#7A5B22] dark:text-[#ECCB73] flex items-center justify-center disabled:opacity-40 cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </motion.button>
            </div>

            {pin.length >= 4 && pin.length !== expectedPinLen && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={unlocking || cooldownSec > 0}
                onClick={() => void verifyMpinValue(pin)}
                className="w-full max-w-[300px] mb-3 py-3 rounded-full bg-gradient-to-r from-[#8F6B24] via-[#B48A37] to-[#8C6720] text-white font-extrabold text-sm tracking-[0.1em] shadow-[0_10px_24px_rgba(143,107,36,0.35)] cursor-pointer"
              >
                {tr(lang, 'UNLOCK', 'అన్‌లాక్')}
              </motion.button>
            )}

            {/* Discreet Recovery Option Only If Needed */}
            <button
              type="button"
              disabled={googleSigningIn}
              onClick={handleGoogleSignIn}
              className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A5B22] dark:text-[#ECCB73] hover:underline disabled:opacity-50 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {googleSigningIn
                ? tr(lang, 'Connecting to Google...', 'గూగుల్‌కు కనెక్ట్ అవుతోంది...')
                : tr(lang, 'Forgot MPIN? Verify with Google', 'MPIN మర్చిపోయారా? గూగుల్‌తో లాగిన్')}
            </button>
          </div>
        ) : (
          /* ============================================================
             MODE 2: FIRST-TIME GOOGLE SIGN-IN ONLY
             (Clean, 3D Golden Luxury — zero username/password clutter)
             ============================================================ */
          <div className="w-full flex flex-col items-center">
            {renderGoldenMedallion(false)}

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="text-center mb-6"
            >
              <h1 className="text-[30px] sm:text-[34px] font-extrabold tracking-[0.06em] text-[#7A5B22] dark:text-[#ECCB73] font-display leading-tight">
                {tr(lang, 'WELCOME', 'స్వాగతం')}
              </h1>
              <p className="text-sm font-medium text-[#6B5B45] dark:text-slate-300 mt-1">
                {tr(lang, 'Sign in with Google to continue', 'కొనసాగడానికి గూగుల్‌తో సైన్ ఇన్ చేయండి')}
              </p>
            </motion.div>

            {/* Clean Inline Error Banner (No Duplicate Bottom Toast Spam) */}
            <AnimatePresence>
              {displayedError && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="w-full mb-5 rounded-2xl border border-rose-300/80 dark:border-rose-900/70 bg-rose-50/95 dark:bg-rose-950/50 p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-2 shadow-sm text-center"
                >
                  <p className="leading-relaxed font-medium">{displayedError}</p>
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
                </motion.div>
              )}
            </AnimatePresence>

            {/* Primary 3D Metallic-Bordered Google Sign-In CTA */}
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={{ scale: 0.975 }}
              disabled={googleSigningIn}
              onClick={handleGoogleSignIn}
              className="relative overflow-hidden w-full py-4 px-6 rounded-full border-2 border-[#C69B46] bg-white/95 dark:bg-slate-900/95 hover:bg-[#FFFBF2] dark:hover:bg-slate-800 text-[#2E2518] dark:text-white font-extrabold text-sm sm:text-[15px] shadow-[0_14px_34px_rgba(143,107,36,0.22)] hover:shadow-[0_18px_40px_rgba(143,107,36,0.32)] transition-shadow flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-[#E6C36B]/25 to-transparent pointer-events-none ucw-btn-sheen"
              />
              <GoogleMark />
              <span className="relative z-10">
                {googleSigningIn
                  ? tr(lang, 'Signing in with Google...', 'గూగుల్‌తో సైన్ ఇన్ అవుతోంది...')
                  : tr(lang, 'Continue with Google', 'Continue with Google')}
              </span>
            </motion.button>

            <p className="mt-4 text-center text-[11px] font-medium text-[#8C7B63] dark:text-slate-400 leading-relaxed max-w-[300px]">
              {tr(
                lang,
                'Sign in with Google once, then create your 4-digit MPIN for instant unlock on future visits.',
                'మొదటిసారి మాత్రమే గూగుల్‌తో లాగిన్ అవ్వండి. ఆ తర్వాత ప్రతిసారీ త్వరగా అన్‌లాక్ చేయడానికి 4 అంకెల MPIN సెట్ చేసుకోండి.',
              )}
            </p>
          </div>
        )}
      </motion.div>
    </div>
  );
}
