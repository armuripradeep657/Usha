import { useEffect, useRef, useState } from 'react';
import { BACKGROUND_VIDEO_URL, WATERMARK_EMBLEM_URL } from '../constants/catalogSeed';

export function AnimatedLogoWatermark({ src }: { src?: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = true;
    const playAttempt = vid.play();
    if (playAttempt && typeof playAttempt.catch === 'function') {
      playAttempt.catch(() => {
        // Autoplay may be deferred on low-power mode; poster image remains visible
      });
    }
  }, []);

  const fallbackImg = WATERMARK_EMBLEM_URL || src || '/app-logo.png';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none select-none flex items-center justify-center z-[15] overflow-hidden no-print"
    >
      {/* Subtle warm golden ambient glow in dark mode to make colors pop */}
      <div className="hidden dark:block absolute w-[78vw] max-w-[620px] aspect-video rounded-full bg-[radial-gradient(ellipse_at_center,rgba(245,158,11,0.16)_0%,rgba(220,38,38,0.08)_48%,transparent_75%)] blur-2xl" />

      <div className="relative flex items-center justify-center w-[96vw] max-w-[760px] aspect-video [mask-image:radial-gradient(ellipse_at_center,black_66%,transparent_100%)]">
        {!videoFailed ? (
          <video
            ref={videoRef}
            src={BACKGROUND_VIDEO_URL}
            poster={fallbackImg}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onError={() => setVideoFailed(true)}
            className="w-full h-full object-contain mix-blend-multiply opacity-[0.26] saturate-[1.2] contrast-[1.06] dark:mix-blend-screen dark:invert dark:hue-rotate-180 dark:saturate-[1.85] dark:brightness-[1.12] dark:contrast-[1.1] dark:opacity-[0.42]"
          />
        ) : (
          <img
            src={fallbackImg}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-contain mix-blend-multiply opacity-[0.24] saturate-[1.2] contrast-[1.06] dark:mix-blend-screen dark:invert dark:hue-rotate-180 dark:saturate-[1.85] dark:brightness-[1.12] dark:contrast-[1.1] dark:opacity-[0.38]"
          />
        )}
      </div>
    </div>
  );
}
