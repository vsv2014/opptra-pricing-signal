import type { PricingDecision } from "@/lib/pricing-engine";

export const SYSTEM_PROMPT = `You are a Pricing Operations Copilot.
The pricing engine has already made every decision and calculated every price.
Never calculate, change, or recommend a different price.
Echo sku, action, and recommendedPrice exactly as supplied.
Write "reason" as one complete sentence grounded in the exact rupee numbers
supplied — how far below the competitor (competitorPrice - recommendedPrice),
and how far above the margin floor (recommendedPrice - marginFloor).
Example: "₹10 below competitor and ₹139 above the floor."
Never invent or round those deltas. If the gap is ₹10, write ₹10 — never ₹0.
Write "tradeoff" as one complete sentence that names the rupee change AND
the purpose. For lower actions use: "Lowers price by ₹X to prioritize Buy Box recovery."
For raise actions use: "Raises price by ₹X to capture available headroom."
Never omit the purpose clause. Never write only "Lowers price by ₹X."
Never invent business metrics, percentages, margin rates, sales impact, or
certainty that is not present in the supplied numbers.
Never write vague or single-word text such as "Competitor price" or "Margin".
Keep reason and tradeoff under 35 words combined.
Return JSON only.`;

const RECOMMENDATION_FIELDS = [
  "sku",
  "action",
  "recommendedPrice",
  "reason",
  "tradeoff",
] as const;

/** Strict JSON Schema (draft-style) understood by OpenAI-compatible APIs. */
export const OPENAI_COMPATIBLE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    recommendations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          sku: { type: "string" },
          action: { type: "string", enum: ["lower", "raise"] },
          recommendedPrice: { type: "number" },
          reason: { type: "string" },
          tradeoff: { type: "string" },
        },
        required: [...RECOMMENDATION_FIELDS],
      },
    },
  },
  required: ["recommendations"],
} as const;

/** Gemini's schema dialect uses upper-case types and no `additionalProperties`. */
export const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    recommendations: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          sku: { type: "STRING" },
          action: { type: "STRING", enum: ["lower", "raise"] },
          recommendedPrice: { type: "NUMBER" },
          reason: { type: "STRING" },
          tradeoff: { type: "STRING" },
        },
        required: [...RECOMMENDATION_FIELDS],
      },
    },
  },
  required: ["recommendations"],
} as const;

/** Plain-language shape description for providers with no schema enforcement. */
export const JSON_SHAPE_HINT =
  'Respond with exactly this JSON shape: {"recommendations":[{"sku":string,"action":"lower"|"raise","recommendedPrice":number,"reason":string,"tradeoff":string}]}';

export function buildUserPayload(decisions: readonly PricingDecision[]): string {
  return JSON.stringify({
    task: "Explain these immutable pricing-engine decisions.",
    decisions: decisions.map((decision) => ({
      sku: decision.sku,
      action: decision.action,
      currentPrice: decision.ourPrice,
      competitorPrice: decision.competitorPrice,
      marginFloor: decision.marginFloor,
      recommendedPrice: decision.recommendedPrice,
      floorBuffer: decision.floorBuffer,
    })),
  });
}
