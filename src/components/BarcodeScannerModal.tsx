import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';

export interface ScanFeedback {
  matched?: boolean;
  label?: string;
}

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScan: (code: string) => void | ScanFeedback | Promise<void | ScanFeedback>;
  continuous?: boolean;
  title?: string;
}

function playBeep(success = true) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 1046.5 : 440, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 180);
  } catch {
    // Ignore audio context restrictions
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onScan,
  continuous = false,
  title,
}: BarcodeScannerModalProps) {
  const { catalogLanguage } = useApp();
  const lang = catalogLanguage;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  const [error, setError] = useState<string>('');
  const [manualCode, setManualCode] = useState('');
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraIdx, setCameraIdx] = useState<number>(0);
  const [continuousMode, setContinuousMode] = useState<boolean>(continuous);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lastScanned, setLastScanned] = useState<{
    code: string;
    label: string;
    matched: boolean;
  } | null>(null);
  const lastScanStampRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const activeTrackRef = useRef<MediaStreamTrack | null>(null);
  const torchOnRef = useRef(false);

  useEffect(() => {
    setContinuousMode(continuous);
  }, [continuous]);

  useEffect(() => {
    if (!open) {
      setLastScanned(null);
      setTorchOn(false);
      torchOnRef.current = false;
      setTorchSupported(false);
      activeTrackRef.current = null;
      return;
    }

    setError('');
    let stopFn: (() => void) | undefined;
    let activeStream: MediaStream | null = null;
    let disposed = false;
    const reader = new BrowserMultiFormatReader();

    const releaseStream = (stream: MediaStream | null) => {
      if (!stream) return;
      const tracks = stream.getTracks();
      const videoTrack = tracks.find((t) => t.kind === 'video') || null;
      const shouldResetTorch =
        torchOnRef.current && videoTrack && videoTrack.readyState === 'live';

      const stopAllTracks = () => {
        tracks.forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore track stop errors
          }
        });
        if (videoRef.current && videoRef.current.srcObject === stream) {
          videoRef.current.srcObject = null;
        }
      };

      torchOnRef.current = false;
      if (shouldResetTorch && videoTrack) {
        Promise.resolve(
          videoTrack.applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          }),
        )
          .catch(() => undefined)
          .finally(stopAllTracks);
      } else {
        stopAllTracks();
      }
    };

    const handleDetectedText = async (rawText: string) => {
      const code = rawText.trim();
      if (!code || disposed) return;

      const now = Date.now();
      if (
        lastScanStampRef.current.code === code &&
        now - lastScanStampRef.current.at < 1500
      ) {
        return;
      }
      lastScanStampRef.current = { code, at: now };

      const feedback = await Promise.resolve(onScanRef.current(code));
      const matched = feedback?.matched !== false;
      const label = feedback?.label || code;
      playBeep(matched);
      setLastScanned({ code, label, matched });

      if (!continuousMode) {
        disposed = true;
        if (stopFn) stopFn();
        onCloseRef.current();
      }
    };

    (async () => {
      try {
        const videoElem = videoRef.current;
        if (!videoElem) return;

        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API unavailable');
        }

        let deviceList: MediaDeviceInfo[] = [];
        try {
          deviceList = (await BrowserMultiFormatReader.listVideoInputDevices()).filter((d) =>
            Boolean(d.deviceId && d.deviceId.trim()),
          );
          if (!disposed && deviceList.length > 0) setCameras(deviceList);
        } catch {
          // Device enumeration may wait until stream permission is granted
        }

        const selectedDevice =
          deviceList.length > 0 ? deviceList[cameraIdx % deviceList.length] : undefined;

        let stream: MediaStream;
        if (selectedDevice?.deviceId) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                deviceId: { exact: selectedDevice.deviceId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: 'environment' } },
              audio: false,
            });
          }
        } else {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: { ideal: 'environment' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }

        if (disposed) {
          releaseStream(stream);
          return;
        }

        activeStream = stream;
        videoElem.srcObject = stream;

        // Using decodeFromVideoElement avoids @zxing/browser's decodeFromStream
        // wrapper, which calls applyConstraints({ fillLightMode: 'off', torch: false })
        // on already-stopped tracks and triggers "setPhotoOptions failed" on mobile.
        const controls = await reader.decodeFromVideoElement(videoElem, (result) => {
          if (result && !disposed) {
            void handleDetectedText(result.getText());
          }
        });

        if (disposed) {
          try {
            controls.stop();
          } catch {
            // ignore
          }
          releaseStream(stream);
          return;
        }

        stopFn = () => {
          try {
            controls.stop();
          } catch {
            // ignore stop cleanup error
          }
          releaseStream(stream);
        };

        // Re-check devices after permission granted & inspect torch capability
        try {
          const refreshed = (await BrowserMultiFormatReader.listVideoInputDevices()).filter((d) =>
            Boolean(d.deviceId && d.deviceId.trim()),
          );
          if (!disposed && refreshed.length > 0) setCameras(refreshed);
        } catch {
          // ignore
        }

        const track = stream.getVideoTracks()?.[0] || null;
        activeTrackRef.current = track;
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
            if (!disposed) setTorchSupported(Boolean(caps.torch));
          } catch {
            if (!disposed) setTorchSupported(false);
          }
        }
      } catch (err) {
        if (activeStream) {
          releaseStream(activeStream);
          activeStream = null;
        }
        if (disposed) return;
        const rawMsg = err instanceof Error ? err.message : '';
        setError(
          rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('denied')
            ? tr(
                lang,
                'Camera permission blocked. Allow camera access in browser settings or type the barcode below.',
                'కెమెరా అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్స్‌లో కెమెరా అనుమతించండి లేదా క్రింద కోడ్ టైప్ చేయండి.',
              )
            : tr(
                lang,
                'Camera unavailable on this device. You can type or paste any barcode / SKU below.',
                'ఈ పరికరంలో కెమెరా అందుబాటులో లేదు. మీరు క్రింద బార్‌కోడ్ లేదా కోడ్ టైప్ చేయవచ్చు.',
              ),
        );
      }
    })();

    return () => {
      disposed = true;
      if (stopFn) {
        stopFn();
      } else if (activeStream) {
        releaseStream(activeStream);
      }
      activeTrackRef.current = null;
    };
  }, [cameraIdx, continuousMode, lang, open]);

  if (!open) return null;

  const handleToggleTorch = async () => {
    const track = activeTrackRef.current;
    if (!track || track.readyState !== 'live') {
      setTorchSupported(false);
      setTorchOn(false);
      torchOnRef.current = false;
      return;
    }
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
      torchOnRef.current = next;
    } catch {
      setTorchOn(false);
      torchOnRef.current = false;
      setTorchSupported(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
            <Camera className="w-4 h-4 text-cyan-500" />
            <span>
              {title || tr(lang, 'Camera Barcode / QR Scanner', 'కెమెరా బార్‌కోడ్ / QR స్కానర్')}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={() => void handleToggleTorch()}
                title={tr(lang, 'Toggle Flash', 'ఫ్లాష్')}
                className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-slate-950 border-amber-400'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            {cameras.length > 1 && (
              <button
                type="button"
                onClick={() => setCameraIdx((prev) => (prev + 1) % cameras.length)}
                title={tr(lang, 'Switch Camera', 'కెమెరా మార్చండి')}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3.5">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-950 flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-6 border-2 border-cyan-400/80 rounded-xl pointer-events-none flex items-center justify-center">
              <div className="w-full h-0.5 bg-cyan-400/70 shadow-[0_0_12px_rgba(34,211,238,0.8)] animate-pulse" />
            </div>
            <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-slate-950/75 text-cyan-300 text-[10px] font-bold flex items-center gap-1">
              <ScanLine className="w-3 h-3" />
              {continuousMode
                ? tr(lang, 'Rapid Multi-Scan ON', 'నిరంతర స్కాన్ ON')
                : tr(lang, 'Single Scan', 'సింగిల్ స్కాన్')}
            </div>
          </div>

          {lastScanned && (
            <div
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${
                lastScanned.matched
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {lastScanned.label}
              </span>
              <span className="font-mono text-[10px] opacity-80 shrink-0">{lastScanned.code}</span>
            </div>
          )}

          {continuous && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={continuousMode}
                  onChange={(e) => setContinuousMode(e.target.checked)}
                  className="rounded border-slate-300 text-cyan-500"
                />
                {tr(lang, 'Keep camera open for rapid cart scanning', 'వరుసగా స్కాన్ చేయడానికి కెమెరా తెరిచి ఉంచండి')}
              </label>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer shrink-0"
              >
                {tr(lang, 'Done', 'పూర్తి')}
              </button>
            </div>
          )}

          {error && (
            <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg">
              {error}
            </p>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const typed = manualCode.trim();
              if (!typed) return;
              const feedback = await Promise.resolve(onScanRef.current(typed));
              const matched = feedback?.matched !== false;
              setLastScanned({
                code: typed,
                label: feedback?.label || typed,
                matched,
              });
              setManualCode('');
              if (!continuousMode) {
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
                'Or type barcode / SKU / UCP code...',
                'లేదా బార్‌కోడ్ / SKU / UCP కోడ్ టైప్ చేయండి...',
              )}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0A2240] dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              {tr(lang, 'Add / Lookup', 'జోడించు / వెతుకు')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
