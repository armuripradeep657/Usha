import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Lock, User, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID } from '../firebase';
import { tr } from '../utils/i18n';

const DISMISS_KEY = 'ucw_admin_creds_prompt_dismissed';

export function AdminCredentialsPrompt() {
  const { userAccount, isAdmin, catalogLanguage, setOwnUsernameAndPassword } = useApp();
  const lang = catalogLanguage;

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const suggestedUsername = (userAccount?.username || userAccount?.email?.split('@')[0] || 'admin')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24);

  const [username, setUsername] = useState(suggestedUsername);
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (userAccount?.username) {
      setUsername(userAccount.username);
    }
  }, [userAccount?.username]);

  // Only show to logged-in Admins who have not yet activated Username & Password login
  if (!userAccount || !isAdmin || dismissed) return null;
  if (userAccount.username && userAccount.passwordEnabled && !done) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNeedsConsoleEnable(false);

    const cleanUname = username.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUname)) {
      setErrorMsg(
        tr(
          lang,
          'Username must be 3–40 lowercase letters, numbers, dots, underscores, or hyphens.',
          'యూజర్‌నేమ్ 3–40 అక్షరాలు (a-z, 0-9, ., _, -) కలిగి ఉండాలి.',
        ),
      );
      return;
    }
    if (password.trim().length < 6) {
      setErrorMsg(
        tr(lang, 'Password must be at least 6 characters.', 'పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.'),
      );
      return;
    }
    if (password !== confirmPwd) {
      setErrorMsg(tr(lang, 'Passwords do not match.', 'రెండు పాస్‌వర్డ్‌లు ఒకేలా లేవు.'));
      return;
    }

    setSaving(true);
    try {
      const result = await setOwnUsernameAndPassword({
        username: cleanUname,
        password: password.trim(),
      });
      if (result.needsConsoleEnable) {
        setNeedsConsoleEnable(true);
      } else {
        setDone(true);
        window.setTimeout(() => {
          handleDismiss();
        }, 1200);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-3xl border border-[#EAE2D7] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#0A2240] dark:text-white font-display">
                {tr(lang, 'Create Admin Username & Password', 'అడ్మిన్ యూజర్‌నేమ్ & పాస్‌వర్డ్ సృష్టించండి')}
              </h3>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  lang,
                  'Signed in with Google · Set a username and password for quick login on any device.',
                  'గూగుల్‌తో లాగిన్ అయ్యారు · ఏ పరికరంలోనైనా త్వరగా లాగిన్ అవ్వడానికి యూజర్‌నేమ్ & పాస్‌వర్డ్ సెట్ చేయండి.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={tr(lang, 'Close', 'మూసివేయి')}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="w-11 h-11 text-emerald-500 mx-auto" />
            <p className="text-sm font-bold text-[#0A2240] dark:text-white">
              {tr(lang, `Username @${username} & Password Active!`, `@${username} యూజర్‌నేమ్ & పాస్‌వర్డ్ యాక్టివ్ అయ్యాయి!`)}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Admin Username *', 'అడ్మిన్ యూజర్‌నేమ్ *')}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                  }
                  placeholder={tr(lang, 'e.g. srihari or usha', 'ఉదా. srihari లేదా usha')}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Create Password (min 6 chars) *', 'పాస్‌వర్డ్ (కనీసం 6 అక్షరాలు) *')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={tr(lang, 'Enter new password', 'కొత్త పాస్‌వర్డ్ నమోదు చేయండి')}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={tr(lang, 'Toggle password', 'పాస్‌వర్డ్ చూపు/దాచు')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Confirm Password *', 'పాస్‌వర్డ్ నిర్ధారించండి *')}
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                placeholder={tr(lang, 'Re-enter password', 'పాస్‌వర్డ్ మళ్ళీ నమోదు చేయండి')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-rose-700 dark:text-rose-300 font-medium">
                {errorMsg}
              </div>
            )}

            {needsConsoleEnable && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-amber-900 dark:text-amber-200 space-y-2">
                <p className="font-bold">
                  {tr(
                    lang,
                    `Username @${username} saved! One final step to activate password sign-in:`,
                    `@${username} యూజర్‌నేమ్ సేవ్ అయింది! పాస్‌వర్డ్ లాగిన్ కోసం చివరి దశ:`,
                  )}
                </p>
                <p className="leading-relaxed">
                  {tr(
                    lang,
                    'Open Firebase Console → Authentication → Sign-in method, turn ON "Email/Password", then tap "Activate Password" below.',
                    'Firebase Console → Authentication → Sign-in method తెరిచి "Email/Password" ఆన్ చేసి, క్రింది బటన్ మళ్ళీ నొక్కండి.',
                  )}
                </p>
                <a
                  href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold underline text-[#0A2240] dark:text-cyan-300"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {tr(lang, 'Open Firebase Authentication Settings', 'Firebase Authentication సెట్టింగ్స్ తెరవండి')}
                </a>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDismiss}
                className="flex-1 py-2.5 px-3 rounded-xl border border-[#EAE2D7] dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Skip for now', 'తర్వాత సెట్ చేస్తాను')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-[1.5] py-2.5 px-4 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? tr(lang, 'Saving...', 'సేవ్ అవుతోంది...')
                  : needsConsoleEnable
                  ? tr(lang, 'Retry & Activate Password', 'మళ్ళీ ప్రయత్నించి యాక్టివేట్ చేయి')
                  : tr(lang, 'Save Username & Password', 'యూజర్‌నేమ్ & పాస్‌వర్డ్ సేవ్ చేయి')}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
