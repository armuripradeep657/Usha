import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIREBASE_PROJECT_ID } from '../firebase';
import { formatDateTime } from '../utils/format';
import { tr, translateStatus } from '../utils/i18n';

export function ProfileView() {
  const {
    userAccount,
    isAdmin,
    devices,
    currentDeviceId,
    catalogLanguage,
    setOwnUsernameAndPassword,
    setUserMpin,
    disableUserMpin,
    lockWithMpin,
    submitApprovalRequest,
    logout,
  } = useApp();

  const lang = catalogLanguage;
  const [usernameInput, setUsernameInput] = useState(userAccount?.username || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);
  const [credError, setCredError] = useState('');
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);

  const [newMpin, setNewMpin] = useState('');
  const [reqName, setReqName] = useState(userAccount?.displayName || '');
  const [reqPhone, setReqPhone] = useState(userAccount?.phoneNumber || '');
  const [reqReason, setReqReason] = useState('');

  useEffect(() => {
    if (userAccount?.username) {
      setUsernameInput(userAccount.username);
    }
  }, [userAccount?.username]);

  if (!userAccount) return null;

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError('');
    const cleanUname = usernameInput.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUname)) {
      setCredError(
        tr(
          lang,
          'Username must be 3–40 characters (lowercase letters, numbers, dots, underscores, or hyphens).',
          'యూజర్‌నేమ్ 3–40 అక్షరాలు (a-z, 0-9, ., _, -) కలిగి ఉండాలి.',
        ),
      );
      return;
    }
    if (!userAccount.passwordEnabled && passwordInput.trim().length < 6) {
      setCredError(
        tr(lang, 'Please enter a password of at least 6 characters.', 'కనీసం 6 అక్షరాల పాస్‌వర్డ్ నమోదు చేయండి.'),
      );
      return;
    }
    if (passwordInput.trim().length > 0 && passwordInput !== confirmPwd) {
      setCredError(tr(lang, 'Passwords do not match.', 'రెండు పాస్‌వర్డ్‌లు ఒకేలా లేవు.'));
      return;
    }

    setSavingCreds(true);
    setNeedsConsoleEnable(false);
    try {
      const result = await setOwnUsernameAndPassword({
        username: cleanUname,
        password: passwordInput.trim() || undefined,
      });
      if (result.needsConsoleEnable) {
        setNeedsConsoleEnable(true);
      } else {
        setPasswordInput('');
        setConfirmPwd('');
      }
    } catch (err) {
      setCredError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCreds(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 flex items-center justify-center font-bold text-xl font-display">
            {(userAccount.displayName || 'U').charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-[#0A2240] dark:text-white font-display">
                {userAccount.displayName}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-cyan-500/15 text-[#0A2240] dark:text-cyan-300">
                {translateStatus(userAccount.role, lang)}
              </span>
              {userAccount.username && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                  @{userAccount.username}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">{userAccount.email}</p>
            {userAccount.phoneNumber && (
              <p className="text-xs text-slate-400 mt-0.5">
                {tr(lang, 'Phone:', 'ఫోన్:')} {userAccount.phoneNumber}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {userAccount.mpinEnabled && (
            <button
              type="button"
              onClick={lockWithMpin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {tr(lang, 'Quick-Lock Screen', 'స్క్రీన్ లాక్ చేయి')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {tr(lang, 'Sign Out', 'సైన్ అవుట్')}
          </button>
        </div>
      </div>

      {/* Username & Password Login Card */}
      <form
        onSubmit={handleSaveCredentials}
        className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 shadow-xs space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <User className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
              {tr(lang, 'Username & Password Login', 'యూజర్‌నేమ్ & పాస్‌వర్డ్ లాగిన్')}
            </h4>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                lang,
                'Set or update your login username and password so you can sign in from any phone or computer without Google.',
                'గూగుల్ అవసరం లేకుండా ఏ ఫోన్ లేదా కంప్యూటర్ నుండైనా లాగిన్ అవ్వడానికి మీ యూజర్‌నేమ్ & పాస్‌వర్డ్ ఇక్కడ సెట్ చేయండి.',
              )}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              userAccount.passwordEnabled && userAccount.username
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
            }`}
          >
            {userAccount.passwordEnabled && userAccount.username
              ? tr(lang, `Active: @${userAccount.username}`, `యాక్టివ్: @${userAccount.username}`)
              : tr(lang, 'Not Set Yet', 'ఇంకా సెట్ చేయలేదు')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr(lang, 'Username *', 'యూజర్‌నేమ్ *')}
            </label>
            <input
              type="text"
              required
              autoCapitalize="none"
              autoCorrect="off"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
              placeholder={tr(lang, 'e.g. usha or pradeep', 'ఉదా. usha లేదా pradeep')}
              className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {userAccount.passwordEnabled
                ? tr(lang, 'New Password (optional)', 'కొత్త పాస్‌వర్డ్ (ఐచ్ఛికం)')
                : tr(lang, 'Password (min 6 chars) *', 'పాస్‌వర్డ్ (కనీసం 6 అక్షరాలు) *')}
            </label>
            <div className="relative">
              <input
                type={showPwd ? 'text' : 'password'}
                required={!userAccount.passwordEnabled}
                minLength={6}
                autoComplete="new-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={tr(lang, 'Min 6 characters', 'కనీసం 6 అక్షరాలు')}
                className="w-full pl-3 pr-9 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr(lang, 'Confirm Password', 'పాస్‌వర్డ్ నిర్ధారించండి')}
            </label>
            <input
              type={showPwd ? 'text' : 'password'}
              required={passwordInput.trim().length > 0 || !userAccount.passwordEnabled}
              autoComplete="new-password"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder={tr(lang, 'Re-enter password', 'మళ్ళీ నమోదు చేయండి')}
              className="w-full px-3 py-2.5 rounded-xl border border-[#EAE2D7] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800"
            />
          </div>
        </div>

        {credError && (
          <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{credError}</p>
        )}

        {needsConsoleEnable && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-amber-900 dark:text-amber-200 space-y-1.5">
            <p className="font-bold">
              {tr(
                lang,
                'Username reserved! Enable "Email/Password" in Firebase Console to activate password sign-in:',
                'యూజర్‌నేమ్ సేవ్ అయింది! పాస్‌వర్డ్ లాగిన్ యాక్టివేట్ చేయడానికి Firebase Console లో "Email/Password" ఆన్ చేయండి:',
              )}
            </p>
            <a
              href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 font-bold underline text-[#0A2240] dark:text-cyan-300"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {tr(lang, 'Open Firebase Authentication Providers', 'Firebase Authentication తెరవండి')}
            </a>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingCreds}
            className="px-5 py-2.5 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
          >
            {savingCreds
              ? tr(lang, 'Saving...', 'సేవ్ అవుతోంది...')
              : needsConsoleEnable
              ? tr(lang, 'Retry & Activate Password', 'మళ్ళీ ప్రయత్నించి యాక్టివేట్ చేయి')
              : tr(lang, 'Save Username & Password', 'యూజర్‌నేమ్ & పాస్‌వర్డ్ సేవ్ చేయి')}
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Role & Permissions */}
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 text-xs">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
            {tr(lang, 'Access Permissions', 'యాక్సెస్ అనుమతులు')}
          </h4>
          {[
            { label: tr(lang, 'Create Bills & Thermal Receipts', 'బిల్లులు & థర్మల్ రసీదుల తయారీ'), ok: true },
            {
              label: tr(lang, 'Manage Products & Stock', 'వస్తువులు & స్టాక్ నిర్వహణ'),
              ok: isAdmin || Boolean(userAccount.canManageProducts),
            },
            {
              label: tr(lang, 'View Business Reports & Analytics', 'వ్యాపార నివేదికలు & విశ్లేషణ చూడుట'),
              ok: isAdmin || Boolean(userAccount.canViewReports),
            },
            {
              label: tr(lang, 'Edit Bills Directly', 'బిల్లులను నేరుగా సవరించుట'),
              ok: isAdmin || Boolean(userAccount.canEditBills),
            },
            {
              label: tr(lang, 'Cancel Bills & Restore Stock', 'బిల్లుల రద్దు & స్టాక్ వాపసు'),
              ok: isAdmin || Boolean(userAccount.canCancelBills),
            },
          ].map((perm) => (
            <div
              key={perm.label}
              className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"
            >
              <span>{perm.label}</span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  perm.ok ? 'text-emerald-600' : 'text-slate-400'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {perm.ok
                  ? tr(lang, 'Allowed', 'అనుమతి ఉంది')
                  : tr(lang, 'Approval Req.', 'అనుమతి అవసరం')}
              </span>
            </div>
          ))}
        </div>

        {/* MPIN Security */}
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-4 text-xs">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
            {tr(lang, 'Terminal MPIN Lock', 'టెర్మినల్ MPIN లాక్')}
          </h4>
          <p className="text-slate-500">
            {tr(
              lang,
              'Secure this terminal with a 4 or 6-digit PBKDF2-hashed MPIN when stepping away from the billing desk.',
              'బిల్లింగ్ డెస్క్ నుండి దూరంగా వెళ్ళేటప్పుడు 4 లేదా 6 అంకెల MPIN తో ఈ పరికరాన్ని సురక్షితంగా ఉంచండి.',
            )}
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={newMpin}
              onChange={(e) => setNewMpin(e.target.value.replace(/\D/g, ''))}
              placeholder={tr(lang, 'Enter 4–6 digit MPIN', '4–6 అంకెల MPIN నమోదు చేయండి')}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono-num"
            />
            <button
              type="button"
              disabled={newMpin.length < 4}
              onClick={async () => {
                await setUserMpin(newMpin);
                setNewMpin('');
              }}
              className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold disabled:opacity-50 cursor-pointer"
            >
              {tr(lang, 'Save MPIN', 'MPIN సేవ్ చేయి')}
            </button>
          </div>
          {userAccount.mpinEnabled && (
            <button
              type="button"
              onClick={() => void disableUserMpin()}
              className="text-rose-600 font-semibold hover:underline cursor-pointer"
            >
              {tr(lang, 'Disable MPIN Lock', 'MPIN లాక్ తీసివేయి')}
            </button>
          )}
        </div>
      </div>

      {!isAdmin && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await submitApprovalRequest({
              requestType: 'profile_update',
              proposedDisplayName: reqName,
              proposedPhoneNumber: reqPhone,
              reason:
                reqReason ||
                tr(lang, 'Staff requested profile update', 'ప్రొఫైల్ మార్పు కోసం సిబ్బంది అభ్యర్థన'),
            });
            setReqReason('');
          }}
          className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 text-xs"
        >
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#1D4ED8]" />
            {tr(lang, 'Request Profile Change (Admin Approval)', 'ప్రొఫైల్ మార్పు అభ్యర్థన (అడ్మిన్ అనుమతి)')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={reqName}
              onChange={(e) => setReqName(e.target.value)}
              placeholder={tr(lang, 'Display Name', 'పేరు')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="tel"
              value={reqPhone}
              onChange={(e) => setReqPhone(e.target.value)}
              placeholder={tr(lang, 'Phone Number', 'ఫోన్ నంబర్')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder={tr(lang, 'Reason', 'కారణం')}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#1D4ED8] text-white font-semibold cursor-pointer"
          >
            {tr(lang, 'Send Profile Update Request', 'ప్రొఫైల్ మార్పు అభ్యర్థన పంపు')}
          </button>
        </form>
      )}

      {/* Login & Device History */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2.5 text-xs">
        <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display">
          {tr(lang, 'Recent Login & Device Sessions', 'ఇటీవలి లాగిన్ & పరికర సెషన్లు')}
        </h4>
        {devices.slice(0, 6).map((d) => (
          <div
            key={d.id}
            className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between"
          >
            <div>
              <p className="font-semibold">
                {d.deviceName}{' '}
                {d.id === currentDeviceId ? tr(lang, '(Current Device)', '(ప్రస్తుత పరికరం)') : ''}
              </p>
              <p className="text-slate-400">
                {d.userName || d.userEmail} · {tr(lang, 'Last active', 'చివరిగా యాక్టివ్:')}{' '}
                {formatDateTime(d.lastActiveAt)}
              </p>
            </div>
            <span
              className={`font-bold uppercase ${
                d.status === 'authorized' ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {translateStatus(d.status, lang)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
