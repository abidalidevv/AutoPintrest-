import { describe, it, expect } from 'vitest';
import {
  RulesEngine,
  SpendSafetyGuard,
  AutomationRule,
  WinnerDetector,
  PinPerformanceMetrics,
} from '../packages/ai/src/index.js';

describe('Milestone M7: Automation Rules Engine & Winner Loop', () => {
  describe('Campaign Automation Modes (Mode A vs Mode B vs Mode C)', () => {
    it('Mode A (Manual Review) always routes pins to review queue regardless of high quality score', () => {
      const evaluation = RulesEngine.evaluateModePolicy('MODE_A_MANUAL', 96, 85);
      expect(evaluation.action).toBe('ROUTE_TO_REVIEW');
      expect(evaluation.autoSchedule).toBe(false);
      expect(evaluation.reason).toContain('Manual Review');
    });

    it('Mode B (Quality-Gated) automatically approves and schedules pins meeting quality threshold', () => {
      const evaluation = RulesEngine.evaluateModePolicy('MODE_B_QUALITY_GATED', 92, 85);
      expect(evaluation.action).toBe('AUTO_APPROVE');
      expect(evaluation.autoSchedule).toBe(true);
      expect(evaluation.reason).toContain('meets or exceeds');
    });

    it('Mode B routes lower-scoring pins to review queue for human inspection', () => {
      const evaluation = RulesEngine.evaluateModePolicy('MODE_B_QUALITY_GATED', 79, 85);
      expect(evaluation.action).toBe('ROUTE_TO_REVIEW');
      expect(evaluation.autoSchedule).toBe(false);
      expect(evaluation.reason).toContain('below automation threshold');
    });
  });

  describe('Spend Safety Guards & Budget Caps', () => {
    it('allows generation when daily spend is within budget cap', () => {
      const check = SpendSafetyGuard.checkDailySpend(3.45, 10.0);
      expect(check.allowed).toBe(true);
      expect(check.currentSpend).toBe(3.45);
      expect(check.dailyCap).toBe(10.0);
    });

    it('halts automated generation when daily spend cap is reached or exceeded', () => {
      const check = SpendSafetyGuard.checkDailySpend(10.05, 10.0);
      expect(check.allowed).toBe(false);
      expect(check.reason).toContain('Daily AI spend cap reached');
    });
  });

  describe('Declarative Rules Engine', () => {
    const rules: AutomationRule[] = [
      {
        id: 'rule_high_value_food',
        name: 'Auto-approve top recipes',
        trigger: 'PIN_SCORED',
        enabled: true,
        conditions: [
          { field: 'category', operator: 'EQUALS', value: 'Recipes' },
          { field: 'qualityScore', operator: 'GREATER_THAN_OR_EQUAL', value: 90 },
        ],
        actions: [
          { type: 'AUTO_APPROVE' },
          { type: 'SCHEDULE_PIN', params: { priority: 'HIGH' } },
        ],
      },
      {
        id: 'rule_budget_halt',
        name: 'Halt generation on high spend',
        trigger: 'SPEND_CHECK',
        enabled: true,
        conditions: [
          { field: 'dailySpend', operator: 'GREATER_THAN', value: 20 },
        ],
        actions: [{ type: 'HALT_GENERATION' }, { type: 'SEND_ALERT' }],
      },
    ];

    it('evaluates rule matching conditions and returns actions', () => {
      const context = {
        category: 'Recipes',
        qualityScore: 94,
        articleId: 'art_123',
      };

      const result = RulesEngine.evaluateRule(rules[0], 'PIN_SCORED', context);
      expect(result.matches).toBe(true);
      expect(result.triggeredActions.length).toBe(2);
      expect(result.triggeredActions[0].type).toBe('AUTO_APPROVE');
      expect(result.triggeredActions[1].type).toBe('SCHEDULE_PIN');
    });

    it('does not trigger when conditions are not satisfied', () => {
      const context = {
        category: 'Recipes',
        qualityScore: 82, // Below 90
      };

      const result = RulesEngine.evaluateRule(rules[0], 'PIN_SCORED', context);
      expect(result.matches).toBe(false);
      expect(result.triggeredActions.length).toBe(0);
    });

    it('evaluates batch rules filtering by event trigger', () => {
      const spendContext = { dailySpend: 25.5 };
      const result = RulesEngine.evaluateAll(rules, 'SPEND_CHECK', spendContext);

      expect(result.matchingRuleIds).toEqual(['rule_budget_halt']);
      expect(result.actionsToExecute.map((a) => a.type)).toEqual([
        'HALT_GENERATION',
        'SEND_ALERT',
      ]);
    });
  });

  describe('Winner Detection Loop & Angle Synthesis', () => {
    it('detects high-CTR winner and generates 3 distinct complementary variation angles', () => {
      const winningPin: PinPerformanceMetrics = {
        creativeId: 'crt_winner_01',
        articleId: 'art_apple_pie',
        articleTitle: 'Authentic Dutch Apple Pie',
        destinationUrl: 'https://deliciouseats.com/apple-pie',
        templateId: 'tpl_bold_headline',
        conceptAngle: 'Step-by-Step Practical Blueprint',
        impressions: 3500,
        saves: 140,
        pinClicks: 210,
        outboundClicks: 112, // CTR = 112 / 3500 = 3.2% (> 2.5% threshold)
        ga4Sessions: 95,
        ga4EngagedSessions: 62,
      };

      const evaluation = WinnerDetector.evaluatePin(winningPin);

      expect(evaluation.classification).toBe('WINNER');
      expect(evaluation.suggestedAction).toBe('TRIGGER_WINNER_VARIATIONS');
      expect(evaluation.outboundCtr).toBeCloseTo(0.032, 3);
      expect(evaluation.newVariationAngles?.length).toBe(3);
      // Ensure the generated angles do not duplicate the winning angle
      expect(evaluation.newVariationAngles).not.toContain(winningPin.conceptAngle);
    });

    it('detects winner via downstream GA4 engaged sessions threshold', () => {
      const highEngagementPin: PinPerformanceMetrics = {
        creativeId: 'crt_engaged_02',
        articleId: 'art_keto_guide',
        articleTitle: 'Beginner Keto Diet Plan',
        destinationUrl: 'https://deliciouseats.com/keto-plan',
        templateId: 'tpl_split_comparison',
        conceptAngle: '5 Costly Mistakes You Must Avoid',
        impressions: 1200,
        saves: 45,
        pinClicks: 60,
        outboundClicks: 24, // CTR = 2.0% (< 2.5%)
        ga4Sessions: 65,
        ga4EngagedSessions: 58, // > 50 engaged sessions threshold!
      };

      const evaluation = WinnerDetector.evaluatePin(highEngagementPin);
      expect(evaluation.classification).toBe('WINNER');
      expect(evaluation.reason).toContain('GA4 engaged sessions');
    });

    it('identifies underperforming pins with high impressions but low outbound CTR', () => {
      const poorPin: PinPerformanceMetrics = {
        creativeId: 'crt_poor_03',
        articleId: 'art_salad',
        articleTitle: 'Simple Summer Salad',
        destinationUrl: 'https://deliciouseats.com/summer-salad',
        templateId: 'tpl_minimal_editorial',
        conceptAngle: 'Pro Tips & Fast Implementation Checklist',
        impressions: 4000,
        saves: 12,
        pinClicks: 15,
        outboundClicks: 8, // CTR = 8 / 4000 = 0.2% (< 0.3% threshold)
        ga4Sessions: 5,
        ga4EngagedSessions: 2,
      };

      const evaluation = WinnerDetector.evaluatePin(poorPin);
      expect(evaluation.classification).toBe('UNDERPERFORMER');
      expect(evaluation.suggestedAction).toBe('FLAG_FOR_REVIEW');
    });

    it('classifies pins with insufficient sample size as INSUFFICIENT_DATA', () => {
      const freshPin: PinPerformanceMetrics = {
        creativeId: 'crt_fresh_04',
        articleId: 'art_salad',
        articleTitle: 'Simple Summer Salad',
        destinationUrl: 'https://deliciouseats.com/summer-salad',
        templateId: 'tpl_minimal_editorial',
        conceptAngle: 'Pro Tips & Fast Implementation Checklist',
        impressions: 150, // Below 1000 threshold
        saves: 2,
        pinClicks: 5,
        outboundClicks: 1,
        ga4Sessions: 1,
        ga4EngagedSessions: 0,
      };

      const evaluation = WinnerDetector.evaluatePin(freshPin);
      expect(evaluation.classification).toBe('INSUFFICIENT_DATA');
      expect(evaluation.suggestedAction).toBe('NONE');
    });

    it('scans a batch of pins and aggregates winners and underperformers', () => {
      const pins: PinPerformanceMetrics[] = [
        {
          creativeId: 'pin_1',
          articleId: 'art_1',
          articleTitle: 'Title 1',
          destinationUrl: 'https://example.com/1',
          templateId: 'tpl_1',
          conceptAngle: 'Angle A',
          impressions: 2500,
          saves: 100,
          pinClicks: 150,
          outboundClicks: 80, // CTR = 3.2% -> Winner
          ga4Sessions: 70,
          ga4EngagedSessions: 45,
        },
        {
          creativeId: 'pin_2',
          articleId: 'art_2',
          articleTitle: 'Title 2',
          destinationUrl: 'https://example.com/2',
          templateId: 'tpl_2',
          conceptAngle: 'Angle B',
          impressions: 3000,
          saves: 5,
          pinClicks: 10,
          outboundClicks: 5, // CTR = 0.16% -> Underperformer
          ga4Sessions: 4,
          ga4EngagedSessions: 1,
        },
        {
          creativeId: 'pin_3',
          articleId: 'art_3',
          articleTitle: 'Title 3',
          destinationUrl: 'https://example.com/3',
          templateId: 'tpl_3',
          conceptAngle: 'Angle C',
          impressions: 100, // Insufficient data
          saves: 0,
          pinClicks: 1,
          outboundClicks: 0,
          ga4Sessions: 0,
          ga4EngagedSessions: 0,
        },
      ];

      const report = WinnerDetector.scanBatch(pins);
      expect(report.totalEvaluated).toBe(3);
      expect(report.winners.length).toBe(1);
      expect(report.winners[0].creativeId).toBe('pin_1');
      expect(report.underperformers.length).toBe(1);
      expect(report.underperformers[0].creativeId).toBe('pin_2');
    });
  });
});
