import { describe, expect, it } from "vitest";
import { resolveApplyPrice } from "./price-override";

describe("resolveApplyPrice", () => {
  it("uses the engine target when override is empty", () => {
    expect(resolveApplyPrice(1189, 1050, "")).toEqual({
      price: 1189,
      source: "engine",
      error: null,
    });
  });

  it("rejects an override below the margin floor", () => {
    expect(resolveApplyPrice(1189, 1050, "1049")).toEqual({
      price: 1189,
      source: "engine",
      error: "Below margin floor",
    });
  });

  it("accepts an override at or above the floor as manual_override", () => {
    expect(resolveApplyPrice(1189, 1050, "1050")).toEqual({
      price: 1050,
      source: "manual_override",
      error: null,
    });
    expect(resolveApplyPrice(1189, 1050, "1198")).toEqual({
      price: 1198,
      source: "manual_override",
      error: null,
    });
  });

  it("rejects non-integer input", () => {
    expect(resolveApplyPrice(1189, 1050, "1198.5").error).toBe(
      "Enter a whole-rupee amount",
    );
  });
});
