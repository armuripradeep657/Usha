import { useState } from 'react';
import { motion } from 'motion/react';
import { Bell, BellOff, BellRing, Check, CheckCheck, ShieldAlert, Smartphone, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../utils/format';
import { tr, translateStatus } from '../utils/i18n';

export function NotificationsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    notifications,
    approvalRequests,
    isAdmin,
    catalogLanguage,
    mobileNotifPermission,
    mobileNotifEnabled,
    enableMobileNotifications,
    toggleMobileNotifications,
    sendTestMobileNotification,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearReadNotifications,
    decideApprovalRequest,
  } = useApp();
  const lang = catalogLanguage;
  const [tab, setTab] = useState<'alerts' | 'approvals'>('alerts');

  if (!open) return null;

  const pendingApprovals = approvalRequests.filter((r) => r.status === 'pending');
  const hasUnread = notifications.some((n) => !n.isRead);
  const hasRead = notifications.some((n) => n.isRead);
  const alertsActive = mobileNotifPermission === 'granted' && mobileNotifEnabled;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={onClose} />
      <motion.div
        initial={{ x: 380 }}
        animate={{ x: 0 }}
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl z-10"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white font-display">
            <Bell className="w-4 h-4 text-cyan-500" />
            <span>{tr(lang, 'Notifications & Approvals', 'సూచనలు & అనుమతులు')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr(lang, 'Close notifications', 'మూసివేయి')}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Real-Time Direct Mobile Alerts Control Bar */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                alertsActive
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {alertsActive ? (
                <BellRing className="w-4 h-4" />
              ) : mobileNotifPermission === 'denied' ? (
                <BellOff className="w-4 h-4" />
              ) : (
                <Smartphone className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {tr(lang, 'Direct Mobile Alerts', 'డైరెక్ట్ మొబైల్ అలర్ట్‌లు')}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {alertsActive
                  ? tr(lang, 'Live alerts active on this device', 'ఈ పరికరంలో లైవ్ అలర్ట్‌లు ఆన్‌లో ఉన్నాయి')
                  : mobileNotifPermission === 'denied'
                  ? tr(lang, 'Blocked in browser settings', 'బ్రౌజర్ సెట్టింగ్స్‌లో బ్లాక్ అయింది')
                  : mobileNotifPermission === 'granted'
                  ? tr(lang, 'Paused on this device', 'ఈ పరికరంలో తాత్కాలికంగా ఆపబడింది')
                  : tr(lang, 'Tap Enable for instant phone alerts', 'తక్షణ ఫోన్ అలర్ట్‌ల కోసం ఆన్ చేయండి')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {mobileNotifPermission === 'granted' ? (
              <>
                <button
                  type="button"
                  onClick={() => void sendTestMobileNotification()}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tr(lang, 'Test', 'టెస్ట్')}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleMobileNotifications()}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                    mobileNotifEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                  }`}
                >
                  {mobileNotifEnabled ? tr(lang, 'ON', 'ఆన్') : tr(lang, 'OFF', 'ఆఫ్')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void enableMobileNotifications()}
                className="px-3 py-1.5 rounded-lg bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-[11px] font-bold hover:opacity-95 cursor-pointer"
              >
                {tr(lang, 'Enable', 'ఆన్ చేయి')}
              </button>
            )}
          </div>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTab('alerts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'alerts'
                  ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tr(lang, 'Alerts', 'సూచనలు')} ({notifications.filter((n) => !n.isRead).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('approvals')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'approvals'
                  ? 'bg-[#0A2240] text-white dark:bg-cyan-500 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tr(lang, 'Approvals', 'అనుమతులు')} ({pendingApprovals.length})
            </button>
          </div>

          {tab === 'alerts' && (hasUnread || hasRead) && (
            <div className="flex items-center gap-2.5">
              {hasUnread && (
                <button
                  type="button"
                  onClick={() => void markAllNotificationsRead()}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  {tr(lang, 'Mark all read', 'అన్నీ చదివినట్లు గుర్తించు')}
                </button>
              )}
              {hasRead && (
                <button
                  type="button"
                  onClick={() => void clearReadNotifications()}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {tr(lang, 'Remove Read', 'చదివినవి తొలగించు')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {tab === 'alerts' ? (
            notifications.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">
                {tr(lang, 'No notifications yet.', 'ఇంకా సూచనలు లేవు.')}
              </p>
            ) : (
              notifications.slice(0, 60).map((n) => (
                <div
                  key={n.id}
                  onClick={() => {
                    if (!n.isRead) void markNotificationRead(n.id);
                  }}
                  className={`p-3.5 rounded-xl border transition-colors ${
                    n.isRead
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40'
                      : 'border-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/20 cursor-pointer'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</p>
                    {!n.isRead ? (
                      <span className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 shrink-0">
                        {tr(lang, 'NEW', 'కొత్తది')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteNotification(n.id);
                        }}
                        aria-label={tr(lang, 'Remove notification', 'సూచన తొలగించు')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        {tr(lang, 'Remove', 'తొలగించు')}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <p className="text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markNotificationRead(n.id);
                        }}
                        className="text-[11px] font-semibold text-[#1D4ED8] dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        {tr(lang, 'Mark read', 'చదివినట్లు గుర్తించు')}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )
          ) : approvalRequests.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-12">
              {tr(lang, 'No approval requests.', 'అనుమతి అభ్యర్థనలు లేవు.')}
            </p>
          ) : (
            approvalRequests.map((req) => (
              <div
                key={req.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    {req.requestType === 'bill_edit'
                      ? `${tr(lang, 'Bill Edit:', 'బిల్ సవరణ:')} ${req.billNumber}`
                      : tr(lang, 'Staff Profile Update', 'సిబ్బంది ప్రొఫైల్ మార్పు')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      req.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : req.status === 'rejected'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {translateStatus(req.status, lang)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {tr(lang, 'Requested by', 'అభ్యర్థించినది:')}{' '}
                  <span className="font-semibold">{req.requesterName}</span>
                  {req.reason ? ` — ${req.reason}` : ''}
                </p>

                {req.requestType === 'profile_update' && (
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex items-start gap-2.5 text-[11px]">
                    {req.proposedPhotoDataUrl && (
                      <img
                        src={req.proposedPhotoDataUrl}
                        alt={req.proposedDisplayName || req.requesterName}
                        loading="lazy"
                        decoding="async"
                        className="w-11 h-11 rounded-lg object-cover border border-amber-300 shrink-0"
                      />
                    )}
                    <div className="space-y-0.5 min-w-0 text-slate-700 dark:text-slate-200">
                      {req.proposedDisplayName && (
                        <p className="truncate">
                          <span className="text-slate-400">{tr(lang, 'Name:', 'పేరు:')}</span>{' '}
                          <strong>{req.proposedDisplayName}</strong>
                        </p>
                      )}
                      {req.proposedEmail && (
                        <p className="truncate">
                          <span className="text-slate-400">{tr(lang, 'Email:', 'ఇమెయిల్:')}</span>{' '}
                          <strong>{req.proposedEmail}</strong>
                        </p>
                      )}
                      {req.proposedPhoneNumber && (
                        <p className="truncate">
                          <span className="text-slate-400">{tr(lang, 'Phone:', 'ఫోన్:')}</span>{' '}
                          <strong>{req.proposedPhoneNumber}</strong>
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {req.status === 'pending' && isAdmin && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void decideApprovalRequest(req.id, 'approved')}
                      className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1 hover:bg-emerald-700 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {tr(lang, 'Approve', 'ఆమోదించు')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void decideApprovalRequest(req.id, 'rejected')}
                      className="flex-1 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      {tr(lang, 'Reject', 'తిరస్కరించు')}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}
