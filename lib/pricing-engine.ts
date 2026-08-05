import type { PricingSku } from "./pricing-data";

export const UNDERCUT_RUPEES = 10;
export const MIN_RAISE_HEADROOM_RUPEES = 50;
export const MIN_RAISE_HEADROOM_RATIO = 0.05;

export type PricingPriority = "recover" | "increase" | "blocked" | "healthy";
export type PricingAction = "lower" | "raise" | "hold";

export interface PricingDecision extends PricingSku {
  priority: PricingPriority;
  priorityRank: number;
  action: PricingAction;
  recommendedPrice: number | null;
  competitorGap: number;
  headroom: number;
  floorBuffer: number | null;
  urgencyScore: number;
}

export const PRIORITY_RANK: Record<PricingPriority, number> = {
  recover: 1,
  increase: 2,
  blocked: 3,
  healthy: 4,
};

function isRaiseOpportunity(sku: PricingSku): boolean {
  const headroom = sku.competitorPrice - sku.ourPrice;
  return (
    sku.buyBoxStatus === "won" &&
    headroom >= MIN_RAISE_HEADROOM_RUPEES &&
    headroom / sku.ourPrice >= MIN_RAISE_HEADROOM_RATIO
  );
}

function classify(sku: PricingSku): PricingPriority {
  if (
    sku.buyBoxStatus === "lost" &&
    sku.competitorPrice <= sku.marginFloor
  ) {
    return "blocked";
  }

  if (sku.buyBoxStatus === "lost") {
    return "recover";
  }

  if (isRaiseOpportunity(sku)) {
    return "increase";
  }

  return "healthy";
}

function calculateTarget(
  sku: PricingSku,
  priority: PricingPriority,
): number | null {
  if (priority === "recover") {
    const target = Math.max(
      sku.competitorPrice - UNDERCUT_RUPEES,
      sku.marginFloor,
    );

    return target < sku.competitorPrice && target < sku.ourPrice
      ? target
      : null;
  }

  if (priority === "increase") {
    const target = sku.competitorPrice - UNDERCUT_RUPEES;
    return target > sku.ourPrice && target >= sku.marginFloor ? target : null;
  }

  return null;
}

function urgencyScore(sku: PricingSku, priority: PricingPriority): number {
  if (priority === "recover") {
    return (sku.ourPrice - sku.competitorPrice) / sku.ourPrice;
  }

  if (priority === "increase") {
    return (sku.competitorPrice - sku.ourPrice) / sku.ourPrice;
  }

  if (priority === "blocked") {
    return (sku.marginFloor - sku.competitorPrice) / sku.marginFloor;
  }

  return 0;
}

export function createPricingDecision(sku: PricingSku): PricingDecision {
  let priority = classify(sku);
  const recommendedPrice = calculateTarget(sku, priority);

  // A lost SKU can be above floor but still impossible to undercut at a legal
  // integer price. Keep it out of the actionable queue.
  if (priority === "recover" && recommendedPrice === null) {
    priority = "blocked";
  }

  const action: PricingAction =
    priority === "recover"
      ? "lower"
      : priority === "increase"
        ? "raise"
        : "hold";

  return {
    ...sku,
    priority,
    priorityRank: PRIORITY_RANK[priority],
    action,
    recommendedPrice,
    competitorGap: sku.ourPrice - sku.competitorPrice,
    headroom: Math.max(0, sku.competitorPrice - sku.ourPrice),
    floorBuffer:
      recommendedPrice === null ? null : recommendedPrice - sku.marginFloor,
    urgencyScore: urgencyScore(sku, priority),
  };
}

export function validatePricingDecision(decision: PricingDecision): boolean {
  if (decision.recommendedPrice === null) {
    return decision.priority === "blocked" || decision.priority === "healthy";
  }

  if (decision.recommendedPrice < decision.marginFloor) {
    return false;
  }

  if (decision.priority === "recover") {
    return (
      decision.action === "lower" &&
      decision.recommendedPrice < decision.ourPrice &&
      decision.recommendedPrice < decision.competitorPrice
    );
  }

  if (decision.priority === "increase") {
    return (
      decision.action === "raise" &&
      decision.recommendedPrice > decision.ourPrice &&
      decision.recommendedPrice < decision.competitorPrice
    );
  }

  return false;
}

export function getPrioritizedDecisions(
  skus: readonly PricingSku[],
): PricingDecision[] {
  return skus
    .map(createPricingDecision)
    .sort(
      (left, right) =>
        left.priorityRank - right.priorityRank ||
        right.urgencyScore - left.urgencyScore,
    );
}

export function getActionableDecisions(
  decisions: readonly PricingDecision[],
): PricingDecision[] {
  return decisions.filter(
    (decision) =>
      (decision.priority === "recover" ||
        decision.priority === "increase") &&
      validatePricingDecision(decision),
  );
}
