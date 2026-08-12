"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createFallbackExplanation,
  type PricingExplanation,
} from "@/lib/explanation-fallback";
import {
  resolveApplyPrice,
  type ApplySource,
} from "@/lib/price-override";
import { PRICING_SNAPSHOT } from "@/lib/pricing-data";
import {
  PRIORITY_RANK,
  getPrioritizedDecisions,
  type PricingDecision,
  type PricingPriority,
} from "@/lib/pricing-engine";

export type ApplyPayload = {
  price: number;
  source: ApplySource;
};

const PRIORITY_META: Record<
  PricingPriority,
  { title: string; label: string }
> = {
  recover: { title: "Recover Buy Box", label: "Recover Buy Box" },
  increase: { title: "Capture price headroom", label: "Increase price" },
  blocked: { title: "Blocked by margin floor", label: "Blocked" },
  healthy: { title: "Healthy — no action", label: "No action" },
};

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatPrice(value: number): string {
  return currency.format(value);
}

function PriceItem({
  label,
  value,
  target = false,
}: {
  label: string;
  value: number | null;
  target?: boolean;
}) {
  return (
    <div className={`price-item${target ? " target" : ""}`}>
      <span>{label}</span>
      <strong>{value === null ? "—" : formatPrice(value)}</strong>
    </div>
  );
}

function Explanation({
  explanation,
}: {
  explanation: PricingExplanation | undefined;
}) {
  if (!explanation) {
    return (
      <div className="explanation" aria-label="Loading explanation">
        <div className="explanation-skeleton">
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
        </div>
      </div>
    );
  }

  return (
    <div className="explanation">
      <p>{explanation.reason}</p>
      <p className="tradeoff">
        <strong>Tradeoff:</strong> {explanation.tradeoff}
      </p>
    </div>
  );
}

function ActionableCard({
  decision,
  explanation,
  pendingRedo,
  onApply,
  onRedo,
}: {
  decision: PricingDecision;
  explanation: PricingExplanation | undefined;
  pendingRedo: ApplyPayload | undefined;
  onApply: (decision: PricingDecision, payload: ApplyPayload) => void;
  onRedo: (decision: PricingDecision) => void;
}) {
  const meta = PRIORITY_META[decision.priority];
  const engineTarget = decision.recommendedPrice ?? 0;
  const [overrideText, setOverrideText] = useState("");
  const applyResolution = resolveApplyPrice(
    engineTarget,
    decision.marginFloor,
    overrideText,
  );
  const overrideError = applyResolution.error;
  const errorId = `override-error-${decision.sku}`;

  function handleOverrideChange(value: string) {
    setOverrideText(value);
  }

  function handleApply() {
    if (overrideError || decision.recommendedPrice === null) {
      return;
    }

    onApply(decision, {
      price: applyResolution.price,
      source: applyResolution.source,
    });
  }

  return (
    <article
      className={`decision-card ${decision.priority}`}
      data-testid={`decision-${decision.sku}`}
    >
      <div className="card-main">
        <div className="card-topline">
          <div>
            <h3 className="sku">{decision.sku}</h3>
            <p className="brand">{decision.brand}</p>
          </div>
          <span className="decision-label">{meta.label}</span>
        </div>

        <div className="price-row">
          <PriceItem label="Current" value={decision.ourPrice} />
          <PriceItem label="Competitor" value={decision.competitorPrice} />
          <PriceItem label="Floor" value={decision.marginFloor} />
          <div className="price-item target override-target">
            <span>Target</span>
            <strong>{formatPrice(engineTarget)}</strong>
            <label className="override-field">
              <span className="override-label">Override</span>
              <input
                className="override-input"
                type="text"
                inputMode="numeric"
                placeholder={String(engineTarget)}
                value={overrideText}
                aria-label={`Override price for ${decision.sku}`}
                aria-invalid={Boolean(overrideError)}
                aria-describedby={overrideError ? errorId : undefined}
                onChange={(event) => handleOverrideChange(event.target.value)}
              />
            </label>
            {overrideError && (
              <p className="override-error" id={errorId} role="alert">
                {overrideError}
              </p>
            )}
          </div>
        </div>

        <Explanation explanation={explanation} />
      </div>

      <div className="card-action">
        {pendingRedo && (
          <button
            className="redo-button"
            type="button"
            onClick={() => onRedo(decision)}
          >
            Redo {formatPrice(pendingRedo.price)}
          </button>
        )}
        <button
          className="apply-button"
          type="button"
          disabled={Boolean(overrideError)}
          onClick={handleApply}
        >
          Apply {formatPrice(applyResolution.price)}
        </button>
      </div>
    </article>
  );
}

