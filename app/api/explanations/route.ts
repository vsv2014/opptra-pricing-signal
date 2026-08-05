import OpenAI from "openai";
import { NextResponse } from "next/server";
import { validateAIExplanationPayload } from "@/lib/ai-validation";
import { createFallbackExplanations } from "@/lib/explanation-fallback";
import { PRICING_SNAPSHOT } from "@/lib/pricing-data";
import {
  getActionableDecisions,
  getPrioritizedDecisions,
} from "@/lib/pricing-engine";

export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are a Pricing Operations Copilot.
The pricing engine has already made every decision and calculated every price.
Never calculate, change, or recommend a different price.
Echo sku, action, and recommendedPrice exactly as supplied.
Explain the recommendation, why it is safe, and its tradeoff.
Never invent business metrics, percentages, margin rates, sales impact, or certainty.
Keep reason and tradeoff under 35 words combined.
Return JSON only.`;

const RESPONSE_SCHEMA = {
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
        required: [
          "sku",
          "action",
          "recommendedPrice",
          "reason",
          "tradeoff",
        ],
      },
    },
  },
  required: ["recommendations"],
} as const;

export async function POST() {
  const decisions = getActionableDecisions(
    getPrioritizedDecisions(PRICING_SNAPSHOT),
  );
  const fallback = () =>
    NextResponse.json({
      explanations: createFallbackExplanations(decisions),
      usedFallback: true,
    });

  if (!process.env.OPENAI_API_KEY) {
    return fallback();
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      temperature: 0.2,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "pricing_explanations",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: JSON.stringify({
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
          }),
        },
      ],
    });

    const rawPayload = completion.choices[0]?.message.content;
    if (!rawPayload) {
      return fallback();
    }

    const explanations = validateAIExplanationPayload(rawPayload, decisions);

    return NextResponse.json({
      explanations,
      usedFallback: explanations.some(
        (explanation) => explanation.source === "fallback",
      ),
    });
  } catch {
    return fallback();
  }
}
