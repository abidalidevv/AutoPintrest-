import {
  TextAIProvider,
  TextGenerationInput,
  TextGenerationResult,
  StructuredGenerationInput,
} from '../interfaces.js';
import { calculateTextCost } from '../cost-tracker.js';

export class GeminiProvider implements TextAIProvider {
  name = 'gemini';
  private apiKey: string;
  private defaultModel = 'gemini-1.5-flash';

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.GEMINI_API_KEY || '';
  }

  async generateText(input: TextGenerationInput): Promise<TextGenerationResult> {
    const model = this.defaultModel;
    if (!this.apiKey) {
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

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${this.apiKey}`;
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
        throw new Error(`Gemini API returned status ${response.status}: ${await response.text()}`);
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
    } catch (error: any) {
      console.warn('Gemini generateText fallback to offline generation:', error.message);
      return {
        text: `Fallback Gemini output: ${input.userPrompt.slice(0, 80)}`,
        provider: this.name,
        model,
        inputTokens: 50,
        outputTokens: 50,
        estimatedCostUsd: 0.00005,
      };
    }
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
