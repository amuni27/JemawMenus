import { describe, expect, it } from "vitest";
import { niceScale, specialAlerts, specialTime, viewStats, type CheckedMenu } from "./dashboardData";
import type { CategorySpecial, Special } from "../../types/special";

// AGF-S2-59: the numbers, chart and warnings of the owner dashboard, from existing answers only.

/** 90 days ending Friday 2026-12-25; `views(i)` for day i, 0 = oldest. */
const days = (views: (i: number) => number) => Array.from({ length: 90 }, (_, i) =>
    ({ date: new Date(Date.UTC(2026, 11, 25) - (89 - i) * 864e5).toISOString().slice(0, 10), views: views(i) }));

describe("view numbers", () => {
    it("keeps today's unfinished day out of the 7 days, the busiest day and the weekday averages", () => {
        const s = viewStats(days((i) => (i === 89 ? 500 : i >= 82 ? 2 : 1)));
        expect(s.today.views).toBe(500);
        expect(s.week).toEqual({ from: "2026-12-18", to: "2026-12-24", views: 14, before: 7 });
        expect(s.month).toMatchObject({ views: 500 + 14 + 22, from: "2026-11-26", complete: true });
        expect(s.busiest).toEqual({ date: "2026-12-24", views: 2 });
        expect(s.weekdays).toMatchObject({ weeks: 8, from: "2026-10-30", to: "2026-12-24" });
        expect(s.weekdays!.rows.map((r) => r.name)).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
        expect(Math.max(...s.weekdays!.rows.map((r) => r.average))).toBe(1);
    });

    it("compares only from 15 days on, and shows weekdays only from four full weeks on", () => {
        const from = (age: number) => viewStats(days((i) => (i >= 90 - age ? 3 : 0)));
        expect(from(7).week).toBeNull();
        expect(from(8).week).toMatchObject({ views: 21, before: null });
        expect(from(14).week!.before).toBeNull();
        expect(from(15).week!.before).toBe(21);
        expect(from(28).weekdays).toBeNull();
        expect(from(28).weekdaysFrom).toBe("2026-12-26");
        expect(from(29).weekdays).toMatchObject({ weeks: 4 });
        expect(from(5).month).toMatchObject({ complete: false, first: "2026-12-21" });
    });

    it("knows no views at all, and names no busiest day before a full day has views", () => {
        expect(viewStats(days(() => 0)).first).toBeNull();
        expect(viewStats(days((i) => (i === 89 ? 4 : 0))).busiest).toBeNull();
    });

    it("draws whole numbers on the axis, for few and many views", () => {
        expect(niceScale(0)).toEqual([0, 1]);
        expect(niceScale(3)).toEqual([0, 1, 2, 3]);
        expect(niceScale(18)).toEqual([0, 5, 10, 15, 20]);
        expect(niceScale(162)).toEqual([0, 50, 100, 150, 200]);
        expect(niceScale(81234)).toEqual([0, 50000, 100000]);
    });
});

const special = (over: Partial<Special>): Special => ({ id: "s1", menuItemId: "d1", itemName: "Tibs", menuId: "m1", menuName: "Lunch", regularPrice: 10, specialPrice: 8, daysOfWeek: [], paused: false, status: "ACTIVE", ...over });
const category = (over: Partial<CategorySpecial>): CategorySpecial => ({ id: "c1", categoryId: "k1", categoryName: "Desserts", menuId: "m1", menuName: "Lunch", discountPercent: 15, daysOfWeek: [], paused: false, status: "ACTIVE", eligibleDishes: 2, ...over });
const live = (dishes: string[] | null): CheckedMenu => ({ id: "m1", name: "Lunch", status: "Live", dishes: dishes?.map((id) => ({ id, name: id, status: "AVAILABLE" })) ?? null, categories: ["k1"] });

describe("special warnings", () => {
    const titles = (s: Special[], c: CategorySpecial[], m: CheckedMenu[]) => specialAlerts(s, c, m).map((a) => a.title);

    it("warns only about what is supported by the data", () => {
        expect(titles([special({})], [category({})], [live(["d1"])])).toEqual([]);
        expect(titles([special({ status: "NOT_A_DISCOUNT" })], [], [live(["d1"])])).toEqual(["Special on Tibs isn't shown"]);
        expect(titles([special({})], [], [live(["other"])])).toEqual(["Special on Tibs can't be seen"]);
        expect(titles([special({})], [], [{ id: "m1", name: "Lunch", status: "Private", dishes: undefined }])).toEqual(["Special on Tibs can't be seen"]);
        expect(titles([], [category({ eligibleDishes: 0 })], [live(["d1"])])).toEqual(["15% off Desserts changes nothing"]);
        // the server counts eligible dishes without asking whether guests can see the category or its menu
        expect(titles([], [category({ categoryId: "hidden" })], [live(["d1"])])).toEqual(["15% off Desserts changes nothing"]);
    });

    it("names the menu and what to do there: dishes with the same name can be in other menus", () => {
        const text = (s: Special[], c: CategorySpecial[], status: CheckedMenu["status"]) => {
            const [a] = specialAlerts(s, c, [status === "Live" ? live(["other"]) : { id: "m1", name: "Lunch", status }]);
            return [a.text, a.action, a.about, a.to];
        };
        const closed = (what: string) => [`Its menu, Lunch, is ${what}.`, "Go to Menus", "for Lunch", "menus"];
        expect(text([special({})], [], "Live")).toEqual(["This dish, or its category, is hidden in Lunch. Show it there, or pause the special.", "Open menu", "Lunch", "menus/m1"]);
        expect(text([special({})], [], "Private")).toEqual(closed("private"));
        expect(text([special({})], [], "Unpublished")).toEqual(closed("not published"));
        expect(text([], [category({ eligibleDishes: 0 })], "Live")).toEqual(["In Lunch, guests can see no dish with a price in this category.", "Open menu", "Lunch", "menus/m1"]);
        expect(text([], [category({})], "Private")).toEqual(closed("private"));
        expect(text([special({ status: "NOT_A_DISCOUNT" })], [], "Live")).toEqual(["In Lunch, its special price is no longer lower than its normal price, so guests see the normal price.", "Go to Specials", "for Tibs", "specials"]);
    });

    it("doesn't guess for a menu that couldn't be checked, nor warn about specials that aren't running", () => {
        expect(titles([special({})], [], [live(null)])).toEqual([]);
        expect(titles((["PAUSED", "ENDED", "SCHEDULED"] as const).map((status) => special({ status })), [category({ status: "PAUSED", eligibleDishes: 0 })], [live([])])).toEqual([]);
    });
});

describe("when a special runs", () => {
    it.each([
        [{}, "Every day"],
        [{ startTime: "15:00", endTime: "17:00" }, "Today until 17:00"],
        [{ daysOfWeek: ["FRIDAY"] }, "All day today"],
        [{ endsOn: "2026-12-25" }, "Last day today"],
        [{ endsOn: "2026-12-25", endTime: "17:00" }, "Last day, until 17:00"],
        [{ endsOn: "2026-12-30" }, "Until Dec 30"],
    ])("%j reads %s", (over, text) => expect(specialTime(special(over), "2026-12-25")).toBe(text));
});
