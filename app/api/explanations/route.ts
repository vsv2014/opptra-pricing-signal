import { NextResponse } from "next/server";
import { getConfiguredProviders } from "@/lib/ai-providers";
import { validateAIExplanationPayload } from "@/lib/ai-validation";
import { createFallbackExplanations } from "@/lib/explanation-fallback";
import { PRICING_SNAPSHOT } from "@/lib/pricing-data";
import {
  getActionableDecisions,
  getPrioritizedDecisions,
} from "@/lib/pricing-engine";

export const runtime = "nodejs";

export async function POST() {
  const decisions = getActionableDecisions(
    getPrioritizedDecisions(PRICING_SNAPSHOT),
  );

  if (decisions.length === 0) {
    return NextResponse.json({ explanations: [], usedFallback: false });
  }

  for (const provider of getConfiguredProviders()) {
    let rawPayload: string;

    try {
      rawPayload = await provider.requestExplanations({ decisions });
    } catch (error) {
      console.error(`[ai-provider:${provider.id}]`, error);
      // This provider is unreachable or misconfigured; fail over silently.
      continue;
    }

    const explanations = validateAIExplanationPayload(rawPayload, decisions);
    const hasAiExplanation = explanations.some(
      (explanation) => explanation.source === "ai",
    );

    // A provider that returns nothing usable (bad JSON, wrong SKUs, etc.)
    // is treated the same as an outage: move to the next configured provider
    // rather than surfacing that provider's failure to the operator.
    if (hasAiExplanation) {
      return NextResponse.json({
        explanations,
        usedFallback: explanations.some(
          (explanation) => explanation.source === "fallback",
        ),
      });
    }
  }

  return NextResponse.json({
    explanations: createFallbackExplanations(decisions),
    usedFallback: true,
  });
}
