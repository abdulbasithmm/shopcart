import type { DigitalProduct, Product } from '../types';

export interface ParsedSearchIntent {
  rawQuery: string;
  cleanedKeywords: string[];
  expandedTerms: string[];
  maxPrice?: number;
  minPrice?: number;
  preferDigital?: boolean;
  preferBestRated?: boolean;
  preferBudget?: boolean;
  preferOffers?: boolean;
  categoryHint?: string;
}

export interface SmartSearchResult {
  physical: Product[];
  digital: DigitalProduct[];
  intent: ParsedSearchIntent;
  suggestedQueries: string[];
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'for',
  'of',
  'in',
  'on',
  'to',
  'with',
  'and',
  'or',
  'is',
  'are',
  'me',
  'my',
  'i',
  'want',
  'need',
  'show',
  'find',
  'buy',
  'get',
  'please',
  'looking',
  'search',
  'good',
  'best',
  'top',
  'under',
  'below',
  'less',
  'than',
  'above',
  'over',
  'between',
  'around',
  'rs',
  'inr',
  'rupees',
  'price',
  'range',
  'product',
  'products',
  'item',
  'items',
  'do',
  'does',
  'did',
  'you',
  'your',
  'have',
  'has',
  'had',
  'can',
  'could',
  'would',
  'should',
  'will',
  'what',
  'which',
  'where',
  'when',
  'how',
  'any',
  'some',
  'there',
  'here',
  'this',
  'that',
  'these',
  'those',
  'about',
  'from',
  'into',
  'available',
  'availability',
  'sell',
  'selling',
  'stock',
  'store',
  'shopcart',
  'give',
  'tell',
  'suggest',
  'recommend',
  'compare',
  'versus',
  'vs',
  'difference',
  'better',
  'hello',
  'hi',
  'hey',
  // Common Manglish & conversational filler words (never treat as required product keywords)
  'enikku',
  'enikk',
  'enik',
  'nalla',
  'oru',
  'cheyyamo',
  'cheyyam',
  'cheyyan',
  'parayamo',
  'parayoo',
  'parayu',
  'kanikko',
  'kanikku',
  'kanikkamo',
  'venam',
  'vendam',
  'undo',
  'undoo',
  'ethanu',
  'ethaanu',
  'nallathu',
  'ettavum',
  'vila',
  'kuranja',
  'thazhe',
  'vare',
  'pls',
  'plz',
  'bro',
  'sir',
  'one',
  'ones',
  'option',
  'options',
  'alternative',
  'alternatives',
  'cheaper',
  'similar',
]);

const SYNONYM_GROUPS: string[][] = [
  ['headphone', 'headphones', 'headset', 'earphone', 'earphones', 'earbud', 'earbuds', 'tws', 'audio', 'pods', 'airpods'],
  ['mobile', 'phone', 'smartphone', 'cellphone', 'handset'],
  ['laptop', 'notebook', 'macbook', 'computer', 'pc'],
  ['watch', 'smartwatch', 'timepiece', 'wrist', 'band', 'tracker'],
  ['powerbank', 'power', 'charger', 'battery', 'charging'],
  ['shoe', 'shoes', 'sneaker', 'sneakers', 'footwear', 'runner', 'boots'],
  ['shirt', 'tshirt', 'tee', 'tees', 'top', 'apparel', 'clothing', 'fashion', 'wear'],
  ['jacket', 'coat', 'hoodie', 'sweater', 'winter'],
  ['camera', 'cam', 'actioncam', 'vlog', 'gimbal', 'photo'],
  ['speaker', 'soundbar', 'bluetooth', 'boombox'],
  ['gaming', 'game', 'gamer', 'controller', 'console', 'ps5', 'joystick'],
  ['skincare', 'serum', 'cream', 'glow', 'beauty', 'cosmetic', 'face'],
  [
    'kitchen',
    'cookware',
    'blender',
    'cooker',
    'home',
    'decor',
    'lamp',
    'chair',
    'mop',
    'sponge',
    'cleaning',
    'clean',
    'foldable',
    'foltable',
    'jar',
    'jars',
    'container',
    'containers',
    'storage',
    'organizer',
    'household',
    'utensil',
    'utensils',
  ],
  ['bag', 'backpack', 'luggage', 'pouch', 'travel'],
  ['ebook', 'ebooks', 'book', 'books', 'pdf', 'epub', 'guide', 'playbook', 'handbook'],
  ['template', 'templates', 'notion', 'figma', 'kit', 'pack', 'canva', 'dashboard', 'ui'],
  ['course', 'courses', 'masterclass', 'tutorial', 'class', 'video', 'training', 'learn'],
  ['software', 'app', 'utility', 'tool', 'desktop', 'plugin', 'download', 'digital'],
  ['fitness', 'sport', 'sports', 'gym', 'workout'],
  ['baby', 'kids', 'child', 'toy', 'toys'],
  ['pet', 'dog', 'cat', 'pets'],
  ['car', 'bike', 'auto', 'automotive'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    SYNONYM_LOOKUP.set(term, group);
  }
}

