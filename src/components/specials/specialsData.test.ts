import { describe, expect, it } from "vitest";
import type { CategorySpecial, Special } from "../../types/special";
import type { CheckedMenu } from "../dashboard/dashboardData";
import { afterDelete, categoryPrice, guestView, localMoment, neverReason, nextRun, percentLess, phase, problemOf, repeatText, spanText, whenText, zoneName, type Moment, type Schedule } from "./specialsData";

// AGF-S2-61: what the Specials page says about dates, guest visibility and prices. The status itself always comes from the server.

const at = (date: string, time = "12:00"): Moment => ({ date, min: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) });
const plan = (over: Schedule = {}): Schedule => ({ daysOfWeek: [], startsOn: null, endsOn: null, startTime: null, endTime: null, ...over });
const NOW = at("2026-12-25", "17:20"); // a Friday
const dish = (over: Partial<Special> = {}): Special => ({ id: "s1", menuItemId: "i1", itemName: "Baklava", menuId: "m1", menuName: "Lunch", categoryName: "Desserts",
    regularPrice: 140, specialPrice: 100, currency: "ETB", daysOfWeek: [], paused: false, status: "ACTIVE", ...over });
const category = (over: Partial<CategorySpecial> = {}): CategorySpecial => ({ id: "c1", categoryId: "k1", categoryName: "Desserts", menuId: "m1", menuName: "Lunch",
    discountPercent: 20, daysOfWeek: [], paused: false, status: "ACTIVE", eligibleDishes: 3, ...over });
const menu = (over: Partial<CheckedMenu> = {}): CheckedMenu => ({ id: "m1", name: "Lunch", status: "Live", categories: ["k1"], dishes: [{ id: "i1", name: "Baklava", status: "AVAILABLE", categoryId: "k1" }], ...over });

describe("the restaurant's clock", () => {
    it("uses the restaurant's date and time, not the browser's", () => {
        const now = new Date("2026-12-25T22:30:00Z");
        expect(localMoment(now, "Africa/Addis_Ababa")).toEqual(at("2026-12-26", "01:30"));
        expect(localMoment(now, "America/Los_Angeles")).toEqual(at("2026-12-25", "14:30"));
        expect(localMoment(now, "not/a-zone")).toEqual(at("2026-12-26", "01:30")); // Addis Ababa, as on the server
        expect(localMoment(new Date("2026-12-25T21:00:00Z"))).toEqual(at("2026-12-26", "00:00"));
        expect(zoneName("Africa/Addis_Ababa")).toBe("Addis Ababa");
        expect(zoneName("America/Indiana/Indianapolis")).toBe("Indianapolis");
    });

    it("reads the wall clock on the days the clock changes", () => {
        expect(localMoment(new Date("2026-03-08T09:59:00Z"), "America/Los_Angeles")).toEqual(at("2026-03-08", "01:59"));
        expect(localMoment(new Date("2026-03-08T10:00:00Z"), "America/Los_Angeles")).toEqual(at("2026-03-08", "03:00"));
        expect(localMoment(new Date("2026-11-01T08:30:00Z"), "America/Los_Angeles")).toEqual(at("2026-11-01", "01:30"));
        expect(localMoment(new Date("2026-11-01T09:30:00Z"), "America/Los_Angeles")).toEqual(at("2026-11-01", "01:30"));
    });
});

