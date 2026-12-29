export interface QualityEvaluationInput {
  title: string;
  description: string;
  destinationUrl: string;
  articleText: string;
  primaryKeyword?: string;
  overlayHeadline?: string;
  overlaySubtitle?: string;
  hashtags?: string[];
  altText?: string;
  steps?: string[];
  stockImageAlt?: string;
  sourcePhotoUrl?: string;
  imageDimensions: { width: number; height: number };
  isDestinationHealthy: boolean;
  isDuplicateImage?: boolean;
  isDuplicateText?: boolean;
  isDuplicateSourcePhoto?: boolean;
  isDuplicateHook?: boolean;
  isDuplicateDestinationRecent?: boolean;
}

export interface QualityRemediation {
  code: string;
  reason: string;
  remediation: string;
}

export type CandidateOutcome = 'ACCEPTED' | 'DUPLICATE' | 'HELD' | 'REJECTED';

export interface QualityEvaluationResult {
  totalScore: number;
  relevanceScore: number;
  accuracyScore: number;
  visualScore: number;
  copyScore: number;
  keywordScore: number;
  originalityScore: number;
  technicalScore: number;
  isAutoApprovable: boolean;
  outcome: CandidateOutcome;
  hardFails: string[];
  reasons: string[];
  remediations: QualityRemediation[];
}

const STOP_WORDS = new Set([
  'with', 'from', 'that', 'this', 'your', 'into', 'about', 'guide', 'tips', 'best',
  'how', 'what', 'when', 'where', 'have', 'more', 'most', 'easy', 'home', 'make',
  'made', 'step', 'steps', 'using', 'every', 'must', 'know', 'learn', 'photo',
  'image', 'background', 'studio', 'high', 'resolution', 'pinterest', 'creative',
]);

