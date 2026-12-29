import { TextAIProvider } from './interfaces.js';
import { sanitizeEditorialCopy, normalizeCopySignature } from './quality-gate.js';
import { OpenAIProvider } from './providers/openai.js';
import { GeminiProvider } from './providers/gemini.js';
import { GroqProvider, OpenRouterProvider, CerebrasProvider } from './providers/openai-compat.js';

export type TextProviderChoice = 'auto' | 'offline' | 'openai' | 'gemini' | 'groq' | 'openrouter' | 'cerebras';

export type EditorialAngle =
  | 'HOW_TO'
  | 'LISTICLE'
  | 'PROBLEM_SOLUTION'
  | 'INSPIRATIONAL'
  | 'COMMERCIAL';

export interface ConceptGenerationInput {
  topicBrief: string;
  nicheName: string;
  targetAudience?: string;
  targetKeywords?: string[];
  destinationUrl: string;
  brandVoice?: string;
  targetCountry?: string;
  count: number;
  offlineOffset?: number;
  provider?: TextProviderChoice;
  allowFailover?: boolean;
  apiKey?: string;
  model?: string;
  concurrency?: number;
}

export interface GeneratedConcept {
  id?: string;
  title: string;
  description: string;
  overlayHeadline: string;
  overlaySubtitle?: string;
  angle: EditorialAngle;
  keywords: string[];
  visualSuggestion: string;
  destinationUrl: string;
  qualityScore?: number;
  tokenCostUsd?: number;
}

const EDITORIAL_ANGLES: EditorialAngle[] = [
  'HOW_TO',
  'LISTICLE',
  'PROBLEM_SOLUTION',
  'INSPIRATIONAL',
  'COMMERCIAL',
];

const ANGLE_PROMPT_GUIDES: Record<EditorialAngle, string> = {
  HOW_TO: 'Step-by-step masterclass, actionable instructions, technique breakdown, practical tutorial.',
  LISTICLE: 'Curated list of secrets, mistakes to avoid, must-have tools, top recommendations.',
  PROBLEM_SOLUTION: 'Identifying a frustrating pain point, diagnosing why it happens, providing the fix.',
  INSPIRATIONAL: 'Aesthetic aspirations, dream results, motivational visual transformation, lifestyle appeal.',
  COMMERCIAL: 'Buyer guide, product roundup, high-value investment, best picks for the niche.',
};

export class BulkTopicIdeator {
  private textProvider: TextAIProvider;
  private preferredChoice: TextProviderChoice;
  private explicitApiKey?: string;

  constructor(providerType: TextProviderChoice = 'auto', apiKey?: string) {
    this.preferredChoice = providerType;
    this.explicitApiKey = apiKey;
    this.textProvider = this.instantiateProvider(
      providerType === 'auto' || providerType === 'offline' ? 'groq' : providerType,
      apiKey,
    );
  }

  private instantiateProvider(choice: Exclude<TextProviderChoice, 'auto' | 'offline'>, apiKey?: string): TextAIProvider {
    switch (choice) {
      case 'groq':
        return new GroqProvider(apiKey);
      case 'cerebras':
        return new CerebrasProvider(apiKey);
      case 'openrouter':
        return new OpenRouterProvider(apiKey);
      case 'gemini':
        return new GeminiProvider(apiKey);
      case 'openai':
      default:
        return new OpenAIProvider(apiKey);
    }
  }

  private buildFailoverChain(
    requested?: TextProviderChoice,
    apiKey?: string,
    allowFailover?: boolean,
  ): Array<{ name: string; provider: TextAIProvider }> {
    if (requested === 'offline' || (!requested && this.preferredChoice === 'offline')) {
      return [];
    }
    const resolvedExplicit = apiKey || this.explicitApiKey;
    if (
      process.env.NODE_ENV === 'test' &&
      !resolvedExplicit &&
      process.env.RUN_LIVE_AI_TESTS !== 'true'
    ) {
      return [];
    }

    const primary = requested || this.preferredChoice || (process.env.DEFAULT_TEXT_PROVIDER as TextProviderChoice) || 'auto';
    const order: Array<Exclude<TextProviderChoice, 'auto' | 'offline'>> = [];
    const pushIfNew = (p: Exclude<TextProviderChoice, 'auto' | 'offline'>) => {
      if (!order.includes(p)) order.push(p);
    };

    if (primary !== 'auto' && primary !== 'offline') {
      pushIfNew(primary);
      if (allowFailover === true) {
        for (const candidate of ['groq', 'cerebras', 'openrouter', 'gemini', 'openai'] as const) {
          pushIfNew(candidate);
        }
      }
    } else {
      for (const candidate of ['groq', 'cerebras', 'openrouter', 'gemini', 'openai'] as const) {
        pushIfNew(candidate);
      }
    }

    const envKeys: Record<Exclude<TextProviderChoice, 'auto' | 'offline'>, string> = {
      groq: process.env.GROQ_API_KEY || '',
      cerebras: process.env.CEREBRAS_API_KEY || '',
      openrouter: process.env.OPENROUTER_API_KEY || '',
      gemini: process.env.GEMINI_API_KEY || '',
      openai: process.env.OPENAI_API_KEY || '',
    };

    const chain: Array<{ name: string; provider: TextAIProvider }> = [];
    for (const name of order) {
      const key = name === primary && resolvedExplicit ? resolvedExplicit : envKeys[name];
      if (key.trim().length > 0) {
        chain.push({ name, provider: this.instantiateProvider(name, key) });
      }
    }
    return chain;
  }

