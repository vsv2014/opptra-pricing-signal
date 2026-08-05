import { describe, expect, it } from "vitest";
import { PRICING_SNAPSHOT, type PricingSku } from "./pricing-data";
import {
  createPricingDecision,
  getPrioritizedDecisions,
  validatePricingDecision,
} from "./pricing-engine";

describe("pricing engine", () => {
  it("classifies the supplied snapshot into business priorities", () => {
    const decisions = getPrioritizedDecisions(PRICING_SNAPSHOT);
    const bySku = new Map(decisions.map((decision) => [decision.sku, decision]));

    expect(bySku.get("SKU-001")?.priority).toBe("recover");
    expect(bySku.get("SKU-006")?.priority).toBe("increase");
    expect(bySku.get("SKU-007")?.priority).toBe("blocked");
    expect(bySku.get("SKU-002")?.priority).toBe("healthy");
  });

  it("calculates the exact deterministic targets", () => {
    const decisions = getPrioritizedDecisions(PRICING_SNAPSHOT);
    const targets = Object.fromEntries(
      decisions.map((decision) => [
        decision.sku,
        decision.recommendedPrice,
      ]),
    );

    expect(targets).toMatchObject({
      "SKU-001": 1189,
      "SKU-003": 2189,
      "SKU-005": 3740,
      "SKU-006": 1380,
      "SKU-008": 2090,
      "SKU-007": null,
    });
  });

  it("sorts by priority and then urgency, never alphabetically", () => {
    const decisions = getPrioritizedDecisions(PRICING_SNAPSHOT);

    expect(decisions.map((decision) => decision.sku)).toEqual([
      "SKU-003",
      "SKU-001",
      "SKU-008",
      "SKU-005",
      "SKU-006",
      "SKU-007",
      "SKU-002",
      "SKU-004",
    ]);
  });

  it("clamps a narrow undercut to the floor when it remains competitive", () => {
    const sku: PricingSku = {
      sku: "EDGE-001",
      brand: "Edge",
      ourPrice: 1800,
      competitorPrice: 1755,
      buyBoxStatus: "lost",
      marginFloor: 1750,
      lastChanged: "Today",
    };

    const decision = createPricingDecision(sku);

    expect(decision.recommendedPrice).toBe(1750);
    expect(decision.floorBuffer).toBe(0);
    expect(validatePricingDecision(decision)).toBe(true);
  });

  it("blocks a recommendation when even the floor cannot undercut", () => {
    const sku: PricingSku = {
      sku: "EDGE-002",
      brand: "Edge",
      ourPrice: 1800,
      competitorPrice: 1750,
      buyBoxStatus: "lost",
      marginFloor: 1750,
      lastChanged: "Today",
    };

    const decision = createPricingDecision(sku);

    expect(decision.priority).toBe("blocked");
    expect(decision.recommendedPrice).toBeNull();
  });

  it("detects a directionally impossible lost-item recommendation", () => {
    const sku: PricingSku = {
      sku: "EDGE-003",
      brand: "Edge",
      ourPrice: 1700,
      competitorPrice: 1755,
      buyBoxStatus: "lost",
      marginFloor: 1650,
      lastChanged: "Today",
    };

    const decision = createPricingDecision(sku);

    expect(decision.priority).toBe("blocked");
    expect(validatePricingDecision(decision)).toBe(true);
  });

  it("rejects a floor violation even if all other fields look valid", () => {
    const decision = createPricingDecision(PRICING_SNAPSHOT[0]);

    expect(
      validatePricingDecision({
        ...decision,
        recommendedPrice: decision.marginFloor - 1,
      }),
    ).toBe(false);
  });
});
