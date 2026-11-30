import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../utils/format';
import { tr, translateStatus } from '../utils/i18n';

export function ProfileView() {
  const {
    userAccount,
    isAdmin,
    devices,
    currentDeviceId,
    catalogLanguage,
    setUserMpin,
    disableUserMpin,
    lockWithMpin,
    submitApprovalRequest,
    logout,
  } = useApp();

  const lang = catalogLanguage;

  const [newMpin, setNewMpin] = useState('');
  const [confirmMpin, setConfirmMpin] = useState('');
  const [mpinError, setMpinError] = useState('');
  const [savingMpin, setSavingMpin] = useState(false);

  const [reqName, setReqName] = useState(userAccount?.displayName || '');
  const [reqPhone, setReqPhone] = useState(userAccount?.phoneNumber || '');
  const [reqReason, setReqReason] = useState('');

  if (!userAccount) return null;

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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C69B46] text-[#7A5B22] dark:text-[#ECCB73] text-xs font-semibold cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {tr(lang, 'Lock App (MPIN)', 'యాప్ లాక్ (MPIN)')}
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* MPIN Security (Primary Quick-Unlock Card) */}
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#B48A37] dark:text-[#ECCB73]" />
              {tr(lang, 'Quick-Unlock MPIN', 'క్విక్-అన్‌లాక్ MPIN')}
            </h4>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                userAccount.mpinEnabled
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              }`}
            >
              {userAccount.mpinEnabled
                ? tr(lang, 'MPIN Active', 'MPIN యాక్టివ్')
                : tr(lang, 'Not Enabled', 'ఆఫ్‌లో ఉంది')}
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
            {tr(
              lang,
              'Sign in with Google only once. When MPIN is enabled, opening the app shows your 4-digit MPIN screen first so you unlock immediately without signing in with Google again.',
              'మొదటిసారి మాత్రమే గూగుల్‌తో సైన్ ఇన్ చేయండి. MPIN ఆన్ చేసిన తర్వాత, యాప్ ఓపెన్ చేసిన ప్రతిసారీ నేరుగా 4 అంకెల MPIN మాత్రమే అడుగుతుంది — మళ్ళీ మళ్ళీ గూగుల్ లాగిన్ అవసరం లేదు.',
            )}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setMpinError('');
              const clean = newMpin.replace(/\D/g, '');
              if (clean.length < 4 || clean.length > 6) {
                setMpinError(
                  tr(lang, 'Enter a 4 to 6 digit MPIN.', '4 నుండి 6 అంకెల MPIN నమోదు చేయండి.'),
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
                setNewMpin('');
                setConfirmMpin('');
              } catch (err) {
                setMpinError(err instanceof Error ? err.message : String(err));
              } finally {
                setSavingMpin(false);
              }
            }}
            className="space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newMpin}
                onChange={(e) => setNewMpin(e.target.value.replace(/\D/g, ''))}
                placeholder={tr(lang, '4-digit MPIN', '4 అంకెల MPIN')}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num tracking-[0.25em]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmMpin}
                onChange={(e) => setConfirmMpin(e.target.value.replace(/\D/g, ''))}
                placeholder={tr(lang, 'Confirm MPIN', 'MPIN నిర్ధారించండి')}
                className="w-full px-3 py-2.5 rounded-xl border border-[#DFD2B8] dark:border-slate-700 bg-[#FAF8F5] dark:bg-slate-800 font-mono-num tracking-[0.25em]"
              />
            </div>
            {mpinError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{mpinError}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={savingMpin || newMpin.length < 4}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#8F6B24] to-[#B48A37] text-white font-bold disabled:opacity-50 cursor-pointer"
              >
                {savingMpin
                  ? tr(lang, 'Saving...', 'సేవ్ అవుతోంది...')
                  : userAccount.mpinEnabled
                  ? tr(lang, 'Update MPIN', 'MPIN మార్చు')
                  : tr(lang, 'Enable MPIN', 'MPIN ఆన్ చేయి')}
              </button>
              {userAccount.mpinEnabled && (
                <>
                  <button
                    type="button"
                    onClick={lockWithMpin}
                    className="px-3.5 py-2 rounded-xl border border-[#C69B46] text-[#7A5B22] dark:text-[#ECCB73] font-semibold cursor-pointer"
                  >
                    {tr(lang, 'Lock Now', 'ఇప్పుడే లాక్ చేయి')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void disableUserMpin()}
                    className="text-rose-600 dark:text-rose-400 font-semibold hover:underline ml-auto cursor-pointer"
                  >
                    {tr(lang, 'Disable MPIN', 'MPIN తీసివేయి')}
                  </button>
                </>
              )}
            </div>
          </form>
        </div>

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