const COMMON_MISSPELLINGS: Record<string, string> = {
  headfones: 'headphones',
  hedphones: 'headphones',
  earbudz: 'earbuds',
  earfones: 'earphones',
  smrtwatch: 'smartwatch',
  smartwtch: 'smartwatch',
  blutooth: 'bluetooth',
  bluethooth: 'bluetooth',
  laptp: 'laptop',
  moblie: 'mobile',
  fashon: 'fashion',
  electroncs: 'electronics',
  elctronics: 'electronics',
  templat: 'template',
  templets: 'templates',
  cors: 'course',
  corse: 'course',
  ebuk: 'ebook',
  softwre: 'software',
  powrbank: 'powerbank',
  speker: 'speaker',
  gamin: 'gaming',
  butey: 'beauty',
  kichen: 'kitchen',
  foldable: 'foltable',
  foldble: 'foltable',
  contaner: 'containers',
  containr: 'containers',
  adukkala: 'kitchen',
  veedu: 'home',
  pathram: 'containers',
  jarukal: 'jars',
};

const MALAYALAM_TERM_MAP: Array<[RegExp, string]> = [
  [/കിച്ചൻ|കിച്ചൺ|അടുക്കള/gi, ' kitchen '],
  [/ഹോം|വീട്|വീട്ടിലെ/gi, ' home '],
  [/ക്ലീനിംഗ്|വൃത്തിയാക്കാൻ|തുടക്കാൻ|മോപ്പ്|മോപ്/gi, ' mop cleaning '],
  [/ഫോൾഡബിൾ|മടക്കാവുന്ന/gi, ' foldable foltable '],
  [/ജാർ|ജാറുകൾ|കണ്ടെയ്നർ|കണ്ടെയ്നറുകൾ|പാത്രം|പാത്രങ്ങൾ|സ്റ്റോറേജ്/gi, ' jars containers storage '],
  [/ഡിജിറ്റൽ/gi, ' digital '],
  [/ഇബുക്ക്|ബുക്ക്/gi, ' ebook '],
  [/ടെംപ്ലേറ്റ്/gi, ' template '],
  [/കോഴ്സ്/gi, ' course '],
  [/വാച്ച്|സ്മാർട്ട്\s*വാച്ച്/gi, ' watch '],
  [/ഹെഡ്ഫോൺ|ഇയർബഡ്/gi, ' headphones '],
  [/മൊബൈൽ|ഫോൺ/gi, ' mobile '],
  [/ലാപ്ടോപ്പ്/gi, ' laptop '],
  [/ഷൂ|ചെരുപ്പ്/gi, ' shoes '],
  [/ബാഗ്/gi, ' bag '],
  [/ഫാഷൻ|വസ്ത്രം/gi, ' fashion '],
  [/ബ്യൂട്ടി|സ്കിൻകെയർ/gi, ' beauty '],
  [/ഇലക്ട്രോണിക്സ്/gi, ' electronics '],
];