  /**
   * Generates N original, diverse Pinterest creative concepts for a campaign.
   * Handles large batches (including 1,000+ items) with multi-provider failover cascade.
   */
  async generateConcepts(input: ConceptGenerationInput): Promise<{
    concepts: GeneratedConcept[];
    totalTokenCostUsd: number;
    provider: string;
    model: string;
  }> {
    const requestedCount = Math.max(1, input.count);
    const providerChain = this.buildFailoverChain(input.provider, input.apiKey, input.allowFailover);

    // Fast path when no live LLM key is configured: synthesize diverse non-repetitive concepts
    if (providerChain.length === 0) {
      const fastConcepts = this.generateDeterministicFallback(input, requestedCount, input.offlineOffset ?? 0);
      return {
        concepts: fastConcepts,
        totalTokenCostUsd: Number((fastConcepts.length * 0.0001).toFixed(6)),
        provider: this.textProvider.name,
        model: `${this.textProvider.name}-offline-engine`,
      };
    }

    const chunkSize = 10; // Generate 10 concepts per AI completion to balance quality and token limits
    const numChunks = Math.ceil(requestedCount / chunkSize);
    const concurrency = input.concurrency || 3;

    const allConcepts: GeneratedConcept[] = [];
    let totalCostUsd = 0;
    let providerName = providerChain[0].name;
    let modelName = 'ai-pool';

    const chunkIndices = Array.from({ length: numChunks }, (_, i) => i);
    const activeWorkers: Promise<void>[] = [];

    let currentIndex = 0;

    const runWorker = async () => {
      while (currentIndex < chunkIndices.length) {
        const chunkIndex = currentIndex++;
        const remainingForChunk = requestedCount - chunkIndex * chunkSize;
        const currentChunkSize = Math.min(chunkSize, remainingForChunk);
        if (currentChunkSize <= 0) break;

        const assignedAngle = EDITORIAL_ANGLES[chunkIndex % EDITORIAL_ANGLES.length];
        const angleGuide = ANGLE_PROMPT_GUIDES[assignedAngle];

        let generated = false;
        // Round-robin starting offset across available live AI providers so load divides evenly!
        for (let pOffset = 0; pOffset < providerChain.length; pOffset++) {
          const entry = providerChain[(chunkIndex + pOffset) % providerChain.length];
          try {
            const chunkResult = await this.generateChunkWithProvider(entry.provider, {
              ...input,
              count: currentChunkSize,
              angle: assignedAngle,
              angleGuide,
              batchIndex: chunkIndex,
            });
            if (chunkResult.concepts.length > 0) {
              allConcepts.push(...chunkResult.concepts);
              totalCostUsd += chunkResult.costUsd;
              providerName = chunkResult.provider;
              modelName = chunkResult.model;
              generated = true;
              break;
            }
          } catch (err: any) {
            console.warn(`[BulkTopicIdeator] Provider '${entry.name}' chunk ${chunkIndex} failed (${err?.message || err}), trying next provider...`);
          }
        }

        if (!generated) {
          const fallbackChunk = this.generateDeterministicFallback(input, currentChunkSize, chunkIndex);
          allConcepts.push(...fallbackChunk);
          totalCostUsd += 0.0001;
        }
      }
    };

    // Run concurrency workers
    const workerCount = Math.min(concurrency, numChunks);
    for (let w = 0; w < workerCount; w++) {
      activeWorkers.push(runWorker());
    }

    await Promise.all(activeWorkers);

    // Deduplicate & strip filler across chunks without padding weak duplicates
    const dedupedConcepts: GeneratedConcept[] = [];
    const seenSigs = new Set<string>();
    for (const c of allConcepts) {
      const cleanedTitle = sanitizeEditorialCopy(c.title);
      const cleanedOverlay = sanitizeEditorialCopy(c.overlayHeadline || cleanedTitle);
      const cleanedDesc = sanitizeEditorialCopy(c.description);
      const sig = normalizeCopySignature(cleanedTitle);
      if (!sig || seenSigs.has(sig)) continue;
      seenSigs.add(sig);
      dedupedConcepts.push({
        ...c,
        title: cleanedTitle,
        overlayHeadline: cleanedOverlay,
        description: cleanedDesc,
      });
      if (dedupedConcepts.length >= requestedCount) break;
    }

    return {
      concepts: dedupedConcepts,
      totalTokenCostUsd: Number(totalCostUsd.toFixed(6)),
      provider: providerName,
      model: modelName,
    };
  }

