import {
  createFallbackExplanation,
  type PricingExplanation,
} from "./explanation-fallback";
import {
  validatePricingDecision,
  type PricingDecision,
} from "./pricing-engine";

interface RawExplanation {
  sku?: unknown;
  action?: unknown;
  recommendedPrice?: unknown;
  reason?: unknown;
  tradeoff?: unknown;
}

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

const UNSUPPORTED_METRIC_PATTERN =
  /%|\b(?:percent(?:age)?|profit|revenue|sales|conversion|units?|roi|margin rate)\b/i;

// A real explanation is grounded in the actual numbers it was given (e.g.
// "₹10 below competitor, ₹139 above the floor"). Short, numberless text like
// "Competitor price" or "Margin" is generic filler dressed as intelligence
// and must be rejected in favor of the deterministic fallback.
const MIN_WORDS_PER_FIELD = 4;
const CONTAINS_NUMBER_PATTERN = /\d/;

function isValidExplanation(
  candidate: RawExplanation,
  decision: PricingDecision,
): candidate is Required<RawExplanation> {
  if (
    !validatePricingDecision(decision) ||
    decision.recommendedPrice === null ||
    decision.action === "hold"
  ) {
    return false;
  }

  if (
    candidate.sku !== decision.sku ||
    candidate.action !== decision.action ||
    candidate.recommendedPrice !== decision.recommendedPrice ||
    typeof candidate.reason !== "string" ||
    typeof candidate.tradeoff !== "string"
  ) {
    return false;
  }

  const reason = candidate.reason.trim();
  const tradeoff = candidate.tradeoff.trim();

  if (
    reason.length === 0 ||
    tradeoff.length === 0 ||
    wordCount(`${reason} ${tradeoff}`) > 35 ||
    wordCount(reason) < MIN_WORDS_PER_FIELD ||
    wordCount(tradeoff) < MIN_WORDS_PER_FIELD ||
    !CONTAINS_NUMBER_PATTERN.test(reason) ||
    !CONTAINS_NUMBER_PATTERN.test(tradeoff) ||
    UNSUPPORTED_METRIC_PATTERN.test(`${reason} ${tradeoff}`)
  ) {
    return false;
  }

  return decision.recommendedPrice >= decision.marginFloor;
}

export function validateAIExplanationPayload(
  rawPayload: string,
  decisions: readonly PricingDecision[],
): PricingExplanation[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawPayload);
  } catch {
    return decisions.map(createFallbackExplanation);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !Array.isArray((parsed as { recommendations?: unknown }).recommendations)
  ) {
    return decisions.map(createFallbackExplanation);
  }

  const candidates = (
    parsed as { recommendations: RawExplanation[] }
  ).recommendations;
  const expectedSkus = new Set(decisions.map((decision) => decision.sku));
  const seenSkus = new Set<string>();

  const hasHallucinatedOrDuplicateSku = candidates.some((candidate) => {
    if (typeof candidate?.sku !== "string") {
      return true;
    }

    const invalid =
      !expectedSkus.has(candidate.sku) || seenSkus.has(candidate.sku);
    seenSkus.add(candidate.sku);
    return invalid;
  });

  if (hasHallucinatedOrDuplicateSku) {
    return decisions.map(createFallbackExplanation);
  }

  return decisions.map((decision) => {
    const candidate = candidates.find((item) => item.sku === decision.sku);

    if (!candidate || !isValidExplanation(candidate, decision)) {
      return createFallbackExplanation(decision);
    }

    return {
      sku: candidate.sku as string,
      action: candidate.action as "lower" | "raise",
      recommendedPrice: candidate.recommendedPrice as number,
      reason: (candidate.reason as string).trim(),
      tradeoff: (candidate.tradeoff as string).trim(),
      source: "ai",
    };
  });
}