const CATEGORY_HINT_RULES: Array<{ hint: string; pattern: RegExp }> = [
  {
    hint: 'Home & Kitchen',
    pattern:
      /\b(kitchen|home|cookware|mop|cleaning|clean|jar|jars|container|containers|storage|organizer|household|utensils?|decor|lamp)\b/i,
  },
  {
    hint: 'Electronics',
    pattern:
      /\b(electronics|headphones?|earbuds?|earphones?|smartwatch|watch|mobile|phone|laptop|speaker|charger|powerbank|camera|gaming)\b/i,
  },
  {
    hint: 'Fashion',
    pattern: /\b(fashion|clothing|shirt|tshirt|shoes?|sneakers?|jacket|hoodie|bag|backpack|wear)\b/i,
  },
  {
    hint: 'Beauty',
    pattern: /\b(beauty|skincare|serum|cream|cosmetic|makeup)\b/i,
  },
  {
    hint: 'Sports',
    pattern: /\b(sports?|fitness|gym|workout)\b/i,
  },
];

function parseCompactNumber(raw: string): number {
  const clean = raw.toLowerCase().replace(/[,₹\s]/g, '');
  if (clean.endsWith('k')) {
    const num = parseFloat(clean.slice(0, -1));
    return Number.isFinite(num) ? Math.round(num * 1000) : NaN;
  }
  const num = parseFloat(clean);
  return Number.isFinite(num) ? Math.round(num) : NaN;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 3;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function parseNaturalLanguageQuery(rawQuery: string): ParsedSearchIntent {
  const trimmed = String(rawQuery || '').trim();
  let normalizedQuery = trimmed;
  for (const [pattern, replacement] of MALAYALAM_TERM_MAP) {
    normalizedQuery = normalizedQuery.replace(pattern, replacement);
  }
  const lower = normalizedQuery.toLowerCase();

  let maxPrice: number | undefined;
  let minPrice: number | undefined;

  // Match "between 500 and 2000" or "500 to 2000"
  const rangeMatch = lower.match(
    /(?:between|from)?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,.]*k?)\s*(?:and|to|-)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,.]*k?)/i
  );
  if (rangeMatch) {
    const p1 = parseCompactNumber(rangeMatch[1]);
    const p2 = parseCompactNumber(rangeMatch[2]);
    if (Number.isFinite(p1) && Number.isFinite(p2) && p2 >= p1 && p2 >= 50) {
      minPrice = p1;
      maxPrice = p2;
    }
  }

  // Match "under ₹2000", "below 2k", "less than 1500", "< 3000", "budget 500", "within 500"
  if (maxPrice === undefined) {
    const underMatch = lower.match(
      /(?:under|below|within|less\s+than|upto|up\s+to|max|budget|<=|<|ബജറ്റ്)\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,.]*k?)/i
    );
    if (underMatch) {
      const val = parseCompactNumber(underMatch[1]);
      if (Number.isFinite(val) && val > 0) maxPrice = val;
    }
  }

  // Match Malayalam / Manglish post-number budget ("₹500-ൽ താഴെ", "500 രൂപയ്ക്ക് താഴെ", "500il thazhe", "500 vare")
  if (maxPrice === undefined) {
    const mlUnderMatch = trimmed.match(
      /(?:₹|rs\.?|inr)?\s*(\d[\d,.]*k?)\s*(?:രൂപ(?:യ്ക്ക്|യിൽ|യ്ക്കു|ക്ക്)?\s*|-\s*ൽ\s*|ൽ\s*|ന്\s*|il\s*|inu\s*|roopa(?:ykku|kk)?\s*)?(?:താഴെ|വരെ|thazhe|thaze|vare|budget|ബജറ്റ്)/i
    );
    if (mlUnderMatch) {
      const val = parseCompactNumber(mlUnderMatch[1]);
      if (Number.isFinite(val) && val > 0) maxPrice = val;
    }
  }

  // Match "above ₹1000", "over 500", "more than 2k"
  if (minPrice === undefined) {
    const aboveMatch = lower.match(
      /(?:above|over|more\s+than|min|>=|>)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,.]*k?)/i
    );
    if (aboveMatch) {
      const val = parseCompactNumber(aboveMatch[1]);
      if (Number.isFinite(val) && val > 0) minPrice = val;
    }
  }

  const preferDigital = /\b(digital|ebook|ebooks|template|templates|course|courses|software|pdf|notion|figma|download)\b/i.test(
    lower
  );
  const preferBestRated =
    /\b(best|top|popular|highest|rated|premium|recommended|nallathu|ettavum)\b/i.test(lower) ||
    /മികച്ച|ഏറ്റവും\s*നല്ല/i.test(trimmed);
  const preferBudget =
    /\b(cheap|cheaper|budget|affordable|low\s+price|value|kuranja)\b/i.test(lower) ||
    /വില\s*കുറഞ്ഞ|കുറഞ്ഞ\s*വില/i.test(trimmed);
  const preferOffers =
    /\b(offer|offers|deal|deals|discount|sale|save)\b/i.test(lower) ||
    /ഡിസ്കൗണ്ട്|ഓഫർ/i.test(trimmed);

  let categoryHint: string | undefined;
  for (const rule of CATEGORY_HINT_RULES) {
    if (rule.pattern.test(lower)) {
      categoryHint = rule.hint;
      break;
    }
  }

  // Strip price clauses and non-Latin script before tokenizing English keywords
  const textWithoutPrices = lower
    .replace(
      /(?:between|from|under|below|within|less\s+than|upto|up\s+to|above|over|more\s+than|budget|max|min)\s*(?:of|is|:)?\s*(?:₹|rs\.?|inr)?\s*\d[\d,.]*k?(?:\s*(?:and|to|-)\s*(?:₹|rs\.?|inr)?\s*\d[\d,.]*k?)?/gi,
      ' '
    )
    .replace(/[\u0D00-\u0D7F]/g, ' ')
    .replace(/[₹$,?!.;:()[\]{}"'\-]/g, ' ');

  const rawTokens = textWithoutPrices
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t));

  const cleanedKeywords: string[] = [];
  const expandedSet = new Set<string>();

  for (const token of rawTokens) {
    const corrected = COMMON_MISSPELLINGS[token] || token;
    if (STOP_WORDS.has(corrected)) continue;
    if (!cleanedKeywords.includes(corrected)) {
      cleanedKeywords.push(corrected);
    }
    expandedSet.add(corrected);

    // Add singular/plural root
    if (corrected.endsWith('s') && corrected.length > 3) {
      expandedSet.add(corrected.slice(0, -1));
    }
    const synonyms = SYNONYM_LOOKUP.get(corrected);
    if (synonyms) {
      for (const s of synonyms) expandedSet.add(s);
    }
  }

  return {
    rawQuery: trimmed,
    cleanedKeywords,
    expandedTerms: Array.from(expandedSet),
    maxPrice,
    minPrice,
    preferDigital,
    preferBestRated,
    preferBudget,
    preferOffers,
    categoryHint,
  };
}

