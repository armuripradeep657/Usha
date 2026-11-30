// Instant English-to-Telugu product name translator & phonetic transliterator
// for cement, precast, hardware, and custom shop product names (works offline).

const EXACT_PHRASES: Record<string, string> = {
  'adjust fan': 'అడ్జస్ట్ ఫ్యాన్',
  'exhaust fan': 'ఎగ్జాస్ట్ ఫ్యాన్',
  'ventilator fan': 'వెంటిలేటర్ ఫ్యాన్',
  'compound wall': 'కాంపౌండ్ వాల్',
  'compound wall slab': 'కాంపౌండ్ వాల్ స్లాబ్',
  'well ring': 'బావి రింగ్',
  'rcc well ring': 'ఆర్.సి.సి బావి రింగ్',
  'septic tank': 'సెప్టిక్ ట్యాంక్',
  'septic ring': 'సెప్టిక్ రింగ్',
  'water tank': 'వాటర్ ట్యాంక్',
  'cattle water tank': 'పశువుల నీటి తొట్టి',
  'flower pot': 'పూల కుండీ',
  'cement pot': 'సిమెంట్ కుండీ',
  'tulasi kota': 'తులసికోట',
  'tulasikota': 'తులసికోట',
  'gajulu bilalu': 'గాజులు బిళ్ళలు',
  'ketikilu frame': 'కెటికిలు ఫ్రేమ్',
  'ketikilu frames': 'కెటికిలు ఫ్రేములు',
  'ketikelu': 'కెటికిలు',
  'ketikilu': 'కెటికిలు',
  'door frame': 'దర్వాజా ఫ్రేమ్',
  'window frame': 'కిటికీ ఫ్రేమ్',
  'cement jali': 'సిమెంట్ జాలీ',
  'paver block': 'పేవర్ బ్లాక్',
  'paver blocks': 'పేవర్ బ్లాక్స్',
  'hollow block': 'హాలో బ్లాక్',
  'solid block': 'సాలిడ్ బ్లాక్',
  'fencing pole': 'ఫెన్సింగ్ పోల్',
  'cement pole': 'సిమెంట్ పోల్',
  'cement pillar': 'సిమెంట్ పిల్లర్',
  'cement slab': 'సిమెంట్ స్లాబ్',
  'selupu ralu': 'సెలుపు రాళ్ళు',
  'bore cover': 'బోర్ కవర్',
  'manhole cover': 'మ్యాన్‌హోల్ కవర్',
  'drain cover': 'డ్రైన్ కవర్',
  'cement bench': 'సిమెంట్ బెంచ్',
  'cement pipe': 'సిమెంట్ పైప్',
  'rcc pipe': 'ఆర్.సి.సి పైప్',
  'goalm': 'గోళం',
  'golam': 'గోళం',
  'gollam': 'గోళం',
};

const WORD_DICTIONARY: Record<string, string> = {
  cement: 'సిమెంట్',
  precast: 'ప్రీకాస్ట్',
  concrete: 'కాంక్రీట్',
  rcc: 'ఆర్.సి.సి',
  darwaja: 'దర్వాజా',
  door: 'తలుపు',
  window: 'కిటికీ',
  frame: 'ఫ్రేమ్',
  frames: 'ఫ్రేములు',
  ventilator: 'వెంటిలేటర్',
  ventilators: 'వెంటిలేటర్లు',
  fan: 'ఫ్యాన్',
  fans: 'ఫ్యాన్లు',
  adjust: 'అడ్జస్ట్',
  exhaust: 'ఎగ్జాస్ట్',
  tulasikota: 'తులసికోట',
  tulasi: 'తులసి',
  kota: 'కోట',
  gajulu: 'గాజులు',
  bilalu: 'బిళ్ళలు',
  billa: 'బిళ్ళ',
  ketikilu: 'కెటికిలు',
  ketikelu: 'కెటికిలు',
  ring: 'రింగ్',
  rings: 'రింగులు',
  well: 'బావి',
  septic: 'సెప్టిక్',
  tank: 'ట్యాంక్',
  water: 'నీటి',
  slab: 'స్లాబ్',
  slabs: 'స్లాబ్‌లు',
  pillar: 'పిల్లర్',
  pillars: 'పిల్లర్లు',
  pole: 'పోల్',
  poles: 'పోల్స్',
  post: 'పోస్ట్',
  wall: 'వాల్',
  compound: 'కాంపౌండ్',
  jali: 'జాలీ',
  jaali: 'జాలీ',
  block: 'బ్లాక్',
  blocks: 'బ్లాక్స్',
  brick: 'ఇటుక',
  bricks: 'ఇటుకలు',
  paver: 'పేవర్',
  pavers: 'పేవర్స్',
  pot: 'కుండీ',
  pots: 'కుండీలు',
  flower: 'పూల',
  pipe: 'పైప్',
  pipes: 'పైపులు',
  cover: 'కవర్',
  lid: 'మూత',
  cap: 'క్యాప్',
  gate: 'గేట్',
  grill: 'గ్రిల్',
  mesh: 'మెష్',
  bench: 'బెంచ్',
  stand: 'స్టాండ్',
  base: 'బేస్',
  box: 'బాక్స్',
  tray: 'ట్రే',
  stone: 'రాయి',
  ralu: 'రాళ్ళు',
  sand: 'ఇసుక',
  gravel: 'కంకర',
  big: 'పెద్ద',
  large: 'పెద్ద',
  small: 'చిన్న',
  medium: 'మీడియం',
  mini: 'మినీ',
  heavy: 'హెవీ',
  light: 'లైట్',
  standard: 'స్టాండర్డ్',
  plain: 'ప్లెయిన్',
  design: 'డిజైన్',
  designer: 'డిజైనర్',
  fancy: 'ఫ్యాన్సీ',
  round: 'రౌండ్',
  square: 'చతురస్రం',
  long: 'పొడవు',
  short: 'చిన్న',
  double: 'డబుల్',
  single: 'సింగిల్',
  new: 'కొత్త',
  special: 'స్పెషల్',
  super: 'సూపర్',
  goalm: 'గోళం',
  golam: 'గోళం',
  gollam: 'గోళం',
  piece: 'పీస్',
  set: 'సెట్',
  pair: 'జత',
  bag: 'బస్తా',
  ft: 'అడుగులు',
  feet: 'అడుగులు',
  inch: 'అంగుళం',
};

