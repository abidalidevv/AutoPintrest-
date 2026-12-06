import {
  TextAIProvider,
  TextGenerationInput,
  TextGenerationResult,
  StructuredGenerationInput,
} from '../interfaces.js';
import { calculateTextCost } from '../cost-tracker.js';

export class OpenAIProvider implements TextAIProvider {
  name = 'openai';
  private apiKey: string;
  private defaultModel = 'gpt-4o';

  constructor(apiKey?: string) {
    this.apiKey = apiKey || process.env.OPENAI_API_KEY || '';
  }

  async generateText(input: TextGenerationInput): Promise<TextGenerationResult> {
    const model = this.defaultModel;
    if (!this.apiKey) {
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

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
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
        throw new Error(`OpenAI API returned status ${response.status}: ${await response.text()}`);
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
    } catch (error: any) {
      console.warn('OpenAI generateText fallback to offline generation:', error.message);
      return {
        text: `Fallback analysis: ${input.userPrompt.slice(0, 80)}`,
        provider: this.name,
        model,
        inputTokens: 50,
        outputTokens: 50,
        estimatedCostUsd: 0.0001,
      };
    }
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
