import { describe, expect, it } from "vitest";
import { PRICING_SNAPSHOT } from "./pricing-data";
import {
  getActionableDecisions,
  getPrioritizedDecisions,
} from "./pricing-engine";
import { validateAIExplanationPayload } from "./ai-validation";

const decisions = getActionableDecisions(
  getPrioritizedDecisions(PRICING_SNAPSHOT),
).slice(0, 2);

function validCandidate(index: number) {
  const decision = decisions[index];
  const competitorGap =
    decision.competitorPrice - (decision.recommendedPrice ?? 0);
  const priceMove = Math.abs(
    decision.ourPrice - (decision.recommendedPrice ?? 0),
  );

  return {
    sku: decision.sku,
    action: decision.action,
    recommendedPrice: decision.recommendedPrice,
    reason: `₹${competitorGap} below the competitor and ₹${decision.floorBuffer} above the floor.`,
    tradeoff:
      decision.action === "raise"
        ? `Raises price by ₹${priceMove} to capture available headroom.`
        : `Lowers price by ₹${priceMove} to prioritize Buy Box recovery.`,
  };
}

describe("AI explanation validation", () => {
  it("accepts valid explanations that echo deterministic decisions", () => {
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [validCandidate(0), validCandidate(1)],
      }),
      decisions,
    );

    expect(result.every((item) => item.source === "ai")).toBe(true);
  });

  it("falls back for invalid JSON", () => {
    const result = validateAIExplanationPayload("{broken", decisions);

    expect(result.every((item) => item.source === "fallback")).toBe(true);
  });

  it("falls back only for an expected SKU missing from the response", () => {
    const result = validateAIExplanationPayload(
      JSON.stringify({ recommendations: [validCandidate(0)] }),
      decisions,
    );

    expect(result[0].source).toBe("ai");
    expect(result[1].source).toBe("fallback");
  });

  it("rejects the entire payload when the model hallucinates a SKU", () => {
    const hallucinated = { ...validCandidate(1), sku: "SKU-999" };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [validCandidate(0), hallucinated],
      }),
      decisions,
    );

    expect(result.every((item) => item.source === "fallback")).toBe(true);
  });

  it("rejects duplicate SKUs", () => {
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [validCandidate(0), validCandidate(0)],
      }),
      decisions,
    );

    expect(result.every((item) => item.source === "fallback")).toBe(true);
  });

  it("rejects a price changed by AI, including a floor violation", () => {
    const unsafe = {
      ...validCandidate(0),
      recommendedPrice: decisions[0].marginFloor - 1,
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [unsafe, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
    expect(result[0].recommendedPrice).toBe(decisions[0].recommendedPrice);
    expect(result[1].source).toBe("ai");
  });

  it("rejects an incorrect action direction", () => {
    const wrongAction = { ...validCandidate(0), action: "raise" };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [wrongAction, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
  });

  it("rejects explanations longer than 35 words", () => {
    const verbose = {
      ...validCandidate(0),
      reason: Array.from({ length: 36 }, () => "word").join(" "),
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [verbose, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
  });

  it("rejects generic, numberless filler text such as 'Competitor price' or 'Margin'", () => {
    const filler = {
      ...validCandidate(0),
      reason: "Competitor price",
      tradeoff: "Margin",
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [filler, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
    expect(result[1].source).toBe("ai");
  });

  it("rejects explanations that invent incorrect rupee deltas", () => {
    const wrongNumbers = {
      ...validCandidate(0),
      reason: "₹0 below competitor and ₹389 above the floor.",
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [wrongNumbers, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
    expect(result[1].source).toBe("ai");
  });

  it("rejects thin tradeoffs that omit the purpose clause", () => {
    const thinTradeoff = {
      ...validCandidate(0),
      tradeoff: "Lowers price by ₹310.",
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [thinTradeoff, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
    expect(result[1].source).toBe("ai");
  });

  it("rejects invented business metrics", () => {
    const inventedMetric = {
      ...validCandidate(0),
      reason: "This should improve sales conversion by 8%.",
    };
    const result = validateAIExplanationPayload(
      JSON.stringify({
        recommendations: [inventedMetric, validCandidate(1)],
      }),
      decisions,
    );

    expect(result[0].source).toBe("fallback");
  });
});
