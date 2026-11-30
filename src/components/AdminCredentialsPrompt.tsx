import { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';

const DISMISS_KEY = 'ucw_mpin_setup_prompt_dismissed';

export function AdminCredentialsPrompt() {
  const { userAccount, catalogLanguage, setUserMpin } = useApp();
  const lang = catalogLanguage;

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [mpin, setMpin] = useState('');
  const [confirmMpin, setConfirmMpin] = useState('');
  const [savingMpin, setSavingMpin] = useState(false);
  const [mpinError, setMpinError] = useState('');
  const [mpinSaved, setMpinSaved] = useState(false);

  // Show once right after Google sign-in if the user has not yet enabled MPIN
  if (!userAccount || dismissed) return null;
  if (userAccount.mpinEnabled && !mpinSaved) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveMpin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMpinError('');
    const clean = mpin.replace(/\D/g, '');
    if (clean.length < 4 || clean.length > 6) {
      setMpinError(
        tr(lang, 'Please enter a 4 to 6 digit MPIN.', 'దయచేసి 4 నుండి 6 అంకెల MPIN నమోదు చేయండి.'),
      );
      return;
    }
    if (clean !== confirmMpin.replace(/\D/g, '')) {
      setMpinError(tr(lang, 'MPINs do not match.', 'రెండు MPIN లు ఒకేలా లేవు.'));
      return;
    }
    setSavingMpin(true);
    try {
      await setUserMpin(clean);
      setMpinSaved(true);
      setMpin('');
      setConfirmMpin('');
      window.setTimeout(() => handleDismiss(), 1400);
    } catch (err) {
      setMpinError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingMpin(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-3xl border border-[#DFD2B8] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#B48A37] to-[#8C6720] text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#7A5B22] dark:text-[#ECCB73] font-display">
                {tr(lang, 'Create Your 4-Digit MPIN', 'మీ 4 అంకెల MPIN సృష్టించండి')}
              </h3>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {tr(
                  lang,
                  'Google sign-in is only needed the first time. Set your MPIN now to unlock directly every time you open the app.',
                  'మొదటిసారి మాత్రమే గూగుల్ లాగిన్ అవసరం. ఇప్పుడే MPIN సెట్ చేయండి — ఇకపై యాప్ ఓపెన్ చేసిన ప్రతిసారీ నేరుగా MPIN తో అన్‌లాక్ అవుతుంది.',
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

        {mpinSaved ? (
          <div className="py-5 text-center space-y-2.5">
            <CheckCircle2 className="w-11 h-11 text-emerald-500 mx-auto" />
            <p className="text-sm font-bold text-[#0A2240] dark:text-white">
              {tr(lang, 'MPIN Quick-Unlock Activated!', 'MPIN క్విక్-అన్‌లాక్ యాక్టివేట్ అయింది!')}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              {tr(
                lang,
                'Next time you open the app, it will open directly to your MPIN screen.',
                'ఇకపై యాప్ ఓపెన్ చేసినప్పుడు నేరుగా MPIN స్క్రీన్ మాత్రమే వస్తుంది.',
              )}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSaveMpin} className="space-y-3.5">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Enter 4-Digit MPIN *', '4 అంకెల MPIN నమోదు చేయండి *')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#9A7A3A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  minLength={4}
                  maxLength={6}
                  autoFocus
                  value={mpin}
                  onChange={(e) => setMpin(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-base tracking-[0.35em] font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C69B46]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr(lang, 'Confirm MPIN *', 'MPIN నిర్ధారించండి *')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                required
                minLength={4}
                maxLength={6}
                value={confirmMpin}
                onChange={(e) => setConfirmMpin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full px-4 py-2.5 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 text-base tracking-[0.35em] font-mono-num text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C69B46]"
              />
            </div>

            {mpinError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-2.5 text-rose-700 dark:text-rose-300 font-medium">
                {mpinError}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDismiss}
                className="flex-1 py-2.5 px-3 rounded-xl border border-[#EAE2D7] dark:border-slate-700 font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Later', 'తర్వాత')}
              </button>
              <button
                type="submit"
                disabled={savingMpin || mpin.length < 4}
                className="flex-[1.5] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#8F6B24] via-[#B48A37] to-[#8C6720] text-white font-bold shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {savingMpin
                  ? tr(lang, 'Saving MPIN...', 'MPIN సేవ్ అవుతోంది...')
                  : tr(lang, 'Save & Enable MPIN', 'MPIN సేవ్ & యాక్టివేట్ చేయి')}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
