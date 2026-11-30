import { motion } from 'motion/react';
import { APP_LOGO_URL, COMPANY_NAME, OWNER_NAME } from '../constants/catalogSeed';
import { COMPANY_NAME_TE, OWNER_NAME_TE } from '../utils/i18n';
import { SafeImage } from './SafeImage';

export function SplashScreen() {
  const isTe =
    typeof window !== 'undefined' && window.localStorage.getItem('ucw_lang') === 'te';
  const companyTitle = isTe ? COMPANY_NAME_TE : COMPANY_NAME;
  const owner = isTe ? OWNER_NAME_TE : OWNER_NAME;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0A2240] text-white px-6"
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="flex flex-col items-center text-center max-w-xs"
      >
        <div className="relative p-1.5 rounded-3xl bg-gradient-to-br from-[#D4AF37] via-amber-200 to-[#D4AF37] shadow-2xl mb-4">
          <SafeImage
            src={APP_LOGO_URL}
            alt={companyTitle}
            className="w-24 h-24 rounded-[18px] object-cover bg-[#090909]"
          />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight font-display text-white">
          {companyTitle}
        </h1>
        <p className="text-xs text-[#D4AF37] font-semibold mt-1">
          {isTe ? 'ప్రొప్రైటర్:' : 'Prop:'} {owner}
        </p>
        <div className="mt-5 w-36 h-1 rounded-full bg-white/15 overflow-hidden">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '100%' }}
            transition={{ repeat: Infinity, duration: 1.1, ease: 'easeInOut' }}
            className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#06B6D4]"
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
