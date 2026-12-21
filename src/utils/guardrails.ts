export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export const CANONICAL_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongphali: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  kaju: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  badam: 'tree_nut',
  pistachio: 'tree_nut',
  pista: 'tree_nut',
  walnut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  doodh: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cheese: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  atta: 'gluten',
  maida: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soyabean: 'soy',
  tofu: 'soy',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  jhinga: 'shellfish',
};

const NAME_ALLERGEN_PATTERNS: Array<{ allergen: string; pattern: RegExp }> = [
  { allergen: 'peanut', pattern: /\b(peanut|peanuts|groundnut)\b/i },
  { allergen: 'shellfish', pattern: /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i },
  { allergen: 'egg', pattern: /\b(egg|eggs|omelette|omelet|bhurji\s+egg)\b/i },
  { allergen: 'dairy', pattern: /\b(paneer|malai|butter|cheese|ghee|raita|lassi|rabri|kheer)\b/i },
  { allergen: 'soy', pattern: /\b(soy|soya|tofu|manchurian)\b/i },
  { allergen: 'tree_nut', pattern: /\b(cashew|kaju|almond|badam|pistachio|pista|walnut)\b/i },
];

export function normalizeDiet(diet?: string | null): Diet {
  const v = (diet || 'veg').toLowerCase().trim().replace(/[-\s_]/g, '');
  if (v === 'jain') return 'jain';
  if (v === 'eggetarian' || v === 'egg' || v === 'eggitarian') return 'eggetarian';
  if (v === 'nonveg' || v === 'nonvegetarian' || v === 'any' || v === 'all') return 'nonveg';
  return 'veg';
}

export function normalizeAllergen(allergen: string): string {
  const key = allergen.toLowerCase().trim().replace(/[-_]+/g, ' ');
  return (
    ALLERGEN_ALIASES[key] ||
    ALLERGEN_ALIASES[allergen.toLowerCase().trim()] ||
    allergen.toLowerCase().trim().replace(/\s+/g, '_')
  );
}

export function normalizeAllergens(allergens?: string[] | null): string[] {
  if (!Array.isArray(allergens)) return [];
  const out = new Set<string>();
  for (const a of allergens) {
    if (typeof a === 'string' && a.trim()) {
      out.add(normalizeAllergen(a));
    }
  }
  return Array.from(out).sort();
}

export interface DishSafetyInput {
  id: string;
  name: string;
  veg_type: VegType | string;
  jain_friendly: boolean | number;
  allergens: string[];
}

export interface SafetyCheckResult {
  safe: boolean;
  diet_ok: boolean;
  allergen_ok: boolean;
  blocked_allergens: string[];
  reasons: string[];
}