const CONSONANTS: Array<[string, string]> = [
  ['ksh', 'క్ష'],
  ['chh', 'ఛ'],
  ['shh', 'ష'],
  ['kh', 'ఖ'],
  ['gh', 'ఘ'],
  ['ch', 'చ'],
  ['jh', 'ఝ'],
  ['th', 'త'],
  ['dh', 'ధ'],
  ['ph', 'ఫ'],
  ['bh', 'భ'],
  ['sh', 'ష'],
  ['ng', 'ంగ'],
  ['nj', 'ంజ'],
  ['k', 'క'],
  ['g', 'గ'],
  ['c', 'క'],
  ['j', 'జ'],
  ['t', 'ట'],
  ['d', 'డ'],
  ['n', 'న'],
  ['p', 'ప'],
  ['f', 'ఫ'],
  ['b', 'బ'],
  ['m', 'మ'],
  ['y', 'య'],
  ['r', 'ర'],
  ['l', 'ల'],
  ['v', 'వ'],
  ['w', 'వ'],
  ['s', 'స'],
  ['h', 'హ'],
  ['z', 'జ'],
  ['q', 'క'],
  ['x', 'క్స్'],
];

const VOWELS_STANDALONE: Array<[string, string]> = [
  ['aa', 'ఆ'],
  ['ee', 'ఈ'],
  ['oo', 'ఊ'],
  ['oa', 'ఓ'],
  ['ai', 'ఐ'],
  ['au', 'ఔ'],
  ['ou', 'ఔ'],
  ['a', 'అ'],
  ['i', 'ఇ'],
  ['u', 'ఉ'],
  ['e', 'ఎ'],
  ['o', 'ఒ'],
];

const VOWEL_SIGNS: Array<[string, string]> = [
  ['aa', 'ా'],
  ['ee', 'ీ'],
  ['oo', 'ూ'],
  ['oa', 'ో'],
  ['ai', 'ై'],
  ['au', 'ౌ'],
  ['ou', 'ౌ'],
  ['a', ''],
  ['i', 'ి'],
  ['u', 'ు'],
  ['e', 'ె'],
  ['o', 'ొ'],
];

function transliterateWordToTelugu(rawWord: string): string {
  const word = rawWord.toLowerCase();
  if (!/^[a-z]+$/.test(word)) return rawWord;
  if (WORD_DICTIONARY[word]) return WORD_DICTIONARY[word];

  let i = 0;
  let out = '';

  while (i < word.length) {
    // Check consonant
    let matchedCons: [string, string] | null = null;
    for (const entry of CONSONANTS) {
      if (word.startsWith(entry[0], i)) {
        matchedCons = entry;
        break;
      }
    }

    if (matchedCons) {
      const [cKey, cTel] = matchedCons;
      i += cKey.length;

      // Check following vowel sign
      let matchedVowel: [string, string] | null = null;
      for (const vEntry of VOWEL_SIGNS) {
        if (word.startsWith(vEntry[0], i)) {
          matchedVowel = vEntry;
          break;
        }
      }

      if (matchedVowel) {
        out += cTel + matchedVowel[1];
        i += matchedVowel[0].length;
      } else if (i < word.length) {
        // Consonant cluster or medial consonant without vowel -> virama
        out += cTel + '్';
      } else {
        // Word-ending consonant in Telugu commonly carries inherent vowel or virama;
        // 'm', 'n', 'r', 'l', 's', 't', 'k', 'p' sound cleaner with virama or inherent 'u'
        out += cTel + '్';
      }
      continue;
    }

    // Standalone vowel
    let matchedStandalone: [string, string] | null = null;
    for (const vEntry of VOWELS_STANDALONE) {
      if (word.startsWith(vEntry[0], i)) {
        matchedStandalone = vEntry;
        break;
      }
    }

    if (matchedStandalone) {
      out += matchedStandalone[1];
      i += matchedStandalone[0].length;
      continue;
    }

    out += word[i];
    i += 1;
  }

  return out;
}

/**
 * Translates an English product name into Telugu using domain dictionary + phonetic transliteration.
 * Works instantaneously and offline with zero API dependency.
 */
export function translateProductNameToTelugu(englishName: string): string {
  const trimmed = englishName.trim();
  if (!trimmed) return '';

  // Already contains Telugu characters
  if (/[\u0C00-\u0C7F]/.test(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (EXACT_PHRASES[lower]) return EXACT_PHRASES[lower];

  // Replace known multi-word phrases first, then translate remaining words
  let working = lower;
  const sortedPhrases = Object.keys(EXACT_PHRASES).sort((a, b) => b.length - a.length);
  for (const phrase of sortedPhrases) {
    if (phrase.includes(' ') && working.includes(phrase)) {
      working = working.replace(new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), EXACT_PHRASES[phrase]);
    }
  }

  return working
    .split(/(\s+|[()\-/,&+]+)/)
    .map((part) => {
      if (!part || /^[\s()\-/,&+]+$/.test(part) || /[\u0C00-\u0C7F]/.test(part)) {
        return part;
      }
      return transliterateWordToTelugu(part);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}