function tokenMatchesField(term: string, fieldLower: string, fieldWords: string[]): number {
  if (!term || !fieldLower) return 0;
  if (fieldWords.includes(term)) return 1.0;
  if (term.length >= 4 && fieldLower.includes(term)) return 0.9;
  if (term.length >= 4) {
    for (const w of fieldWords) {
      if (w.length >= 4 && Math.abs(w.length - term.length) <= 2) {
        const dist = levenshteinDistance(term, w);
        if (dist === 1) return 0.72;
        if (dist === 2 && term.length >= 6) return 0.45;
      }
    }
  }
  return 0;
}

function scorePhysicalProduct(product: Product, intent: ParsedSearchIntent): number {
  if (intent.maxPrice !== undefined && product.price > intent.maxPrice) return -1;
  if (intent.minPrice !== undefined && product.price < intent.minPrice) return -1;

  // If user gave only price/sort filter (e.g. "best under ₹500"), match all within budget
  if (intent.cleanedKeywords.length === 0) {
    let base = 10;
    if (intent.preferBestRated && product.reviewsCount > 0) base += (product.rating || 0) * 3;
    if (intent.preferOffers && product.originalPrice > product.price) base += 12;
    if (product.isBestSeller) base += 5;
    if (product.isFeatured) base += 3;
    if (product.inStock) base += 4;
    return base;
  }

  const nameLower = (product.name || '').toLowerCase();
  const brandLower = (product.brand || '').toLowerCase();
  const catLower = (product.category || '').toLowerCase();
  const descLower = `${product.shortDescription || ''} ${product.fullDescription || ''}`.toLowerCase();
  const tagsLower = `${(product.tags || []).join(' ')} ${(product.features || []).join(' ')} ${product.sku || ''}`.toLowerCase();

  const nameWords = nameLower.split(/[^a-z0-9]+/).filter(Boolean);
  const allWords = `${nameLower} ${brandLower} ${catLower} ${tagsLower}`.split(/[^a-z0-9]+/).filter(Boolean);
  const descWords = descLower.split(/[^a-z0-9]+/).filter(Boolean);

  let score = 0;
  let matchedDirectKeywords = 0;

  for (const kw of intent.cleanedKeywords) {
    let kwBest = 0;
    const nameHit = tokenMatchesField(kw, nameLower, nameWords);
    if (nameHit > 0) kwBest = Math.max(kwBest, nameHit * 18);

    const catHit = tokenMatchesField(kw, catLower, catLower.split(/[^a-z0-9]+/));
    if (catHit > 0) kwBest = Math.max(kwBest, catHit * 12);

    const brandHit = tokenMatchesField(kw, brandLower, brandLower.split(/[^a-z0-9]+/));
    if (brandHit > 0) kwBest = Math.max(kwBest, brandHit * 12);

    const tagHit = tokenMatchesField(kw, tagsLower, allWords);
    if (tagHit > 0) kwBest = Math.max(kwBest, tagHit * 9);

    if (descWords.includes(kw) || (kw.length >= 5 && descLower.includes(kw))) {
      kwBest = Math.max(kwBest, 6);
    }

    // Synonym fallback if direct keyword didn't match strongly
    if (kwBest < 6) {
      const syns = SYNONYM_LOOKUP.get(kw) || [];
      for (const syn of syns) {
        if (syn === kw) continue;
        if (nameLower.includes(syn)) kwBest = Math.max(kwBest, 11);
        else if (catLower.includes(syn) || tagsLower.includes(syn)) kwBest = Math.max(kwBest, 8);
        else if (descLower.includes(syn)) kwBest = Math.max(kwBest, 4);
      }
    }

    if (kwBest > 0) matchedDirectKeywords++;
    score += kwBest;
  }

  if (matchedDirectKeywords === 0) return 0;

  // Boost multi-keyword completeness
  if (matchedDirectKeywords === intent.cleanedKeywords.length) {
    score += 10;
  }
  if (product.inStock) score += 3;
  if (intent.preferBestRated) score += (product.rating || 4) * 2;
  if (intent.preferOffers && product.originalPrice > product.price) score += 8;

  return score;
}

