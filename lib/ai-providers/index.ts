import { geminiProvider } from "./gemini-provider";
import { groqProvider, openAIProvider } from "./openai-compatible-provider";
import type { AIProvider } from "./types";

const ALL_PROVIDERS: Record<string, AIProvider> = {
  openai: openAIProvider,
  groq: groqProvider,
  gemini: geminiProvider,
};

const DEFAULT_ORDER = ["openai", "groq", "gemini"];

/**
 * Returns configured providers in priority order. A pricing tool that only
 * works when one vendor is healthy is a liability — this lets the route fail
 * over to the next configured provider instead of showing no explanation.
 */
export function getConfiguredProviders(): AIProvider[] {
  const orderEnv = process.env.AI_PROVIDER_ORDER?.trim();
  const order = (orderEnv && orderEnv.length > 0 ? orderEnv : DEFAULT_ORDER.join(","))
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter((id, index, all) => id.length > 0 && all.indexOf(id) === index);

  return order
    .map((id) => ALL_PROVIDERS[id])
    .filter((provider): provider is AIProvider => Boolean(provider?.isConfigured()));
}

export type { AIProvider } from "./types";
