import { WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { tr } from '../utils/i18n';

export function OfflineIndicator() {
  const online = useOnlineStatus();
  const { catalogLanguage } = useApp();
  if (online) return null;

  return (
    <div className="bg-amber-500 text-slate-950 text-xs font-semibold px-4 py-1.5 flex items-center justify-center gap-2 no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {tr(
          catalogLanguage,
          'You are currently offline. Cloud sync will resume automatically when internet is restored.',
          'మీరు ప్రస్తుతం ఆఫ్‌లైన్‌లో ఉన్నారు. ఇంటర్నెట్ వచ్చిన వెంటనే క్లౌడ్ సింక్ స్వయంచాలకంగా కొనసాగుతుంది.',
        )}
      </span>
    </div>
  );
}
