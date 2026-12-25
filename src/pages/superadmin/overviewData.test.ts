import { describe, expect, it } from "vitest";
import type { AdminAuditItem, AdminBusiness, PublishGateSummary } from "../../api/adminApi";
import { attention, dailySeries, growth, planBars, planCounts, recentActivity, signOffText } from "./overviewData";

// AGF-S2-51: how the Overview turns what the existing APIs return into figures. Nothing here is estimated.

const now = new Date(2026, 11, 25, 12);
let id = 0;
const restaurant = (over: Partial<AdminBusiness> = {}): AdminBusiness =>
    ({ id: `b${++id}`, name: "Abay", slug: "abay", createdAt: new Date(2026, 11, 3).toISOString(), subscriptionStatus: null, planCode: null, ...over });
const on = (planCode: string, subscriptionStatus = "ACTIVE", over = {}) => restaurant({ planCode, subscriptionStatus, ...over });
const event = (action: string, over: Partial<AdminAuditItem> = {}): AdminAuditItem =>
    ({ id: `e${++id}`, occurredAt: "2026-12-25T07:44:00Z", actorLabel: "a***@x.test", action, outcome: "SUCCESS", detail: null, targetType: null, targetId: null, ...over });

describe("restaurants over time", () => {
    it("adds up registrations by month for the last 12 months, earlier ones included", () => {
        const at = (y: number, m: number) => restaurant({ createdAt: new Date(y, m, 10).toISOString() });
        const g = growth([at(2024, 5), at(2026, 0), at(2026, 0), at(2026, 10), at(2026, 11)], now);
        expect(g.values).toEqual([3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 5]);
        expect(g.short).toEqual(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
        expect(g.full[0]).toBe("January 2026");
        expect(g.full[11]).toBe("December 2026 (so far)");
        expect(g).toMatchObject({ period: "January 2026 to December 2026", newThisMonth: 1, unknown: 0 });
    });
    it("keeps restaurants without a usable registration date out of the line and counts them", () => {
        const g = growth([restaurant(), restaurant({ createdAt: null as unknown as string }), restaurant({ createdAt: "?" })], now);
        expect(g.values[11]).toBe(1);
        expect(g.unknown).toBe(2);
    });
    it("crosses the year", () => expect(growth([], new Date(2027, 1, 1)).period).toBe("March 2026 to February 2027"));
});

describe("restaurants by plan", () => {
    const list = [on("MODEL_1"), on("MODEL_1", "GRANDFATHERED", { grandfathered: true }), on("MODEL_1", "TRIAL"), on("MODEL_2"), on("MODEL_4"), restaurant(), restaurant()];
    it("counts trials apart from plans, and every restaurant once", () => {
        expect(planCounts(list)).toEqual({ total: 7, onPlan: 4, trial: 1, none: 2, grandfathered: 1 });
        expect(planBars(list)).toEqual([{ name: "Model 1", sub: "active", value: 2 }, { name: "Model 1", sub: "trial", value: 1 }, { name: "Model 2", value: 1 }, { name: "Model 3", value: 0 },
            { name: "Model 4", value: 1 }, { name: "No plan", value: 2, gray: true }]);
        expect(planBars(list).reduce((sum, b) => sum + b.value, 0)).toBe(list.length);
    });
    it("shows a plan it doesn't know instead of dropping the restaurant", () =>
        expect(planBars([on("MODEL_9")])).toContainEqual({ name: "Other", value: 1 }));
});

describe("ad deliveries per day", () => {
    it("fills the days without deliveries and adds up several ads", () => {
        const s = dailySeries([[{ date: "2026-12-24", served: 3 }, { date: "2026-12-25", served: 1 }], [{ date: "2026-12-24", served: 4 }]], new Date("2026-12-25T10:00:00Z"));
        expect(s.values).toHaveLength(30);
        expect(s.values.slice(-3)).toEqual([0, 7, 1]);
        expect(s.short[0]).toBe("Nov 26");
        expect(s.full[29]).toBe("December 25, 2026 (so far)");
        expect(s).toMatchObject({ total: 8, period: "November 26, 2026 to December 25, 2026" });
    });
    it("ends on the restaurants' date where that is already tomorrow", () => {
        const s = dailySeries([[{ date: "2026-12-26", served: 2 }]], new Date("2026-12-25T22:00:00Z"));
        expect(s.full[29]).toBe("December 26, 2026 (so far)");
        expect(s.values[29]).toBe(2);
    });
});

describe("needs attention", () => {
    const gate = (market: "ET" | "US", publishedWithoutPlan: number) => ({ market, counts: { publishedWithoutPlan } }) as PublishGateSummary;
    const calm = { exceptions: { unresolved: 0, open: 0, escalated: 0, autoHandling: 0, overdue: 0 }, requests: { waiting: 0, oldest: null }, trials: { pending: 0, needsAttention: 0, items: [] }, gate: [gate("ET", 0), gate("US", 0)], endDates: 0 };
    it("is empty when nothing applies, and for what isn't loaded", () => {
        expect(attention(calm, now)).toEqual([]);
        expect(attention({}, now)).toEqual([]);
    });
    it("lists what applies, most urgent first, with where to go", () => {
        const items = attention({
            exceptions: { unresolved: 4, open: 2, escalated: 1, autoHandling: 1, overdue: 1 }, requests: { waiting: 3, oldest: new Date(2026, 11, 19, 9).toISOString() },
            trials: { pending: 2, needsAttention: 1, items: [] }, gate: [gate("ET", 4), gate("US", 1)], endDates: 9,
        }, now);
        expect(items.map((i) => [i.label, i.title, i.text, i.to])).toEqual([
            ["Overdue", "1 exception is overdue", "4 unresolved: 2 open, 1 escalated, 1 handled automatically", "exceptions"],
            ["Waiting", "3 plan requests are waiting", "The oldest is 6 days old", "plan-requests"],
            ["Retrying", "1 trial couldn't be started", "Agafari keeps retrying every day", "monetization"],
            ["Review", "5 published menus belong to restaurants without a plan", "4 in Ethiopia, 1 in the United States. They stay published", "publishing-gate"],
            ["Review", "9 manual subscriptions have a past or missing end date", "Check them before period-end processing is switched on", "subscriptions?list=end-dates"],
        ]);
    });
    it("uses the singular, and says when exceptions are unresolved but not overdue", () => {
        const items = attention({ exceptions: { unresolved: 1, open: 1, escalated: 0, autoHandling: 0, overdue: 0 }, requests: { waiting: 1, oldest: new Date(2026, 11, 25, 8).toISOString() }, gate: [gate("ET", 1), gate("US", 0)] }, now);
        expect(items.map((i) => [i.label, i.title, i.text])).toEqual([
            ["Unresolved", "1 exception is unresolved", "1 open, 0 escalated, 0 handled automatically"],
            ["Waiting", "1 plan request is waiting", "Requested today"],
            ["Review", "1 published menu belongs to a restaurant without a plan", "1 in Ethiopia, 0 in the United States. It stays published"],
        ]);
    });
});

describe("recent activity", () => {
    const names = { restaurantAds: [{ id: "r1", title: "Live music", businessName: "Gonder House" }], ads: [{ id: "a1", title: "Coffee week" }] };
    it("leaves out successful sign-ins and says each action in plain words", () => {
        const rows = recentActivity([event("ADMIN_LOGIN_SUCCEEDED"), event("RESTAURANT_AD_SUSPENDED", { targetId: "r1" }), event("AD_PAUSED", { targetId: "a1" }), event("OWNER_PLAN_REQUESTED", { detail: "MODEL_2 config=2" }),
            event("MONETIZATION_CONFIG_CHANGED", { detail: "SETTING_2 [MODEL_2, MODEL_3] (was SETTING_1 [MODEL_1])" }), event("ADMIN_LOGIN_FAILED", { outcome: "FAILURE" }), event("AD_CREATED")], names);
        expect(rows.map((r) => [r.what, r.about])).toEqual([["Restaurant ad suspended", "Live music, Gonder House"], ["Agafari ad paused", "Coffee week"], ["Plan requested by an owner", "Model 2"], ["Monetization changed", "Setting 1 to Setting 2"], ["Failed admin sign-in", ""]]);
    });
    it("still shows an action it has no words for, and nothing it can't know", () => {
        expect(recentActivity([event("BILLING_EXCEPTION_OPENED"), event("RESTAURANT_AD_SUSPENDED", { targetId: "gone" })], {}).map((r) => [r.what, r.about]))
            .toEqual([["Billing exception opened", ""], ["Restaurant ad suspended", ""]]);
    });
});

it("says which markets have a valid sign-off", () => {
    const g = (market: "ET" | "US", valid?: boolean) => ({ market, latestSignOff: valid === undefined ? undefined : { valid } }) as PublishGateSummary;
    expect(signOffText([g("ET"), g("US")])).toBe("None");
    expect(signOffText([g("ET", true), g("US", false)])).toBe("Ethiopia");
    expect(signOffText([g("ET", true), g("US", true)])).toBe("Ethiopia, United States");
    expect(signOffText([g("ET", false), g("US")])).toBe("No longer valid");
});