describe("schedules", () => {
    const happy = plan({ daysOfWeek: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"], startTime: "16:00", endTime: "18:00" });

    it("follows the server's rule for running, scheduled and ended", () => {
        expect(phase(happy, at("2026-12-25", "15:59"))).toBe("SCHEDULED");
        expect(phase(happy, at("2026-12-25", "16:00"))).toBe("ACTIVE");
        expect(phase(happy, at("2026-12-25", "17:59"))).toBe("ACTIVE");
        expect(phase(happy, at("2026-12-25", "18:00"))).toBe("SCHEDULED");
        expect(phase(happy, at("2026-12-26", "17:00"))).toBe("SCHEDULED");
        const last = plan({ endsOn: "2026-12-25" });
        expect(phase(last, at("2026-12-25", "23:59"))).toBe("ACTIVE");
        expect(phase(last, at("2026-12-26", "00:00"))).toBe("ENDED");
        expect(phase(plan({ endsOn: "2026-12-25", startTime: "10:00", endTime: "11:00" }), at("2026-12-25", "11:00"))).toBe("ENDED");
        expect(phase(plan({ endsOn: "2026-12-25", daysOfWeek: ["MONDAY"] }), NOW)).toBe("ENDED");
        expect(phase(plan({ startsOn: "2026-12-26" }), NOW)).toBe("SCHEDULED");
        expect(phase({ ...happy, paused: true }, NOW)).toBe("PAUSED");
    });

    it("finds the next start", () => {
        expect(nextRun(happy, at("2026-12-25", "15:00"))).toBe("2026-12-25");
        expect(nextRun(happy, NOW)).toBe("2026-12-28");
        expect(nextRun(plan({ daysOfWeek: ["FRIDAY"], startTime: "16:00", endTime: "18:00" }), NOW)).toBe("2027-01-01");
        expect(nextRun(plan({ startsOn: "2028-02-28", daysOfWeek: ["TUESDAY"] }), NOW)).toBe("2028-02-29");
        expect(nextRun(plan({ daysOfWeek: ["FRIDAY"], endsOn: "2026-12-31" }), at("2026-12-26"))).toBeNull();
    });

    it("says in words when it runs", () => {
        expect(repeatText(happy)).toBe("Mon to Fri, 16:00–18:00");
        expect(repeatText(plan({ daysOfWeek: ["FRIDAY", "MONDAY"] }))).toBe("Mon, Fri, all day");
        expect(repeatText(plan())).toBe("Every day, all day");
        expect(spanText(plan(), NOW)).toBe("No end date");
        expect(spanText(plan({ startsOn: "2026-12-20", endsOn: "2027-01-03" }), NOW)).toBe("Dec 20 to Jan 3");
        expect(spanText(plan({ endsOn: "2027-08-01" }), NOW)).toBe("Until Aug 1, 2027");
        expect(spanText(plan({ startsOn: "2027-01-04" }), NOW)).toBe("From Jan 4");
    });

    it("names the one date that matters now", () => {
        const say = (s: Schedule, status: Special["status"], now = NOW) => whenText(s, status, now);
        expect(say(happy, "ACTIVE")).toBe("Until 18:00 today");
        expect(say(plan({ endsOn: "2027-01-03" }), "ACTIVE")).toBe("Last day Sun, Jan 3");
        expect(say(plan({ endsOn: "2026-12-25" }), "ACTIVE")).toBe("Last day today");
        expect(say(plan({ endsOn: "2026-12-25", startTime: "16:00", endTime: "18:00" }), "ACTIVE")).toBe("Last day, until 18:00");
        expect(say(plan({ daysOfWeek: ["FRIDAY"] }), "ACTIVE")).toBe("All day today");
        expect(say(plan(), "ACTIVE")).toBe("Runs all the time");
        expect(say(plan({ daysOfWeek: ["SATURDAY"], startTime: "07:00", endTime: "11:00" }), "SCHEDULED")).toBe("Starts tomorrow, 07:00");
        expect(say(plan({ startsOn: "2027-01-04" }), "SCHEDULED")).toBe("Starts Mon, Jan 4");
        expect(say(happy, "SCHEDULED", at("2026-12-25", "09:00"))).toBe("Starts today, 16:00");
        expect(say(plan({ endsOn: "2026-12-20" }), "ENDED")).toBe("Ended Sun, Dec 20");
        expect(say(happy, "PAUSED")).toBe("Off until you resume it");
        expect(say(happy, "NOT_A_DISCOUNT")).toBe("Should be running now");
        expect(say(plan({ daysOfWeek: ["FRIDAY"], startsOn: "2026-12-28", endsOn: "2026-12-29" }), "SCHEDULED")).toBe("Never runs");
    });

    it("D4: explains why a special can't run any more, or ever", () => {
        const why = (over: Schedule, now = NOW) => neverReason(plan(over), now);
        expect(why({ daysOfWeek: ["FRIDAY"], startsOn: "2026-12-28", endsOn: "2026-12-29" })).toBe("There is no Friday between Dec 28 and Dec 29.");
        expect(why({ daysOfWeek: ["FRIDAY", "SATURDAY"], startsOn: "2026-12-28", endsOn: "2026-12-28" })).toBe("Dec 28 is not a Friday or Saturday.");
        expect(why({ daysOfWeek: ["FRIDAY"], endsOn: "2026-12-31" }, at("2026-12-26"))).toBe("No matching day is left until Dec 31.");
        expect(why({ endsOn: "2026-12-20" })).toBe("Its last day, Dec 20, is over.");
        expect(why({ endsOn: "2026-12-25", startTime: "10:00", endTime: "11:00" })).toBe("Its last day, Dec 25, is over.");
        expect(why({ endsOn: "2026-12-25", startTime: "16:00", endTime: "18:00" })).toBeNull(); // the last run is on
        expect(why({ daysOfWeek: ["FRIDAY"] })).toBeNull();
        expect(why({})).toBeNull();
    });
});

describe("prices", () => {
    it("rounds a category price as the server does", () => {
        expect(categoryPrice(140, 20)).toBe(112);
        expect(categoryPrice(0.05, 10)).toBeNull(); // rounds back to the regular price
        expect(categoryPrice(10.05, 50)).toBe(5.03);
        expect(categoryPrice(1.15, 50)).toBe(0.58);
        expect(categoryPrice(0, 20)).toBeNull();
    });

    it("never overstates or invents a percentage", () => {
        expect(percentLess(420, 378)).toBe("10% less");
        expect(percentLess(1000, 1)).toBe("99% less");
        expect(percentLess(100, 0)).toBe("100% less");
        expect(percentLess(1000, 999)).toBe("");
        expect(percentLess(100, 120)).toBe("");
    });

    it("D5: names the price that applies after deleting", () => {
        expect(afterDelete(dish(), [], [menu()])).toBe("Baklava goes back to its regular price, ETB 140.00.");
        expect(afterDelete(dish(), [category()], [menu()])).toBe("Baklava then costs ETB 112.00 while the 20% off Desserts special runs, and otherwise its regular price, ETB 140.00.");
        // another category with the same name: the dish's own category decides
        expect(afterDelete(dish(), [category({ categoryId: "k2" })], [menu()])).toBe("Baklava goes back to its regular price, ETB 140.00.");
        expect(afterDelete(dish(), [category({ status: "PAUSED" })], [menu()])).toBe("Baklava goes back to its regular price, ETB 140.00.");
        expect(afterDelete(dish(), [category()], "failed")).toContain("ETB 112.00");
        expect(afterDelete(dish({ status: "PAUSED" }), [], [menu()])).toBe("Baklava keeps its regular price, ETB 140.00.");
        expect(afterDelete(category(), [], [menu()])).toBe("Dishes in this category go back to their regular prices, unless they have their own special.");
        expect(afterDelete(category({ status: "ENDED" }), [], [menu()])).toBe("It isn't running now, so no price changes.");
    });
});

describe("what guests see (D6)", () => {
    it("is separate from the special's own status", () => {
        expect(guestView(dish(), [menu()])).toBe("yes");
        expect(guestView(dish(), [menu({ dishes: [{ id: "i1", name: "Baklava", status: "OUT_OF_STOCK" }] })])).toBe("yes"); // shown as sold out
        expect(guestView(dish(), [menu({ dishes: [] })])).toBe("hidden");
        expect(guestView(dish(), [menu({ status: "Private", dishes: undefined })])).toBe("private");
        expect(guestView(dish(), [menu({ status: "Unpublished", dishes: undefined })])).toBe("unpublished");
        expect(guestView(category(), [menu()])).toBe("yes");
        expect(guestView(category(), [menu({ categories: [] })])).toBe("hidden");
        expect(guestView(category({ eligibleDishes: 0 }), [menu()])).toBe("empty");
        expect(guestView(dish({ status: "SCHEDULED" }), [menu()])).toBe("off");
    });

    it("never claims that guests see it when that couldn't be checked", () => {
        expect(guestView(dish(), undefined)).toBe("checking");
        expect(guestView(dish(), "failed")).toBe("unchecked");
        expect(guestView(dish(), [menu({ dishes: null })])).toBe("unchecked");
        expect(problemOf(dish(), "failed", NOW)).toBeNull();
    });

    it("gives the reason and the place to fix it", () => {
        const p = (s: Special | CategorySpecial, m: CheckedMenu) => problemOf(s, [m], NOW);
        expect(p(dish(), menu())).toBeNull();
        expect(p(dish(), menu({ dishes: [] }))).toEqual({ text: "Baklava, or its category, is hidden in Lunch.", fix: "menu" });
        expect(p(category(), menu({ categories: [] }))).toEqual({ text: "This category is hidden in Lunch.", fix: "menu" });
        expect(p(dish(), menu({ status: "Private" }))).toEqual({ text: "Lunch is private, so guests can't open it.", fix: "menus" });
        expect(p(dish(), menu({ status: "Unpublished" }))).toEqual({ text: "Lunch is not published, so guests can't open it.", fix: "menus" });
        expect(p(category({ eligibleDishes: 0, status: "SCHEDULED" }), menu())?.text).toMatch(/^No eligible dishes/);
        expect(p(category({ eligibleDishes: 0, status: "ENDED" }), menu())).toBeNull();
        expect(p(dish({ status: "NOT_A_DISCOUNT", regularPrice: 90 }), menu())).toEqual({ text: "The regular price (ETB 90.00) is now at or below the special price (ETB 100.00). Edit the special or the dish price.", fix: "edit" });
        expect(p(dish({ status: "SCHEDULED", daysOfWeek: ["FRIDAY"], startsOn: "2026-12-28", endsOn: "2026-12-29" }), menu())).toEqual({ text: "There is no Friday between Dec 28 and Dec 29.", fix: "edit" });
    });
});
