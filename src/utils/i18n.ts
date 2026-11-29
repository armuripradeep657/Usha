import type { Category, Product } from '../types';

export type AppLang = 'en' | 'te';

export const COMPANY_NAME_TE = 'ఉషా సిమెంట్ వర్క్స్';
export const OWNER_NAME_TE = 'శ్రీ హరి';
export const COMPANY_TAGLINE_TE = 'ప్రీకాస్ట్ సిమెంట్ ఉత్పత్తులు & నిర్మాణ పరిష్కారాలు';
export const DEFAULT_ADDRESS_TE = 'ఉషా సిమెంట్ వర్క్స్ యార్డ్, ఆంధ్రప్రదేశ్';
export const DEFAULT_FOOTER_TE = 'ఉషా సిమెంట్ వర్క్స్‌ను ఎంచుకున్నందుకు ధన్యవాదాలు! మళ్ళీ విచ్చేయండి.';
export const DEFAULT_NOTES_TE = 'ఒకసారి విక్రయించిన సరుకు 7 రోజులలోపు మాత్రమే మార్చబడును.';

export function tr(lang: AppLang, en: string, te: string): string {
  return lang === 'te' ? te : en;
}

export function resolveCompanyName(name: string | undefined | null, lang: AppLang): string {
  const clean = (name || '').trim();
  if (lang !== 'te') return clean || 'Usha Cement Work';
  if (!clean || clean.toLowerCase() === 'usha cement work' || clean.toLowerCase() === 'ucw billing') {
    return COMPANY_NAME_TE;
  }
  return clean;
}

export function resolveOwnerName(proprietor: string | undefined | null, lang: AppLang): string {
  const clean = (proprietor || '').trim();
  if (lang !== 'te') return clean || 'Sri Hari';
  if (!clean || clean.toLowerCase() === 'sri hari') {
    return OWNER_NAME_TE;
  }
  return clean;
}

export function resolveAddress(address: string | undefined | null, lang: AppLang): string {
  const clean = (address || '').trim();
  if (lang !== 'te') return clean;
  if (!clean || clean.toLowerCase().includes('usha cement work yard')) {
    return DEFAULT_ADDRESS_TE;
  }
  return clean;
}

export function resolveFooterMessage(msg: string | undefined | null, lang: AppLang): string {
  const clean = (msg || '').trim();
  if (lang !== 'te') return clean || 'Thank you for choosing Usha Cement Work! Visit Again.';
  if (
    !clean ||
    clean.toLowerCase().includes('thank you for choosing usha cement work') ||
    clean.toLowerCase().includes('thank you for your business') ||
    clean.toLowerCase().includes('visit again')
  ) {
    return DEFAULT_FOOTER_TE;
  }
  return clean;
}

export function resolveInvoiceNotes(notes: string | undefined | null, lang: AppLang): string {
  const clean = (notes || '').trim();
  if (lang !== 'te') return clean;
  if (!clean || clean.toLowerCase().includes('goods once sold')) {
    return DEFAULT_NOTES_TE;
  }
  return clean;
}

export function resolveCustomerName(name: string | undefined | null, lang: AppLang): string {
  const clean = (name || '').trim();
  if (lang === 'te' && (!clean || clean.toLowerCase() === 'walk-in customer')) {
    return 'వాక్-ఇన్ కస్టమర్';
  }
  return clean || (lang === 'te' ? 'వాక్-ఇన్ కస్టమర్' : 'Walk-in Customer');
}

const PRODUCT_TE_FALLBACK: Record<string, string> = {
  'adjust fan': 'అజస్ట్ ఫ్యాన్',
  darwaja: 'దర్వాజా',
  'kodada darwaja': 'కొడద దర్వాజా',
  'kodada ketikilu': 'కొడద కెటికిలు',
  'machine ventilator': 'మెషిన్ వెంటిలేటర్',
  tulasikota: 'తులసికోట',
  'gajulu bilalu': 'గాజులు బిళ్ళలు',
  'darwaja (rcc door frame)': 'దర్వాజా (సిమెంట్ గుమ్మం)',
  'adjust fan (cement exhaust frame)': 'అజస్ట్ ఫ్యాన్ (వెంటిలేటర్)',
  'carved cement tulasi kota (traditional)': 'సంప్రదాయ సిమెంట్ తులసి కోట',
};

const CATEGORY_TE_FALLBACK: Record<string, string> = {
  'ventilators & fans': 'వెంటిలేటర్లు & ఫ్యాన్లు',
  darwaja: 'దర్వాజా',
  'ketikelu frames': 'కెటికిలు ఫ్రేములు',
  tulasikota: 'తులసికోట',
  'gajulu bilalu': 'గాజులు బిళ్ళలు',
  'gajulu & bilalu': 'గాజులు & బిళ్ళలు',
};

