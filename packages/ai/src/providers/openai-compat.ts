import {
  TextAIProvider,
  TextGenerationInput,
  TextGenerationResult,
  StructuredGenerationInput,
} from '../interfaces.js';
import { ApiKeyPool } from './key-pool.js';

function extractJsonPayload(rawText: string): any {
  const cleaned = rawText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
      } catch {}
    }
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1));
      } catch {}
    }
    return {};
  }
}

export class OpenAICompatibleProvider implements TextAIProvider {
  readonly name: string;
  private endpoint: string;
  private defaultModel: string;
  private keyPool: ApiKeyPool;
  private extraHeaders: Record<string, string>;

  constructor(opts: {
    name: string;
    endpoint: string;
    defaultModel: string;
    apiKeys?: string;
    extraHeaders?: Record<string, string>;
  }) {
    this.name = opts.name;
    this.endpoint = opts.endpoint;
    this.defaultModel = opts.defaultModel;
    this.keyPool = new ApiKeyPool(opts.apiKeys);
    this.extraHeaders = opts.extraHeaders || {};
  }

  get isConfigured(): boolean {
    return this.keyPool.hasKeys;
  }

  get poolCount(): number {
    return this.keyPool.count;
  }

  async generateText(input: TextGenerationInput): Promise<TextGenerationResult> {
    const model = input.model || this.defaultModel;
    const attempts = Math.max(1, Math.min(this.keyPool.count, 3));
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < attempts; attempt++) {
      const apiKey = this.keyPool.nextKey();
      if (!apiKey) break;

      try {
        const res = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            ...this.extraHeaders,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: input.systemPrompt },
              { role: 'user', content: input.userPrompt },
            ],
            temperature: input.temperature ?? 0.65,
            max_tokens: input.maxTokens ?? 1800,
          }),
          signal: AbortSignal.timeout(22000),
        });

        if (!res.ok) {
          const errBody = await res.text();
          if (res.status === 429 || res.status === 401 || res.status === 403) {
            this.keyPool.markRateLimited(apiKey, res.status === 429 ? 60_000 : 300_000);
          }
          throw new Error(`${this.name} HTTP ${res.status}: ${errBody.slice(0, 140)}`);
        }

        const data = (await res.json()) as any;
        const text = data.choices?.[0]?.message?.content || '';
        const inputTokens = data.usage?.prompt_tokens || 120;
        const outputTokens = data.usage?.completion_tokens || 100;

        return {
          text,
          provider: this.name,
          model: data.model || model,
          inputTokens,
          outputTokens,
          estimatedCostUsd: 0,
        };
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!lastError && this.keyPool.hasKeys) {
      const retryMs = this.keyPool.retryAfterMs();
      throw new Error(`${this.name} keys are temporarily cooling down (retry after ${retryMs}ms).`);
    }
    throw lastError || new Error(`${this.name} API key is not configured.`);
  }

  async generateStructured<T>(
    input: StructuredGenerationInput<T>,
  ): Promise<{ data: T; usage: TextGenerationResult }> {
    const result = await this.generateText({
      systemPrompt: `${input.systemPrompt}\nReturn strictly valid JSON ONLY — no markdown fences, no commentary.`,
      userPrompt: `${input.userPrompt}\n\nJSON schema:\n${input.schemaDescription}`,
      temperature: 0.35,
      maxTokens: 2048,
    });

    const parsed = extractJsonPayload(result.text);
    return {
      data: input.validator(parsed),
      usage: result,
    };
  }
}

export class GroqProvider extends OpenAICompatibleProvider {
  constructor(apiKeys?: string) {
    super({
      name: 'groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      defaultModel: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
      apiKeys: apiKeys ?? process.env.GROQ_API_KEY ?? '',
    });
  }
}

export class OpenRouterProvider extends OpenAICompatibleProvider {
  constructor(apiKeys?: string) {
    super({
      name: 'openrouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      defaultModel: process.env.OPENROUTER_MODEL || 'openrouter/free',
      apiKeys: apiKeys ?? process.env.OPENROUTER_API_KEY ?? '',
      extraHeaders: {
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'PinPilot AI',
      },
    });
  }
}

export class CerebrasProvider extends OpenAICompatibleProvider {
  constructor(apiKeys?: string) {
    super({
      name: 'cerebras',
      endpoint: 'https://api.cerebras.ai/v1/chat/completions',
      defaultModel: process.env.CEREBRAS_MODEL || 'gpt-oss-120b',
      apiKeys: apiKeys ?? process.env.CEREBRAS_API_KEY ?? '',
    });
  }
}
