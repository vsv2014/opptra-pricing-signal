# Opptra Pricing Signal

A decision-support prototype for Category Operations. It turns a pricing
snapshot into a business-priority queue, explains each safe recommendation,
and simulates repricing in one click.

## Problem

Ranjit currently compares marketplace prices manually, messages a pricing
manager, and waits roughly three hours for a change. During that lag, Opptra
can lose the Buy Box or leave margin on the table. He needs a decision and an
action—not another dashboard.

## Approach

The product shows four strictly separated priorities:

1. Recover a lost Buy Box when Opptra can safely undercut.
2. Increase price when a won SKU has meaningful headroom.
3. Block action when the competitor is at or below Opptra's floor.
4. Hold healthy SKUs that do not need attention.

The supplied eight-SKU snapshot is intentionally hardcoded. This keeps the
prototype focused on the 60-second decision workflow rather than file
ingestion.

## Architecture

```text
SKU snapshot
    ↓
Deterministic pricing engine
    ↓
Validated safe target
    ↓
AI provider chain explains the fixed decision (Groq → OpenAI → Gemini)
    ↓
Strict response validator or deterministic fallback
    ↓
Decision card → Apply → Completed
```

`lib/pricing-engine.ts` owns classification, urgency, headroom, target prices,
and floor checks. AI never calculates or changes a price.

The server route sends a configured provider an immutable recommendation and
requests only a short reason and tradeoff. `lib/ai-validation.ts` checks SKU
identity, action, exact price equality, floor and direction constraints,
required fields, wording length, and that the text is actually grounded in
real numbers (not generic filler) before any AI copy reaches the UI.

### Multi-provider resilience

`lib/ai-providers/` implements one small adapter per vendor behind a shared
`AIProvider` interface (`{ id, isConfigured(), requestExplanations() }`):
OpenAI and Groq share one implementation (Groq exposes an OpenAI-compatible
API), and Gemini uses a lightweight `fetch` call. The route tries configured
providers in `AI_PROVIDER_ORDER`, failing over automatically if one is
unreachable, unauthenticated, or over quota — a live pricing tool should not
go dark because a single AI vendor has an outage. Every provider is validated
through the exact same safety layer, so failover never relaxes the guardrails.
With no keys configured at all, the app runs entirely on the deterministic
fallback and is fully functional.

## Tradeoffs

The hardest product decision was removing the customizable table, filters, and
dashboard metrics. Those patterns expose more data but make Ranjit interpret
it. A fixed business-priority queue is less flexible and much faster to act
on.

The prototype uses a local state transition instead of persistence or a real
marketplace API. It proves the interaction model without spending the build
window on integration plumbing.

## AI Safety

- Prices and classifications are deterministic and unit-tested.
- The AI provider receives the target price; it does not calculate one.
- AI output must echo the exact SKU, action, and target.
- Invalid JSON, missing or hallucinated SKUs, duplicates, changed prices,
  direction errors, floor violations, and verbose responses are rejected.
- Generic, numberless filler text (e.g. "Competitor price", "Margin") is
  rejected — a real explanation must be a full sentence grounded in the
  actual rupee figures it was given.
- If a provider is unreachable, unauthenticated, or over quota, the route
  fails over to the next configured provider before falling back.
- A deterministic explanation is used when every provider is invalid or
  unavailable.
- Unsafe AI output is never shown.

The deterministic fallback is visible in the UI so the operator knows that AI
copy is unavailable while the safe target remains unchanged.

## Edge Cases

**SKU-007:** the competitor is at ₹399, which is ₹21 below Opptra's ₹420 margin
floor. The engine classifies it as `Blocked by Margin Floor`, produces no
target, and exposes no Apply action. Matching that competitor would violate
the business guardrail.

The engine also handles a narrower edge case: when `competitor - ₹10` falls
below the floor but the floor still undercuts the competitor, the target is
clamped to the floor. If the floor cannot undercut—or a target would move in
the wrong direction—the SKU is blocked.

## Future Improvements

- Ingest scheduled marketplace snapshots and persist decision history.
- Add approval roles and marketplace API execution with audit logs.
- Learn undercut and headroom thresholds by marketplace and category.
- Measure Buy Box recovery after each action to improve policy rules.
- Notify operators only when a decision crosses a meaningful threshold.

## Run

Requires Node.js 20+.

1. `npm install`
2. `cp .env.example .env.local` and add any of `OPENAI_API_KEY`,
   `GROQ_API_KEY`, or `GEMINI_API_KEY` (all optional — with none set, the
   safe deterministic explanation fallback is used)
3. `npm run dev` and open [http://localhost:3000](http://localhost:3000)

**Live demo:** [https://opptra-pricing-signal.vercel.app](https://opptra-pricing-signal.vercel.app)

Run checks with `npm test`, `npm run lint`, and `npm run build`.

## Demo

### Loom walkthrough script (3–4 minutes)

**0:00–0:45 — Problem and product decision**

“Ranjit loses roughly three hours comparing tabs and coordinating a price
change. I did not build a pricing dashboard. I built the smallest workflow
that identifies what matters, provides a safe decision, and lets him act.”

**0:45–2:00 — Live workflow**

“The first view says five decisions need attention and orders them by business
urgency—not SKU name. Priority 1 recovers lost Buy Boxes. Each card exposes the
current, competitor, floor, and deterministic target, plus one concise reason
and tradeoff. I’ll apply SKU-003. Its price updates, the active count drops,
the card moves to Completed, and the toast confirms the simulated marketplace
action. Priority 2 captures safe headroom. Healthy SKUs are collapsed into one
line so they don’t compete with real decisions.”

**2:00–2:30 — Explicit edge case**

“SKU-007 is deliberately blocked. The competitor is ₹21 below our floor, so
there is no target and no Apply button. The tool refuses to trade margin policy
for a Buy Box.”

**2:30–3:10 — Architecture and AI safety**

“AI never decides a number. A pure TypeScript engine classifies the SKU,
calculates and validates the target, then an LLM explains that fixed decision
— Groq first, with OpenAI and Gemini as failover. The response must echo the
exact SKU, action, and price, and must be grounded in real numbers, not
generic filler. Invalid or unavailable output is rejected and replaced with
deterministic copy, so unsafe AI never reaches the operator.”

**3:10–3:40 — Tradeoffs and next steps**

“I cut uploads, persistence, charts, and marketplace integration to maximize
the decision experience. With four more hours I would add an audit trail,
approval roles, and marketplace execution, then measure Buy Box recovery to
tune category-specific pricing rules.”