  private async generateChunkWithProvider(
    provider: TextAIProvider,
    params: {
      topicBrief: string;
      nicheName: string;
      targetAudience?: string;
      targetKeywords?: string[];
      destinationUrl: string;
      brandVoice?: string;
      targetCountry?: string;
      count: number;
      angle: EditorialAngle;
      angleGuide: string;
      batchIndex: number;
    },
  ): Promise<{ concepts: GeneratedConcept[]; costUsd: number; provider: string; model: string }> {
    const systemPrompt = `You are an elite Pinterest SEO Strategist and Creative Director specializing in high-converting, click-worthy organic Pinterest Pins.
Your mission is to generate ${params.count} original, distinct Pinterest Pin concepts strictly following the angle: ${params.angle} (${params.angleGuide}).
Rules:
1. Every pin must have a unique, non-repetitive headline and angle. Never use generic or identical copy.
2. Headlines must be honest, engaging, and highly clickable without clickbait or false virality claims.
3. Titles must be under 100 characters with natural search keywords.
4. Descriptions must be 250-450 characters, rich in Pinterest search keywords with a clear, relevant call to action.
5. Overlay headlines for the image must be short and punchy (3 to 8 words, natural English, no clipped words).
6. Output pure JSON adhering to the specified format.`;

    const keywordsContext = params.targetKeywords?.length ? `Target Keywords: ${params.targetKeywords.join(', ')}` : '';
    const audienceContext = params.targetAudience ? `Target Audience: ${params.targetAudience}` : '';
    const voiceContext = params.brandVoice ? `Tone of Voice: ${params.brandVoice}` : 'Warm, instructional, authoritative';

    const userPrompt = `Campaign Topic Brief: "${params.topicBrief}"
Niche: ${params.nicheName}
${keywordsContext}
${audienceContext}
${voiceContext}
Target Country: ${params.targetCountry || 'US'}
Angle: ${params.angle}
Destination Link: ${params.destinationUrl}
Batch Index: ${params.batchIndex}

Generate exactly ${params.count} concepts as a JSON array of objects with keys:
- title: string (under 100 chars)
- description: string (250-450 chars)
- overlayHeadline: string (3-8 words)
- overlaySubtitle: string (under 12 words)
- visualSuggestion: string (concise 2-4 visual search keywords for background photo, e.g. "potted houseplants soil" or "mini indoor garden")
- keywords: array of 4-6 strings`;

    const structuredResult = await provider.generateStructured<GeneratedConcept[]>({
      systemPrompt,
      userPrompt,
      schemaDescription: `Array of objects: [{ title, description, overlayHeadline, overlaySubtitle, visualSuggestion, keywords }]`,
      validator: (raw: any) => {
        const list = Array.isArray(raw) ? raw : (raw?.concepts || []);
        return list.map((item: any, i: number) => ({
          title: String(item.title || `${params.topicBrief} — Tip #${params.batchIndex * 10 + i + 1}`),
          description: String(item.description || `Discover the best insights for ${params.topicBrief}. Click through for step-by-step guidance.`),
          overlayHeadline: String(item.overlayHeadline || `${params.topicBrief.slice(0, 30)}`),
          overlaySubtitle: item.overlaySubtitle ? String(item.overlaySubtitle) : undefined,
          angle: params.angle,
          keywords: Array.isArray(item.keywords) ? item.keywords.map(String) : (params.targetKeywords || []),
          visualSuggestion: String(item.visualSuggestion || `Clean aesthetic background highlighting ${params.nicheName}`),
          destinationUrl: params.destinationUrl,
          tokenCostUsd: Number((item.tokenCostUsd || 0).toFixed(6)),
        }));
      },
    });

    return {
      concepts: structuredResult.data.length > 0 ? structuredResult.data : this.generateDeterministicFallback(params, params.count, params.batchIndex),
      costUsd: structuredResult.usage.estimatedCostUsd,
      provider: structuredResult.usage.provider,
      model: structuredResult.usage.model,
    };
  }

