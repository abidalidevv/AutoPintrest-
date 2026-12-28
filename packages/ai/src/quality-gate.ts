export interface QualityEvaluationInput {
  title: string;
  description: string;
  destinationUrl: string;
  articleText: string;
  primaryKeyword?: string;
  imageDimensions: { width: number; height: number };
  isDestinationHealthy: boolean;
  isDuplicateImage?: boolean;
  isDuplicateText?: boolean;
}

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
  hardFails: string[];
  reasons: string[];
}

export function evaluateQualityGate(input: QualityEvaluationInput, minAutoApproveThreshold = 80): QualityEvaluationResult {
  const hardFails: string[] = [];
  const reasons: string[] = [];

  let relevanceScore = 25;
  let accuracyScore = 20;
  let visualScore = 15;
  let copyScore = 15;
  let keywordScore = 10;
  let originalityScore = 10;
  let technicalScore = 5;

  // 1. Technical Health (5 pts)
  if (!input.isDestinationHealthy) {
    technicalScore = 0;
    hardFails.push('Destination URL failed health pre-flight check (not 200 OK or marked noindex).');
  }

  // 2. Originality & Duplicate Guard (10 pts)
  if (input.isDuplicateImage) {
    originalityScore = 0;
    hardFails.push('Perceptual hash collision: Image duplicates a recently published creative.');
  } else if (input.isDuplicateText) {
    originalityScore = 0;
    hardFails.push('Copy text duplicates an existing creative on this campaign.');
  }

  // 3. Visual Dimensions & Ratio (15 pts)
  const ratio = input.imageDimensions.width / input.imageDimensions.height;
  // Ideal ratio is 2/3 = ~0.666
  if (Math.abs(ratio - 0.666) > 0.1) {
    visualScore -= 5;
    reasons.push('Image aspect ratio deviates from the recommended 2:3 vertical Pinterest format.');
  }
  if (input.imageDimensions.width < 800 || input.imageDimensions.height < 1200) {
    visualScore -= 4;
    reasons.push('Image resolution is below the 1000x1500 optimal export resolution.');
  }

  // 4. Copy Length & Keyword Positioning (15 pts)
  if (input.title.length > 100) {
    copyScore -= 8;
    hardFails.push(`Title exceeds Pinterest limit of 100 characters (actual: ${input.title.length}).`);
  } else if (input.title.length < 15) {
    copyScore -= 5;
    reasons.push('Title is unusually short and may not attract search intent.');
  }

  if (input.description.length > 500) {
    copyScore -= 8;
    hardFails.push(`Description exceeds Pinterest limit of 500 characters (actual: ${input.description.length}).`);
  }

  // 5. Keyword Relevance (10 pts)
  if (input.primaryKeyword) {
    const lowerTitle = input.title.toLowerCase();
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

  // 6. Article Semantic & Factual Alignment (25 pts relevance + 20 pts accuracy)
  const titleWords = input.title.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const articleLower = input.articleText.toLowerCase();
  const matchedWords = titleWords.filter((w) => articleLower.includes(w));
  const overlapRatio = titleWords.length > 0 ? matchedWords.length / titleWords.length : 0;

  if (overlapRatio < 0.3) {
    relevanceScore -= 12;
    accuracyScore -= 8;
    reasons.push('Title terminology has weak semantic overlap with destination article content.');
  }
  if (articleLower.length >= 60 && overlapRatio < 0.15) {
    hardFails.push('Headline claims do not align with the destination article content.');
  }

  const totalScore = Math.max(
    0,
    relevanceScore + accuracyScore + visualScore + copyScore + keywordScore + originalityScore + technicalScore,
  );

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
    hardFails,
    reasons,
  };
}
