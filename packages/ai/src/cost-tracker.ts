export interface ModelPricing {
  inputPer1k: number;
  outputPer1k: number;
}

export const PRICING_TABLE: Record<string, ModelPricing> = {
  'gpt-4o': { inputPer1k: 0.0025, outputPer1k: 0.01 },
  'gpt-4o-mini': { inputPer1k: 0.00015, outputPer1k: 0.0006 },
  'gemini-1.5-pro': { inputPer1k: 0.00125, outputPer1k: 0.005 },
  'gemini-1.5-flash': { inputPer1k: 0.000075, outputPer1k: 0.0003 },
  'gemini-2.0-flash': { inputPer1k: 0.0001, outputPer1k: 0.0004 },
};

export const IMAGE_PRICING: Record<string, number> = {
  'dall-e-3-standard': 0.04,
  'dall-e-3-hd': 0.08,
  'imagen-3': 0.03,
};

export function calculateTextCost(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = PRICING_TABLE[model] ?? { inputPer1k: 0.0005, outputPer1k: 0.0015 };
  const inputCost = (inputTokens / 1000) * pricing.inputPer1k;
  const outputCost = (outputTokens / 1000) * pricing.outputPer1k;
  return Number((inputCost + outputCost).toFixed(6));
}

export function calculateImageCost(model: string): number {
  return IMAGE_PRICING[model] ?? 0.04;
}
