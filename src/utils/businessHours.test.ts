import { describe, expect, it } from "vitest";
import { type WeekHours, blankWeek, closingHint, copyToOpenDays, fromApiHours, hoursProblems, toApiHours } from "./businessHours";

// AGF-S2-39: the same rules and messages as the backend's BusinessHoursRules (BusinessHoursRulesTest uses the same cases).

/** "Fri 18:00-02:00, Sat 10:00-22:00"; the other days are closed */
function week(spec: string): WeekHours {
    const days = blankWeek();
    for (const part of spec ? spec.split(", ") : []) {
        const [day, times] = part.split(" ");
        const [start, end] = times.split("-");
        days[day] = { enabled: true, start, end };
    }
    return days;
}

describe("blankWeek", () => {
    it("suggests no hours: every day closed, without times (AC6)", () => {
        expect(Object.keys(blankWeek())).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
        expect(Object.values(blankWeek())).toEqual(Array(7).fill({ enabled: false, start: "", end: "" }));
    });
});

describe("hoursProblems", () => {
    it.each([
        "Fri 18:00-02:00", "Fri 18:00-00:00", "Fri 18:00-23:59", "Fri 00:00-23:59", "Sat 18:00-02:00",
        "Fri 18:00-02:00, Sat 10:00-22:00", "Fri 18:00-02:00, Sat 02:00-10:00", "Mon 02:00-10:00, Sun 18:00-02:00",
        "Fri 18:00-17:00", "Fri 18:00-00:00, Sat 00:00-12:00",
        "Mon 18:00-02:00, Tue 18:00-02:00, Wed 18:00-02:00, Thu 18:00-02:00, Fri 18:00-02:00, Sat 18:00-02:00, Sun 18:00-02:00",
    ])("accepts %s", (spec) => expect(hoursProblems(week(spec))).toEqual({}));

    it.each([
        ["Fri 09:00-09:00", "businessHours[4].endTime", "Opening and closing times can't be the same."],
        ["Fri 00:00-00:00", "businessHours[4].endTime", "Opening and closing times can't be the same."],
        ["Fri 18:00-04:00, Sat 03:00-22:00", "businessHours[4].endTime", "Friday's hours end at 04:00 on Saturday, after Saturday opens at 03:00."],
        ["Mon 01:00-09:00, Sun 18:00-02:00", "businessHours[6].endTime", "Sunday's hours end at 02:00 on Monday, after Monday opens at 01:00."],
        ["Fri 18:00-00:01, Sat 00:00-12:00", "businessHours[4].endTime", "Friday's hours end at 00:01 on Saturday, after Saturday opens at 00:00."],
        ["Fri -22:00", "businessHours[4].startTime", "Enter an opening time for Friday."],
        ["Fri 18:00-", "businessHours[4].endTime", "Enter a closing time for Friday."],
        ["", "businessHours", "Choose at least one open day, or select Open 24/7."],
    ])("refuses %s on %s", (spec, field, message) => expect(hoursProblems(week(spec))).toEqual({ [field]: message }));

    it("reports every problem in day order and ignores the times of a closed day", () => {
        const days = week("Mon 09:00-09:00, Wed -, Sat 18:00-04:00, Sun 03:00-12:00");
        days.Tue = { enabled: false, start: "09:00", end: "09:00" };
        expect(Object.keys(hoursProblems(days))).toEqual(["businessHours[0].endTime", "businessHours[2].startTime",
            "businessHours[2].endTime", "businessHours[5].endTime"]);
    });
});

describe("closingHint (AC9)", () => {
    it.each([
        ["Fri 18:00-02:00", "Fri", "Closes at 02:00 on Saturday."],
        ["Sun 18:00-02:00", "Sun", "Closes at 02:00 on Monday."],
        ["Fri 18:00-00:00", "Fri", "Closes at midnight."],
        ["Fri 08:00-22:00", "Fri", null],
        ["Fri 09:00-09:00", "Fri", null],
        ["Fri 18:00-", "Fri", null],
    ])("%s", (spec, day, hint) => expect(closingHint(week(spec), day)).toBe(hint));

    it("says nothing for a closed day", () => {
        expect(closingHint({ ...blankWeek(), Fri: { enabled: false, start: "18:00", end: "02:00" } }, "Fri")).toBeNull();
    });
});

describe("copyToOpenDays (D6)", () => {
    it("copies one day's times to the open days only", () => {
        const days = week("Mon 18:00-02:00, Fri -, Sat 10:00-22:00");
        expect(copyToOpenDays(days, "Mon")).toEqual(week("Mon 18:00-02:00, Fri 18:00-02:00, Sat 18:00-02:00"));
        expect(days.Fri.start).toBe(""); // the original is unchanged
    });
});

describe("API hours", () => {
    it("sends every day in order, without times for closed days, and reads the same week back (AC10)", () => {
        const days = week("Fri 18:00-02:00, Sat 10:00-22:00");
        days.Mon = { enabled: false, start: "09:00", end: "17:00" }; // typed, then closed
        const sent = toApiHours(days);
        expect(sent.map((h) => h.dayOfWeek)).toEqual(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"]);
        expect(sent[0]).toEqual({ dayOfWeek: "MONDAY", isOpen: false, startTime: null, endTime: null });
        expect(sent[4]).toEqual({ dayOfWeek: "FRIDAY", isOpen: true, startTime: "18:00", endTime: "02:00" });
        expect(fromApiHours([...sent].reverse())).toEqual(week("Fri 18:00-02:00, Sat 10:00-22:00"));
    });
});
