import type { PricingDecision } from "./pricing-engine";

export type ExplanationSource = "ai" | "fallback";

export interface PricingExplanation {
  sku: string;
  action: "lower" | "raise";
  recommendedPrice: number;
  reason: string;
  tradeoff: string;
  source: ExplanationSource;
}

export function createFallbackExplanation(
  decision: PricingDecision,
): PricingExplanation {
  if (decision.recommendedPrice === null || decision.action === "hold") {
    throw new Error(`Cannot explain non-actionable SKU ${decision.sku}`);
  }

  if (decision.action === "lower") {
    return {
      sku: decision.sku,
      action: "lower",
      recommendedPrice: decision.recommendedPrice,
      reason: `Undercuts the competitor by ₹${decision.competitorPrice - decision.recommendedPrice} while staying ₹${decision.recommendedPrice - decision.marginFloor} above the floor.`,
      tradeoff: `Lowers price by ₹${decision.ourPrice - decision.recommendedPrice} to prioritize Buy Box recovery.`,
      source: "fallback",
    };
  }

  return {
    sku: decision.sku,
    action: "raise",
    recommendedPrice: decision.recommendedPrice,
    reason: `Moves within ₹${decision.competitorPrice - decision.recommendedPrice} of the competitor while remaining competitive.`,
    tradeoff: `Captures ₹${decision.recommendedPrice - decision.ourPrice} of available price headroom.`,
    source: "fallback",
  };
}

export function createFallbackExplanations(
  decisions: readonly PricingDecision[],
): PricingExplanation[] {
  return decisions.map(createFallbackExplanation);
}
