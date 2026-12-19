export interface TextGenerationInput {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface TextGenerationResult {
  text: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface StructuredGenerationInput<T> {
  systemPrompt: string;
  userPrompt: string;
  schemaDescription: string;
  validator: (raw: unknown) => T;
}

export interface ImageGenerationInput {
  prompt: string;
  width?: number;
  height?: number;
  quality?: 'standard' | 'hd';
}

export interface GeneratedImageResult {
  imageUrl: string;
  provider: string;
  model: string;
  estimatedCostUsd: number;
}

export interface TextAIProvider {
  name: string;
  generateText(input: TextGenerationInput): Promise<TextGenerationResult>;
  generateStructured<T>(input: StructuredGenerationInput<T>): Promise<{ data: T; usage: TextGenerationResult }>;
}

export interface ImageAIProvider {
  name: string;
  generateImage(input: ImageGenerationInput): Promise<GeneratedImageResult>;
}
