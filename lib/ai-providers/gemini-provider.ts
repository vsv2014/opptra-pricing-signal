import type { AIProvider, AIProviderRequest } from "./types";
import { GEMINI_SCHEMA, SYSTEM_PROMPT, buildUserPayload } from "./prompt";

const REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_MODEL = "gemini-2.0-flash";

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

export const geminiProvider: AIProvider = {
  id: "gemini",

  isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY);
  },

  async requestExplanations({ decisions }: AIProviderRequest) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("gemini is not configured");
    }

    const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [
              { role: "user", parts: [{ text: buildUserPayload(decisions) }] },
            ],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
              responseSchema: GEMINI_SCHEMA,
            },
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`gemini request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as GeminiResponse;
      const rawPayload = payload.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawPayload) {
        throw new Error("gemini returned an empty response");
      }

      return rawPayload;
    } finally {
      clearTimeout(timeout);
    }
  },
};
