import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}

export function BarcodeScannerModal({ open, onClose, onScan }: BarcodeScannerModalProps) {
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    let stopFn: (() => void) | undefined;

    const reader = new BrowserMultiFormatReader();
    let cancelled = false;

    (async () => {
      try {
        const videoElem = videoRef.current;
        if (!videoElem) return;
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoElem,
          (result) => {
            if (result && !cancelled) {
              const text = result.getText().trim();
              if (text) {
                cancelled = true;
                controls.stop();
                onScan(text);
                onClose();
              }
            }
          },
        );
        stopFn = () => controls.stop();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : tr(
                lang,
                'Camera unavailable. You can enter barcode manually below.',
                'కెమెరా అందుబాటులో లేదు. మీరు క్రింద బార్‌కోడ్‌ను టైప్ చేయవచ్చు.',
              ),
        );
      }
    })();

    return () => {
      cancelled = true;
      if (stopFn) stopFn();
    };
  }, [lang, onClose, onScan, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Camera className="w-4 h-4 text-cyan-500" />
            <span>{tr(lang, 'Barcode / QR Scanner', 'బార్‌కోడ్ / క్యూఆర్ స్కానర్')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-8 border-2 border-cyan-400/70 rounded-lg pointer-events-none" />
          </div>

          {error && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg">
              {error}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                onScan(manualCode.trim());
                setManualCode('');
                onClose();
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={tr(
                lang,
                'Or type barcode / SKU manually...',
                'లేదా బార్‌కోడ్ / కోడ్ టైప్ చేయండి...',
              )}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              {tr(lang, 'Lookup', 'వెతకండి')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
