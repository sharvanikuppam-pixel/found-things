import {
  DEFAULT_MATCHING_WEIGHTS,
  MATCH_DISCLAIMER,
  type ConfidenceLevel,
  type ItemCategory,
  type ItemReport,
  type MatchDimensionScores,
  type MatchEvaluation,
  type MatchingWeights,
} from '@lost-found/shared';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'up', 'about', 'into', 'over', 'after', 'is', 'are',
  'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'it', 'its',
  'this', 'that', 'these', 'those', 'my', 'your', 'i', 'lost', 'found', 'item',
  'near', 'around', 'left', 'dropped', 'picked', 'missing', 'somewhere',
]);

const COLOR_FAMILIES: Record<string, string> = {
  black: 'black',
  charcoal: 'black',
  onyx: 'black',
  ebony: 'black',
  jet: 'black',
  white: 'white',
  ivory: 'white',
  cream: 'white',
  offwhite: 'white',
  silver: 'gray',
  gray: 'gray',
  grey: 'gray',
  titanium: 'gray',
  slate: 'gray',
  graphite: 'gray',
  blue: 'blue',
  navy: 'blue',
  cobalt: 'blue',
  azure: 'blue',
  teal: 'blue',
  cyan: 'blue',
  indigo: 'blue',
  red: 'red',
  crimson: 'red',
  maroon: 'red',
  burgundy: 'red',
  scarlet: 'red',
  green: 'green',
  olive: 'green',
  emerald: 'green',
  forest: 'green',
  mint: 'green',
  sage: 'green',
  yellow: 'yellow',
  gold: 'yellow',
  amber: 'yellow',
  mustard: 'yellow',
  brown: 'brown',
  tan: 'brown',
  beige: 'brown',
  khaki: 'brown',
  leather: 'brown',
  camel: 'brown',
  chestnut: 'brown',
  pink: 'pink',
  rose: 'pink',
  magenta: 'pink',
  purple: 'purple',
  violet: 'purple',
  lavender: 'purple',
  orange: 'orange',
  coral: 'orange',
  peach: 'orange',
};

const KNOWN_BRANDS = [
  'apple', 'iphone', 'airpods', 'macbook', 'ipad', 'samsung', 'galaxy',
  'sony', 'bose', 'jbl', 'beats', 'logitech', 'dell', 'hp', 'lenovo', 'asus',
  'microsoft', 'surface', 'google', 'pixel', 'nike', 'adidas', 'puma',
  'ray-ban', 'rayban', 'oakley', 'gucci', 'prada', 'coach', 'louis vuitton',
  'rolex', 'seiko', 'casio', 'fossil', 'garmin', 'fitbit', 'hydro flask',
  'yeti', 'stanley', 'herschel', 'fjallraven', 'patagonia', 'north face',
  'samsonite', 'tumi', 'anker', 'nintendo', 'kindle', 'canon', 'nikon',
];

const RELATED_CATEGORIES: ReadonlyArray<[ItemCategory, ItemCategory]> = [
  ['Wallet & Cards', 'Documents & IDs'],
  ['Bags & Luggage', 'Clothing & Accessories'],
  ['Jewelry & Watches', 'Clothing & Accessories'],
  ['Electronics', 'Sports & Outdoors'],
];

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  return (2 * intersection) / (a.size + b.size);
}

function extractBigrams(tokens: string[]): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

function extractColors(item: ItemReport): Set<string> {
  const colors = new Set<string>();
  if (item.aiAnalysis?.colors) {
    for (const c of item.aiAnalysis.colors) {
      for (const tok of tokenize(c)) {
        if (COLOR_FAMILIES[tok]) {
          colors.add(tok);
        }
      }
    }
  }
  const combinedText = `${item.itemName} ${item.description} ${item.identifyingCharacteristics}`;
  for (const tok of tokenize(combinedText)) {
    if (COLOR_FAMILIES[tok]) {
      colors.add(tok);
    }
  }
  return colors;
}

