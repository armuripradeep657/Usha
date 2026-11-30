import { motion } from 'motion/react';
import {
  BACKGROUND_VIDEO_URL,
  COMPANY_NAME,
  WATERMARK_EMBLEM_URL,
} from '../constants/catalogSeed';
import { COMPANY_NAME_TE } from '../utils/i18n';

const SPARKLES = [
  { left: '22%', top: '34%', size: 5, delay: 0.1 },
  { left: '76%', top: '28%', size: 6, delay: 0.45 },
  { left: '18%', top: '62%', size: 4, delay: 0.7 },
  { left: '82%', top: '58%', size: 5, delay: 0.3 },
  { left: '50%', top: '20%', size: 6, delay: 0.55 },
  { left: '66%', top: '70%', size: 4, delay: 0.9 },
];

export function SplashScreen() {
  const isTe =
    typeof window !== 'undefined' && window.localStorage.getItem('ucw_lang') === 'te';
  const companyTitle = isTe ? COMPANY_NAME_TE : COMPANY_NAME;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F6F2EA] dark:bg-[#070B14] px-6 overflow-hidden [perspective:1200px]"
    >
      {/* Radiant Golden Sunburst Rays */}
      <div
        aria-hidden="true"
        className="absolute w-[140vmax] h-[140vmax] opacity-35 dark:opacity-25 pointer-events-none ucw-gold-rays"
      />

      {/* Ambient Warm Golden Bloom */}
      <div
        aria-hidden="true"
        className="absolute w-[420px] h-[420px] rounded-full bg-[radial-gradient(circle,rgba(232,193,100,0.42)_0%,rgba(212,175,55,0.16)_45%,transparent_72%)] blur-2xl pointer-events-none"
      />

      {/* Floating 3D Golden Dust Particles */}
      {SPARKLES.map((s, idx) => (
        <motion.span
          key={idx}
          aria-hidden="true"
          style={{ left: s.left, top: s.top, width: s.size, height: s.size }}
          animate={{ y: [-10, 10, -10], opacity: [0.25, 0.95, 0.25], scale: [0.85, 1.25, 0.85] }}
          transition={{ duration: 3.2 + idx * 0.35, repeat: Infinity, delay: s.delay, ease: 'easeInOut' }}
          className="absolute rounded-full bg-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.85)] pointer-events-none"
        />
      ))}

      {/* 3D Floating Emblem + Luminous Golden Halo Rings */}
      <motion.div
        initial={{ opacity: 0, scale: 0.82, rotateY: -22, rotateX: 12 }}
        animate={{ opacity: 1, scale: 1, rotateY: 0, rotateX: 0 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex flex-col items-center justify-center [transform-style:preserve-3d]"
      >
        <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
          {/* Outer Glowing 3D Golden Ring */}
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: 360, rotateX: [16, -12, 16] }}
            transition={{
              rotateZ: { duration: 14, repeat: Infinity, ease: 'linear' },
              rotateX: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute inset-2 rounded-full border-[3px] border-[#E6C36B]/85 shadow-[0_0_40px_rgba(212,175,55,0.55),inset_0_0_28px_rgba(245,215,130,0.45)]"
          />

          {/* Secondary Tilted 3D Orbital Ring */}
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: -360, rotateY: [22, -22, 22] }}
            transition={{
              rotateZ: { duration: 18, repeat: Infinity, ease: 'linear' },
              rotateY: { duration: 7, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute inset-6 rounded-full border border-[#C5983D]/55"
          />

          {/* 3D Floating Emblem Video / Crest */}
          <motion.div
            animate={{ y: [-4, 4, -4], rotateY: [-6, 6, -6] }}
            transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center [mask-image:radial-gradient(circle,black_62%,transparent_100%)]"
          >
            <video
              src={BACKGROUND_VIDEO_URL}
              poster={WATERMARK_EMBLEM_URL}
              autoPlay
              loop
              muted
              playsInline
              aria-label={companyTitle}
              className="w-full h-full object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 saturate-[1.35] contrast-[1.08]"
            />
          </motion.div>
        </div>

        {/* Sleek Golden Circular Loading Ring */}
        <motion.div
          aria-label="Loading"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.05, repeat: Infinity, ease: 'linear' }}
          className="mt-8 w-10 h-10 rounded-full border-[3px] border-[#D4AF37]/25 border-t-[#A67C2E] dark:border-t-[#E6C36B]"
        />
      </motion.div>
    </motion.div>
  );
}
