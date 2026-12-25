// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";

// AGF-S2-51: the Overview. Reads only; each part loads and fails by itself, and the publishing gate report comes last.

const api = { businesses: vi.fn(), planRequests: vi.fn(), exceptionSummary: vi.fn(), trialIntents: vi.fn(), ads: vi.fn(), adImpressions: vi.fn(), restaurantAds: vi.fn(), auditEvents: vi.fn(), publishGateSummary: vi.fn(), periodEndReport: vi.fn() };
vi.mock("../../api/adminApi", async (orig) => ({ ...(await orig<typeof import("../../api/adminApi")>()), adminApi: api })); // any other call would fail: the page only reads

const { default: SuperAdminOverview } = await import("./SuperAdminOverview.tsx");

const ok = (data: unknown) => Promise.resolve({ data });
const no = () => Promise.reject(new Error("down"));
const restaurants = (n: number, from = 0) => Array.from({ length: n }, (_, k) => ({ id: `b${from + k}`, name: `R${from + k}`, slug: "r", createdAt: new Date().toISOString(), subscriptionStatus: k % 2 ? "ACTIVE" : null, planCode: k % 2 ? "MODEL_2" : null }));
const gate = (market: string, over = {}) => ({ market, generatedAt: "", config: { version: 2, setting: "SETTING_2", models: ["MODEL_2", "MODEL_4"] }, ownerPlansVisible: true, trialsEnabled: true, selfServiceEnabled: false, periodEndEnabled: false,
    gateEnabled: false, billingEnabled: false, blockers: [], counts: { publishedWithoutPlan: 0 }, fingerprint: "f", ...over });

beforeEach(() => {
    for (const fn of Object.values(api)) fn.mockReset();
    api.businesses.mockImplementation(() => ok({ items: restaurants(4), page: 0, size: 100, total: 4 }));
    api.planRequests.mockImplementation(() => ok({ items: [], page: 0, size: 100, total: 0 }));
    api.exceptionSummary.mockImplementation(() => ok({ unresolved: 0, open: 0, escalated: 0, autoHandling: 0, overdue: 0 }));
    api.trialIntents.mockImplementation(() => ok({ pending: 0, needsAttention: 0, items: [] }));
    api.ads.mockImplementation(() => ok([{ id: "a1", title: "Coffee week", status: "ACTIVE", servedImpressions: 5 }, { id: "a2", title: "Old", status: "ARCHIVED", servedImpressions: 9 }]));
    api.adImpressions.mockImplementation(() => ok({ adId: "a1", total: 5, days: [{ date: new Date().toISOString().slice(0, 10), served: 5 }], restaurants: [] }));
    api.restaurantAds.mockImplementation(() => ok([{ id: "r1", title: "Live music", businessName: "Gonder House", status: "SUSPENDED" }]));
    api.auditEvents.mockImplementation(() => ok({ items: [], page: 0, size: 50, total: 0 }));
    api.publishGateSummary.mockImplementation((m: string) => ok(gate(m)));
    api.periodEndReport.mockImplementation(() => ok({ items: [], page: 0, size: 1, total: 0 }));
});
afterEach(cleanup);

const show = () => render(<MemoryRouter><Routes><Route element={<Outlet context={{ id: "a", email: "root@admin.test", role: "ADMIN" }} />}><Route index element={<SuperAdminOverview />} /></Route></Routes></MemoryRouter>);
const part = (name: string) => screen.getByRole("region", { name });
const settled = () => screen.findByText(/^Updated /);

