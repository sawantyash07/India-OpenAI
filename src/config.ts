import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

export type LLMProvider = 'gemini' | 'openai' | 'groq' | 'openrouter' | 'mock';

function detectProvider(): LLMProvider {
  const explicit = (process.env.LLM_PROVIDER || '').toLowerCase().trim();
  if (
    explicit === 'gemini' ||
    explicit === 'openai' ||
    explicit === 'groq' ||
    explicit === 'openrouter' ||
    explicit === 'mock'
  ) {
    return explicit;
  }
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return 'mock';
}

const provider = detectProvider();

const defaultModels: Record<LLMProvider, string> = {
  gemini: 'gemini-3-flash-preview',
  openai: 'gpt-4o-mini',
  groq: 'openai/gpt-oss-120b',
  openrouter: 'google/gemini-3-flash-preview',
  mock: 'deterministic-local',
};

const isVercel = Boolean(process.env.VERCEL);

export const config = {
  port: Number(process.env.PORT || 4000),
  isVercel,
  jwtSecret:
    process.env.JWT_SECRET ||
    'twiggy-genie-dev-secret-change-in-production-2026',
  dbPath: process.env.DB_PATH
    ? path.resolve(ROOT_DIR, process.env.DB_PATH)
    : isVercel
      ? '/tmp/twiggy.db'
      : path.resolve(ROOT_DIR, 'data/twiggy.db'),
  datasetDir: path.resolve(ROOT_DIR, 'twiggy_genie_v1'),
  orderSimStepMs: Number(process.env.ORDER_SIM_STEP_MS || 6000),
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS || 10 * 60 * 1000),
  highValueThresholdInr: Number(process.env.HIGH_VALUE_THRESHOLD_INR || 2000),
  deliveryFeeInr: 29,
  freeDeliveryAboveInr: 499,
  gstRate: 0.05,
  llm: {
    provider,
    model: process.env.LLM_MODEL || defaultModels[provider],
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    groqApiKey: process.env.GROQ_API_KEY || '',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  },
  publicBaseUrl:
    process.env.PUBLIC_BASE_URL ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : `http://localhost:${process.env.PORT || 4000}`),
};