const FILLER_PATTERNS = [
  /in today['’]?s fast-paced world[,:\s]*/gi,
  /look no further[!.,:\s]*/gi,
  /click here to (?:learn|discover|read|find out)[^.!?]*[.!?]?/gi,
  /discover practical commercial insights[^.!?]*[.!?]?/gi,
];

/**
 * Strips generic AI filler phrases and collapses consecutive repeated words cleanly.
 */
export function sanitizeEditorialCopy(raw: string): string {
  let cleaned = (raw || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  for (const rx of FILLER_PATTERNS) {
    cleaned = cleaned.replace(rx, ' ');
  }
  cleaned = cleaned.replace(/\b([a-z0-9]{3,})(?:\s+\1\b)+/gi, '$1');
  return cleaned.replace(/\s+([.,!?;:])/g, '$1').replace(/\s+/g, ' ').trim();
}

export function normalizeCopySignature(raw: string): string {
  return sanitizeEditorialCopy(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b\d+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeHookSignature(raw: string): string {
  const words = normalizeCopySignature(raw).split(' ').filter(Boolean);
  return words.slice(0, 4).join(' ');
}

function contentTokens(text: string): string[] {
  return [
    ...new Set(
      (text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w)),
    ),
  ];
}

export function evaluateQualityGate(input: QualityEvaluationInput, minAutoApproveThreshold = 80): QualityEvaluationResult {
  const hardFails: string[] = [];
  const reasons: string[] = [];
  const remediations: QualityRemediation[] = [];

  const pushHold = (code: string, reason: string, remediation: string) => {
    hardFails.push(reason);
    remediations.push({ code, reason, remediation });
  };

  let relevanceScore = 25;
  let accuracyScore = 20;
  let visualScore = 15;
  let copyScore = 15;
  let keywordScore = 10;
  let originalityScore = 10;
  let technicalScore = 5;

  const cleanedTitle = sanitizeEditorialCopy(input.title || '');
  const cleanedDesc = sanitizeEditorialCopy(input.description || '');

  // 1. Technical Health (5 pts)
  if (!input.isDestinationHealthy) {
    technicalScore = 0;
    pushHold(
      'BROKEN_LINK',
      'Destination URL failed health pre-flight check (not 200 OK or marked noindex).',
      'Restore a 200 OK indexable article page and re-sync the website before approving.',
    );
  }

  // 2. Originality & Duplicate Guard (10 pts)
  if (input.isDuplicateImage) {
    originalityScore = 0;
    pushHold(
      'DUPLICATE_IMAGE',
      'Perceptual hash collision: Image duplicates a recently published creative.',
      'Regenerate using a distinct photo subject and different editorial layout.',
    );
  }
  if (input.isDuplicateSourcePhoto) {
    originalityScore = 0;
    pushHold(
      'DUPLICATE_SOURCE_PHOTO',
      'Source background photo was already used in the current batch or recent history.',
      'Assign a different licensed article or stock photo before release.',
    );
  }
  if (input.isDuplicateText) {
    originalityScore = 0;
    pushHold(
      'DUPLICATE_TEXT',
      'Copy text duplicates an existing creative on this campaign.',
      'Rewrite the title and description with a fresh article angle.',
    );
  }
  if (input.isDuplicateHook) {
    originalityScore = Math.min(originalityScore, 2);
    pushHold(
      'REPEATED_HOOK',
      'Opening headline hook duplicates another Pin candidate.',
      'Change the opening 4-word hook so each Pin tests a distinct reader angle.',
    );
  }
  if (input.isDuplicateDestinationRecent) {
    originalityScore = Math.min(originalityScore, 4);
    pushHold(
      'DESTINATION_COOLDOWN',
      'Destination article already has recent scheduled or queued Pins within cooldown window.',
      'Spread variations across remaining domain articles or wait for spacing window.',
    );
  }

  // 3. Visual Dimensions & Ratio (15 pts)
  const ratio = input.imageDimensions.width / input.imageDimensions.height;
  if (Math.abs(ratio - 0.666) > 0.1) {
    visualScore -= 5;
    reasons.push('Image aspect ratio deviates from the recommended 2:3 vertical Pinterest format.');
  }
  if (input.imageDimensions.width < 800 || input.imageDimensions.height < 1200) {
    visualScore -= 4;
    reasons.push('Image resolution is below the 1000x1500 optimal export resolution.');
  }

  // 4. Copy Length, Stuffing & Keyword Positioning (15 pts)
  if (!cleanedTitle || cleanedTitle.length < 10) {
    copyScore -= 10;
    pushHold('TITLE_TOO_SHORT', 'Title is missing or too short to communicate clear search intent.', 'Write a descriptive 20–95 character article-grounded title.');
  } else if (cleanedTitle.length > 100) {
    copyScore -= 8;
    pushHold(
      'TITLE_TOO_LONG',
      `Title exceeds Pinterest limit of 100 characters (actual: ${cleanedTitle.length}).`,
      'Shorten the Pin title to under 100 characters without truncating mid-word.',
    );
  } else if (cleanedTitle.length < 15) {
    copyScore -= 5;
    reasons.push('Title is unusually short and may not attract search intent.');
  }

  if (cleanedDesc.length > 500) {
    copyScore -= 8;
    pushHold(
      'DESCRIPTION_TOO_LONG',
      `Description exceeds Pinterest limit of 500 characters (actual: ${cleanedDesc.length}).`,
      'Trim the Pin description under 500 characters.',
    );
  }

  if (/\b([a-z0-9]{4,})(?:\s+\1\b)+/i.test(input.title || '')) {
    copyScore = Math.max(0, copyScore - 8);
    pushHold(
      'KEYWORD_STUFFING',
      'Repeated keyword phrase detected in Pin title.',
      'Remove duplicated keywords and keep natural editorial phrasing.',
    );
  }

  // 5. Stock photo subject relevance
  const stem = (w: string) => w.replace(/(?:ies)$/, 'y').replace(/(?:es|s)$/, '');
  const articleTokens = new Set(contentTokens(`${input.articleText} ${input.primaryKeyword ?? ''}`).map(stem));
  if (input.stockImageAlt && input.stockImageAlt.trim().length > 0 && articleTokens.size >= 3) {
    const stockTokens = contentTokens(input.stockImageAlt)
      .filter((t) => !['inspiration', 'visual', 'photography', 'commons', 'wikimedia', 'jpg', 'jpeg', 'png'].includes(t))
      .map(stem);
    const domainAliases: Record<string, string[]> = {
      garden: [
        'plant', 'herb', 'soil', 'leaf', 'flower', 'compost', 'terracotta', 'balcony',
        'grow', 'garden', 'gardening', 'bedroom', 'succulent', 'foliage', 'houseplant',
        'fern', 'potted', 'pot', 'botanical', 'indoor', 'green', 'greenery', 'seed', 'mulch',
      ],
      food: ['recipe', 'cook', 'cooking', 'bake', 'baking', 'bread', 'sourdough', 'kitchen', 'meal', 'breakfast', 'focaccia'],
      decor: ['room', 'bedroom', 'living', 'interior', 'home', 'furniture', 'lighting', 'shelf', 'decor', 'linen'],
      fitness: ['workout', 'yoga', 'exercise', 'gym', 'health'],
    };
    const expandedArticle = new Set(articleTokens);
    for (const [group, words] of Object.entries(domainAliases)) {
      const stemmedGroup = words.map(stem);
      if (stemmedGroup.some((w) => articleTokens.has(w)) || articleTokens.has(group)) {
        expandedArticle.add(group);
        for (const w of stemmedGroup) expandedArticle.add(w);
      }
    }
    const looksLikeCatalogId = stockTokens.length <= 3 && stockTokens.every((t) => /\d/.test(t) || t.length <= 3);
    const hasStockMatch = looksLikeCatalogId || stockTokens.some((tok) => expandedArticle.has(tok));
    if (stockTokens.length >= 2 && !hasStockMatch) {
      visualScore = 0;
      relevanceScore = Math.max(0, relevanceScore - 15);
      pushHold(
        'UNRELATED_STOCK_PHOTO',
        `Unrelated stock photo: subject "${input.stockImageAlt.slice(0, 80)}" does not match article topic.`,
        'Replace the stock photo with an article image or search narrower article keywords.',
      );
    }
  }

  // 6. Unsupported numbered promise check
  const combinedHeadline = `${cleanedTitle} ${input.overlayHeadline ?? ''}`;
  const numberedMatch = combinedHeadline.match(/\b(\d{1,2})\s+(?:tips|ways|secrets|mistakes|steps|ideas|hacks|reasons|rules|recipes|plants|herbs)\b/i);
  if (numberedMatch) {
    const claimedCount = Number(numberedMatch[1]);
    if (claimedCount >= 3) {
      const explicitItemCount = (input.articleText.match(/(?:^|\n|\s)(?:\d+[.)]|[-*•])\s+/g) || []).length;
      const providedSteps = (input.steps ?? []).filter((s) => s.trim().length >= 4).length;
      const articleWords = input.articleText.trim().split(/\s+/).filter(Boolean).length;
      const hasCountEvidence =
        providedSteps >= claimedCount ||
        explicitItemCount >= Math.min(claimedCount, 3) ||
        (articleWords >= claimedCount * 15 && input.articleText.includes(String(claimedCount)));
      if (!hasCountEvidence) {
        accuracyScore = 0;
        pushHold(
          'UNSUPPORTED_NUMBERED_PROMISE',
          `Unsupported numbered promise (${claimedCount}): article lacks supporting itemized steps.`,
          'Remove the fabricated number or supply matching article sections/steps before approving.',
        );
      }
    }
  }

  // 7. Empty / ungrounded checklist steps check
  if (input.steps && input.steps.length > 0) {
    const validSteps = input.steps.filter((s) => sanitizeEditorialCopy(s).length >= 4);
    if (validSteps.length < input.steps.length || validSteps.length < 2) {
      accuracyScore = Math.max(0, accuracyScore - 12);
      pushHold(
        'EMPTY_CHECKLIST_STEPS',
        'Checklist steps contain empty or ungrounded items.',
        'Fill 3–4 concrete steps directly from the source article or switch to a single-image layout.',
      );
    } else if (articleTokens.size >= 3) {
      const stepTokens = contentTokens(validSteps.join(' '));
      const grounded = stepTokens.some((tok) => articleTokens.has(tok));
      if (!grounded) {
        accuracyScore = Math.max(0, accuracyScore - 12);
        pushHold(
          'UNGROUNDED_STEPS',
          'Checklist steps do not reference content from the source article.',
          'Edit checklist steps to reflect the actual article instructions.',
        );
      }
    }
  }

  // 8. Keyword Relevance (10 pts)
  if (input.primaryKeyword) {
    const lowerTitle = cleanedTitle.toLowerCase();
    const lowerKw = input.primaryKeyword.toLowerCase();
    if (lowerTitle.includes(lowerKw)) {
      const kwIndex = lowerTitle.indexOf(lowerKw);
      if (kwIndex <= 40) {
        reasons.push('Primary keyword prominently positioned in the first 40 characters of the title.');
      } else {
        keywordScore -= 2;
        reasons.push('Primary keyword is placed toward the end of the title.');
      }
    } else {
      keywordScore -= 4;
      reasons.push('Primary keyword is missing from the title.');
    }
  }

  // 9. Article Semantic & Factual Alignment
  const titleWords = cleanedTitle.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const articleLower = input.articleText.toLowerCase();
  const matchedWords = titleWords.filter((w) => articleLower.includes(w));
  const overlapRatio = titleWords.length > 0 ? matchedWords.length / titleWords.length : 0;

  if (overlapRatio < 0.3) {
    relevanceScore -= 12;
    accuracyScore -= 8;
    reasons.push('Title terminology has weak semantic overlap with destination article content.');
  }
  if (articleLower.length >= 60 && overlapRatio < 0.15) {
    pushHold(
      'OFF_TOPIC_HEADLINE',
      'Headline claims do not align with the destination article content.',
      'Rewrite the headline using concrete terms and takeaways from the article.',
    );
  }

  const totalScore = Math.max(
    0,
    relevanceScore + accuracyScore + visualScore + copyScore + keywordScore + originalityScore + technicalScore,
  );

  let outcome: CandidateOutcome = 'ACCEPTED';
  if (remediations.some((r) => ['DUPLICATE_IMAGE', 'DUPLICATE_TEXT', 'DUPLICATE_SOURCE_PHOTO', 'REPEATED_HOOK'].includes(r.code))) {
    outcome = 'DUPLICATE';
  } else if (remediations.some((r) => ['BROKEN_LINK', 'TITLE_TOO_LONG', 'TITLE_TOO_SHORT', 'DESCRIPTION_TOO_LONG'].includes(r.code))) {
    outcome = 'REJECTED';
  } else if (hardFails.length > 0 || totalScore < minAutoApproveThreshold) {
    outcome = 'HELD';
  }

  const isAutoApprovable = hardFails.length === 0 && totalScore >= minAutoApproveThreshold;

  if (reasons.length === 0 && hardFails.length === 0) {
    reasons.push('Creative meets all high-quality standards across relevance, legibility, and SEO formatting.');
  }

  return {
    totalScore,
    relevanceScore,
    accuracyScore,
    visualScore,
    copyScore,
    keywordScore,
    originalityScore,
    technicalScore,
    isAutoApprovable,
    outcome,
    hardFails,
    reasons,
    remediations,
  };
}

export interface BatchCandidateInput {
  title: string;
  description: string;
  overlayHeadline?: string;
  overlaySubtitle?: string;
  destinationUrl: string;
  primaryKeyword?: string;
  stockImageAlt?: string;
  sourcePhotoUrl?: string;
  steps?: string[];
  imageDimensions?: { width: number; height: number };
}

export function reconcileCandidateBatch<T extends BatchCandidateInput>(
  candidates: T[],
  options: { articleText: string; isDestinationHealthy: boolean; threshold?: number },
) {
  const seenText = new Set<string>();
  const seenHooks = new Set<string>();
  const seenPhotos = new Set<string>();
  let accepted = 0,
    held = 0,
    duplicate = 0,
    rejected = 0;
  const acceptedCandidates: Array<{ candidate: T; evaluation: QualityEvaluationResult }> = [];
  const breakdown: Array<{ title: string; outcome: CandidateOutcome; remediations: QualityRemediation[] }> = [];

  for (const cand of candidates) {
    const sig = normalizeCopySignature(cand.title);
    const hook = normalizeHookSignature(cand.title);
    const photo = cand.sourcePhotoUrl?.trim() || '';
    const evalRes = evaluateQualityGate(
      {
        title: cand.title,
        description: cand.description,
        overlayHeadline: cand.overlayHeadline,
        overlaySubtitle: cand.overlaySubtitle,
        destinationUrl: cand.destinationUrl,
        articleText: options.articleText,
        primaryKeyword: cand.primaryKeyword,
        stockImageAlt: cand.stockImageAlt,
        sourcePhotoUrl: photo,
        steps: cand.steps,
        imageDimensions: cand.imageDimensions ?? { width: 1000, height: 1500 },
        isDestinationHealthy: options.isDestinationHealthy,
        isDuplicateText: Boolean(sig && seenText.has(sig)),
        isDuplicateHook: Boolean(hook && seenHooks.has(hook)),
        isDuplicateSourcePhoto: Boolean(photo && seenPhotos.has(photo)),
      },
      options.threshold ?? 75,
    );

    if (evalRes.outcome === 'DUPLICATE') duplicate++;
    else if (evalRes.outcome === 'REJECTED') rejected++;
    else if (evalRes.outcome === 'HELD') held++;
    else {
      accepted++;
      acceptedCandidates.push({ candidate: cand, evaluation: evalRes });
    }
    if (sig) seenText.add(sig);
    if (hook) seenHooks.add(hook);
    if (photo) seenPhotos.add(photo);
    breakdown.push({ title: cand.title, outcome: evalRes.outcome, remediations: evalRes.remediations });
  }

  return {
    requested: candidates.length,
    generated: candidates.length,
    accepted,
    held,
    duplicate,
    rejected,
    acceptedCandidates,
    breakdown,
  };
}