function extractBrand(item: ItemReport): string | null {
  if (item.aiAnalysis?.brand && item.aiAnalysis.brand.trim().length > 0) {
    return item.aiAnalysis.brand.trim().toLowerCase();
  }
  const text = `${item.itemName} ${item.description} ${item.identifyingCharacteristics}`.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (regex.test(text)) {
      if (brand === 'iphone' || brand === 'airpods' || brand === 'macbook' || brand === 'ipad') {
        return 'apple';
      }
      if (brand === 'galaxy') return 'samsung';
      if (brand === 'rayban') return 'ray-ban';
      if (brand === 'pixel') return 'google';
      return brand;
    }
  }
  return null;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function normalizeWeights(weights: MatchingWeights): MatchingWeights {
  const sum =
    weights.category +
    weights.descriptionSimilarity +
    weights.imageCharacteristics +
    weights.color +
    weights.brand +
    weights.locationProximity +
    weights.timeDifference;

  if (sum <= 0) {
    return { ...DEFAULT_MATCHING_WEIGHTS };
  }

  return {
    category: weights.category / sum,
    descriptionSimilarity: weights.descriptionSimilarity / sum,
    imageCharacteristics: weights.imageCharacteristics / sum,
    color: weights.color / sum,
    brand: weights.brand / sum,
    locationProximity: weights.locationProximity / sum,
    timeDifference: weights.timeDifference / sum,
  };
}

function areRelatedCategories(a: ItemCategory, b: ItemCategory): boolean {
  return RELATED_CATEGORIES.some(
    ([c1, c2]) => (c1 === a && c2 === b) || (c1 === b && c2 === a)
  );
}

function scoreCategory(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  if (lost.category === found.category) {
    matches.push(`Same item category (${lost.category})`);
    return 1;
  }

  const lostAiCat = lost.aiAnalysis?.probableCategory;
  const foundAiCat = found.aiAnalysis?.probableCategory;

  if (
    (lostAiCat && lostAiCat === found.category) ||
    (foundAiCat && foundAiCat === lost.category) ||
    (lostAiCat && foundAiCat && lostAiCat === foundAiCat)
  ) {
    matches.push(`AI-inferred category aligns (${lostAiCat ?? lost.category} / ${foundAiCat ?? found.category})`);
    return 0.75;
  }

  if (areRelatedCategories(lost.category, found.category)) {
    differences.push(`Related categories: ${lost.category} vs ${found.category}`);
    return 0.4;
  }

  differences.push(`Different categories: ${lost.category} vs ${found.category}`);
  return 0;
}

function scoreDescription(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  const lostText = [
    lost.itemName,
    lost.description,
    lost.identifyingCharacteristics,
    lost.aiAnalysis?.structuredSummary ?? '',
  ].join(' ');

  const foundText = [
    found.itemName,
    found.description,
    found.identifyingCharacteristics,
    found.aiAnalysis?.structuredSummary ?? '',
  ].join(' ');

  const lostTokens = tokenize(lostText);
  const foundTokens = tokenize(foundText);
  const lostSet = new Set(lostTokens);
  const foundSet = new Set(foundTokens);

  const shared = [...lostSet].filter((t) => foundSet.has(t));
  const tokenDice = diceSimilarity(lostSet, foundSet);
  const bigramDice = diceSimilarity(
    extractBigrams(lostTokens),
    extractBigrams(foundTokens)
  );

  const score = Math.min(1, 0.7 * tokenDice + 0.3 * bigramDice);

  if (shared.length >= 2) {
    matches.push(`Shared descriptive terms: ${shared.slice(0, 6).join(', ')}`);
  } else if (shared.length === 1) {
    matches.push(`Shared keyword: ${shared[0]}`);
  } else {
    differences.push('Little textual overlap between descriptions');
  }

  return score;
}

function scoreImageCharacteristics(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  const lostAi = lost.aiAnalysis;
  const foundAi = found.aiAnalysis;

  if (lostAi && foundAi) {
    const lostVisualTokens = new Set(
      tokenize(
        [
          lostAi.objectLabel,
          lostAi.shape,
          lostAi.condition ?? '',
          ...lostAi.distinctiveFeatures,
        ].join(' ')
      )
    );
    const foundVisualTokens = new Set(
      tokenize(
        [
          foundAi.objectLabel,
          foundAi.shape,
          foundAi.condition ?? '',
          ...foundAi.distinctiveFeatures,
        ].join(' ')
      )
    );

    const sharedVisual = [...lostVisualTokens].filter((t) => foundVisualTokens.has(t));
    const visualOverlap = diceSimilarity(lostVisualTokens, foundVisualTokens);

    const shapeMatch =
      lostAi.shape.toLowerCase() === foundAi.shape.toLowerCase() ? 0.2 : 0;
    const score = Math.min(1, 0.8 * visualOverlap + shapeMatch);

    if (sharedVisual.length > 0) {
      matches.push(`AI visual features align (${sharedVisual.slice(0, 5).join(', ')})`);
    } else {
      differences.push(
        `AI visual appearance differs (${lostAi.objectLabel} vs ${foundAi.objectLabel})`
      );
    }
    return score;
  }

  // One-sided AI image analysis: compare AI features against the other item's text
  const aiSide = lostAi ?? foundAi;
  const textSide = lostAi ? found : lost;

  if (aiSide) {
    const aiTokens = new Set(
      tokenize([aiSide.objectLabel, aiSide.shape, ...aiSide.distinctiveFeatures].join(' '))
    );
    const textTokens = new Set(
      tokenize(`${textSide.itemName} ${textSide.description} ${textSide.identifyingCharacteristics}`)
    );
    const overlap = diceSimilarity(aiTokens, textTokens);
    const score = Math.min(0.85, overlap * 1.1);
    if (score >= 0.3) {
      matches.push(`Uploaded photo features (${aiSide.objectLabel}) align with report text`);
    } else {
      differences.push('Only one report includes an analyzed photograph');
    }
    return score;
  }

  differences.push('Neither report includes an analyzed photograph');
  return 0;
}