function scoreDigitalProduct(product: DigitalProduct, intent: ParsedSearchIntent): number {
  if (intent.maxPrice !== undefined && product.price > intent.maxPrice) return -1;
  if (intent.minPrice !== undefined && product.price < intent.minPrice) return -1;

  if (intent.cleanedKeywords.length === 0) {
    if (!intent.preferDigital && intent.maxPrice === undefined && intent.minPrice === undefined) {
      return 0;
    }
    return intent.preferDigital ? 18 : 8;
  }

  const titleLower = (product.title || '').toLowerCase();
  const catLower = (product.categoryName || '').toLowerCase();
  const metaLower = `${product.fileFormat || ''} ${product.tagline || ''} ${product.compatibility || ''}`.toLowerCase();
  const descLower = `${product.shortDescription || ''} ${product.fullDescription || ''}`.toLowerCase();

  const titleWords = titleLower.split(/[^a-z0-9]+/).filter(Boolean);
  const allWords = `${titleLower} ${catLower} ${metaLower}`.split(/[^a-z0-9]+/).filter(Boolean);
  const descWords = descLower.split(/[^a-z0-9]+/).filter(Boolean);

  let score = 0;
  let matchedDirect = 0;

  for (const kw of intent.cleanedKeywords) {
    let kwBest = 0;
    const titleHit = tokenMatchesField(kw, titleLower, titleWords);
    if (titleHit > 0) kwBest = Math.max(kwBest, titleHit * 18);

    const catHit = tokenMatchesField(kw, catLower, catLower.split(/[^a-z0-9]+/));
    if (catHit > 0) kwBest = Math.max(kwBest, catHit * 14);

    const metaHit = tokenMatchesField(kw, metaLower, allWords);
    if (metaHit > 0) kwBest = Math.max(kwBest, metaHit * 10);

    if (descWords.includes(kw) || (kw.length >= 5 && descLower.includes(kw))) {
      kwBest = Math.max(kwBest, 6);
    }

    if (kwBest < 6) {
      const syns = SYNONYM_LOOKUP.get(kw) || [];
      for (const syn of syns) {
        if (syn === kw) continue;
        if (titleLower.includes(syn) || catLower.includes(syn)) kwBest = Math.max(kwBest, 10);
        else if (metaLower.includes(syn) || descLower.includes(syn)) kwBest = Math.max(kwBest, 6);
      }
    }

    if (kwBest > 0) matchedDirect++;
    score += kwBest;
  }

  if (matchedDirect === 0) return 0;
  if (intent.preferDigital) score += 8;
  if (product.isFeatured) score += 3;
  return score;
}