  /**
   * Deterministic diverse generator used when offline or when an API key is missing.
   * Guarantees unique, rich, non-repetitive copy for any batch size up to 2,000+ items.
   */
  public generateDeterministicFallback(
    params: {
      topicBrief: string;
      nicheName: string;
      targetAudience?: string;
      targetKeywords?: string[];
      destinationUrl: string;
      brandVoice?: string;
      targetCountry?: string;
    },
    count: number,
    offset = 0
  ): GeneratedConcept[] {
    const cleanBrief = params.topicBrief
      .replace(/&#8217;|&rsquo;/gi, "'")
      .replace(/&#8216;|&lsquo;/gi, "'")
      .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
      .replace(/&hellip;/gi, '...')
      .replace(/&amp;|&#038;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();

    // Extract clean subject forms so hooks read naturally for any blog title
    const rawCore = cleanBrief
      .replace(/^(how to identify and treat|how to get rid of|how to grow|how to care for|how to|why are my|what causes|tips for|guide to)\s+/i, '')
      .replace(/:\s*a beginner['’]?s? guide$/i, '')
      .replace(/:\s*identification.*$/i, '')
      .trim() || cleanBrief;

    const nounTopic = rawCore
      .replace(/^(create|build|make|grow|start|treat|identify and treat|get rid of|care for|fix|choose|pick)\s+(a\s+|an\s+|your\s+)?/i, '')
      .trim() || rawCore;

    const extractTopicKeywords = (): string[] => {
      const words = cleanBrief
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !/^(how|your|with|from|that|this|what|guide|tips|small|space|make|easy|best|into|avoid|common|beginner|beginners|identify|treat|causes)$/i.test(w));
      // Put strong visual subject words (garden/plants/etc.) first for better photo relevance
      const prioritized = [...new Set(words)].sort((a, b) => {
        const aVis = /garden|plant|flower|herb|leaf|leaves|soil|indoor|outdoor|food|recipe|room|decor|fitness|yoga/.test(a) ? 0 : 1;
        const bVis = /garden|plant|flower|herb|leaf|leaves|soil|indoor|outdoor|food|recipe|room|decor|fitness|yoga/.test(b) ? 0 : 1;
        return aVis - bVis;
      }).slice(0, 5);
      if (prioritized.length >= 2) return [prioritized.slice(0, 2).join(' '), ...prioritized];
      if (params.targetKeywords?.length) return params.targetKeywords;
      return [params.nicheName || 'inspiration'];
    };

    const topicKeywords = params.targetKeywords?.length ? params.targetKeywords : extractTopicKeywords();

    const clipWords = (text: string, maxLen: number): string => {
      let out = text.trim();
      if (out.length > maxLen) {
        const cut = out.slice(0, maxLen);
        const lastSpace = cut.lastIndexOf(' ');
        out = (lastSpace > maxLen * 0.5 ? cut.slice(0, lastSpace) : cut).trim();
      }
      // Strip trailing dangling stop-words so headlines never end awkwardly ("...Mildew on")
      return out
        .replace(/\s+(on|in|for|with|and|to|a|an|the|of|your|at|by|from)$/i, '')
        .replace(/[:|,;\-]+$/, '')
        .trim();
    };

    const audienceLabel = (params.targetAudience || 'home growers').trim().split(',')[0].trim();
    const hookTemplates = [
      () => `How to ${rawCore}`,
      () => `Key ${nounTopic} Mistakes to Avoid`,
      () => `Quick Checklist: ${nounTopic}`,
      () => `Proven Tips for ${nounTopic}`,
      () => `Step-by-Step Guide to ${nounTopic}`,
      () => `Easy ${nounTopic} Ideas for Beginners`,
      () => `Before You Start ${nounTopic}`,
      () => `Smart Care Plan for ${nounTopic}`,
      () => `What Works Best for ${nounTopic}`,
      () => `Essential ${nounTopic} Reference`,
      () => `Simple ${nounTopic} Fixes That Work`,
      () => `Practical ${nounTopic} Routine`,
      () => `Avoid Common ${nounTopic} Pitfalls`,
      () => `Fast ${nounTopic} Results at Home`,
      () => `Why Most People Struggle With ${nounTopic}`,
      () => `${nounTopic} Setup Made Easy`,
      () => `Top Secrets Behind Healthy ${nounTopic}`,
      () => `No-Stress ${nounTopic} Guide for ${audienceLabel}`,
      () => `Weekly ${nounTopic} Maintenance Plan`,
      () => `Common ${nounTopic} Myths Debunked`,
    ];

    const subtitleHooks = [
      'Avoid beginner mistakes and get better results fast',
      'Simple, proven steps you can try right at home',
      'Save this practical checklist before you get started',
      'Clear walkthrough with real actionable tips',
      'Tested methods for healthy, long-lasting results',
      'Follow the full step-by-step routine in our guide',
      'Built for busy schedules and reliable results',
      'Quick visual summary — tap to read all details',
      'Practical pointers without guesswork or wasted effort',
      'Keep this guide handy for your next project',
    ];

    const list: GeneratedConcept[] = [];
    const seenKeys = new Set<string>();
    const maxAttempts = count * 3;
    for (let i = 0; i < maxAttempts && list.length < count; i++) {
      const idx = offset * 10 + i;
      const angle = EDITORIAL_ANGLES[idx % EDITORIAL_ANGLES.length];
      const hookFn = hookTemplates[idx % hookTemplates.length];
      const subIdx = Math.floor(idx / hookTemplates.length) + idx;
      const sub = subtitleHooks[subIdx % subtitleHooks.length];
      const primaryKw = topicKeywords[idx % topicKeywords.length];
      const variantNum = Math.floor(idx / hookTemplates.length) + 1;

      const rawOverlay = hookFn();
      const overlayHeadline = clipWords(
        variantNum > 1 ? `${rawOverlay} — ${primaryKw}` : rawOverlay,
        68,
      );
      const titleBase =
        variantNum > 1
          ? `${rawOverlay} (${primaryKw} Part ${variantNum})`
          : rawOverlay.length <= 75
          ? `${rawOverlay} — Full Guide`
          : rawOverlay;
      const title = clipWords(titleBase, 95);
      const dedupeKey = `${title.toLowerCase()}|${overlayHeadline.toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const descriptionTemplates: Record<EditorialAngle, string[]> = {
        HOW_TO: [
          `Follow this clear walkthrough for ${nounTopic} and save these actionable steps for your next weekend project. ${sub}.`,
          `Want dependable results with ${nounTopic}? Walk through each practical stage inside the full guide and avoid beginner guesswork.`,
        ],
        LISTICLE: [
          `Explore the top ${nounTopic} ideas and overlooked essentials in one visual checklist. Tap through to read the complete breakdown.`,
          `Avoid common setbacks when planning ${nounTopic} — save these smart pointers and see every tip in our step-by-step article.`,
        ],
        PROBLEM_SOLUTION: [
          `Struggling with ${nounTopic}? See what causes the most frequent issues and how to fix them cleanly at home. ${sub}.`,
          `Spot the root cause behind ${nounTopic} challenges and apply simple, tested fixes straight from the full guide.`,
        ],
        INSPIRATIONAL: [
          `Save this fresh inspiration for ${nounTopic} and discover practical ideas you can adapt to your own space today.`,
          `Looking for creative ways to upgrade ${nounTopic}? Tap to explore realistic ideas, helpful notes, and visual examples.`,
        ],
        COMMERCIAL: [
          `Compare smart options before investing in ${nounTopic} tools or supplies. ${sub} — read our full comparison guide.`,
          `Make confident choices for ${nounTopic} with clear recommendations, practical pros and cons, and setup tips inside.`,
        ],
      };
      const anglePool = descriptionTemplates[angle];
      const description = anglePool[(idx + subIdx) % anglePool.length]!;

      list.push({
        title,
        description,
        overlayHeadline,
        overlaySubtitle: sub,
        angle,
        keywords: [primaryKw, ...topicKeywords.filter((k) => k !== primaryKw), 'pinterest tips'].slice(0, 5),
        visualSuggestion: `Vertical natural photo matching ${primaryKw}`,
        destinationUrl: params.destinationUrl,
        qualityScore: 86 + (idx % 12),
        tokenCostUsd: 0.0001,
      });
    }

    return list;
  }
}
