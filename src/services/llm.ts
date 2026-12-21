import OpenAI from 'openai';
import { config, type LLMProvider } from '../config.js';

// Approximate pricing in USD per 1M tokens for transparent eval cost reporting
const MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'gemini-3-flash-preview': { input: 0.5, output: 3.0 },
  'gemini-3.1-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-3.5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-3.5-flash': { input: 0.3, output: 1.2 },
  'gemini-2.5-flash': { input: 0.15, output: 0.6 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4o': { input: 2.5, output: 10.0 },
  'openai/gpt-oss-120b': { input: 0.15, output: 0.6 },
  'openai/gpt-oss-20b': { input: 0.075, output: 0.3 },
  'qwen/qwen3.8-27b': { input: 0.12, output: 0.48 },
  'llama-3.3-70b-versatile': { input: 0.59, output: 0.79 },
  'llama-3.1-8b-instant': { input: 0.05, output: 0.08 },
};

export interface LLMClientInfo {
  client: OpenAI;
  provider: LLMProvider;
  model: string;
}

export function getProviderCandidates(): LLMClientInfo[] {
  const candidates: LLMClientInfo[] = [];
  const push = (provider: LLMProvider, apiKey: string, baseURL: string | undefined, model: string) => {
    if (!apiKey) return;
    candidates.push({
      provider,
      model,
      client: new OpenAI({ apiKey, baseURL, maxRetries: 1, timeout: 30000 }),
    });
  };

  // Explicit choice first; skip broken/unconfigured providers during evals if SKIP_FALLBACK=1
  const preferred = config.llm.provider;
  const preferredModel = config.llm.model;
  const skipOtherProviders = process.env.LLM_SKIP_OTHER_PROVIDERS === '1';

  const map: Record<Exclude<LLMProvider, 'mock'>, () => void> = {
    gemini: () => {
      const geminiModels = [
        preferred === 'gemini' ? preferredModel : 'gemini-3-flash-preview',
        'gemini-3.1-flash-lite',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash',
      ];
      for (const gm of Array.from(new Set(geminiModels))) {
        push(
          'gemini',
          config.llm.geminiApiKey,
          'https://generativelanguage.googleapis.com/v1beta/openai/',
          gm
        );
      }
    },
    openai: () =>
      push(
        'openai',
        config.llm.openaiApiKey,
        undefined,
        preferred === 'openai' ? preferredModel : 'gpt-4o-mini'
      ),
    groq: () => {
      push(
        'groq',
        config.llm.groqApiKey,
        'https://api.groq.com/openai/v1',
        preferred === 'groq' ? preferredModel : 'openai/gpt-oss-120b'
      );
      if (preferredModel !== 'openai/gpt-oss-20b') {
        push(
          'groq',
          config.llm.groqApiKey,
          'https://api.groq.com/openai/v1',
          'openai/gpt-oss-20b'
        );
      }
      if (preferredModel !== 'qwen/qwen3.8-27b') {
        push(
          'groq',
          config.llm.groqApiKey,
          'https://api.groq.com/openai/v1',
          'qwen/qwen3.8-27b'
        );
      }
    },
    openrouter: () =>
      push(
        'openrouter',
        config.llm.openrouterApiKey,
        'https://openrouter.ai/api/v1',
        preferred === 'openrouter' ? preferredModel : 'google/gemini-3-flash-preview'
      ),
  };

  if (preferred !== 'mock' && map[preferred]) {
    map[preferred]();
  }
  if (!skipOtherProviders) {
    for (const key of ['groq', 'gemini', 'openai', 'openrouter'] as const) {
      if (key !== preferred) map[key]();
    }
  }

  return candidates;
}

export function estimateCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number
): number {
  const price = MODEL_PRICING[model] || { input: 0.2, output: 0.6 };
  return (
    (promptTokens / 1_000_000) * price.input +
    (completionTokens / 1_000_000) * price.output
  );
}