export function buildSuggestedQueries(
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[]
): string[] {
  const categories = Array.from(
    new Set(physicalProducts.map((p) => p.category).filter(Boolean))
  ).slice(0, 3);

  const suggestions: string[] = [];
  if (categories[0]) suggestions.push(`Best ${categories[0]} under ₹2000`);
  if (categories[1]) suggestions.push(`${categories[1]} deals`);
  if (digitalProducts.length > 0) {
    suggestions.push('Digital templates & eBooks under ₹1000');
  }
  suggestions.push('Headphones under ₹2000', 'Smartwatch', 'Gaming accessories');

  return Array.from(new Set(suggestions)).slice(0, 5);
}

export function runSmartCatalogSearch(
  rawQuery: string,
  physicalProducts: Product[],
  digitalProducts: DigitalProduct[],
  options?: { category?: string; limitPhysical?: number; limitDigital?: number }
): SmartSearchResult {
  const intent = parseNaturalLanguageQuery(rawQuery);
  const categoryFilter =
    options?.category && options.category !== 'all' ? options.category.trim().toLowerCase() : '';

  const scoredPhysical = physicalProducts
    .filter((p) => {
      if (!categoryFilter) return true;
      return String(p.category || '').trim().toLowerCase() === categoryFilter;
    })
    .map((p) => ({ item: p, score: scorePhysicalProduct(p, intent) }))
    .filter((entry) => entry.score > 0);

  scoredPhysical.sort((a, b) => {
    if (intent.preferBudget && b.score === a.score) return a.item.price - b.item.price;
    if (b.score !== a.score) return b.score - a.score;
    return (b.item.rating || 0) - (a.item.rating || 0);
  });

  const scoredDigital = digitalProducts
    .filter((d) => d.isActive !== false)
    .map((d) => ({ item: d, score: scoreDigitalProduct(d, intent) }))
    .filter((entry) => entry.score > 0);

  scoredDigital.sort((a, b) => {
    if (intent.preferBudget && b.score === a.score) return a.item.price - b.item.price;
    return b.score - a.score;
  });

  return {
    physical: scoredPhysical
      .slice(0, options?.limitPhysical ?? 12)
      .map((entry) => entry.item),
    digital: scoredDigital
      .slice(0, options?.limitDigital ?? 6)
      .map((entry) => entry.item),
    intent,
    suggestedQueries: buildSuggestedQueries(physicalProducts, digitalProducts),
  };
}