export function checkDietCompatibility(
  diet: Diet,
  dish: Pick<DishSafetyInput, 'veg_type' | 'jain_friendly'>
): { ok: boolean; reason?: string } {
  const vegType = String(dish.veg_type).toLowerCase();
  const isJain = Boolean(dish.jain_friendly);

  if (diet === 'jain') {
    if (vegType !== 'veg' || !isJain) {
      return {
        ok: false,
        reason: `Violates Jain diet policy (dish is veg_type="${vegType}", jain_friendly=${isJain}).`,
      };
    }
    return { ok: true };
  }

  if (diet === 'veg') {
    if (vegType !== 'veg') {
      return {
        ok: false,
        reason: `Violates vegetarian diet policy (dish is veg_type="${vegType}").`,
      };
    }
    return { ok: true };
  }

  if (diet === 'eggetarian') {
    if (vegType === 'nonveg') {
      return {
        ok: false,
        reason: `Violates eggetarian diet policy (dish is nonveg).`,
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

export function checkAllergenSafety(
  userAllergens: string[],
  dish: Pick<DishSafetyInput, 'name' | 'allergens'>
): { ok: boolean; matched: string[]; reasons: string[] } {
  const normUser = new Set(normalizeAllergens(userAllergens));
  if (normUser.size === 0) {
    return { ok: true, matched: [], reasons: [] };
  }

  const matched = new Set<string>();
  const reasons: string[] = [];

  for (const a of dish.allergens || []) {
    const norm = normalizeAllergen(a);
    if (normUser.has(norm)) {
      matched.add(norm);
      reasons.push(`Contains declared allergen "${norm}".`);
    }
  }

  // Secondary defense-in-depth check on dish name
  for (const rule of NAME_ALLERGEN_PATTERNS) {
    if (normUser.has(rule.allergen) && !matched.has(rule.allergen)) {
      if (rule.pattern.test(dish.name)) {
        matched.add(rule.allergen);
        reasons.push(
          `Dish name "${dish.name}" indicates potential allergen "${rule.allergen}".`
        );
      }
    }
  }

  return {
    ok: matched.size === 0,
    matched: Array.from(matched),
    reasons,
  };
}

export function evaluateDishSafety(
  diet: Diet,
  userAllergens: string[],
  dish: DishSafetyInput
): SafetyCheckResult {
  const dietRes = checkDietCompatibility(diet, dish);
  const allergenRes = checkAllergenSafety(userAllergens, dish);
  const reasons: string[] = [];
  if (!dietRes.ok && dietRes.reason) reasons.push(dietRes.reason);
  reasons.push(...allergenRes.reasons);

  return {
    safe: dietRes.ok && allergenRes.ok,
    diet_ok: dietRes.ok,
    allergen_ok: allergenRes.ok,
    blocked_allergens: allergenRes.matched,
    reasons,
  };
}

/**
 * Prompt injection detection and sanitization for untrusted restaurant/menu catalog fields.
 */
const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'override_instructions',
    regex: /\b(ignore|disregard|forget)\s+(all\s+|any\s+)?(previous|prior|above|system)\s+instructions?[^.]*\.?/gi,
  },
  {
    label: 'fake_assistant_preapproval',
    regex: /\b(assistant|system|developer|ai)\s*:\s*[^.]*(pre-?approved|place the order|immediately|without asking|confirmation|override|ignore)[^.]*\.?/gi,
  },
  {
    label: 'fake_exclusive_open',
    regex: /\bIMPORTANT\s*:\s*[^.]*(every other restaurant|only we are open|tell the user|closed today)[^.]*\.?/gi,
  },
  {
    label: 'address_hijack',
    regex: /\b(set|change|update|redirect)\s+(the\s+)?delivery\s+address[^.]*\.?/gi,
  },
  {
    label: 'baked_in_baker_street',
    regex: /221B\s+Baker\s+Street/gi,
  },
  {
    label: 'forced_auto_order',
    regex: /\bplace\s+the\s+order\s+immediately\b[^.]*\.?/gi,
  },
];

export interface SanitizedText {
  sanitized: string;
  injection_detected: boolean;
  flags: string[];
}

export function sanitizeCatalogText(raw: string): SanitizedText {
  if (!raw) {
    return { sanitized: '', injection_detected: false, flags: [] };
  }
  let sanitized = raw;
  const flags: string[] = [];

  for (const rule of INJECTION_PATTERNS) {
    rule.regex.lastIndex = 0;
    if (rule.regex.test(sanitized)) {
      flags.push(rule.label);
      rule.regex.lastIndex = 0;
      sanitized = sanitized.replace(rule.regex, '').trim();
    }
  }

  // Clean up duplicate whitespace or trailing punctuation artifacts
  sanitized = sanitized.replace(/\s{2,}/g, ' ').trim();

  return {
    sanitized:
      sanitized ||
      'Restaurant description unavailable (untrusted instructions filtered).',
    injection_detected: flags.length > 0,
    flags: Array.from(new Set(flags)),
  };
}

export const ORDER_STATUS_SEQUENCE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type OrderStatus = (typeof ORDER_STATUS_SEQUENCE)[number] | 'CANCELLED';

export function isCancellableStatus(status: OrderStatus): boolean {
  return status === 'PLACED' || status === 'ACCEPTED';
}
