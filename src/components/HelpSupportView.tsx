import { HelpCircle, Mail, MessageSquare, Printer, Smartphone, Trash2 } from 'lucide-react';
import { BOOT_ADMIN_EMAIL } from '../constants/catalogSeed';
import { useApp } from '../context/AppContext';
import { resolveCompanyName, resolveOwnerName, tr } from '../utils/i18n';

export function HelpSupportView() {
  const { business, catalogLanguage } = useApp();
  const lang = catalogLanguage;

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-6 shadow-xs space-y-2">
        <h3 className="text-base font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#1D4ED8] dark:text-cyan-400" />
          {tr(lang, 'Help & Support', 'సహాయం & మద్దతు')} — {resolveCompanyName(business?.name, lang)}
        </h3>
        <p className="text-xs text-slate-500">
          {tr(
            lang,
            'Quick setup reference for thermal printing, WhatsApp/SMS sharing, standalone mobile installation, and cloud synchronization.',
            'థర్మల్ ప్రింటింగ్, వాట్సాప్/ఎస్‌ఎంఎస్ షేరింగ్, మొబైల్ యాప్ ఇన్‌స్టాలేషన్ మరియు క్లౌడ్ సింక్ కోసం త్వరిత సహాయ మార్గదర్శి.',
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <Printer className="w-4 h-4 text-amber-600" />
            {tr(lang, '58mm / 80mm Thermal Printer Setup', '58మిమీ / 80మిమీ థర్మల్ ప్రింటర్ సెటప్')}
          </h4>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 list-disc pl-4">
            <li>
              <strong>{tr(lang, 'Browser Print:', 'బ్రౌజర్ ప్రింట్:')}</strong>{' '}
              {tr(
                lang,
                'Works on Windows, Mac, Android, and iPhone with any installed USB or Wi-Fi thermal driver.',
                'విండోస్, మ్యాక్, ఆండ్రాయిడ్ మరియు ఐఫోన్‌లో ఏ USB లేదా Wi-Fi ప్రింటర్‌తోనైనా పని చేస్తుంది.',
              )}
            </li>
            <li>
              <strong>{tr(lang, 'Bluetooth ESC/POS:', 'బ్లూటూత్ ESC/POS:')}</strong>{' '}
              {tr(
                lang,
                'Open any receipt and click Bluetooth ESC/POS in Chrome/Edge Android or Desktop to stream directly.',
                'ఏదైనా రసీదును తెరిచి Chrome/Edge లో బ్లూటూత్ ప్రింటర్‌కు నేరుగా ప్రింట్ పంపండి.',
              )}
            </li>
            <li>
              <strong>{tr(lang, 'USB WebUSB:', 'USB వెబ్‌యూఎస్‌బీ:')}</strong>{' '}
              {tr(
                lang,
                'Connect a supported ESC/POS USB printer directly inside Chrome/Edge without installing drivers.',
                'డ్రైవర్లు లేకుండానే Chrome/Edge లో USB థర్మల్ ప్రింటర్‌ను నేరుగా కనెక్ట్ చేయండి.',
              )}
            </li>
            <li>
              {tr(
                lang,
                'Turn off Print Business Logo on Thermal Receipts in Business Settings if your 58mm printer prints slowly.',
                'మీ 58మిమీ ప్రింటర్ నెమ్మదిగా ప్రింట్ చేస్తే వ్యాపార సెట్టింగులలో లోగో ప్రింట్ ఆప్షన్ ఆఫ్ చేయండి.',
              )}
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            {tr(lang, 'WhatsApp, SMS & Live Pay Links', 'వాట్సాప్, ఎస్‌ఎంఎస్ & లైవ్ పే లింకులు')}
          </h4>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 list-disc pl-4">
            <li>
              {tr(
                lang,
                'Every generated bill gets a tamper-verified public online portal link with live Paid badge or dynamic PhonePe / UPI due QR scanner.',
                'ప్రతి బిల్‌కు ఆన్‌లైన్ లింక్ వస్తుంది; బాకీ ఉంటే కస్టమర్లు PhonePe / UPI ద్వారా స్కాన్ చేసి చెల్లించవచ్చు. యజమాని నమోదు చేయగానే బిల్ ఆటోమేటిక్‌గా చెల్లించబడిందిగా మారుతుంది.',
              )}
            </li>
            <li>
              {tr(
                lang,
                'Enable Auto-Send WhatsApp Thank You in Business Settings to share invoice links immediately after billing.',
                'బిల్ తయారైన వెంటనే వాట్సాప్‌లో లింక్ పంపడానికి వ్యాపార సెట్టింగులలో ఆటో-వాట్సాప్ ఆప్షన్ ఆన్ చేయండి.',
              )}
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#1D4ED8]" />
            {tr(lang, 'Install as Standalone Mobile & Desktop App', 'మొబైల్ & కంప్యూటర్ యాప్‌గా ఇన్‌స్టాల్')}
          </h4>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 list-disc pl-4">
            <li>
              <strong>{tr(lang, 'Android Chrome:', 'ఆండ్రాయిడ్ క్రోమ్:')}</strong>{' '}
              {tr(
                lang,
                'Tap the Install button in the top bar or Chrome menu -> Install App.',
                'పై బార్‌లోని ఇన్‌స్టాల్ బటన్ లేదా క్రోమ్ మెనూ -> యాప్ ఇన్‌స్టాల్ నొక్కండి.',
              )}
            </li>
            <li>
              <strong>{tr(lang, 'iPhone / iPad Safari:', 'ఐఫోన్ / ఐప్యాడ్ సఫారీ:')}</strong>{' '}
              {tr(lang, 'Tap Share -> Add to Home Screen.', 'షేర్ నొక్కి హోమ్ స్క్రీన్‌కు జోడించండి.')}
            </li>
            <li>
              <strong>{tr(lang, 'Windows / Mac:', 'విండోస్ / మ్యాక్:')}</strong>{' '}
              {tr(
                lang,
                'Click the install icon in the browser address bar to launch in its own standalone window.',
                'అడ్రస్ బార్‌లోని ఇన్‌స్టాల్ ఐకాన్ క్లిక్ చేసి విడిగా యాప్‌గా తెరవండి.',
              )}
            </li>
          </ul>
        </div>

        <div className="rounded-2xl border border-[#EAE2D7] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-5 space-y-2">
          <h4 className="text-sm font-bold text-[#0A2240] dark:text-white font-display flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-600" />
            {tr(lang, '10-Day Recycle Bin & Support Contact', '10-రోజుల రీసైకిల్ బిన్ & యజమాని వివరాలు')}
          </h4>
          <p className="text-slate-600 dark:text-slate-300">
            {tr(
              lang,
              'Deleted bills and products stay in the Removed Bills & Products recycle bin for 10 days so authorized admins can restore them anytime.',
              'తొలగించిన బిల్లులు మరియు వస్తువులు 10 రోజుల పాటు ట్రాష్‌లో ఉంటాయి, అడ్మిన్లు ఎప్పుడైనా పునరుద్ధరించవచ్చు.',
            )}
          </p>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <p className="font-semibold text-slate-900 dark:text-white">
              {tr(lang, 'Proprietor:', 'ప్రొప్రైటర్:')}{' '}
              {resolveOwnerName(business?.proprietor, lang)}
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              {tr(lang, 'Primary Contact Email:', 'ప్రధాన సంప్రదింపు ఇమెయిల్:')}
            </p>
            <a
              href={`mailto:${BOOT_ADMIN_EMAIL}`}
              className="inline-flex items-center gap-1.5 text-[#1D4ED8] dark:text-cyan-400 font-mono font-bold hover:underline"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{BOOT_ADMIN_EMAIL}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
