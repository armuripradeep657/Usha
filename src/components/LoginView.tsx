import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  Moon,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { APP_LOGO_URL, COMPANY_NAME } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID } from '../firebase';
import { resolveCompanyName, resolveOwnerName, tr } from '../utils/i18n';
import { AnimatedLogoWatermark } from './AnimatedLogoWatermark';
import { SafeImage } from './SafeImage';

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
    loginWithPassword,
    linkGoogleAccountToPassword,
    logout,
    unlockWithMpin,
  } = useApp();

  const lang = catalogLanguage;
  const [authMode, setAuthMode] = useState<'signin' | 'setup'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntilMs, setLockUntilMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [loginFails, setLoginFails] = useState(0);
  const [loginLockUntilMs, setLoginLockUntilMs] = useState(0);
  const [loginCooldownSec, setLoginCooldownSec] = useState(0);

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

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginCooldownSec > 0) return;
    setLocalError('');
    if (!identifier.trim() || !password) {
      setLocalError(
        tr(
          lang,
          'Please enter both username and password.',
          'దయచేసి యూజర్‌నేమ్ మరియు పాస్‌వర్డ్ నమోదు చేయండి.',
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
            'Too many failed sign-in attempts. Locked for 30 seconds for security.',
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

  const handleFirstTimeSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const cleanUname = identifier.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUname)) {
      setLocalError(
        tr(
          lang,
          'Choose a username with 3–40 lowercase letters, numbers, dots, underscores, or hyphens.',
          '3–40 అక్షరాలు లేదా అంకెలతో యూజర్‌నేమ్ ఎంచుకోండి (a-z, 0-9, ., _, -).',
        ),
      );
      return;
    }
    if (password.trim().length < 6) {
      setLocalError(
        tr(lang, 'Password must be at least 6 characters.', 'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.'),
      );
      return;
    }
    if (password !== confirmPassword) {
      setLocalError(
        tr(lang, 'Passwords do not match.', 'రెండు పాస్‌వర్డ్‌లు ఒకేలా లేవు.'),
      );
      return;
    }
    setSigningIn(true);
    try {
      await linkGoogleAccountToPassword({ username: cleanUname, password });
    } catch {
      // handled via authError & toast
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
  const displayedError = localError || accessDeniedReason || authError;
  const needsProviderEnable = Boolean(
    displayedError &&
      (displayedError.includes('Email/Password') || displayedError.includes('Firebase Console')),
  );

  if (firebaseUser && userAccount && isMpinLocked) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF8F5] dark:bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
        <AnimatedLogoWatermark src={APP_LOGO_URL} />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-sm w-full rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md p-6 shadow-xl relative z-20"
        >
          <div className="flex items-center justify-end gap-1.5 mb-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={tr(lang, 'Toggle Theme', 'థీమ్ మార్చు')}
              className="p-1.5 rounded-lg border border-[#EAE2D7] dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void toggleCatalogLanguage()}
              className="px-2.5 py-1 rounded-lg border border-[#EAE2D7] dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'te' ? 'EN' : 'తెలుగు'}
            </button>
          </div>

          <div className="flex flex-col items-center text-center mb-5">
            <div className="p-1 rounded-2xl bg-gradient-to-br from-[#D4AF37] via-amber-200 to-[#D4AF37] shadow-md mb-3">
              <SafeImage
                src={APP_LOGO_URL}
                alt={companyDisplay}
                className="w-16 h-16 rounded-xl object-cover bg-[#090909]"
              />
            </div>
            <h1 className="text-lg font-extrabold text-[#0A2240] dark:text-white font-display">
              {companyDisplay}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {userAccount.displayName}
              {userAccount.username ? ` · @${userAccount.username}` : ''}
            </p>
          </div>

          <form onSubmit={handleMpinSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 text-center">
                {tr(lang, 'Enter MPIN', 'MPIN నమోదు చేయండి')}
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
              {pinError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 text-center">{pinError}</p>}
            </div>

            <button
              type="submit"
              disabled={unlocking || pin.length < 4 || cooldownSec > 0}
              className="w-full py-3 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold text-sm hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {cooldownSec > 0
                ? tr(lang, `Locked for ${cooldownSec}s`, `${cooldownSec} సెకన్లు వేచి ఉండండి`)
                : unlocking
                ? tr(lang, 'Verifying...', 'తనిఖీ చేస్తోంది...')
                : tr(lang, 'Unlock', 'అన్‌లాక్ చేయండి')}
            </button>
          </form>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full mt-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr(lang, 'Sign Out', 'సైన్ అవుట్')}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF8F5] dark:bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      <AnimatedLogoWatermark src={APP_LOGO_URL} />

      {/* Clean Top-Right Theme & Language Controls */}
      <div className="fixed top-3.5 right-3.5 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={tr(lang, 'Toggle Theme', 'థీమ్ మార్చు')}
          className="p-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm text-[#0A2240] dark:text-cyan-300 shadow-xs hover:bg-[#EFE9DF] dark:hover:bg-slate-800 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => void toggleCatalogLanguage()}
          className="px-3 py-2 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm text-[#0A2240] dark:text-white text-xs font-bold flex items-center gap-1.5 shadow-xs hover:bg-[#EFE9DF] dark:hover:bg-slate-800 cursor-pointer"
        >
          <Languages className="w-3.5 h-3.5" />
          {lang === 'te' ? 'EN' : 'తెలుగు'}
        </button>
      </div>

      {/* Centered Single-Screen Login Card — App Logo & Name Prominently Visible */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-[400px] rounded-3xl border border-[#EAE2D7] dark:border-slate-800 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md p-6 sm:p-7 shadow-xl relative z-20"
      >
        {/* Prominent App Logo + App Name */}
        <div className="flex flex-col items-center text-center mb-5">
          <div className="p-1.5 rounded-2xl bg-gradient-to-br from-[#D4AF37] via-amber-200 to-[#D4AF37] shadow-md mb-3">
            <SafeImage
              src={APP_LOGO_URL}
              alt={companyDisplay}
              className="w-20 h-20 rounded-xl object-cover bg-[#090909]"
            />
          </div>
          <h1 className="text-2xl font-extrabold text-[#0A2240] dark:text-white font-display tracking-tight">
            {companyDisplay}
          </h1>
          <p className="text-xs text-amber-700 dark:text-[#D4AF37] font-semibold mt-0.5">
            {tr(lang, 'Prop:', 'ప్రొప్రైటర్:')} {ownerDisplay}
          </p>
        </div>

        {/* Mode Tabs: Sign In vs First-Time Setup */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF8F5] dark:bg-slate-800 border border-[#EAE2D7] dark:border-slate-700 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setLocalError('');
            }}
            className={`py-2 px-3 rounded-lg transition-all cursor-pointer ${
              authMode === 'signin'
                ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {tr(lang, 'Sign In', 'లాగిన్')}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('setup');
              setLocalError('');
            }}
            className={`py-2 px-3 rounded-lg transition-all cursor-pointer ${
              authMode === 'setup'
                ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950 shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {tr(lang, 'First-Time Setup', 'మొదటిసారి సెటప్')}
          </button>
        </div>

        {displayedError && (
          <div className="mt-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-1.5">
            <p className="leading-relaxed font-medium">{displayedError}</p>
            {needsProviderEnable && (
              <a
                href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold underline text-[#0A2240] dark:text-cyan-300"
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
          </div>
        )}

        {authMode === 'signin' ? (
          <form onSubmit={handlePasswordSignIn} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Username', 'యూజర్‌నేమ్')}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={tr(lang, 'Enter username', 'యూజర్‌నేమ్ నమోదు చేయండి')}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Password', 'పాస్‌వర్డ్')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr(lang, 'Enter password', 'పాస్‌వర్డ్ నమోదు చేయండి')}
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={tr(lang, 'Toggle password visibility', 'పాస్‌వర్డ్ చూపు/దాచు')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn || loginCooldownSec > 0}
              className="w-full py-3 px-4 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold text-sm hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>
                {loginCooldownSec > 0
                  ? tr(lang, `Locked for ${loginCooldownSec}s`, `${loginCooldownSec} సెకన్లు వేచి ఉండండి`)
                  : signingIn
                  ? tr(lang, 'Signing in...', 'సైన్ ఇన్ అవుతోంది...')
                  : tr(lang, 'Sign In', 'సైన్ ఇన్ చేయండి')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleFirstTimeSetup} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Username *', 'యూజర్‌నేమ్ *')}
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  placeholder={tr(lang, 'e.g. usha or pradeep', 'ఉదా. usha లేదా pradeep')}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Create Password *', 'పాస్‌వర్డ్ సృష్టించండి *')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr(lang, 'Min 6 characters', 'కనీసం 6 అక్షరాలు')}
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={tr(lang, 'Toggle password visibility', 'పాస్‌వర్డ్ చూపు/దాచు')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Confirm Password *', 'పాస్‌వర్డ్ నిర్ధారించండి *')}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={tr(lang, 'Re-enter password', 'పాస్‌వర్డ్ మళ్ళీ నమోదు చేయండి')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-3 px-4 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold text-sm hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>
                {signingIn
                  ? tr(lang, 'Activating...', 'యాక్టివేట్ అవుతోంది...')
                  : tr(lang, 'Activate Account', 'ఖాతా యాక్టివేట్ చేయి')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
