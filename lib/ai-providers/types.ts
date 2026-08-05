import type { PricingDecision } from "@/lib/pricing-engine";

export interface AIProviderRequest {
  decisions: readonly PricingDecision[];
}

/**
 * A provider only ever returns raw JSON text for the shared response
 * contract. It never decides what to explain — `validateAIExplanationPayload`
 * is the single place that trusts (or rejects) that text.
 */
export interface AIProvider {
  readonly id: string;
  isConfigured(): boolean;
  requestExplanations(request: AIProviderRequest): Promise<string>;
}
