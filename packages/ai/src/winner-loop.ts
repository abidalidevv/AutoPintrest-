export interface PinPerformanceMetrics {
  creativeId: string;
  articleId: string;
  articleTitle: string;
  destinationUrl: string;
  templateId: string;
  conceptAngle: string;
  impressions: number;
  saves: number;
  pinClicks: number;
  outboundClicks: number;
  ga4Sessions: number;
  ga4EngagedSessions: number;
}

export interface WinnerEvaluationThresholds {
  minImpressions?: number; // Default: 1000
  minOutboundCtr?: number; // Default: 0.025 (2.5%)
  minEngagedSessions?: number; // Default: 50
  underperformerMinImpressions?: number; // Default: 2000
  underperformerMaxOutboundCtr?: number; // Default: 0.003 (0.3%)
}

export type PerformanceClassification = 'WINNER' | 'UNDERPERFORMER' | 'AVERAGE' | 'INSUFFICIENT_DATA';

export interface WinnerEvaluationResult {
  creativeId: string;
  articleId: string;
  classification: PerformanceClassification;
  outboundCtr: number;
  impressions: number;
  ga4EngagedSessions: number;
  reason: string;
  suggestedAction?: 'TRIGGER_WINNER_VARIATIONS' | 'FLAG_FOR_REVIEW' | 'NONE';
  newVariationAngles?: string[];
}

export const COMPLEMENTARY_ANGLES = [
  'Step-by-Step Practical Blueprint',
  '5 Costly Mistakes You Must Avoid',
  'The Definitive Beginners Playbook',
  'Pro Tips & Fast Implementation Checklist',
  'Case Study: Real Transformation & Results',
  'The Secret Hack Nobody Tells You',
];

export class WinnerDetector {
  /**
   * Evaluates individual pin performance and identifies Winners or Underperformers.
   */
  static evaluatePin(
    pin: PinPerformanceMetrics,
    thresholds: WinnerEvaluationThresholds = {}
  ): WinnerEvaluationResult {
    const {
      minImpressions = 1000,
      minOutboundCtr = 0.025,
      minEngagedSessions = 50,
      underperformerMinImpressions = 2000,
      underperformerMaxOutboundCtr = 0.003,
    } = thresholds;

    const outboundCtr = pin.impressions > 0 ? pin.outboundClicks / pin.impressions : 0;

    // 1. Check for sufficient sample size
    if (pin.impressions < minImpressions && pin.ga4EngagedSessions < minEngagedSessions) {
      return {
        creativeId: pin.creativeId,
        articleId: pin.articleId,
        classification: 'INSUFFICIENT_DATA',
        outboundCtr,
        impressions: pin.impressions,
        ga4EngagedSessions: pin.ga4EngagedSessions,
        reason: `Need at least ${minImpressions} impressions or ${minEngagedSessions} engaged sessions to evaluate.`,
        suggestedAction: 'NONE',
      };
    }

    // 2. Winner Detection: High outbound CTR or high downstream engaged sessions
    const isCtrWinner = pin.impressions >= minImpressions && outboundCtr >= minOutboundCtr;
    const isEngagedSessionWinner = pin.ga4EngagedSessions >= minEngagedSessions;

    if (isCtrWinner || isEngagedSessionWinner) {
      const winnerReason = isCtrWinner
        ? `Outbound CTR ${(outboundCtr * 100).toFixed(2)}% exceeds threshold ${(minOutboundCtr * 100).toFixed(2)}% with ${pin.impressions} impressions.`
        : `GA4 engaged sessions (${pin.ga4EngagedSessions}) exceeded threshold (${minEngagedSessions}).`;

      // Select 3 complementary angles different from the current angle
      const newVariationAngles = COMPLEMENTARY_ANGLES
        .filter((angle) => angle.toLowerCase() !== pin.conceptAngle.toLowerCase())
        .slice(0, 3);

      return {
        creativeId: pin.creativeId,
        articleId: pin.articleId,
        classification: 'WINNER',
        outboundCtr,
        impressions: pin.impressions,
        ga4EngagedSessions: pin.ga4EngagedSessions,
        reason: `WINNER DETECTED: ${winnerReason}`,
        suggestedAction: 'TRIGGER_WINNER_VARIATIONS',
        newVariationAngles,
      };
    }

    // 3. Underperformer Detection
    if (pin.impressions >= underperformerMinImpressions && outboundCtr < underperformerMaxOutboundCtr) {
      return {
        creativeId: pin.creativeId,
        articleId: pin.articleId,
        classification: 'UNDERPERFORMER',
        outboundCtr,
        impressions: pin.impressions,
        ga4EngagedSessions: pin.ga4EngagedSessions,
        reason: `Low Outbound CTR ${(outboundCtr * 100).toFixed(2)}% with high volume (${pin.impressions} impressions).`,
        suggestedAction: 'FLAG_FOR_REVIEW',
      };
    }

    return {
      creativeId: pin.creativeId,
      articleId: pin.articleId,
      classification: 'AVERAGE',
      outboundCtr,
      impressions: pin.impressions,
      ga4EngagedSessions: pin.ga4EngagedSessions,
      reason: 'Performance within normal operating boundaries.',
      suggestedAction: 'NONE',
    };
  }

  /**
   * Scans a batch of pin metrics and flags winners and underperformers.
   */
  static scanBatch(
    pins: PinPerformanceMetrics[],
    thresholds?: WinnerEvaluationThresholds
  ): {
    winners: WinnerEvaluationResult[];
    underperformers: WinnerEvaluationResult[];
    totalEvaluated: number;
  } {
    const winners: WinnerEvaluationResult[] = [];
    const underperformers: WinnerEvaluationResult[] = [];

    for (const pin of pins) {
      const result = this.evaluatePin(pin, thresholds);
      if (result.classification === 'WINNER') {
        winners.push(result);
      } else if (result.classification === 'UNDERPERFORMER') {
        underperformers.push(result);
      }
    }

    return {
      winners,
      underperformers,
      totalEvaluated: pins.length,
    };
  }
}