export function resolveProductName(
  input: { productId?: string; productCode?: string; productName?: string; name?: string; nameTe?: string },
  products: Product[],
  lang: AppLang,
): string {
  const rawName = (input.name || input.productName || '').trim();
  if (lang !== 'te') return rawName;

  if (input.nameTe?.trim()) return input.nameTe.trim();

  const match = products.find(
    (p) =>
      (input.productId && p.id === input.productId) ||
      (input.productCode && p.productCode === input.productCode) ||
      (rawName && p.name.toLowerCase() === rawName.toLowerCase()),
  );
  if (match?.nameTe?.trim()) return match.nameTe.trim();

  const fallback = PRODUCT_TE_FALLBACK[rawName.toLowerCase()];
  if (fallback) return fallback;

  return rawName;
}

export function resolveCategoryName(
  categoryName: string,
  categories: Category[],
  lang: AppLang,
): string {
  if (lang !== 'te') return categoryName;
  const found = categories.find(
    (c) => c.name.toLowerCase() === categoryName.trim().toLowerCase(),
  );
  if (found?.nameTe?.trim()) return found.nameTe.trim();
  return CATEGORY_TE_FALLBACK[categoryName.trim().toLowerCase()] || categoryName;
}

const VARIANT_PHRASES: Array<[RegExp, string]> = [
  [/Big Model/gi, 'పెద్ద నమూనా'],
  [/Standard/gi, 'స్టాండర్డ్'],
  [/Heavy/gi, 'హెవీ'],
  [/(\d+)\s*Doors\b/gi, '$1 తలుపులు'],
  [/(\d+)\s*Door\b/gi, '$1 తలుపు'],
  [/inch/gi, 'అంగుళాలు'],
  [/\bin\b/gi, 'అం.'],
  [/(\d+(?:\.\d+|½|⅛)?)\s*ft\b/gi, '$1 అడుగులు'],
];

export function translateVariant(label: string | undefined | null, lang: AppLang): string {
  const clean = (label || '').trim();
  if (!clean || lang !== 'te') return clean;
  let out = clean;
  for (const [pattern, replacement] of VARIANT_PHRASES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function translateUnit(unit: string | undefined | null, lang: AppLang): string {
  const clean = (unit || '').trim();
  if (lang !== 'te') return clean || 'pcs';
  const map: Record<string, string> = {
    piece: 'పీస్',
    pieces: 'పీసులు',
    pcs: 'పీసులు',
    set: 'సెట్',
    slab: 'పలక',
    pillar: 'స్తంభం',
    pole: 'పోల్',
    bag: 'బ్యాగ్',
    roll: 'రోల్',
    unit: 'యూనిట్',
    units: 'యూనిట్లు',
  };
  return map[clean.toLowerCase()] || clean || 'పీసులు';
}

export function translatePaymentMethod(method: string | undefined | null, lang: AppLang): string {
  const clean = (method || '').trim();
  if (lang !== 'te') return clean || 'Cash';
  const map: Record<string, string> = {
    cash: 'నగదు',
    upi: 'యూపీఐ',
    'bank transfer': 'బ్యాంక్ బదిలీ',
    bank: 'బ్యాంక్',
    other: 'ఇతరం',
    unpaid: 'బాకీ',
  };
  return map[clean.toLowerCase()] || clean;
}

export function translateStatus(status: string | undefined | null, lang: AppLang): string {
  const clean = (status || '').trim();
  if (lang !== 'te') return clean;
  const map: Record<string, string> = {
    paid: 'చెల్లించబడింది',
    partial: 'పాక్షికం',
    pending: 'బాకీ ఉంది',
    active: 'యాక్టివ్',
    cancelled: 'రద్దు చేయబడింది',
    refunded: 'రీఫండ్',
    completed: 'పూర్తయింది',
    payment: 'చెల్లింపు',
    refund: 'రీఫండ్',
    authorized: 'అధీకృతం',
    revoked: 'రద్దు చేయబడింది',
    approved: 'ఆమోదించబడింది',
    rejected: 'తిరస్కరించబడింది',
    consumed: 'వినియోగించబడింది',
    sale: 'అమ్మకం',
    restock: 'రీస్టాక్',
    adjustment: 'సవరణ',
    return: 'వాపసు',
    admin: 'అడ్మిన్',
    cashier: 'క్యాషియర్',
    disabled: 'నిలిపివేయబడింది',
    accepted: 'ఆమోదించబడింది',
    income: 'ఆదాయం',
    expense: 'ఖర్చు',
  };
  return map[clean.toLowerCase()] || clean;
}

export function translateGstType(gstType: string | undefined | null, lang: AppLang): string {
  const clean = (gstType || '').trim();
  if (lang !== 'te') return clean;
  if (clean === 'CGST_SGST') return 'సీజీఎస్టీ + ఎస్‌జీఎస్టీ';
  if (clean === 'IGST') return 'ఐజీఎస్టీ';
  if (clean === 'NONE') return 'జీఎస్టీ లేదు';
  return clean;
}
