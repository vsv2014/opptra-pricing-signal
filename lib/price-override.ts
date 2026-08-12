export type ApplySource = "engine" | "manual_override";

export interface ApplyPriceResult {
  price: number;
  source: ApplySource;
  error: string | null;
}

/**
 * Per-SKU commercial override. Portfolio policy (e.g. ₹10 undercut) stays in
 * the engine; this only lets an operator set a different sell price for one
 * SKU. The margin floor remains the hard stop.
 */
export function resolveApplyPrice(
  engineTarget: number,
  marginFloor: number,
  overrideText: string,
): ApplyPriceResult {
  const trimmed = overrideText.trim();

  if (trimmed.length === 0) {
    return { price: engineTarget, source: "engine", error: null };
  }

  if (!/^\d+$/.test(trimmed)) {
    return {
      price: engineTarget,
      source: "engine",
      error: "Enter a whole-rupee amount",
    };
  }

  const override = Number(trimmed);

  if (override < marginFloor) {
    return {
      price: engineTarget,
      source: "engine",
      error: "Below margin floor",
    };
  }

  return {
    price: override,
    source: "manual_override",
    error: null,
  };
}
