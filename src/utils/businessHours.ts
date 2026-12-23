// AGF-S2-39: weekly business hours in the owner's forms (registration and account settings). The rules and messages match
// the backend's BusinessHoursRules: change both together. A closing time earlier than the opening time means the next day,
// and the whole shift belongs to the day it starts.

export type DayHours = { enabled: boolean; start: string; end: string };
export type WeekHours = Record<string, DayHours>;
export type ApiDayHours = { dayOfWeek: string; isOpen: boolean; startTime: string | null; endTime: string | null };

export const WEEK_DAYS = [
    { key: "Mon", api: "MONDAY", name: "Monday" },
    { key: "Tue", api: "TUESDAY", name: "Tuesday" },
    { key: "Wed", api: "WEDNESDAY", name: "Wednesday" },
    { key: "Thu", api: "THURSDAY", name: "Thursday" },
    { key: "Fri", api: "FRIDAY", name: "Friday" },
    { key: "Sat", api: "SATURDAY", name: "Saturday" },
    { key: "Sun", api: "SUNDAY", name: "Sunday" },
] as const;

export const NO_OPEN_DAY = "Choose at least one open day, or select Open 24/7.";

/** API field names, as in the backend's errors */
export const HOURS_FIELD = "businessHours";
export const startField = (index: number) => `${HOURS_FIELD}[${index}].startTime`;
export const endField = (index: number) => `${HOURS_FIELD}[${index}].endTime`;

/** Every day closed, without suggested times (D4) */
export function blankWeek(): WeekHours {
    return Object.fromEntries(WEEK_DAYS.map((d) => [d.key, { enabled: false, start: "", end: "" }]));
}

/** What is wrong with the hours, by API field, in day order; empty when they can be saved. */
export function hoursProblems(week: WeekHours): Record<string, string> {
    const problems: Record<string, string> = {};
    WEEK_DAYS.forEach(({ key, name }, i) => {
        const { enabled, start, end } = week[key];
        if (!enabled) return;
        if (!start) problems[startField(i)] = `Enter an opening time for ${name}.`;
        if (!end) problems[endField(i)] = `Enter a closing time for ${name}.`;
        if (!start || !end) return;

        const nextDay = WEEK_DAYS[(i + 1) % WEEK_DAYS.length];
        const next = week[nextDay.key];
        if (start === end) {
            problems[endField(i)] = "Opening and closing times can't be the same.";
        } else if (end < start && next.enabled && next.start && end > next.start) {
            problems[endField(i)] = `${name}'s hours end at ${end} on ${nextDay.name}, after ${nextDay.name} opens at ${next.start}.`;
        }
    });
    if (WEEK_DAYS.every(({ key }) => !week[key].enabled)) problems[HOURS_FIELD] = NO_OPEN_DAY;
    return problems;
}

/** "Closes at 02:00 on Saturday." for hours that run past midnight, otherwise null (AC9) */
export function closingHint(week: WeekHours, key: string): string | null {
    const { enabled, start, end } = week[key];
    if (!enabled || !start || !end || end >= start) return null;
    if (end === "00:00") return "Closes at midnight.";
    const i = WEEK_DAYS.findIndex((d) => d.key === key);
    return `Closes at ${end} on ${WEEK_DAYS[(i + 1) % WEEK_DAYS.length].name}.`;
}

/** One day's times for every open day (D6); closed days stay closed. */
export function copyToOpenDays(week: WeekHours, from: string): WeekHours {
    const { start, end } = week[from];
    return Object.fromEntries(Object.entries(week).map(([key, day]) => [key, day.enabled ? { ...day, start, end } : day]));
}

export function toApiHours(week: WeekHours): ApiDayHours[] {
    return WEEK_DAYS.map(({ key, api }) => {
        const { enabled, start, end } = week[key];
        return { dayOfWeek: api, isOpen: enabled, startTime: enabled ? start : null, endTime: enabled ? end : null };
    });
}

/** The saved week; null when the answer isn't a list of days, so it is never mistaken for a closed week. */
export function fromApiHours(answer: unknown): WeekHours | null {
    if (!Array.isArray(answer)) return null;
    const week = blankWeek();
    let known = 0;
    for (const entry of answer as Partial<ApiDayHours>[]) {
        const day = WEEK_DAYS.find((d) => d.api === entry?.dayOfWeek);
        if (!day) continue;
        known++;
        week[day.key] = { enabled: !!entry.isOpen, start: entry.startTime ?? "", end: entry.endTime ?? "" };
    }
    return known > 0 ? week : null;
}

/** The whole week as text: a backend error is shown until anything in the hours changes. */
export const weekText = (week: WeekHours) => JSON.stringify(toApiHours(week));

/** The hours fields of a submitted form, for `useFieldErrors.apply` */
export function submittedHours(week: WeekHours): Record<string, string> {
    const text = weekText(week);
    const fields = [HOURS_FIELD, ...WEEK_DAYS.flatMap((_, i) => [startField(i), endField(i)])];
    return Object.fromEntries(fields.map((field) => [field, text]));
}
