import { useEffect, useState } from 'react';
import {
  BellRing,
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../utils/format';
import { tr, translateStatus } from '../utils/i18n';

async function compressProfilePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processor unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (dataUrl.length > 90000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > 110000) {
          reject(new Error('Photo is too large. Please pick a smaller image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileView() {
  const {
    userAccount,
    isAdmin,
    devices,
    currentDeviceId,
    approvalRequests,
    catalogLanguage,
    mobileNotifPermission,
    mobileNotifEnabled,
    enableMobileNotifications,
    toggleMobileNotifications,
    sendTestMobileNotification,
    setUserMpin,
    disableUserMpin,
    lockWithMpin,
    submitApprovalRequest,
    pushToast,
    logout,
  } = useApp();

  const lang = catalogLanguage;

  const [newMpin, setNewMpin] = useState('');
  const [confirmMpin, setConfirmMpin] = useState('');
  const [mpinError, setMpinError] = useState('');
  const [savingMpin, setSavingMpin] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [reqName, setReqName] = useState(userAccount?.displayName || '');
  const [reqEmail, setReqEmail] = useState(userAccount?.email || '');
  const [reqPhone, setReqPhone] = useState(userAccount?.phoneNumber || '');
  const [reqPhoto, setReqPhoto] = useState(userAccount?.photoDataUrl || '');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  useEffect(() => {
    if (!userAccount) return;
    setReqName(userAccount.displayName || '');
    setReqEmail(userAccount.email || '');
    setReqPhone(userAccount.phoneNumber || '');
    setReqPhoto(userAccount.photoDataUrl || '');
  }, [
    userAccount?.displayName,
    userAccount?.email,
    userAccount?.phoneNumber,
    userAccount?.photoDataUrl,
  ]);

  if (!userAccount) return null;

  const myProfileRequests = approvalRequests.filter(
    (r) => r.requestType === 'profile_update' && r.requesterUid === userAccount.uid,
  );
  const hasPendingRequest = myProfileRequests.some((r) => r.status === 'pending');

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProfilePhoto(file);
      setReqPhoto(compressed);
    } catch (err) {
      pushToast({
        type: 'error',
        title: tr(lang, 'Photo upload failed', 'ఫోటో అప్‌లోడ్ విఫలమైంది'),
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Profile Identity Header (Photo, Name, Email, Phone) */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {userAccount.photoDataUrl ? (
            <img
              src={userAccount.photoDataUrl}
              alt={userAccount.displayName}
              loading="lazy"
              decoding="async"
              className="w-16 h-16 rounded-2xl object-cover border-2 border-[#D4AF37]/70 shadow-xs shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 flex items-center justify-center font-bold text-2xl font-display shrink-0">
              {(userAccount.displayName || 'U').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-[#0A2240] dark:text-white font-display truncate">
                {userAccount.displayName}
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-cyan-500/15 text-[#0A2240] dark:text-cyan-300">
                {isAdmin
                  ? tr(lang, 'Owner / Admin', 'యజమాని / అడ్మిన్')
                  : tr(lang, 'Staff', 'సిబ్బంది')}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5 truncate">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{userAccount.email}</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                {userAccount.phoneNumber ||
                  tr(lang, 'Phone not added yet', 'ఫోన్ నంబర్ ఇంకా జోడించబడలేదు')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {!isAdmin && (
            <button
              type="button"
              onClick={() => setEditOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5" />
              {editOpen
                ? tr(lang, 'Close Edit', 'మూసివేయి')
                : tr(lang, 'Edit Profile', 'ప్రొఫైల్ సవరించు')}
            </button>
          )}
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

      {/* Direct Mobile Real-Time Alerts Strip */}
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-5 py-4 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              mobileNotifPermission === 'granted' && mobileNotifEnabled
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-cyan-50 text-[#0A2240] dark:bg-cyan-950/40 dark:text-cyan-300'
            }`}
          >
            <BellRing className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-[#0A2240] dark:text-white text-sm font-display">
              {tr(lang, 'Real-Time Mobile Notifications', 'రియల్-టైమ్ మొబైల్ నోటిఫికేషన్లు')}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              {mobileNotifPermission === 'granted' && mobileNotifEnabled
                ? tr(
                    lang,
                    'Active — instant alerts for bills, payments & approvals arrive directly on this device.',
                    'యాక్టివ్ — బిల్లులు, చెల్లింపులు & అనుమతుల తక్షణ అలర్ట్‌లు నేరుగా ఈ ఫోన్‌కు వస్తాయి.',
                  )
                : mobileNotifPermission === 'denied'
                ? tr(
                    lang,
                    'Notifications are blocked in browser Site Settings. Allow them to receive direct mobile alerts.',
                    'బ్రౌజర్ సెట్టింగ్స్‌లో నోటిఫికేషన్లు బ్లాక్ అయ్యాయి. డైరెక్ట్ అలర్ట్‌ల కోసం అనుమతి ఇవ్వండి.',
                  )
                : tr(
                    lang,
                    'Turn on direct phone notifications for live billing and approval updates.',
                    'లైవ్ బిల్లింగ్ మరియు అనుమతి అప్‌డేట్‌ల కోసం ఫోన్ నోటిఫికేషన్లను ఆన్ చేయండి.',
                  )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {mobileNotifPermission === 'granted' ? (
            <>
              <button
                type="button"
                onClick={() => void sendTestMobileNotification()}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {tr(lang, 'Test Alert', 'టెస్ట్ అలర్ట్')}
              </button>
              <button
                type="button"
                onClick={() => void toggleMobileNotifications()}
                className={`px-3.5 py-2 rounded-xl font-bold cursor-pointer ${
                  mobileNotifEnabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                }`}
              >
                {mobileNotifEnabled ? tr(lang, 'Enabled', 'ఆన్ ఉంది') : tr(lang, 'Paused', 'ఆఫ్ ఉంది')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void enableMobileNotifications()}
              className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-bold hover:opacity-95 cursor-pointer"
            >
              {tr(lang, 'Enable Mobile Alerts', 'మొబైల్ అలర్ట్‌లు ఆన్ చేయి')}
            </button>
          )}
        </div>
      </div>

      {/* Staff Profile Edit Request Form (Name, Email, Phone, Photo -> Owner Approval) */}
      {!isAdmin && editOpen && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reqName.trim()) return;
            setSubmittingReq(true);
            try {
              await submitApprovalRequest({
                requestType: 'profile_update',
                proposedDisplayName: reqName.trim(),
                proposedEmail: reqEmail.trim().toLowerCase(),
                proposedPhoneNumber: reqPhone.trim(),
                proposedPhotoDataUrl:
                  reqPhoto && reqPhoto !== (userAccount.photoDataUrl || '') ? reqPhoto : undefined,
                reason:
                  reqReason.trim() ||
                  tr(lang, 'Staff requested profile update', 'ప్రొఫైల్ మార్పు కోసం సిబ్బంది అభ్యర్థన'),
              });
              setReqReason('');
              setEditOpen(false);
            } finally {
              setSubmittingReq(false);
            }
          }}
          className="rounded-2xl border border-[#D4AF37]/50 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-5 space-y-4 text-xs shadow-sm"
        >
          <div>
            <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
              {tr(
                lang,
                'Update Profile Details (Owner Approval Required)',
                'ప్రొఫైల్ వివరాల మార్పు (యజమాని ఆమోదం అవసరం)',
              )}
            </h4>
            <p className="text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                lang,
                'Submit changes to your Name, Email, Phone Number, or Photo. Once the Owner approves, your updated details will appear automatically in your profile.',
                'మీ పేరు, ఇమెయిల్, ఫోన్ నంబర్ లేదా ఫోటో మార్పులను పంపండి. యజమాని ఆమోదించిన వెంటనే మీ ప్రొఫైల్‌లో అప్‌డేట్ అవుతాయి.',
              )}
            </p>
          </div>

          {/* Photo Picker */}
          <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-[#FAF8F5] dark:bg-slate-800/60 border border-[#EAE2D7] dark:border-slate-700">
            {reqPhoto ? (
              <img
                src={reqPhoto}
                alt="Preview"
                loading="lazy"
                decoding="async"
                className="w-16 h-16 rounded-2xl object-cover border-2 border-[#D4AF37]/70"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#0A2240]/10 dark:bg-slate-700 text-[#0A2240] dark:text-white flex items-center justify-center">
                <User className="w-7 h-7" />
              </div>
            )}
            <div className="space-y-1.5">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 font-semibold cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                {tr(lang, 'Choose Profile Photo', 'ప్రొఫైల్ ఫోటో ఎంచుకోండి')}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-slate-400">
                {tr(lang, 'Auto-resized cleanly for fast cloud sync', 'వేగవంతమైన క్లౌడ్ సింక్ కోసం ఆటోమేటిక్‌గా సర్దుబాటు అవుతుంది')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Full Name *', 'పూర్తి పేరు *')}
              </label>
              <input
                type="text"
                required
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                placeholder={tr(lang, 'Full Name', 'పూర్తి పేరు')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Email Address', 'ఇమెయిల్ చిరునామా')}
              </label>
              <input
                type="email"
                value={reqEmail}
                onChange={(e) => setReqEmail(e.target.value)}
                placeholder={tr(lang, 'Email Address', 'ఇమెయిల్ చిరునామా')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Phone Number', 'ఫోన్ నంబర్')}
              </label>
              <input
                type="tel"
                value={reqPhone}
                onChange={(e) => setReqPhone(e.target.value)}
                placeholder={tr(lang, '10-digit Mobile Number', '10 అంకెల మొబైల్ నంబర్')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">
                {tr(lang, 'Note for Owner (optional)', 'యజమానికి గమనిక (ఐచ్ఛికం)')}
              </label>
              <input
                type="text"
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder={tr(lang, 'e.g. Updated mobile number / photo', 'ఉదా. కొత్త ఫోన్ నంబర్ / ఫోటో')}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={submittingReq || !reqName.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
            >
              {submittingReq
                ? tr(lang, 'Sending...', 'పంపుతోంది...')
                : tr(lang, 'Send for Owner Approval', 'యజమాని ఆమోదానికి పంపు')}
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
            >
              {tr(lang, 'Cancel', 'రద్దు')}
            </button>
          </div>
        </form>
      )}

      <div className={`grid grid-cols-1 ${isAdmin ? 'md:grid-cols-2' : 'md:grid-cols-2'} gap-5`}>
        {/* MPIN Security (Quick-Unlock Card) */}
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

        {/* Staff: Profile Update Approval Status Card | Admin: Access Permissions Card */}
        {!isAdmin ? (
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
                {tr(lang, 'Owner Approval Status', 'యజమాని ఆమోద స్థితి')}
              </h4>
              {hasPendingRequest && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {tr(lang, 'Pending Review', 'ఆమోదం వేచి ఉంది')}
                </span>
              )}
            </div>

            {myProfileRequests.length === 0 ? (
              <div className="py-5 text-center space-y-2">
                <p className="text-slate-500 dark:text-slate-400">
                  {tr(
                    lang,
                    'Need to update your Name, Email, Phone, or Photo? Tap "Edit Profile" above to send changes for Owner approval.',
                    'మీ పేరు, ఇమెయిల్, ఫోన్ లేదా ఫోటో మార్చాలనుకుంటే పైనున్న "ప్రొఫైల్ సవరించు" నొక్కి యజమాని ఆమోదానికి పంపండి.',
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {myProfileRequests.slice(0, 6).map((req) => (
                  <div
                    key={req.id}
                    className={`p-3 rounded-xl border space-y-1.5 ${
                      req.status === 'approved'
                        ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : req.status === 'rejected'
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
                        : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                          req.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : req.status === 'rejected'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {req.status === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : req.status === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {req.status === 'approved'
                          ? tr(lang, 'Approved by Owner', 'యజమాని ఆమోదించారు')
                          : req.status === 'rejected'
                          ? tr(lang, 'Rejected by Owner', 'తిరస్కరించబడింది')
                          : tr(lang, 'Waiting for Owner Approval', 'యజమాని ఆమోదం కోసం వేచి ఉంది')}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatDateTime(req.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-start gap-2.5">
                      {req.proposedPhotoDataUrl && (
                        <img
                          src={req.proposedPhotoDataUrl}
                          alt="Proposed"
                          loading="lazy"
                          decoding="async"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      )}
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 min-w-0">
                        {req.proposedDisplayName && (
                          <p className="truncate">
                            <strong>{tr(lang, 'Name:', 'పేరు:')}</strong> {req.proposedDisplayName}
                          </p>
                        )}
                        {req.proposedEmail && (
                          <p className="truncate">
                            <strong>{tr(lang, 'Email:', 'ఇమెయిల్:')}</strong> {req.proposedEmail}
                          </p>
                        )}
                        {req.proposedPhoneNumber && (
                          <p className="truncate">
                            <strong>{tr(lang, 'Phone:', 'ఫోన్:')}</strong> {req.proposedPhoneNumber}
                          </p>
                        )}
                        {req.reviewedByName && (
                          <p className="text-[10px] text-slate-400">
                            {tr(lang, 'Reviewed by', 'సమీక్షించినది:')} {req.reviewedByName}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-3 text-xs">
            <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1D4ED8] dark:text-cyan-400" />
              {tr(lang, 'Access Permissions', 'యాక్సెస్ అనుమతులు')}
            </h4>
            {[
              { label: tr(lang, 'Create Bills & Thermal Receipts', 'బిల్లులు & థర్మల్ రసీదుల తయారీ'), ok: true },
              { label: tr(lang, 'Manage Products & Stock', 'వస్తువులు & స్టాక్ నిర్వహణ'), ok: true },
              { label: tr(lang, 'View Business Reports & Analytics', 'వ్యాపార నివేదికలు & విశ్లేషణ చూడుట'), ok: true },
              { label: tr(lang, 'Edit & Cancel Bills', 'బిల్లుల సవరణ & రద్దు'), ok: true },
              { label: tr(lang, 'Approve Staff Profile Changes', 'సిబ్బంది ప్రొఫైల్ మార్పుల ఆమోదం'), ok: true },
            ].map((perm) => (
              <div
                key={perm.label}
                className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800"
              >
                <span>{perm.label}</span>
                <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Allowed', 'అనుమతి ఉంది')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Login & Device History (Admin Only — hidden from Staff Portal) */}
      {isAdmin && (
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
      )}
    </div>
  );
}
