// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// AGF E4-M4: the dashboard Plan card summarizes the plan status and links to Subscription & Plans (ONB Phase 1); hidden unless visible.

import PlanCard from "./PlanCard";
import type { OwnerPlanView } from "../../api/planApi";

// AGF-S2-59: the dashboard reads the plan once and passes it on
const show = (view: unknown) => render(<MemoryRouter><PlanCard view={view as OwnerPlanView} plansHref="/b1/admin/plans" /></MemoryRouter>);

afterEach(() => cleanup());

describe("dashboard Plan card", () => {
    it("renders nothing while plans aren't visible", async () => {
        const { container } = show({ visible: false });
        expect(container.textContent).toBe("");
    });

    it("says nothing while the plan reminder above the page asks for the same choice (AGF-S2-59)", () => {
        expect(show({ visible: true, selectionRequired: true }).container.textContent).toBe("");
    });

    it("invites a choice when plans can be requested", async () => {
        show({ visible: true, setting: "SETTING_2", configVersion: 1, plans: [], canRequest: true, featuresUnaffected: true });
        const card = await screen.findByRole("region", { name: "Plan" });
        expect(card.textContent).toContain("Choose a plan for your restaurant");
        expect(screen.getByRole("link", { name: "View plans" }).getAttribute("href")).toBe("/b1/admin/plans");
        expect(card.querySelector("button")).toBeNull(); // summary only: the controls live on Subscription & Plans
    });

    it("shows a pending request or the current plan", async () => {
        show({ visible: true, setting: "SETTING_2", configVersion: 1, plans: [], canRequest: false,
            pendingRequest: { id: "r1", planCode: "MODEL_2", configVersion: 1, requestedAt: "2026-11-01T10:00:00Z", rowVersion: 0, outsideCurrentConfiguration: false } });
        expect((await screen.findByRole("region", { name: "Plan" })).textContent).toContain("Request for Free with Ads pending");
        cleanup();
        show({ visible: true, setting: "SETTING_2", configVersion: 1, plans: [], canRequest: false,
            current: { planCode: "MODEL_4", status: "ACTIVE", periodEnd: null, sourceLabel: "Manual record, no payment verified", outsideCurrentConfiguration: false } });
        expect((await screen.findByRole("region", { name: "Plan" })).textContent).toContain("Ad-Free · Active");
    });

    it("summarizes a running or ended trial (AGF E4-M5)", async () => {
        show({ visible: true, setting: "SETTING_1", configVersion: 1, plans: [], canRequest: false,
            trial: { startedAt: "2026-11-01T10:00:00Z", endsAt: "2026-12-01T10:00:00Z", daysLeft: 12, effectiveStatus: "TRIAL" } });
        expect((await screen.findByRole("region", { name: "Plan" })).textContent).toContain("Free trial: 12 days left");
        cleanup();
        show({ visible: true, setting: "SETTING_1", configVersion: 1, plans: [], canRequest: false,
            trial: { startedAt: "2026-11-01T10:00:00Z", endsAt: "2026-12-01T10:00:00Z", daysLeft: 0, effectiveStatus: "EXPIRED" } });
        expect((await screen.findByRole("region", { name: "Plan" })).textContent).toContain("Free trial ended");
    });
});

