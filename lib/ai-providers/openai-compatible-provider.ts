import OpenAI from "openai";
import type { AIProvider, AIProviderRequest } from "./types";
import {
  JSON_SHAPE_HINT,
  OPENAI_COMPATIBLE_SCHEMA,
  SYSTEM_PROMPT,
  buildUserPayload,
} from "./prompt";

const REQUEST_TIMEOUT_MS = 10_000;

interface OpenAICompatibleConfig {
  id: string;
  apiKeyEnv: string;
  modelEnv: string;
  defaultModel: string;
  baseURL?: string;
  /**
   * "json_schema" enforces the exact shape server-side (OpenAI). Some
   * OpenAI-compatible APIs only support the looser "json_object" mode, so the
   * shape is described in the prompt instead and still re-validated below.
   */
  responseFormat: "json_schema" | "json_object";
}

/**
 * Groq exposes an OpenAI-compatible chat completions API, so both providers
 * share this single implementation instead of duplicating request logic.
 */
export function createOpenAICompatibleProvider(
  config: OpenAICompatibleConfig,
): AIProvider {
  return {
    id: config.id,

    isConfigured() {
      return Boolean(process.env[config.apiKeyEnv]);
    },

    async requestExplanations({ decisions }: AIProviderRequest) {
      const apiKey = process.env[config.apiKeyEnv];
      if (!apiKey) {
        throw new Error(`${config.id} is not configured`);
      }

      const client = new OpenAI({
        apiKey,
        baseURL: config.baseURL,
        timeout: REQUEST_TIMEOUT_MS,
      });

      const systemPrompt =
        config.responseFormat === "json_object"
          ? `${SYSTEM_PROMPT}\n${JSON_SHAPE_HINT}`
          : SYSTEM_PROMPT;

      const completion = await client.chat.completions.create({
        model: process.env[config.modelEnv] ?? config.defaultModel,
        temperature: 0.2,
        response_format:
          config.responseFormat === "json_schema"
            ? {
                type: "json_schema",
                json_schema: {
                  name: "pricing_explanations",
                  strict: true,
                  schema: OPENAI_COMPATIBLE_SCHEMA,
                },
              }
            : { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: buildUserPayload(decisions) },
        ],
      });

      const rawPayload = completion.choices[0]?.message.content;
      if (!rawPayload) {
        throw new Error(`${config.id} returned an empty response`);
      }

      return rawPayload;
    },
  };
}

export const openAIProvider = createOpenAICompatibleProvider({
  id: "openai",
  apiKeyEnv: "OPENAI_API_KEY",
  modelEnv: "OPENAI_MODEL",
  defaultModel: "gpt-4o-mini",
  responseFormat: "json_schema",
});

export const groqProvider = createOpenAICompatibleProvider({
  id: "groq",
  apiKeyEnv: "GROQ_API_KEY",
  modelEnv: "GROQ_MODEL",
  defaultModel: "llama-3.3-70b-versatile",
  baseURL: "https://api.groq.com/openai/v1",
  responseFormat: "json_object",
});
