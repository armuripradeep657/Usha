import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  APP_LOGO_URL,
  BACKGROUND_VIDEO_URL,
  COMPANY_NAME,
  WATERMARK_EMBLEM_URL,
} from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID } from '../firebase';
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
    loginWithPassword,
    logout,
    unlockWithMpin,
  } = useApp();

  const lang = catalogLanguage;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<'id' | 'pwd' | null>(null);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [localError, setLocalError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);

  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [loginFails, setLoginFails] = useState(0);
  const [loginLockUntilMs, setLoginLockUntilMs] = useState(0);
  const [loginCooldownSec, setLoginCooldownSec] = useState(0);

  // Interactive 3D Pointer Tilt Physics
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const smoothX = useSpring(rawX, { stiffness: 120, damping: 18, mass: 0.6 });
  const smoothY = useSpring(rawY, { stiffness: 120, damping: 18, mass: 0.6 });
  const cardRotateY = useTransform(smoothX, [-0.5, 0.5], [-7, 7]);
  const cardRotateX = useTransform(smoothY, [-0.5, 0.5], [7, -7]);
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

  useEffect(() => {
    if (loginLockUntilMs <= Date.now()) {
      setLoginCooldownSec(0);
      return;
    }
    const tick = () => {
      setLoginCooldownSec(Math.max(0, Math.ceil((loginLockUntilMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [loginLockUntilMs]);

  const handleGoogleSignIn = async () => {
    setLocalError('');
    setShowForgotModal(false);
    setGoogleSigningIn(true);
    try {
      await loginWithGoogle();
    } catch {
      // handled cleanly via authError & toast
    } finally {
      setGoogleSigningIn(false);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginCooldownSec > 0) return;
    setLocalError('');
    if (!identifier.trim() || !password) {
      setLocalError(
        tr(
          lang,
          'Please enter both User ID and Password.',
          'దయచేసి యూజర్ ఐడి మరియు పాస్‌వర్డ్ నమోదు చేయండి.',
        ),
      );
      return;
    }
    setSigningIn(true);
    try {
      await loginWithPassword(identifier, password);
      setLoginFails(0);
      setLoginLockUntilMs(0);
    } catch {
      const nextFails = loginFails + 1;
      if (nextFails >= 5) {
        setLoginLockUntilMs(Date.now() + 30_000);
        setLoginFails(0);
        setLocalError(
          tr(
            lang,
            'Too many failed login attempts. Locked for 30 seconds for security.',
            'ఎక్కువసార్లు తప్పు లాగిన్ ప్రయత్నాలు. భద్రత కోసం 30 సెకన్లు వేచి ఉండండి.',
          ),
        );
      } else {
        setLoginFails(nextFails);
      }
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
  const displayedError = localError || accessDeniedReason || authError;
  const needsProviderEnable = Boolean(
    displayedError &&
      (displayedError.includes('Email/Password') || displayedError.includes('Firebase Console')),
  );

  // MPIN Unlock Screen (3D Golden Luxury Styling)
  if (firebaseUser && userAccount && isMpinLocked) {
    return (
      <div className="min-h-[100dvh] bg-[#F6F2EA] dark:bg-[#070B14] flex items-center justify-center p-4 relative overflow-hidden [perspective:1200px]">
        <div
          aria-hidden="true"
          className="absolute w-[120vmax] h-[120vmax] opacity-30 dark:opacity-20 pointer-events-none ucw-gold-rays"
        />

        <motion.div
          initial={{ opacity: 0, y: 14, rotateX: 10 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-sm w-full rounded-[30px] border border-[#D4AF37]/45 bg-white/90 dark:bg-slate-900/92 backdrop-blur-xl p-6 shadow-[0_24px_64px_rgba(142,106,36,0.18)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)] relative z-20"
        >
          <div className="flex items-center justify-end gap-1.5 mb-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={tr(lang, 'Toggle Theme', 'థీమ్ మార్చు')}
              className="p-1.5 rounded-lg border border-[#E6DAC4] dark:border-slate-700 text-[#7A5A1E] dark:text-[#E5C165] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void toggleCatalogLanguage()}
              className="px-2.5 py-1 rounded-lg border border-[#E6DAC4] dark:border-slate-700 text-[11px] font-bold text-[#7A5A1E] dark:text-[#E5C165] flex items-center gap-1 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'te' ? 'EN' : 'తెలుగు'}
            </button>
          </div>

          <div className="flex flex-col items-center text-center mb-5">
            <div className="p-1 rounded-2xl bg-gradient-to-br from-[#D4AF37] via-amber-200 to-[#9A7125] shadow-md mb-3">
              <SafeImage
                src={APP_LOGO_URL}
                alt={companyDisplay}
                className="w-16 h-16 rounded-xl object-cover bg-[#090909]"
              />
            </div>
            <h1 className="text-lg font-extrabold text-[#6E5118] dark:text-[#E8C76A] font-display">
              {companyDisplay}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {userAccount.displayName}
              {userAccount.username ? ` · @${userAccount.username}` : ''}
            </p>
          </div>

          <form onSubmit={handleMpinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#7A5A1E] dark:text-slate-300 mb-1.5 text-center">
                {tr(lang, 'Enter MPIN', 'MPIN నమోదు చేయండి')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#A47D32] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full pl-11 pr-4 py-3 rounded-full border border-[#C69B46]/70 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono-num tracking-[0.4em] text-center text-lg focus:outline-none focus:shadow-[0_0_20px_rgba(198,155,70,0.42)]"
                />
              </div>
              {pinError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 text-center">
                  {pinError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={unlocking || pin.length < 4 || cooldownSec > 0}
              className="w-full py-3 rounded-full bg-gradient-to-r from-[#9E772B] via-[#B88F3E] to-[#8C661E] text-white font-bold text-sm tracking-wider shadow-[0_10px_24px_rgba(154,113,37,0.35)] disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {cooldownSec > 0
                ? tr(lang, `Locked for ${cooldownSec}s`, `${cooldownSec} సెకన్లు వేచి ఉండండి`)
                : unlocking
                ? tr(lang, 'Verifying...', 'తనిఖీ చేస్తోంది...')
                : tr(lang, 'UNLOCK', 'అన్‌లాక్ చేయండి')}
            </button>
          </form>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full mt-3 py-2.5 rounded-full border border-[#C69B46]/55 text-xs font-semibold text-[#7A5A1E] dark:text-[#E5C165] hover:bg-amber-50/70 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr(lang, 'Sign Out', 'సైన్ అవుట్')}
          </button>
        </motion.div>
      </div>
    );
  }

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

      {/* 3D Interactive Tilt Login Stage */}
      <motion.div
        style={{
          rotateX: cardRotateX,
          rotateY: cardRotateY,
          transformStyle: 'preserve-3d',
        }}
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[390px] relative z-20 flex flex-col items-center"
      >
        {/* 3D Floating Sculpted Golden Emblem with Orbital Halo */}
        <motion.div
          style={{
            rotateX: emblemRotateX,
            rotateY: emblemRotateY,
            transformStyle: 'preserve-3d',
          }}
          animate={{ y: [-5, 4, -5] }}
          transition={{ duration: 4.6, repeat: Infinity, ease: 'easeInOut' }}
          className="relative w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center mb-1"
        >
          {/* 3D Tilted Halo Ring */}
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: 360 }}
            transition={{ duration: 22, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-2 rounded-full border-2 border-[#E2BC60]/70 shadow-[0_0_32px_rgba(212,175,55,0.45),inset_0_0_20px_rgba(246,219,144,0.35)]"
          />
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: -360 }}
            transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-5 rounded-full border border-dashed border-[#C69B46]/55"
          />

          {/* Seamless Animated Emblem Video / Crest */}
          <div className="relative z-10 w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center [mask-image:radial-gradient(circle,black_64%,transparent_100%)]">
            <video
              src={BACKGROUND_VIDEO_URL}
              poster={WATERMARK_EMBLEM_URL}
              autoPlay
              loop
              muted
              playsInline
              aria-label={companyDisplay}
              className="w-full h-full object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 saturate-[1.35] contrast-[1.08]"
            />
          </div>
        </motion.div>

        {/* WELCOME Headline & Subtitle */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="text-center mb-5"
        >
          <h1 className="text-[28px] sm:text-[31px] font-extrabold tracking-[0.06em] text-[#7A5B22] dark:text-[#ECCB73] font-display leading-tight">
            {tr(lang, 'WELCOME', 'స్వాగతం')}
          </h1>
          <p className="text-sm font-medium text-[#6B5B45] dark:text-slate-300 mt-1">
            {tr(lang, 'Login to your account', 'మీ ఖాతాలో లాగిన్ అవ్వండి')}
          </p>
        </motion.div>

        {/* Error Feedback */}
        <AnimatePresence>
          {displayedError && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              className="w-full mb-4 rounded-2xl border border-rose-300/80 dark:border-rose-900/70 bg-rose-50/95 dark:bg-rose-950/50 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1.5 shadow-sm"
            >
              <p className="leading-relaxed font-medium">{displayedError}</p>
              {needsProviderEnable && (
                <a
                  href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold underline text-[#7A5B22] dark:text-[#ECCB73]"
                >
                  {tr(lang, 'Open Firebase Authentication Providers →', 'Firebase Authentication తెరవండి →')}
                </a>
              )}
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

        {/* Pill Form Matching Golden Luxury Layout */}
        <motion.form
          onSubmit={handlePasswordSignIn}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          className="w-full space-y-3.5"
        >
          {/* User ID Pill Input with Golden Focus Glow */}
          <motion.div
            animate={focusedField === 'id' ? { scale: 1.015 } : { scale: 1 }}
            transition={{ duration: 0.18 }}
            className={`relative rounded-full transition-shadow duration-200 ${
              focusedField === 'id'
                ? 'shadow-[0_0_0_2px_rgba(212,175,55,0.55),0_0_24px_rgba(212,175,55,0.45)]'
                : 'shadow-[0_4px_14px_rgba(122,91,34,0.08)]'
            }`}
          >
            <User className="w-[18px] h-[18px] text-[#9A7A3A] dark:text-[#D9B65B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              value={identifier}
              onFocus={() => setFocusedField('id')}
              onBlur={() => setFocusedField((f) => (f === 'id' ? null : f))}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder={tr(lang, 'User ID', 'యూజర్ ఐడి')}
              aria-label={tr(lang, 'User ID', 'యూజర్ ఐడి')}
              className="w-full pl-11 pr-5 py-3.5 rounded-full border border-[#B89246]/80 dark:border-[#C9A048]/60 bg-white/95 dark:bg-slate-900/90 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />
          </motion.div>

          {/* Password Pill Input with Golden Focus Glow */}
          <motion.div
            animate={focusedField === 'pwd' ? { scale: 1.015 } : { scale: 1 }}
            transition={{ duration: 0.18 }}
            className={`relative rounded-full transition-shadow duration-200 ${
              focusedField === 'pwd'
                ? 'shadow-[0_0_0_2px_rgba(212,175,55,0.55),0_0_24px_rgba(212,175,55,0.45)]'
                : 'shadow-[0_4px_14px_rgba(122,91,34,0.08)]'
            }`}
          >
            <Lock className="w-[18px] h-[18px] text-[#9A7A3A] dark:text-[#D9B65B] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onFocus={() => setFocusedField('pwd')}
              onBlur={() => setFocusedField((f) => (f === 'pwd' ? null : f))}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tr(lang, 'Password', 'పాస్‌వర్డ్')}
              aria-label={tr(lang, 'Password', 'పాస్‌వర్డ్')}
              className="w-full pl-11 pr-12 py-3.5 rounded-full border border-[#B89246]/80 dark:border-[#C9A048]/60 bg-white/95 dark:bg-slate-900/90 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={tr(lang, 'Toggle password visibility', 'పాస్‌వర్డ్ చూపు/దాచు')}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-[#9A7A3A] dark:text-[#D9B65B] hover:opacity-80 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
            </button>
          </motion.div>

          {/* Metallic Gold LOGIN Pill Button with 3D Sheen Sweep */}
          <motion.button
            type="submit"
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.975 }}
            disabled={signingIn || googleSigningIn || loginCooldownSec > 0}
            className="relative overflow-hidden w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#8F6B24] via-[#B48A37] to-[#8C6720] text-white font-extrabold text-sm tracking-[0.12em] shadow-[0_12px_28px_rgba(143,107,36,0.38)] hover:shadow-[0_16px_32px_rgba(143,107,36,0.48)] transition-shadow disabled:opacity-60 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none ucw-btn-sheen"
            />
            <span className="relative z-10">
              {loginCooldownSec > 0
                ? tr(lang, `LOCKED (${loginCooldownSec}s)`, `${loginCooldownSec} సెకన్లు వేచి ఉండండి`)
                : signingIn
                ? tr(lang, 'SIGNING IN...', 'లాగిన్ అవుతోంది...')
                : tr(lang, 'LOGIN', 'లాగిన్')}
            </span>
          </motion.button>
        </motion.form>

        {/* Forgot Password Link */}
        <button
          type="button"
          onClick={() => setShowForgotModal(true)}
          className="mt-3 text-xs font-semibold text-[#6B5B45] dark:text-slate-300 hover:text-[#7A5B22] dark:hover:text-[#ECCB73] transition-colors cursor-pointer"
        >
          {tr(lang, 'Forgot Password?', 'పాస్‌వర్డ్ మర్చిపోయారా?')}
        </button>

        {/* Hairline OR Divider */}
        <div className="w-full my-4 flex items-center gap-3 text-xs font-medium text-[#8C7B63] dark:text-slate-400">
          <div className="h-px flex-1 bg-[#D6C7AA] dark:bg-slate-800" />
          <span>{tr(lang, 'or', 'లేదా')}</span>
          <div className="h-px flex-1 bg-[#D6C7AA] dark:bg-slate-800" />
        </div>

        {/* Direct Google Authentication Pill Button */}
        <motion.button
          type="button"
          whileHover={{ y: -2, scale: 1.01 }}
          whileTap={{ scale: 0.975 }}
          disabled={googleSigningIn || signingIn}
          onClick={() => void handleGoogleSignIn()}
          className="w-full py-3.5 px-5 rounded-full border border-[#B89246]/80 dark:border-[#C9A048]/65 bg-white/95 dark:bg-slate-900/90 hover:bg-[#FFFBF2] dark:hover:bg-slate-800 text-[#2E2518] dark:text-white font-bold text-sm shadow-[0_6px_18px_rgba(122,91,34,0.1)] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60 cursor-pointer"
        >
          <GoogleMark />
          <span>
            {googleSigningIn
              ? tr(lang, 'Connecting to Google...', 'గూగుల్‌కు కనెక్ట్ అవుతోంది...')
              : tr(lang, 'Continue with Google', 'Continue with Google')}
          </span>
        </motion.button>
      </motion.div>

      {/* Forgot Password / Recovery Modal */}
      <AnimatePresence>
        {showForgotModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowForgotModal(false)}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-sm w-full rounded-3xl border border-[#DFD2B8] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-extrabold text-[#7A5B22] dark:text-[#ECCB73] font-display">
                  {tr(lang, 'Reset Password Access', 'పాస్‌వర్డ్ రీసెట్ సహాయం')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  aria-label={tr(lang, 'Close', 'మూసివేయి')}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {tr(
                  lang,
                  'Admin can sign in directly using Google below and set or change their User ID & Password anytime in My Profile & Login. Staff accounts can request a new password from the Admin.',
                  'అడ్మిన్ క్రింది గూగుల్ బటన్ ద్వారా నేరుగా లాగిన్ అయ్యి My Profile & Login లో కొత్త యూజర్ ఐడి & పాస్‌వర్డ్ సెట్ చేయవచ్చు. సిబ్బంది కొత్త పాస్‌వర్డ్ కోసం అడ్మిన్‌ను సంప్రదించండి.',
                )}
              </p>
              <button
                type="button"
                disabled={googleSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-3 px-4 rounded-full border border-[#B89246] bg-white dark:bg-slate-800 text-[#2E2518] dark:text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer hover:bg-[#FFFBF2] dark:hover:bg-slate-700"
              >
                <GoogleMark />
                <span>{tr(lang, 'Continue with Google', 'గూగుల్‌తో లాగిన్ అవ్వండి')}</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
