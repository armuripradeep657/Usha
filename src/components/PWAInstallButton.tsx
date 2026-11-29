import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { tr } from '../utils/i18n';

export function PWAInstallButton() {
  const { canInstall, installApp } = usePWAInstall();
  const { catalogLanguage } = useApp();
  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => {
        void installApp();
      }}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold hover:bg-[#1D4ED8] dark:hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
      title={tr(
        catalogLanguage,
        'Install Usha Cement Work app',
        'ఉషా సిమెంట్ వర్క్స్ యాప్ ఇన్‌స్టాల్ చేయండి',
      )}
    >
      <Download className="w-3.5 h-3.5" />
      <span>{tr(catalogLanguage, 'Install App', 'యాప్ ఇన్‌స్టాల్')}</span>
    </button>
  );
}
