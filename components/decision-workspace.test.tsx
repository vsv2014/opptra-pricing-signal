import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DecisionWorkspace } from "./decision-workspace";
import {
  createFallbackExplanations,
} from "@/lib/explanation-fallback";
import { PRICING_SNAPSHOT } from "@/lib/pricing-data";
import {
  getActionableDecisions,
  getPrioritizedDecisions,
} from "@/lib/pricing-engine";

const actionable = getActionableDecisions(
  getPrioritizedDecisions(PRICING_SNAPSHOT),
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DecisionWorkspace", () => {
  it("shows loading states while explanations are requested", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

    render(<DecisionWorkspace />);

    expect(screen.getAllByLabelText("Loading explanation")).toHaveLength(5);
    expect(screen.getByText("5 pricing decisions need you.")).toBeVisible();
  });

  it("applies once, updates the price, moves the card, and confirms success", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          explanations: createFallbackExplanations(actionable),
          usedFallback: false,
        }),
      }),
    );

    render(<DecisionWorkspace />);
    expect(screen.queryByRole("heading", { name: "Completed" })).not.toBeInTheDocument();

    const activeCard = screen.getByTestId("decision-SKU-003");
    await user.click(
      within(activeCard).getByRole("button", { name: "Apply ₹2,189" }),
    );

    expect(screen.queryByTestId("decision-SKU-003")).not.toBeInTheDocument();
    const completedCard = screen.getByTestId("completed-SKU-003");
    expect(within(completedCard).getByText("₹2,189")).toBeVisible();
    expect(
      screen.getByText("SKU-003 repriced successfully."),
    ).toBeVisible();
    expect(screen.getByText("4 pricing decisions need you.")).toBeVisible();
    expect(
      within(completedCard).queryByRole("button", { name: /Apply/ }),
    ).not.toBeInTheDocument();
  });

  it("undoes a completed repricing and restores the decision queue", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          explanations: createFallbackExplanations(actionable),
          usedFallback: false,
        }),
      }),
    );

    render(<DecisionWorkspace />);
    await user.click(
      within(screen.getByTestId("decision-SKU-003")).getByRole("button", {
        name: "Apply ₹2,189",
      }),
    );

    await user.click(
      within(screen.getByTestId("completed-SKU-003")).getByRole("button", {
        name: "Undo repricing",
      }),
    );

    expect(screen.getByTestId("decision-SKU-003")).toBeVisible();
    expect(screen.queryByTestId("completed-SKU-003")).not.toBeInTheDocument();
    expect(screen.getByText("5 pricing decisions need you.")).toBeVisible();
    expect(
      screen.getByText("SKU-003 restored to the decision queue."),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Completed" }),
    ).not.toBeInTheDocument();
  });

  it("keeps healthy SKUs collapsed until expanded", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

    render(<DecisionWorkspace />);

    expect(screen.queryByText("SKU-002")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: /2 SKUs held — Buy Box won, headroom below threshold/,
      }),
    );
    expect(screen.getByText("SKU-002")).toBeVisible();
    expect(screen.getByText("SKU-004")).toBeVisible();
  });

  it("falls back safely when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    render(<DecisionWorkspace />);

    await waitFor(() =>
      expect(
        screen.getByText(/AI explanation is unavailable/),
      ).toBeVisible(),
    );
    expect(screen.queryByLabelText("Loading explanation")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply ₹2,189" })).toBeEnabled();
  });

  it("renders the margin-floor edge case without an action", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));

    render(<DecisionWorkspace />);

    const blockedHeading = screen.getByRole("heading", {
      name: "Blocked by margin floor",
    });
    const blockedSection = blockedHeading.closest("section");

    expect(blockedSection).not.toBeNull();
    expect(within(blockedSection!).getByText("SKU-007")).toBeVisible();
    expect(
      within(blockedSection!).getByText(/₹21 below/),
    ).toBeVisible();
    expect(
      within(blockedSection!).queryByRole("button"),
    ).not.toBeInTheDocument();
  });
});
