// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render as mount, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";

// AGF E4-M3 (AC11): the Super Admin lists restaurants, opens one, sees its current subscription, history and computed
// entitlements, records a manual subscription (no payment verified) for an enabled plan and ends it, each as a separate
// confirmed action. There is no plan-change action.

const plans = vi.fn();
const monetizationConfig = vi.fn();
const businesses = vi.fn();
const businessSubscription = vi.fn();
const fulfilPlanRequest = vi.fn();
const declinePlanRequest = vi.fn();
const startTrial = vi.fn();
const extendTrial = vi.fn();
const convertTrial = vi.fn();
const subscriptionHistory = vi.fn();
const recordSubscription = vi.fn();
const endSubscription = vi.fn();
const setTransitionDate = vi.fn();
const clearTransitionDate = vi.fn();
const periodEndReport = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({
    ...(await orig<typeof import("../../api/adminApi")>()),
    adminApi: { plans, monetizationConfig, businesses, businessSubscription, subscriptionHistory, recordSubscription, endSubscription,
        fulfilPlanRequest, declinePlanRequest, startTrial, extendTrial, convertTrial, setTransitionDate, clearTransitionDate, periodEndReport },
}));

const { default: SuperAdminSubscriptions } = await import("./SuperAdminSubscriptions.tsx");

// AGF-S2-52: the open restaurant and the chosen list are in the address
const Where = () => <output data-testid="where">{useLocation().search}</output>;
const render = (page: ReactElement, at = "/super-admin/subscriptions") => mount(<MemoryRouter initialEntries={[at]}>{page}<Where /></MemoryRouter>);

const plan = (code: string, enabled: boolean) => ({ code, model: code, setting: code === "MODEL_1" ? "SETTING_1" : "SETTING_2",
    adSource: "NONE", paid: true, enabledByCurrentConfiguration: enabled });
const sub = (over: Record<string, unknown> = {}) => ({
    id: "s1", businessId: "b1", planCode: "MODEL_4", status: "ACTIVE", configVersion: 2, periodEnd: null, transitionDate: null,
    source: "MANUAL", paymentVerified: false, sourceLabel: "Manual record, no payment verified", createdAt: "2026-11-01T10:00:00Z",
    createdBy: "r***@admin.test", updatedAt: "2026-11-01T10:00:00Z", endedAt: null, rowVersion: 0, outsideCurrentConfiguration: false, ...over,
});
const inactive = { mode: "INACTIVE", planCode: null, status: null, adSource: "NONE", restaurantAdManager: false, limits: {}, source: null, degraded: false };
const view = (current: unknown, monetizationActive = false) => ({
    data: { businessId: "b1", businessName: "Cafe One", ...(current ? { current } : {}), entitlements: inactive, monetizationActive } });

beforeEach(() => {
    for (const fn of [plans, monetizationConfig, businesses, businessSubscription, subscriptionHistory, recordSubscription, endSubscription, periodEndReport]) fn.mockReset();
    periodEndReport.mockResolvedValue({ data: { items: [], page: 0, size: 20, total: 0 } });
    plans.mockResolvedValue({ data: [plan("MODEL_1", false), plan("MODEL_2", true), plan("MODEL_3", false), plan("MODEL_4", true)] });
    monetizationConfig.mockResolvedValue({ data: { configured: true, version: 2, setting: "SETTING_2", models: ["MODEL_2", "MODEL_4"] } });
    businesses.mockResolvedValue({ data: { items: [
        { id: "b1", name: "Cafe One", slug: "cafe-one", createdAt: "2026-10-01T10:00:00Z", subscriptionStatus: null, planCode: null },
        { id: "b2", name: "Bar Two", slug: "bar-two", createdAt: "2026-10-02T10:00:00Z", subscriptionStatus: "ACTIVE", planCode: "MODEL_2" },
    ], page: 0, size: 20, total: 2 } });
    businessSubscription.mockResolvedValue(view(null));
    subscriptionHistory.mockResolvedValue({ data: [] });
    recordSubscription.mockResolvedValue({ data: sub() });
    endSubscription.mockResolvedValue({ data: sub({ status: "EXPIRED", endedAt: "2026-11-02T10:00:00Z", rowVersion: 1 }) });
});
afterEach(() => { cleanup(); localStorage.clear(); });

