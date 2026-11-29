import { SafeImage } from './SafeImage';

export function AnimatedLogoWatermark({ src }: { src: string }) {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none select-none flex items-center justify-center z-[15] overflow-hidden no-print"
    >
      <div className="relative flex items-center justify-center w-[310px] h-[310px] sm:w-[430px] sm:h-[430px]">
        {/* Soft breathing golden-cyan aura */}
        <div className="absolute inset-6 rounded-full bg-radial from-[#D4AF37]/20 via-cyan-500/10 to-transparent blur-2xl ucw-watermark-halo" />

        {/* Subtle slowly rotating sacred emblem ring */}
        <div className="absolute inset-2 rounded-full border border-dashed border-[#D4AF37]/30 dark:border-[#D4AF37]/25 ucw-watermark-ring" />

        {/* Gently floating & breathing company logo */}
        <SafeImage
          src={src}
          alt=""
          className="w-[270px] h-[270px] sm:w-[380px] sm:h-[380px] object-contain rounded-full mix-blend-multiply dark:mix-blend-screen ucw-watermark-logo"
        />
      </div>
    </div>
  );
}
