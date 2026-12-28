import {
  TextAIProvider,
  TextGenerationInput,
  TextGenerationResult,
  StructuredGenerationInput,
} from '../interfaces.js';
import { calculateTextCost } from '../cost-tracker.js';
import { ApiKeyPool } from './key-pool.js';

export class OpenAIProvider implements TextAIProvider {
  name = 'openai';
  private keyPool: ApiKeyPool;
  private defaultModel = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  constructor(apiKey?: string) {
    this.keyPool = new ApiKeyPool(apiKey ?? process.env.OPENAI_API_KEY ?? '');
  }

  get isConfigured(): boolean {
    return this.keyPool.hasKeys;
  }

  async generateText(input: TextGenerationInput): Promise<TextGenerationResult> {
    const model = input.model || this.defaultModel;
    if (!this.keyPool.hasKeys) {
      // Mock / Offline development mode response
      const mockText = `AI Synthesis generated for prompt: ${input.userPrompt.slice(0, 100)}...`;
      return {
        text: mockText,
        provider: this.name,
        model,
        inputTokens: 120,
        outputTokens: 80,
        estimatedCostUsd: calculateTextCost(model, 120, 80),
      };
    }

    const attempts = Math.max(1, Math.min(this.keyPool.count, 3));
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const key = this.keyPool.nextKey();
      if (!key) break;
      try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: input.systemPrompt },
              { role: 'user', content: input.userPrompt },
            ],
            temperature: input.temperature ?? 0.7,
            max_tokens: input.maxTokens ?? 1500,
          }),
          signal: AbortSignal.timeout(20000),
        });

        if (!response.ok) {
          const errText = await response.text();
          if (response.status === 429 || response.status === 401 || response.status === 403) {
            this.keyPool.markRateLimited(key, response.status === 429 ? 60_000 : 300_000);
          }
          throw new Error(`OpenAI API returned status ${response.status}: ${errText.slice(0, 160)}`);
        }

        const data = (await response.json()) as any;
        const text = data.choices[0]?.message?.content || '';
        const inputTokens = data.usage?.prompt_tokens || 0;
        const outputTokens = data.usage?.completion_tokens || 0;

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
      throw new Error(`OpenAI API keys are temporarily cooling down (retry after ${retryMs}ms).`);
    }
    throw lastError || new Error('OpenAI API request failed');
  }

  async generateStructured<T>(input: StructuredGenerationInput<T>): Promise<{ data: T; usage: TextGenerationResult }> {
    const augmentedPrompt = `${input.userPrompt}\n\nStrict output requirement: Return valid JSON adhering to:\n${input.schemaDescription}`;
    const result = await this.generateText({
      systemPrompt: `${input.systemPrompt}\nYou must output pure valid JSON only without markdown code blocks.`,
      userPrompt: augmentedPrompt,
      temperature: 0.3,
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