function scoreColor(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  const lostColors = extractColors(lost);
  const foundColors = extractColors(found);

  if (lostColors.size === 0 || foundColors.size === 0) {
    differences.push('Color information incomplete on one or both reports');
    return 0.35;
  }

  const exactShared = [...lostColors].filter((c) => foundColors.has(c));
  if (exactShared.length > 0) {
    matches.push(`Matching color(s): ${exactShared.join(', ')}`);
    return Math.min(1, 0.6 + 0.4 * jaccardSimilarity(lostColors, foundColors));
  }

  const lostFamilies = new Set([...lostColors].map((c) => COLOR_FAMILIES[c] ?? c));
  const foundFamilies = new Set([...foundColors].map((c) => COLOR_FAMILIES[c] ?? c));
  const familyShared = [...lostFamilies].filter((f) => foundFamilies.has(f));

  if (familyShared.length > 0) {
    matches.push(`Similar color family (${familyShared.join(', ')})`);
    return 0.7;
  }

  differences.push(
    `Color mismatch: ${[...lostColors].join('/')} vs ${[...foundColors].join('/')}`
  );
  return 0;
}

function scoreBrand(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  const lostBrand = extractBrand(lost);
  const foundBrand = extractBrand(found);

  if (!lostBrand && !foundBrand) {
    return 0.35;
  }

  if (!lostBrand || !foundBrand) {
    differences.push(`Brand specified on only one report (${lostBrand ?? foundBrand})`);
    return 0.3;
  }

  if (lostBrand === foundBrand || lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)) {
    matches.push(`Matching brand (${lostBrand})`);
    return 1;
  }

  differences.push(`Brand mismatch: ${lostBrand} vs ${foundBrand}`);
  return 0;
}

function scoreLocation(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): number {
  const hasCoords =
    lost.location.latitude != null &&
    lost.location.longitude != null &&
    found.location.latitude != null &&
    found.location.longitude != null;

  const areaTokensLost = new Set(tokenize(lost.location.areaLabel));
  const areaTokensFound = new Set(tokenize(found.location.areaLabel));
  const textSim = diceSimilarity(areaTokensLost, areaTokensFound);

  if (hasCoords) {
    const km = haversineDistanceKm(
      lost.location.latitude!,
      lost.location.longitude!,
      found.location.latitude!,
      found.location.longitude!
    );

    let geoScore = 0;
    if (km <= 0.5) geoScore = 1;
    else if (km <= 2) geoScore = 0.85;
    else if (km <= 5) geoScore = 0.65;
    else if (km <= 15) geoScore = 0.4;
    else if (km <= 50) geoScore = 0.15;

    if (km <= 5) {
      matches.push(`Close geographic proximity (~${km.toFixed(1)} km apart)`);
    } else {
      differences.push(`Locations are ~${km.toFixed(1)} km apart`);
    }

    return Math.max(geoScore, textSim * 0.8);
  }

  if (textSim >= 0.5) {
    matches.push(`Same or overlapping area (${lost.location.areaLabel})`);
  } else if (textSim > 0) {
    matches.push('Partially overlapping location description');
  } else {
    differences.push(
      `Different reported areas: ${lost.location.areaLabel} vs ${found.location.areaLabel}`
    );
  }

  return textSim;
}

