import {
  TextAIProvider,
  TextGenerationInput,
  TextGenerationResult,
  StructuredGenerationInput,
} from '../interfaces.js';
import { calculateTextCost } from '../cost-tracker.js';
import { ApiKeyPool } from './key-pool.js';

export class GeminiProvider implements TextAIProvider {
  name = 'gemini';
  private keyPool: ApiKeyPool;
  private defaultModel = process.env.GEMINI_MODEL || 'gemini-flash-latest';

  constructor(apiKey?: string) {
    this.keyPool = new ApiKeyPool(apiKey ?? process.env.GEMINI_API_KEY ?? '');
  }

  get isConfigured(): boolean {
    return this.keyPool.hasKeys;
  }

  async generateText(input: TextGenerationInput): Promise<TextGenerationResult> {
    const model = input.model || this.defaultModel;
    if (!this.keyPool.hasKeys) {
      const mockText = `Gemini AI Synthesis generated for prompt: ${input.userPrompt.slice(0, 100)}...`;
      return {
        text: mockText,
        provider: this.name,
        model,
        inputTokens: 100,
        outputTokens: 75,
        estimatedCostUsd: calculateTextCost(model, 100, 75),
      };
    }

    const attempts = Math.max(1, Math.min(this.keyPool.count, 3));
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const key = this.keyPool.nextKey();
      if (!key) break;
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${input.systemPrompt}\n\n${input.userPrompt}` }],
              },
            ],
            generationConfig: {
              temperature: input.temperature ?? 0.7,
              maxOutputTokens: input.maxTokens ?? 1500,
            },
          }),
          signal: AbortSignal.timeout(20000),
        });

        if (!response.ok) {
          const errText = await response.text();
          if (response.status === 429 || response.status === 401 || response.status === 403) {
            this.keyPool.markRateLimited(key, response.status === 429 ? 60_000 : 300_000);
          }
          throw new Error(`Gemini API returned status ${response.status}: ${errText.slice(0, 160)}`);
        }

        const data = (await response.json()) as any;
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const inputTokens = data.usageMetadata?.promptTokenCount || 100;
        const outputTokens = data.usageMetadata?.candidatesTokenCount || 80;

        return {
          text,
          provider: this.name,
          model,
          inputTokens,
          outputTokens,
          estimatedCostUsd: calculateTextCost(model, inputTokens, outputTokens),
        };
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!lastError && this.keyPool.hasKeys) {
      const retryMs = this.keyPool.retryAfterMs();
      throw new Error(`Gemini API keys are temporarily cooling down (retry after ${retryMs}ms).`);
    }
    throw lastError || new Error('Gemini API request failed');
  }

  async generateStructured<T>(input: StructuredGenerationInput<T>): Promise<{ data: T; usage: TextGenerationResult }> {
    const augmentedPrompt = `${input.userPrompt}\n\nOutput pure valid JSON conforming to this schema:\n${input.schemaDescription}`;
    const result = await this.generateText({
      systemPrompt: `${input.systemPrompt}\nYou must output pure JSON with NO markdown code blocks.`,
      userPrompt: augmentedPrompt,
      temperature: 0.2,
    });

    let rawJson: any;
    try {
      const cleaned = result.text.replace(/```json/g, '').replace(/```/g, '').trim();
      rawJson = JSON.parse(cleaned);
    } catch {
      rawJson = {};
    }

    const validated = input.validator(rawJson);
    return { data: validated, usage: result };
  }
}
