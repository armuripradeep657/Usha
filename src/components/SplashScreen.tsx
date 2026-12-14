import { motion } from 'motion/react';
import { APP_LOGO_URL, COMPANY_NAME } from '../constants/catalogSeed';
import { COMPANY_NAME_TE } from '../utils/i18n';
import { SafeImage } from './SafeImage';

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
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,#FFFDF8_0%,#F4EFE6_55%,#EAE1D0_100%)] dark:bg-[radial-gradient(ellipse_at_top,#131B2E_0%,#090E1A_55%,#05070E_100%)] px-6 overflow-hidden [perspective:1200px]"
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
          transition={{
            duration: 3.2 + idx * 0.35,
            repeat: Infinity,
            delay: s.delay,
            ease: 'easeInOut',
          }}
          className="absolute rounded-full bg-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.85)] pointer-events-none"
        />
      ))}

      {/* 3D Floating Emblem Medallion + Luminous Golden Halo Rings */}
      <motion.div
        initial={{ opacity: 0, scale: 0.84, rotateY: -18, rotateX: 10 }}
        animate={{ opacity: 1, scale: 1, rotateY: 0, rotateX: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex flex-col items-center justify-center [transform-style:preserve-3d]"
      >
        <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
          {/* Outer Glowing 3D Golden Ring */}
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: 360, rotateX: [14, -10, 14] }}
            transition={{
              rotateZ: { duration: 14, repeat: Infinity, ease: 'linear' },
              rotateX: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute inset-1 rounded-full border-[3px] border-[#E6C36B]/85 shadow-[0_0_40px_rgba(212,175,55,0.55),inset_0_0_28px_rgba(245,215,130,0.45)]"
          />

          {/* Secondary Tilted 3D Orbital Ring */}
          <motion.div
            aria-hidden="true"
            animate={{ rotateZ: -360, rotateY: [20, -20, 20] }}
            transition={{
              rotateZ: { duration: 18, repeat: Infinity, ease: 'linear' },
              rotateY: { duration: 7, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="absolute inset-5 rounded-full border border-dashed border-[#C5983D]/60"
          />

          {/* Crisp Circular Sculpted Golden Medallion (zero clipping on mobile/desktop) */}
          <motion.div
            animate={{ y: [-4, 4, -4], rotateY: [-6, 6, -6] }}
            transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
            className="relative z-10 w-44 h-44 sm:w-48 sm:h-48 rounded-full p-1.5 bg-gradient-to-br from-[#F3D786] via-[#C69B46] to-[#7A5616] shadow-[0_18px_48px_rgba(143,107,36,0.48)]"
          >
            <div className="w-full h-full rounded-full overflow-hidden bg-[#090909] ring-1 ring-amber-200/40">
              <SafeImage
                src={APP_LOGO_URL}
                alt={companyTitle}
                loading="eager"
                fetchPriority="high"
                className="w-full h-full object-cover scale-[1.03]"
              />
            </div>
          </motion.div>
        </div>

        {/* Sculpted Golden Brand Caption */}
        <p className="mt-3 text-base sm:text-lg font-extrabold tracking-[0.16em] uppercase text-[#7A5B22] dark:text-[#ECCB73] font-display text-center">
          {companyTitle}
        </p>

        {/* Sleek Golden Circular Loading Ring */}
        <motion.div
          aria-label="Loading"
          animate={{ rotate: 360 }}
          transition={{ duration: 1.05, repeat: Infinity, ease: 'linear' }}
          className="mt-6 w-9 h-9 rounded-full border-[3px] border-[#D4AF37]/25 border-t-[#A67C2E] dark:border-t-[#E6C36B]"
        />
      </motion.div>
    </motion.div>
  );
}