function BlockedCard({ decision }: { decision: PricingDecision }) {
  const shortfall = decision.marginFloor - decision.competitorPrice;

  return (
    <article className="decision-card blocked static-card">
      <div className="card-main">
        <div className="card-topline">
          <div>
            <h3 className="sku">{decision.sku}</h3>
            <p className="brand">{decision.brand}</p>
          </div>
          <span className="decision-label">Blocked by Margin Floor</span>
        </div>
        <div className="price-row">
          <PriceItem label="Current" value={decision.ourPrice} />
          <PriceItem label="Competitor" value={decision.competitorPrice} />
          <PriceItem label="Floor" value={decision.marginFloor} />
          <PriceItem label="Target" value={null} />
        </div>
        <p className="static-copy">
          Competitor price ({formatPrice(decision.competitorPrice)}) is{" "}
          <strong>{formatPrice(shortfall)} below</strong> our margin floor{" "}
          ({formatPrice(decision.marginFloor)}). Unactionable via automated
          repricing.
        </p>
      </div>
    </article>
  );
}

function HealthyCard({ decision }: { decision: PricingDecision }) {
  return (
    <article className="decision-card healthy static-card">
      <div className="card-main">
        <div className="card-topline">
          <div>
            <h3 className="sku">{decision.sku}</h3>
            <p className="brand">{decision.brand}</p>
          </div>
          <span className="decision-label">No action</span>
        </div>
        <div className="price-row">
          <PriceItem label="Current" value={decision.ourPrice} />
          <PriceItem label="Competitor" value={decision.competitorPrice} />
          <PriceItem label="Floor" value={decision.marginFloor} />
          <PriceItem label="Target" value={null} />
        </div>
        <p className="static-copy">
          Buy Box is won and available headroom is below the action threshold.
          Hold the current price.
        </p>
      </div>
    </article>
  );
}

function CompletedCard({
  decision,
  appliedPrice,
  applySource,
  onUndo,
}: {
  decision: PricingDecision;
  appliedPrice: number;
  applySource: ApplySource;
  onUndo: (decision: PricingDecision) => void;
}) {
  return (
    <article
      className="decision-card completed completed-card"
      data-testid={`completed-${decision.sku}`}
    >
      <div className="card-main">
        <div className="card-topline">
          <div>
            <h3 className="sku">{decision.sku}</h3>
            <p className="brand">{decision.brand}</p>
          </div>
          <span className="decision-label">
            {applySource === "manual_override" ? "Manual override" : "Repriced"}
          </span>
        </div>
        <div className="price-row">
          <PriceItem label="Previous" value={decision.ourPrice} />
          <PriceItem label="New price" value={appliedPrice} target />
          <PriceItem label="Competitor" value={decision.competitorPrice} />
        </div>
        {applySource === "manual_override" && (
          <p className="override-tag" data-testid={`override-tag-${decision.sku}`}>
            manual_override
          </p>
        )}
      </div>
      <div className="card-action">
        <button
          className="undo-button"
          type="button"
          onClick={() => onUndo(decision)}
        >
          Undo repricing
        </button>
      </div>
    </article>
  );
}

function HealthySummary({
  decisions,
  expanded,
  onToggle,
}: {
  decisions: PricingDecision[];
  expanded: boolean;
  onToggle: () => void;
}) {
  if (decisions.length === 0) {
    return null;
  }

  const countLabel = `${decisions.length} ${decisions.length === 1 ? "SKU" : "SKUs"}`;

  return (
    <section className="priority-section healthy-summary" aria-labelledby="healthy-title">
      <div className="section-heading">
        <span className="priority-number">{PRIORITY_RANK.healthy}</span>
        <h2 id="healthy-title">{PRIORITY_META.healthy.title}</h2>
        <span className="section-count">{countLabel}</span>
      </div>
      <button
        type="button"
        className="healthy-toggle"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        {expanded
          ? "Hide held SKUs"
          : `${countLabel} held — Buy Box won, headroom below threshold.`}
      </button>
      {expanded && (
        <div className="decision-grid">
          {decisions.map((decision) => (
            <HealthyCard key={decision.sku} decision={decision} />
          ))}
        </div>
      )}
    </section>
  );
}

