export type AutomationMode =
  | 'MODE_A_MANUAL' // Default: All pins route to review queue
  | 'MODE_B_QUALITY_GATED' // Pins >= threshold auto-schedule, lower score route to review
  | 'MODE_C_FULL_WORKFLOW'; // Full autonomous ingestion -> synthesis -> score -> schedule

export type RuleTrigger =
  | 'ARTICLE_INGESTED'
  | 'PIN_SCORED'
  | 'ANALYTICS_SYNCED'
  | 'SPEND_CHECK';

export type RuleOperator =
  | 'EQUALS'
  | 'NOT_EQUALS'
  | 'GREATER_THAN'
  | 'GREATER_THAN_OR_EQUAL'
  | 'LESS_THAN'
  | 'LESS_THAN_OR_EQUAL'
  | 'CONTAINS';

export type RuleActionType =
  | 'AUTO_APPROVE'
  | 'ROUTE_TO_REVIEW'
  | 'SCHEDULE_PIN'
  | 'TRIGGER_WINNER_VARIATIONS'
  | 'PAUSE_CAMPAIGN'
  | 'HALT_GENERATION'
  | 'FLAG_UNDERPERFORMER'
  | 'SEND_ALERT';

export interface RuleCondition {
  field: string;
  operator: RuleOperator;
  value: any;
}

export interface RuleAction {
  type: RuleActionType;
  params?: Record<string, any>;
}

export interface AutomationRule {
  id: string;
  name: string;
  trigger: RuleTrigger;
  enabled: boolean;
  conditions: RuleCondition[];
  actions: RuleAction[];
}

export interface SpendCheckResult {
  allowed: boolean;
  currentSpend: number;
  dailyCap: number;
  reason?: string;
}

export class SpendSafetyGuard {
  static checkDailySpend(currentDailySpend: number, dailyCap: number): SpendCheckResult {
    if (dailyCap > 0 && currentDailySpend >= dailyCap) {
      return {
        allowed: false,
        currentSpend: currentDailySpend,
        dailyCap,
        reason: `Daily AI spend cap reached: $${currentDailySpend.toFixed(2)} / $${dailyCap.toFixed(2)}. Automated generation paused.`,
      };
    }
    return {
      allowed: true,
      currentSpend: currentDailySpend,
      dailyCap,
    };
  }
}

export class RulesEngine {
  /**
   * Evaluates campaign automation mode decision:
   * Mode A: Always ROUTE_TO_REVIEW
   * Mode B & C: AUTO_APPROVE & SCHEDULE if score >= minThreshold, otherwise ROUTE_TO_REVIEW
   */
  static evaluateModePolicy(
    mode: AutomationMode,
    qualityScore: number,
    minThreshold = 85
  ): { action: 'AUTO_APPROVE' | 'ROUTE_TO_REVIEW'; autoSchedule: boolean; reason: string } {
    if (mode === 'MODE_A_MANUAL') {
      return {
        action: 'ROUTE_TO_REVIEW',
        autoSchedule: false,
        reason: 'Campaign is configured in Mode A (Manual Review). Human approval required.',
      };
    }

    if (qualityScore >= minThreshold) {
      return {
        action: 'AUTO_APPROVE',
        autoSchedule: true,
        reason: `Quality score ${qualityScore} meets or exceeds automation threshold ${minThreshold}.`,
      };
    }

    return {
      action: 'ROUTE_TO_REVIEW',
      autoSchedule: false,
      reason: `Quality score ${qualityScore} is below automation threshold ${minThreshold}. Routed to review queue.`,
    };
  }

  /**
   * Evaluates a single condition against a context dictionary.
   */
  static evaluateCondition(condition: RuleCondition, context: Record<string, any>): boolean {
    const actual = context[condition.field];
    const expected = condition.value;

    if (actual === undefined || actual === null) {
      return false;
    }

    switch (condition.operator) {
      case 'EQUALS':
        return actual === expected;
      case 'NOT_EQUALS':
        return actual !== expected;
      case 'GREATER_THAN':
        return typeof actual === 'number' && actual > expected;
      case 'GREATER_THAN_OR_EQUAL':
        return typeof actual === 'number' && actual >= expected;
      case 'LESS_THAN':
        return typeof actual === 'number' && actual < expected;
      case 'LESS_THAN_OR_EQUAL':
        return typeof actual === 'number' && actual <= expected;
      case 'CONTAINS':
        return String(actual).toLowerCase().includes(String(expected).toLowerCase());
      default:
        return false;
    }
  }

  /**
   * Evaluates an individual rule. All conditions must match (AND semantics).
   */
  static evaluateRule(
    rule: AutomationRule,
    trigger: RuleTrigger,
    context: Record<string, any>
  ): { matches: boolean; triggeredActions: RuleAction[] } {
    if (!rule.enabled || rule.trigger !== trigger) {
      return { matches: false, triggeredActions: [] };
    }

    const matches = rule.conditions.every((condition) =>
      this.evaluateCondition(condition, context)
    );

    return {
      matches,
      triggeredActions: matches ? rule.actions : [],
    };
  }

  /**
   * Evaluates a collection of rules against an event context.
   */
  static evaluateAll(
    rules: AutomationRule[],
    trigger: RuleTrigger,
    context: Record<string, any>
  ): { matchingRuleIds: string[]; actionsToExecute: RuleAction[] } {
    const matchingRuleIds: string[] = [];
    const actionsToExecute: RuleAction[] = [];

    for (const rule of rules) {
      const result = this.evaluateRule(rule, trigger, context);
      if (result.matches) {
        matchingRuleIds.push(rule.id);
        actionsToExecute.push(...result.triggeredActions);
      }
    }

    return {
      matchingRuleIds,
      actionsToExecute,
    };
  }
}