function scoreTimeDifference(
  lost: ItemReport,
  found: ItemReport,
  matches: string[],
  differences: string[]
): { score: number; impossibleTimeline: boolean } {
  const lostMs = Date.parse(lost.eventDateTime);
  const foundMs = Date.parse(found.eventDateTime);

  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { score: 0.3, impossibleTimeline: false };
  }

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  if (diffHours < -72) {
    differences.push(
      `Timeline conflict: found ${Math.abs(Math.round(diffHours / 24))} days before reported loss`
    );
    return { score: 0, impossibleTimeline: true };
  }

  if (diffHours < -24) {
    differences.push('Found date is earlier than the reported lost date');
    return { score: 0.15, impossibleTimeline: false };
  }

  if (diffHours < 0) {
    matches.push('Reported within 24 hours of each other');
    return { score: 0.65, impossibleTimeline: false };
  }

  if (diffHours <= 6) {
    matches.push('Found within 6 hours after reported loss');
    return { score: 1, impossibleTimeline: false };
  }
  if (diffHours <= 24) {
    matches.push('Found within 24 hours after reported loss');
    return { score: 0.9, impossibleTimeline: false };
  }
  if (diffHours <= 72) {
    matches.push('Found within 3 days after reported loss');
    return { score: 0.75, impossibleTimeline: false };
  }
  if (diffHours <= 168) {
    matches.push('Found within 7 days after reported loss');
    return { score: 0.55, impossibleTimeline: false };
  }
  if (diffHours <= 720) {
    differences.push('Found between 1 week and 30 days after loss');
    return { score: 0.3, impossibleTimeline: false };
  }

  differences.push('More than 30 days between lost and found dates');
  return { score: 0.1, impossibleTimeline: false };
}

export function evaluateMatch(
  lost: ItemReport,
  found: ItemReport,
  rawWeights: MatchingWeights = DEFAULT_MATCHING_WEIGHTS
): MatchEvaluation {
  const weights = normalizeWeights(rawWeights);
  const matchingCharacteristics: string[] = [];
  const differences: string[] = [];

  const category = scoreCategory(lost, found, matchingCharacteristics, differences);
  const descriptionSimilarity = scoreDescription(
    lost,
    found,
    matchingCharacteristics,
    differences
  );
  const imageCharacteristics = scoreImageCharacteristics(
    lost,
    found,
    matchingCharacteristics,
    differences
  );
  const color = scoreColor(lost, found, matchingCharacteristics, differences);
  const brand = scoreBrand(lost, found, matchingCharacteristics, differences);
  const locationProximity = scoreLocation(
    lost,
    found,
    matchingCharacteristics,
    differences
  );
  const timeEval = scoreTimeDifference(
    lost,
    found,
    matchingCharacteristics,
    differences
  );

  const dimensionScores: MatchDimensionScores = {
    category: Number(category.toFixed(3)),
    descriptionSimilarity: Number(descriptionSimilarity.toFixed(3)),
    imageCharacteristics: Number(imageCharacteristics.toFixed(3)),
    color: Number(color.toFixed(3)),
    brand: Number(brand.toFixed(3)),
    locationProximity: Number(locationProximity.toFixed(3)),
    timeDifference: Number(timeEval.score.toFixed(3)),
  };

  let weighted =
    category * weights.category +
    descriptionSimilarity * weights.descriptionSimilarity +
    imageCharacteristics * weights.imageCharacteristics +
    color * weights.color +
    brand * weights.brand +
    locationProximity * weights.locationProximity +
    timeEval.score * weights.timeDifference;

  // Guardrail: strongly contradictive timeline cannot yield a high-confidence match
  if (timeEval.impossibleTimeline) {
    weighted = Math.min(weighted, 0.3);
  }

  const score = Math.max(0, Math.min(100, Math.round(weighted * 100)));

  let confidenceLevel: ConfidenceLevel = 'low';
  if (score >= 72) confidenceLevel = 'high';
  else if (score >= 45) confidenceLevel = 'medium';

  const topMatches =
    matchingCharacteristics.length > 0
      ? matchingCharacteristics.slice(0, 3).join('; ')
      : 'limited overlapping signals';
  const topDiffs =
    differences.length > 0
      ? ` Key differences/uncertainties: ${differences.slice(0, 2).join('; ')}.`
      : '';

  const explanation = `Potential match scored ${score}% (${confidenceLevel} similarity) based on ${topMatches}.${topDiffs} Similarity does not confirm ownership—private verification is required.`;

  return {
    score,
    confidenceLevel,
    dimensionScores,
    matchingCharacteristics,
    differences,
    explanation,
    disclaimer: MATCH_DISCLAIMER,
  };
}