async function openCafe() {
    render(<SuperAdminSubscriptions />);
    const table = await screen.findByRole("table", { name: "Restaurants" });
    fireEvent.click(within(table).getByRole("button", { name: "Open Cafe One" }));
    return screen.findByRole("region", { name: "Cafe One subscription" });
}

describe("Super Admin subscriptions", () => {
    it("lists restaurants with their subscription status and searches by name", async () => {
        render(<SuperAdminSubscriptions />);
        const table = await screen.findByRole("table", { name: "Restaurants" });
        expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Restaurant", "Address", "Registered", "Subscription", "Actions"]);
        expect(within(table).getAllByRole("row")[1].textContent).toContain("No subscription");
        expect(within(table).getAllByRole("row")[2].textContent).toContain("Model 2 Active");
        expect(businesses).toHaveBeenCalledWith("", 0, 20);
        fireEvent.change(screen.getByLabelText("Search restaurants"), { target: { value: "bar" } });
        fireEvent.click(screen.getByRole("button", { name: "Search" }));
        await waitFor(() => expect(businesses).toHaveBeenLastCalledWith("bar", 0, 20));
    });

    it("says when monetization is inactive and shows the restaurant without a subscription", async () => {
        const detail = await openCafe();
        expect(detail.textContent).toContain("No subscription");
        expect(detail.textContent).toContain("Monetization is inactive: every restaurant keeps today's features.");
        expect(businessSubscription).toHaveBeenCalledWith("b1");
        expect(subscriptionHistory).toHaveBeenCalledWith("b1");
    });

    it("offers only the plans the current configuration enables and records after a confirmation that no payment is verified", async () => {
        await openCafe();
        const select = screen.getByLabelText("Plan") as HTMLSelectElement;
        expect(Array.from(select.options).map((o) => o.value)).toEqual(["", "MODEL_2", "MODEL_4"]);
        fireEvent.change(select, { target: { value: "MODEL_4" } });
        businessSubscription.mockResolvedValue(view(sub()));
        fireEvent.click(screen.getByRole("button", { name: "Record subscription" }));

        const dialog = screen.getByRole("dialog", { name: "Record subscription" });
        expect(dialog.textContent).toContain("Model 4");
        expect(dialog.textContent).toContain("Manual record. No payment is taken or verified.");
        expect(recordSubscription).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Record" }));

        await waitFor(() => expect(recordSubscription).toHaveBeenCalledWith("b1", { planCode: "MODEL_4", expectedConfigVersion: 2 }));
        const detail = await screen.findByRole("region", { name: "Cafe One subscription" });
        await waitFor(() => expect(detail.textContent).toContain("Manual record, no payment verified"));
        expect(detail.textContent).toContain("Model 4");
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("ends the current subscription as its own confirmed action and offers no plan change", async () => {
        businessSubscription.mockResolvedValue(view(sub({ rowVersion: 3 })));
        const detail = await openCafe();
        expect(within(detail).queryByRole("button", { name: /change plan/i })).toBeNull();
        expect(screen.queryByLabelText("Plan")).toBeNull(); // no record form while a subscription is current
        businessSubscription.mockResolvedValue(view(null));
        subscriptionHistory.mockResolvedValue({ data: [sub({ status: "EXPIRED", endedAt: "2026-11-02T10:00:00Z" })] });
        fireEvent.click(within(detail).getByRole("button", { name: "End subscription" }));

        const dialog = screen.getByRole("dialog", { name: "End subscription" });
        expect(dialog.textContent).toContain("Ended subscriptions are kept in the history and can't be changed.");
        fireEvent.click(within(dialog).getByRole("button", { name: "End subscription" }));
        await waitFor(() => expect(endSubscription).toHaveBeenCalledWith("b1", 3));
        const history = await screen.findByRole("table", { name: "Subscription history" });
        expect(within(history).getAllByRole("row")[1].textContent).toContain("Expired");
    });

    it("flags a subscription outside the current configuration and shows the history with configuration versions", async () => {
        businessSubscription.mockResolvedValue(view(sub({ outsideCurrentConfiguration: true }), true));
        subscriptionHistory.mockResolvedValue({ data: [sub({ outsideCurrentConfiguration: true }), sub({ id: "s0", planCode: "MODEL_2", status: "EXPIRED", configVersion: 1 })] });
        const detail = await openCafe();
        expect(detail.textContent).toContain("Outside current configuration");
        expect(detail.textContent).not.toContain("Monetization is inactive");
        const table = within(detail).getByRole("table", { name: "Subscription history" });
        expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Plan", "Status", "Configuration", "Recorded", "Ended", "Source"]);
        expect(within(table).getAllByRole("row")[2].textContent).toContain("Version 1");
    });

    it("on a conflict shows the server message and reloads the restaurant", async () => {
        recordSubscription.mockRejectedValue({ response: { status: 409, data: { code: "SUBSCRIPTION_EXISTS",
            message: "This restaurant already has a current subscription. End it before recording a new one." } } });
        await openCafe();
        fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "MODEL_2" } });
        fireEvent.click(screen.getByRole("button", { name: "Record subscription" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record" }));
        expect((await screen.findByRole("alert")).textContent).toContain("already has a current subscription");
        await waitFor(() => expect(businessSubscription).toHaveBeenCalledTimes(2));
    });

    it("never touches the owner session", async () => {
        localStorage.setItem("token", "owner-token");
        await openCafe();
        fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "MODEL_2" } });
        fireEvent.click(screen.getByRole("button", { name: "Record subscription" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Record" }));
        await waitFor(() => expect(recordSubscription).toHaveBeenCalled());
        expect(localStorage.getItem("token")).toBe("owner-token");
    });

    it("shows a pending plan request with fulfil and decline instead of the record form (AGF E4-M4)", async () => {
        businessSubscription.mockResolvedValue({ data: { businessId: "b1", businessName: "Cafe One", entitlements: inactive, monetizationActive: false,
            pendingRequest: { id: "r1", planCode: "MODEL_4", configVersion: 2, requestedAt: "2026-11-01T10:00:00Z", rowVersion: 0, outsideCurrentConfiguration: false } } });
        fulfilPlanRequest.mockResolvedValue({ data: {} });
        const detail = await openCafe();
        expect(detail.textContent).toContain("Plan request: Model 4");
        expect(screen.queryByLabelText("Plan")).toBeNull();
        fireEvent.click(within(detail).getByRole("button", { name: "Fulfil request from Cafe One" }));
        fireEvent.click(within(screen.getByRole("dialog", { name: "Fulfil plan request" })).getByRole("button", { name: "Fulfil" }));
        await waitFor(() => expect(fulfilPlanRequest).toHaveBeenCalledWith("r1", 2, 0));
    });

    it("shows a running trial with extend, end and convert, and the pending status update of an ended trial (AGF E4-M5)", async () => {
        monetizationConfig.mockResolvedValue({ data: { configured: true, version: 1, setting: "SETTING_1", models: ["MODEL_1"] } });
        const trial = sub({ planCode: "MODEL_1", status: "TRIAL", source: "TRIAL", sourceLabel: "Trial (automatic), no payment involved",
            periodEnd: "2026-12-01T10:00:00Z", effectiveStatus: "TRIAL", rowVersion: 4 });
        businessSubscription.mockResolvedValue(view(trial));
        convertTrial.mockResolvedValue({ data: sub({ planCode: "MODEL_1" }) });
        extendTrial.mockResolvedValue({ data: trial });
        const detail = await openCafe();
        expect(detail.textContent).toContain("Model 1 · Trial");
        expect(detail.textContent).toContain("Trial (automatic), no payment involved");

        fireEvent.click(within(detail).getByRole("button", { name: "Extend trial" }));
        const extend = screen.getByRole("dialog", { name: "Extend trial" });
        fireEvent.change(within(extend).getByLabelText("New end date"), { target: { value: "2026-12-31" } });
        fireEvent.click(within(extend).getByRole("button", { name: "Extend" }));
        await waitFor(() => expect(extendTrial).toHaveBeenCalledWith("b1", "2026-12-31", 4)); // the calendar date; the backend converts it

        fireEvent.click(within(await screen.findByRole("region", { name: "Cafe One subscription" })).getByRole("button", { name: "Convert to manual Model 1 record" }));
        const convert = screen.getByRole("dialog", { name: "Convert trial" });
        expect(convert.textContent).toContain("Manual record. No payment is taken or verified.");
        expect(convert.textContent).toContain("The trial is kept in the history.");
        fireEvent.click(within(convert).getByRole("button", { name: "Convert" }));
        await waitFor(() => expect(convertTrial).toHaveBeenCalledWith("b1", 1, 4));
    });

    it("shows trial end dates as the last day in the restaurant's time zone, not the browser's (AGF E4-M5)", async () => {
        const chicago = (current: unknown) => ({ data: { ...view(current).data, timeZone: "America/Chicago" } });
        businessSubscription.mockResolvedValue(chicago(sub({ planCode: "MODEL_1", status: "TRIAL", source: "TRIAL", effectiveStatus: "TRIAL",
            sourceLabel: "Trial (automatic), no payment involved", periodEnd: "2027-01-01T06:00:00Z" })));
        let detail = await openCafe();
        expect(detail.textContent).toContain("Model 1 · Trial · ends 12/31/2026");

        cleanup();
        businessSubscription.mockResolvedValue({ data: { ...view(sub({ planCode: "MODEL_1", status: "TRIAL", source: "TRIAL", effectiveStatus: "EXPIRED",
            sourceLabel: "Trial (automatic), no payment involved", periodEnd: "2026-12-31T21:00:00Z", effectiveEnd: "2026-12-31T21:00:00Z" })).data,
            timeZone: "Africa/Addis_Ababa" } });
        detail = await openCafe();
        expect(detail.textContent).toContain("Trial ended 12/31/2026 (status update pending)");
    });

    it("marks an effectively ended trial as pending a status update without an extend action (AGF E4-M5)", async () => {
        businessSubscription.mockResolvedValue(view(sub({ planCode: "MODEL_1", status: "TRIAL", source: "TRIAL", periodEnd: "2026-10-01T10:00:00Z",
            sourceLabel: "Trial (automatic), no payment involved", effectiveStatus: "EXPIRED", effectiveEnd: "2026-10-01T10:00:00Z" })));
        const detail = await openCafe();
        expect(detail.textContent).toContain("Trial ended");
        expect(detail.textContent).toContain("(status update pending)");
        expect(within(detail).queryByRole("button", { name: "Extend trial" })).toBeNull();
    });

    it("shows a trial pending recovery and when it needs attention, but nothing once resolved (AGF E4-M5 recovery)", async () => {
        const intent = (over: Record<string, unknown>) => ({ data: { ...view(null).data, trialIntent: { businessId: "b1", status: "PENDING", configVersion: 1,
            failedAttempts: 1, createdAt: "2026-11-01T10:00:00Z", needsAttention: false, ...over } } });
        businessSubscription.mockResolvedValue(intent({}));
        let detail = await openCafe();
        expect(within(detail).getByText("Trial pending recovery (1 failed attempt)")).toBeTruthy();
        expect(detail.textContent).not.toContain("Needs attention");

        cleanup();
        businessSubscription.mockResolvedValue(intent({ failedAttempts: 3, needsAttention: true }));
        detail = await openCafe();
        expect(within(detail).getByText("Trial pending recovery: needs attention (3 failed attempts)")).toBeTruthy();

        cleanup();
        businessSubscription.mockResolvedValue(intent({ status: "STARTED", resolution: "RETRY", failedAttempts: 2 }));
        detail = await openCafe();
        expect(detail.textContent).not.toContain("Trial pending recovery");
    });

    it("offers to start a trial under Setting 1 for a restaurant that never had one (AGF E4-M5)", async () => {
        monetizationConfig.mockResolvedValue({ data: { configured: true, version: 1, setting: "SETTING_1", models: ["MODEL_1"] } });
        startTrial.mockResolvedValue({ data: {} });
        const detail = await openCafe();
        fireEvent.click(within(detail).getByRole("button", { name: "Start trial" }));
        fireEvent.click(within(screen.getByRole("dialog", { name: "Start trial" })).getByRole("button", { name: "Start" }));
        await waitFor(() => expect(startTrial).toHaveBeenCalledWith("b1", 1));
    });

    describe("grandfathering (AGF E4-M6)", () => {
        const gf = (grandfathering: Record<string, unknown>, over: Record<string, unknown> = {}) => ({ data: { ...view(sub({ planCode: "MODEL_3",
            rowVersion: 2, outsideCurrentConfiguration: true, grandfathering: { transitionDateIgnored: false, transitionsEnabled: true, overdue: false, ...grandfathering },
            ...over })).data, timeZone: "America/Chicago" } });

        it("shows a grandfathered subscription's end in the restaurant's time zone and offers no transition date when it has a period end", async () => {
            businessSubscription.mockResolvedValue(gf({ until: "2027-01-01T06:00:00Z", untilSource: "PERIOD_END" }, { periodEnd: "2027-01-01T06:00:00Z" }));
            const detail = await openCafe();
            expect(detail.textContent).toContain("Grandfathered until 12/31/2026 (period end)");
            expect(within(detail).queryByRole("button", { name: "Set transition date" })).toBeNull();
            expect(within(detail).getByRole("button", { name: "End subscription" })).toBeTruthy(); // the M3 action stays
        });

        it("sets a transition date on an open-ended subscription and says when transitions are off or an earlier date no longer applies", async () => {
            businessSubscription.mockResolvedValue(gf({ untilSource: "NONE", transitionsEnabled: false, transitionDateIgnored: true }));
            setTransitionDate.mockResolvedValue({ data: {} });
            const detail = await openCafe();
            expect(detail.textContent).toContain("Grandfathered: no end date");
            expect(detail.textContent).toContain("Transitions are off: information only");
            expect(detail.textContent).toContain("The earlier transition date no longer applies; set a new one");
            fireEvent.click(within(detail).getByRole("button", { name: "Set transition date" }));
            const dialog = screen.getByRole("dialog", { name: "Set transition date" });
            expect(dialog.textContent).toContain("The subscription ends at the end of this day in the restaurant's time zone");
            fireEvent.change(within(dialog).getByLabelText("Transition date"), { target: { value: "2026-12-31" } });
            fireEvent.click(within(dialog).getByRole("button", { name: "Set" }));
            await waitFor(() => expect(setTransitionDate).toHaveBeenCalledWith("b1", "2026-12-31", 2));
        });

        it("clears a transition date and marks a passed end while transitions are off", async () => {
            businessSubscription.mockResolvedValue(gf({ until: "2027-01-01T06:00:00Z", untilSource: "TRANSITION_DATE" }, { transitionDate: "2027-01-01T06:00:00Z" }));
            clearTransitionDate.mockResolvedValue({ data: {} });
            const detail = await openCafe();
            expect(detail.textContent).toContain("Grandfathered until 12/31/2026 (transition date)");
            fireEvent.click(within(detail).getByRole("button", { name: "Clear transition date" }));
            fireEvent.click(within(screen.getByRole("dialog", { name: "Clear transition date" })).getByRole("button", { name: "Clear" }));
            await waitFor(() => expect(clearTransitionDate).toHaveBeenCalledWith("b1", 2));

            cleanup();
            businessSubscription.mockResolvedValue(gf({ until: "2026-10-01T05:00:00Z", untilSource: "PERIOD_END", transitionsEnabled: false, overdue: true },
                { periodEnd: "2026-10-01T05:00:00Z" }));
            const passed = await openCafe();
            expect(passed.textContent).toContain("End date passed (transitions are off)");
        });

        it("filters the list to grandfathered restaurants and marks them", async () => {
            businesses.mockResolvedValue({ data: { items: [{ id: "b1", name: "Cafe One", slug: "cafe-one", createdAt: "2026-10-01T10:00:00Z",
                subscriptionStatus: "ACTIVE", planCode: "MODEL_3", grandfathered: true }], page: 0, size: 20, total: 1 } });
            render(<SuperAdminSubscriptions />);
            const table = await screen.findByRole("table", { name: "Restaurants" });
            expect(table.textContent).toContain("Grandfathered");
            fireEvent.click(screen.getByRole("checkbox", { name: "Grandfathered only" }));
            await waitFor(() => expect(businesses).toHaveBeenCalledWith("", 0, 20, true));
        });
    });

    describe("lists and details (AGF-S2-52)", () => {
        const many = (from: number, n: number) => Array.from({ length: n }, (_, k) => ({ id: `r${from + k}`, name: `Place ${from + k}`, slug: "p", createdAt: "2026-10-01T10:00:00Z", subscriptionStatus: null, planCode: null }));
        const end = (n: number, periodEnd: string | null) => ({ subscriptionId: `s${n}`, businessId: `b${n}`, businessName: `Late ${n}`, planCode: "MODEL_3", status: "ACTIVE", periodEnd, reason: periodEnd ? "PAST" : "MISSING", openEnded: !periodEnd, rowVersion: 0 });

        it("shows every restaurant, 20 at a time, and starts again at the first page for a search", async () => {
            businesses.mockImplementation((_q: string, page: number) => Promise.resolve({ data: { items: many(page * 20, page === 2 ? 8 : 20), page, size: 20, total: 48 } }));
            render(<SuperAdminSubscriptions />);
            expect(await screen.findByText("1–20 of 48")).toBeTruthy();
            expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
            fireEvent.click(screen.getByRole("button", { name: "Next" }));
            await screen.findByText("21–40 of 48");
            fireEvent.click(screen.getByRole("button", { name: "Next" }));
            await screen.findByText("41–48 of 48");
            expect(screen.getByText("Place 47")).toBeTruthy();
            expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
            fireEvent.click(screen.getByRole("button", { name: "Search" }));
            await screen.findByText("1–20 of 48");
        });

        it("keeps the open restaurant in the address, focuses its details and returns the focus when closed", async () => {
            const detail = await openCafe();
            expect(screen.getByTestId("where").textContent).toBe("?open=b1");
            expect(document.activeElement?.textContent).toBe("Cafe One");
            fireEvent.click(within(detail).getByRole("button", { name: "Close Cafe One" }));
            await waitFor(() => expect(screen.queryByRole("region", { name: "Cafe One subscription" })).toBeNull());
            expect(screen.getByTestId("where").textContent).toBe("");
            expect(document.activeElement?.getAttribute("aria-label")).toBe("Open Cafe One");
        });

        it("opens a restaurant from its address alone", async () => {
            render(<SuperAdminSubscriptions />, "/super-admin/subscriptions?open=b1");
            expect(await screen.findByRole("region", { name: "Cafe One subscription" })).toBeTruthy();
        });

        it("lists manual subscriptions with a past or missing end date and opens one", async () => {
            periodEndReport.mockResolvedValue({ data: { items: [end(1, null), end(2, "2026-12-12T10:00:00Z")], page: 0, size: 20, total: 2 } });
            render(<SuperAdminSubscriptions />);
            fireEvent.click(await screen.findByRole("button", { name: "End dates to review (2)" }));
            expect(screen.getByTestId("where").textContent).toBe("?list=end-dates");
            const rows = within(screen.getByRole("table", { name: "End dates to review" })).getAllByRole("row").map((r) => r.textContent);
            expect(rows[1]).toContain("Late 1Model 3Missing");
            expect(rows[2]).toMatch(/Late 2Model 3Dec 12, 2026.*Past/);
            fireEvent.click(screen.getByRole("button", { name: "Open Late 1" }));
            expect(screen.getByTestId("where").textContent).toBe("?list=end-dates&open=b1");
            expect(await screen.findByRole("region", { name: "Cafe One subscription" })).toBeTruthy(); // the server's name wins
        });

        it("says so when no end date needs a review", async () => {
            render(<SuperAdminSubscriptions />, "/super-admin/subscriptions?list=end-dates");
            expect(await screen.findByText("No end dates to review.")).toBeTruthy();
        });

        it("a failed list says what failed, shows no count and can be tried again", async () => {
            businesses.mockRejectedValueOnce(new Error("down"));
            periodEndReport.mockRejectedValueOnce(new Error("down"));
            render(<SuperAdminSubscriptions />);
            expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load the restaurants.");
            expect(screen.getByRole("button", { name: "End dates to review" })).toBeTruthy();
            fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
            expect(await screen.findByRole("table", { name: "Restaurants" })).toBeTruthy();
        });

        it("a restaurant that can't be loaded can be tried again", async () => {
            businessSubscription.mockRejectedValueOnce(new Error("down"));
            render(<SuperAdminSubscriptions />, "/super-admin/subscriptions?open=b1");
            expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load the subscription.");
            fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
            expect(await screen.findByRole("region", { name: "Cafe One subscription" })).toBeTruthy();
        });
    });
});