function PrioritySection({
  priority,
  decisions,
  explanations,
  redoBySku,
  onApply,
  onRedo,
}: {
  priority: PricingPriority;
  decisions: PricingDecision[];
  explanations: Map<string, PricingExplanation>;
  redoBySku: Map<string, ApplyPayload>;
  onApply: (decision: PricingDecision, payload: ApplyPayload) => void;
  onRedo: (decision: PricingDecision) => void;
}) {
  if (decisions.length === 0 || priority === "healthy") {
    return null;
  }

  return (
    <section className="priority-section" aria-labelledby={`${priority}-title`}>
      <div className="section-heading">
        <span className="priority-number">{PRIORITY_RANK[priority]}</span>
        <h2 id={`${priority}-title`}>{PRIORITY_META[priority].title}</h2>
        <span className="section-count">
          {decisions.length} {decisions.length === 1 ? "SKU" : "SKUs"}
        </span>
      </div>
      <div className="decision-grid">
        {decisions.map((decision) => {
          if (priority === "blocked") {
            return <BlockedCard key={decision.sku} decision={decision} />;
          }
          return (
            <ActionableCard
              key={decision.sku}
              decision={decision}
              explanation={explanations.get(decision.sku)}
              pendingRedo={redoBySku.get(decision.sku)}
              onApply={onApply}
              onRedo={onRedo}
            />
          );
        })}
      </div>
    </section>
  );
}