describe("Super Admin Overview", () => {
    it("shows the figures, what is switched on and one level-1 heading", async () => {
        show();
        await settled();
        expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Overview"]);
        expect(screen.getByText("Signed in as root@admin.test.")).toBeTruthy();
        expect(part("Restaurants").textContent).toContain("4");
        expect(part("On a plan").textContent).toContain("0 on a trial, 2 without a plan");
        expect(part("Plan requests waiting").textContent).toContain("None waiting");
        expect(part("Unresolved exceptions").textContent).toContain("None overdue");
        expect(part("What's switched on").textContent).toContain("Setting 2: Models 2, 4");
        expect(part("What's switched on").textContent).toContain("BillingOff");
        expect(part("Needs attention").textContent).toContain("Nothing needs attention right now.");
        expect(part("Ad deliveries").textContent).toContain("“Coffee week”");
        expect(part("Ad deliveries").textContent).toContain("This doesn't confirm a guest saw it.");
        expect(within(part("Ads by status")).getAllByRole("row").map((r) => r.textContent)).toEqual(["StatusAgafari adsRestaurant ads", "Active10", "Paused00", "Suspended–1", "Archived10"]);
    });

    it("counts every restaurant when there are more than 100", async () => {
        api.businesses.mockImplementation((_q: string, page: number) => ok({ items: restaurants(page === 2 ? 30 : 100, page * 100), page, size: 100, total: 230 }));
        show();
        await settled();
        expect(api.businesses.mock.calls.map((c) => c.slice(0, 3))).toEqual([["", 0, 100], ["", 1, 100], ["", 2, 100]]);
        expect(part("Restaurants").textContent).toContain("230");
        expect(part("On a plan").textContent).toContain("115");
    });

    it("finds the oldest request on the last page", async () => {
        const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
        api.planRequests.mockImplementation((_s: string, page: number) => ok({ items: page === 1 ? [{ id: "p2", requestedAt: at(9) }] : Array.from({ length: 100 }, () => ({ id: "p", requestedAt: at(1) })), page, size: 100, total: 101 }));
        show();
        await settled();
        expect(part("Plan requests waiting").textContent).toContain("101");
        expect(part("Plan requests waiting").textContent).toContain("Oldest: 9 days");
        expect(within(part("Needs attention")).getByRole("link", { name: "Review requests" }).getAttribute("href")).toBe("/super-admin/plan-requests");
    });

    it("asks for the gate report last, and shows the rest meanwhile", async () => {
        let release = () => {};
        api.auditEvents.mockImplementation(() => new Promise((r) => { release = () => r({ data: { items: [], page: 0, size: 50, total: 0 } }); }));
        show();
        await waitFor(() => expect(part("Restaurants").textContent).toContain("4"));
        expect(api.publishGateSummary).not.toHaveBeenCalled();
        expect(part("What's switched on").textContent).toContain("Loading…");
        release();
        await waitFor(() => expect(api.publishGateSummary.mock.calls).toEqual([["ET"], ["US"]]));
        await settled();
    });

    it("a failed source shows no number, only affects its own parts and can be tried again", async () => {
        api.businesses.mockImplementationOnce(no);
        api.publishGateSummary.mockImplementationOnce(no);
        show();
        await settled();
        expect(part("Restaurants").textContent).toMatch(/–.*Couldn't load/);
        expect(part("Restaurants").textContent).not.toMatch(/\d/);
        expect(within(part("Restaurants over time")).getByRole("alert").textContent).toContain("Couldn't load the restaurants.");
        expect(within(part("What's switched on")).getByRole("alert").textContent).toContain("Couldn't load the switches.");
        expect(part("Needs attention").textContent).toContain("Couldn't check the publishing gate, so this list may be incomplete.");
        expect(part("Needs attention").textContent).not.toContain("Nothing needs attention");
        expect(part("Plan requests waiting").textContent).toContain("None waiting");
        fireEvent.click(within(part("Restaurants over time")).getByRole("button", { name: /Try again/ }));
        await waitFor(() => expect(part("Restaurants").textContent).toContain("4"));
        expect(api.planRequests).toHaveBeenCalledTimes(1); // only the failed source is read again
        fireEvent.click(within(part("What's switched on")).getByRole("button", { name: /Try again/ }));
        await waitFor(() => expect(part("Needs attention").textContent).toContain("Nothing needs attention right now."));
    });

    it("Refresh reads everything again", async () => {
        show();
        await settled();
        api.businesses.mockImplementation(() => ok({ items: restaurants(5), page: 0, size: 100, total: 5 }));
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        await waitFor(() => expect(part("Restaurants").textContent).toContain("5"));
        await settled();
        expect(api.publishGateSummary).toHaveBeenCalledTimes(4);
    });

    it("has a plain message when there is nothing yet", async () => {
        api.businesses.mockImplementation(() => ok({ items: [], page: 0, size: 100, total: 0 }));
        api.ads.mockImplementation(() => ok([]));
        api.publishGateSummary.mockImplementation((m: string) => ok(gate(m, { config: undefined })));
        show();
        await settled();
        expect(part("Restaurants").textContent).toContain("None registered yet");
        expect(part("Restaurants over time").textContent).toContain("No restaurants yet.");
        expect(part("Ad deliveries").textContent).toContain("No active ads.");
        expect(api.adImpressions).not.toHaveBeenCalled();
        expect(part("What's switched on").textContent).toContain("Not configured");
        expect(part("Recent admin activity").textContent).toContain("Nothing but sign-ins in the latest 50 entries.");
    });

    it("adds up several active ads", async () => {
        api.ads.mockImplementation(() => ok([{ id: "a1", title: "One", status: "ACTIVE" }, { id: "a2", title: "Two", status: "ACTIVE" }]));
        show();
        await settled();
        expect(api.adImpressions.mock.calls).toEqual([["a1"], ["a2"]]);
        expect(part("Ad deliveries").textContent).toContain("2 active ads");
        expect(within(part("Ad deliveries")).getByRole("img").getAttribute("aria-label")).toContain("10 deliveries in 30 days");
    });

    it("counts end dates to review and links to their list; a failed count makes the list incomplete (AGF-S2-52)", async () => {
        api.periodEndReport.mockImplementation(() => ok({ items: [{}], page: 0, size: 1, total: 9 }));
        show();
        await settled();
        expect(part("Needs attention").textContent).toContain("9 manual subscriptions have a past or missing end date");
        expect(within(part("Needs attention")).getByRole("link", { name: "Review end dates" }).getAttribute("href")).toBe("/super-admin/subscriptions?list=end-dates");
        api.periodEndReport.mockImplementation(no);
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        await waitFor(() => expect(part("Needs attention").textContent).toContain("Couldn't check the end dates, so this list may be incomplete."));
    });
});
