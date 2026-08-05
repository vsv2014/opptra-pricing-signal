import { afterEach, describe, expect, it, vi } from "vitest";
import { getConfiguredProviders } from "./index";

afterEach(() => {
  vi.unstubAllEnvs();
});

function stubKeys(overrides: {
  openai?: string;
  groq?: string;
  gemini?: string;
  order?: string;
}) {
  vi.stubEnv("OPENAI_API_KEY", overrides.openai ?? "");
  vi.stubEnv("GROQ_API_KEY", overrides.groq ?? "");
  vi.stubEnv("GEMINI_API_KEY", overrides.gemini ?? "");
  vi.stubEnv("AI_PROVIDER_ORDER", overrides.order ?? "");
}

describe("getConfiguredProviders", () => {
  it("returns no providers when no API key is configured", () => {
    stubKeys({});

    expect(getConfiguredProviders()).toEqual([]);
  });

  it("returns only configured providers, in default priority order", () => {
    stubKeys({ groq: "test-groq-key", gemini: "test-gemini-key" });

    expect(getConfiguredProviders().map((provider) => provider.id)).toEqual([
      "groq",
      "gemini",
    ]);
  });

  it("respects a custom AI_PROVIDER_ORDER", () => {
    stubKeys({
      openai: "test-openai-key",
      groq: "test-groq-key",
      order: "openai,groq,gemini",
    });

    expect(getConfiguredProviders().map((provider) => provider.id)).toEqual([
      "openai",
      "groq",
    ]);
  });

  it("de-duplicates and ignores unknown provider ids", () => {
    stubKeys({
      openai: "test-openai-key",
      order: "openai,openai,unknown-provider",
    });

    expect(getConfiguredProviders().map((provider) => provider.id)).toEqual([
      "openai",
    ]);
  });
});