export function DecisionWorkspace() {
  const decisions = useMemo(
    () => getPrioritizedDecisions(PRICING_SNAPSHOT),
    [],
  );
  const [explanations, setExplanations] = useState<
    Map<string, PricingExplanation>
  >(new Map());
  const [completedSkus, setCompletedSkus] = useState<Set<string>>(new Set());
  const [appliedBySku, setAppliedBySku] = useState<Map<string, ApplyPayload>>(
    new Map(),
  );
  const [redoBySku, setRedoBySku] = useState<Map<string, ApplyPayload>>(
    new Map(),
  );
  const [usedFallback, setUsedFallback] = useState(false);
  const [healthyExpanded, setHealthyExpanded] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedSkusRef = useRef<Set<string>>(new Set());

  function showToast(message: string) {
    setToastMessage(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToastMessage(null), 3200);
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const actionable = decisions.filter(
      (decision) =>
        decision.priority === "recover" || decision.priority === "increase",
    );

    async function loadExplanations() {
      try {
        const response = await fetch("/api/explanations", {
          method: "POST",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("Explanation request failed");
        }

        const payload = (await response.json()) as {
          explanations: PricingExplanation[];
          usedFallback: boolean;
        };

        if (active) {
          setExplanations(
            new Map(payload.explanations.map((item) => [item.sku, item])),
          );
          setUsedFallback(payload.usedFallback);
        }
      } catch (error) {
        if (
          !active ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        setExplanations(
          new Map(
            actionable.map((decision) => {
              const fallback = createFallbackExplanation(decision);
              return [decision.sku, fallback];
            }),
          ),
        );
        setUsedFallback(true);
      }
    }

    void loadExplanations();
    return () => {
      active = false;
      controller.abort();
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    };
  }, [decisions]);

  function applyDecision(decision: PricingDecision, payload: ApplyPayload) {
    if (completedSkusRef.current.has(decision.sku)) {
      return;
    }

    if (payload.price < decision.marginFloor) {
      return;
    }

    const next = new Set(completedSkusRef.current).add(decision.sku);
    completedSkusRef.current = next;
    setCompletedSkus(next);
    setAppliedBySku((current) => {
      const nextMap = new Map(current);
      nextMap.set(decision.sku, payload);
      return nextMap;
    });
    setRedoBySku((current) => {
      if (!current.has(decision.sku)) {
        return current;
      }
      const nextMap = new Map(current);
      nextMap.delete(decision.sku);
      return nextMap;
    });
    showToast(`${decision.sku} repriced successfully.`);
  }

  function undoDecision(decision: PricingDecision) {
    if (!completedSkusRef.current.has(decision.sku)) {
      return;
    }

    const applied = appliedBySku.get(decision.sku) ?? {
      price: decision.recommendedPrice ?? decision.ourPrice,
      source: "engine" as const,
    };

    const next = new Set(completedSkusRef.current);
    next.delete(decision.sku);
    completedSkusRef.current = next;
    setCompletedSkus(next);
    setAppliedBySku((current) => {
      const nextMap = new Map(current);
      nextMap.delete(decision.sku);
      return nextMap;
    });
    setRedoBySku((current) => {
      const nextMap = new Map(current);
      nextMap.set(decision.sku, applied);
      return nextMap;
    });
    showToast(`${decision.sku} restored to the decision queue.`);
  }

  function redoDecision(decision: PricingDecision) {
    const payload = redoBySku.get(decision.sku);
    if (!payload) {
      return;
    }
    applyDecision(decision, payload);
  }

  const activeDecisions = decisions.filter(
    (decision) => !completedSkus.has(decision.sku),
  );
  const completedDecisions = decisions.filter((decision) =>
    completedSkus.has(decision.sku),
  );
  const actionableCount = activeDecisions.filter(
    (decision) =>
      decision.priority === "recover" || decision.priority === "increase",
  ).length;

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <span className="brand-mark">OP</span>
          <span className="brand-name">Pricing Signal</span>
        </div>
        <span className="snapshot-time">Snapshot · Today, 9:00 AM</span>
      </header>

      <section className="decision-summary">
        <div>
          <p className="eyebrow">Decision queue</p>
          <h1>
            {actionableCount === 0
              ? "All pricing decisions are complete."
              : `${actionableCount} pricing ${actionableCount === 1 ? "decision" : "decisions"} need you.`}
          </h1>
        </div>
        <p className="summary-note">
          Sorted by business urgency. Every target is checked against its
          margin floor before it reaches this queue.
        </p>
      </section>

      {usedFallback && (
        <div className="fallback-banner" role="status">
          AI explanation is unavailable. Safe rule-based reasoning is shown;
          pricing targets are unchanged.
        </div>
      )}

      {(["recover", "increase", "blocked"] as const).map((priority) => (
        <PrioritySection
          key={priority}
          priority={priority}
          decisions={activeDecisions.filter(
            (decision) => decision.priority === priority,
          )}
          explanations={explanations}
          redoBySku={redoBySku}
          onApply={applyDecision}
          onRedo={redoDecision}
        />
      ))}

      <HealthySummary
        decisions={activeDecisions.filter(
          (decision) => decision.priority === "healthy",
        )}
        expanded={healthyExpanded}
        onToggle={() => setHealthyExpanded((current) => !current)}
      />

      {completedDecisions.length > 0 && (
        <section className="completed-section" aria-labelledby="completed-title">
          <div className="section-heading">
            <span className="priority-number">✓</span>
            <h2 id="completed-title">Completed</h2>
            <span className="section-count">
              {completedDecisions.length}{" "}
              {completedDecisions.length === 1 ? "SKU" : "SKUs"}
            </span>
          </div>
          <div className="decision-grid">
            {completedDecisions.map((decision) => {
              const applied = appliedBySku.get(decision.sku);
              return (
                <CompletedCard
                  key={decision.sku}
                  decision={decision}
                  appliedPrice={
                    applied?.price ?? decision.recommendedPrice ?? decision.ourPrice
                  }
                  applySource={applied?.source ?? "engine"}
                  onUndo={undoDecision}
                />
              );
            })}
          </div>
        </section>
      )}

      <div aria-live="polite" aria-atomic="true">
        {toastMessage && (
          <div className="toast" role="status">
            <span className="toast-dot">✓</span>
            {toastMessage}
          </div>
        )}
      </div>
    </main>
  );
}
