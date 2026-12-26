import { WEEK_DAYS, type CategorySpecial, type Special, type SpecialStatus } from "../../types/special";
import { formatPrice } from "../../utils/currency";
import { DEFAULT_TIME_ZONE } from "../../utils/openingHours";
import { inWeekOrder, type ScheduleDraft } from "../../utils/specialSchedule";
import { visible, type CheckedMenu } from "../dashboard/dashboardData";

// AGF-S2-61: what the Specials page says about dates, guest visibility and prices, worked out from existing answers only.
// The status shown is always the server's; these dates add when it changes next.

export type AnySpecial = Special | CategorySpecial;
export const isCategory = (s: AnySpecial): s is CategorySpecial => "discountPercent" in s;
export const nameOf = (s: AnySpecial) => (isCategory(s) ? s.categoryName : s.itemName);
export const keyOf = (s: AnySpecial) => `${isCategory(s) ? "category" : "dish"}-${s.id}`;

// ---- the restaurant's clock ----
/** A date ("2026-12-25") and the minute of that day, both in the restaurant's time zone */
export type Moment = { date: string; min: number };

export function localMoment(now: Date, timeZone?: string | null): Moment {
    const format = (zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    let parts;
    try {
        parts = format(timeZone || DEFAULT_TIME_ZONE).formatToParts(now);
    } catch {
        parts = format(DEFAULT_TIME_ZONE).formatToParts(now); // an unknown zone, as on the server
    }
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, min: Number(get("hour")) * 60 + Number(get("minute")) };
}

export const zoneName = (timeZone?: string | null) => (timeZone || DEFAULT_TIME_ZONE).split("/").pop()!.replace(/_/g, " ");

// ---- dates in words ----
const DAY = 864e5;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const plus = (date: string, days: number) => new Date(utc(date) + days * DAY).toISOString().slice(0, 10);
const dayOf = (date: string) => WEEK_DAYS[(new Date(utc(date)).getUTCDay() + 6) % 7] as string;
const full = (day: string) => day[0] + day.slice(1).toLowerCase();
export const shortDay = (day: string) => full(day).slice(0, 3);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "Dec 28"; with the year when it is another one and not near */
function monthDay(date: string, today: string) {
    const far = date.slice(0, 4) !== today.slice(0, 4) && Math.abs(utc(date) - utc(today)) > 90 * DAY;
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(far && { year: "numeric" }) }).format(utc(date));
}
const named = (date: string, today: string) => `${shortDay(dayOf(date))}, ${monthDay(date, today)}`;
const near = (date: string, today: string) => (date === today ? "today" : date === plus(today, 1) ? "tomorrow" : named(date, today));
export const momentText = (now: Moment) => `${named(now.date, now.date)}, ${clock(now.min)}`;

// ---- schedules (the same rules as the server's SpecialSchedule) ----
export type Schedule = { startsOn?: string | null; endsOn?: string | null; daysOfWeek?: string[]; startTime?: string | null; endTime?: string | null; paused?: boolean };
export const scheduleOf = ({ days, ...draft }: ScheduleDraft): Schedule => ({ ...draft, daysOfWeek: days });

const hasHours = (s: Schedule): s is Schedule & { startTime: string; endTime: string } => !!s.startTime && !!s.endTime;
const onDay = (s: Schedule, date: string) => !s.daysOfWeek?.length || s.daysOfWeek.includes(dayOf(date));

export function phase(s: Schedule, now: Moment): Exclude<SpecialStatus, "NOT_A_DISCOUNT"> {
    if (s.paused) return "PAUSED";
    if (s.endsOn && now.date > s.endsOn) return "ENDED";
    const today = (!s.startsOn || now.date >= s.startsOn) && onDay(s, now.date);
    if (today && (!hasHours(s) || (now.min >= minutes(s.startTime) && now.min < minutes(s.endTime)))) return "ACTIVE";
    if (s.endsOn === now.date && (!onDay(s, now.date) || (hasHours(s) && now.min >= minutes(s.endTime)))) return "ENDED";
    return "SCHEDULED";
}

/** The day of the next start after `now`; null when there is none */
export function nextRun(s: Schedule, now: Moment): string | null {
    const from = s.startsOn && s.startsOn > now.date ? s.startsOn : now.date;
    for (let i = 0; i <= 7; i++) {
        const date = plus(from, i);
        if (s.endsOn && date > s.endsOn) return null;
        if (onDay(s, date) && !(date === now.date && hasHours(s) && now.min >= minutes(s.startTime))) return date;
    }
    return null;
}

/** "Mon to Fri, 16:00–18:00" */
export function repeatText(s: Schedule): string {
    const days = inWeekOrder(s.daysOfWeek ?? []), at = days.map((d) => WEEK_DAYS.indexOf(d));
    const row = days.length > 2 && at.every((d, i) => i === 0 || d === at[i - 1] + 1);
    const which = !days.length || days.length === 7 ? "Every day" : row ? `${shortDay(days[0])} to ${shortDay(days[days.length - 1])}` : days.map(shortDay).join(", ");
    return `${which}, ${hasHours(s) ? `${s.startTime.slice(0, 5)}–${s.endTime.slice(0, 5)}` : "all day"}`;
}

/** "Dec 20 to Jan 3" */
export function spanText(s: Schedule, now: Moment): string {
    const say = (date: string) => monthDay(date, now.date);
    if (s.startsOn && s.endsOn) return `${say(s.startsOn)} to ${say(s.endsOn)}`;
    return s.startsOn ? `From ${say(s.startsOn)}` : s.endsOn ? `Until ${say(s.endsOn)}` : "No end date";
}

export const ALWAYS = "Runs all the time";
/** The one date that matters now */
export function whenText(s: Schedule, status: SpecialStatus, now: Moment): string {
    const until = hasHours(s) ? s.endTime.slice(0, 5) : "";
    if (status === "PAUSED") return "Off until you resume it";
    if (status === "ENDED") return s.endsOn ? `Ended ${named(s.endsOn, now.date)}` : "Its time is over";
    if (status === "ACTIVE") {
        if (s.endsOn === now.date) return until ? `Last day, until ${until}` : "Last day today";
        if (until) return `Until ${until} today`;
        if (s.endsOn) return `Last day ${named(s.endsOn, now.date)}`;
        return s.daysOfWeek?.length && s.daysOfWeek.length < 7 ? "All day today" : ALWAYS;
    }
    if (status === "NOT_A_DISCOUNT" && phase(s, now) === "ACTIVE") return "Should be running now";
    const next = nextRun(s, now);
    if (!next) return "Never runs";
    return `${status === "NOT_A_DISCOUNT" ? "Next" : "Starts"} ${near(next, now.date)}${hasHours(s) ? `, ${s.startTime.slice(0, 5)}` : ""}`;
}

/** Why a schedule has no run left (D4); null when it runs now or will */
export function neverReason(s: Schedule, now: Moment): string | null {
    const on: Schedule = { ...s, paused: false };
    if (!s.endsOn || phase(on, now) === "ACTIVE" || nextRun(on, now)) return null;
    const last = monthDay(s.endsOn, now.date);
    const days = inWeekOrder(s.daysOfWeek ?? []).map(full), either = days.length > 1 ? `${days.slice(0, -1).join(", ")} or ${days[days.length - 1]}` : days[0];
    if (s.startsOn && either && !nextRun(on, { date: s.startsOn, min: -1 })) {
        return s.startsOn === s.endsOn ? `${last} is not a ${either}.` : `There is no ${either} between ${monthDay(s.startsOn, now.date)} and ${last}.`;
    }
    return phase(on, now) === "ENDED" && (now.date > s.endsOn || onDay(s, now.date)) ? `Its last day, ${last}, is over.` : `No matching day is left until ${last}.`;
}

// ---- prices ----
/** The regular price less `percent`, rounded as on the server; null when that is no discount */
export function categoryPrice(price: number, percent: number): number | null {
    const cents = Math.round(price * 100), less = Math.round((cents * (100 - percent)) / 100);
    return cents > 0 && less < cents ? less / 100 : null;
}

/** "10% less"; empty when it isn't at least 1%. 99% is the most unless the dish is free. */
export function percentLess(regular: number, special: number): string {
    if (!(regular > 0) || special >= regular) return "";
    const percent = special > 0 ? Math.min(99, Math.round((1 - special / regular) * 100)) : 100;
    return percent ? `${percent}% less` : "";
}

export const priceText = (s: AnySpecial) => (isCategory(s) ? `${s.discountPercent}% off` : `${formatPrice(s.specialPrice, s.currency)} instead of ${formatPrice(s.regularPrice, s.currency)}`);

// ---- what guests see ----
/** undefined: not asked yet */
export type Checked = CheckedMenu[] | "failed" | undefined;
export type GuestView = "yes" | "hidden" | "private" | "unpublished" | "empty" | "off" | "checking" | "unchecked";

/** What guests get now, separate from the special's own status. Never "yes" without a check. */
export function guestView(s: AnySpecial, menus: Checked): GuestView {
    if (s.status !== "ACTIVE") return "off";
    if (menus === "failed") return "unchecked";
    const menu = menus?.find((m) => m.id === s.menuId);
    if (!menu) return "checking";
    if (menu.status !== "Live") return menu.status === "Private" ? "private" : "unpublished";
    if (isCategory(s) && s.eligibleDishes === 0) return "empty";
    if (!menu.dishes) return "unchecked";
    return (isCategory(s) ? menu.categories?.includes(s.categoryId) : visible(menu).some((d) => d.id === s.menuItemId)) ? "yes" : "hidden";
}

/** Why guests don't get a price the owner may expect, and where to fix it */
export type Problem = { text: string; fix: "menu" | "menus" | "edit" };
export const NO_DISHES = "No eligible dishes in this category yet. Guests will see the discount once it has dishes they can see.";

export function problemOf(s: AnySpecial, menus: Checked, now: Moment): Problem | null {
    if (!isCategory(s) && s.status === "NOT_A_DISCOUNT") {
        return { text: `The regular price (${formatPrice(s.regularPrice, s.currency)}) is now at or below the special price (${formatPrice(s.specialPrice, s.currency)}). Edit the special or the dish price.`, fix: "edit" };
    }
    if (s.status === "SCHEDULED") {
        const never = neverReason(s, now);
        if (never) return { text: never, fix: "edit" };
        return isCategory(s) && s.eligibleDishes === 0 ? { text: NO_DISHES, fix: "menu" } : null;
    }
    switch (guestView(s, menus)) {
        case "hidden": return { text: isCategory(s) ? `This category is hidden in ${s.menuName}.` : `${s.itemName}, or its category, is hidden in ${s.menuName}.`, fix: "menu" };
        case "private": return { text: `${s.menuName} is private, so guests can't open it.`, fix: "menus" };
        case "unpublished": return { text: `${s.menuName} is not published, so guests can't open it.`, fix: "menus" };
        case "empty": return { text: NO_DISHES, fix: "menu" };
        default: return null;
    }
}

/** D5: the price that applies once the special is deleted */
export function afterDelete(s: AnySpecial, categorySpecials: CategorySpecial[], menus: Checked): string {
    if (isCategory(s)) return s.status === "ACTIVE" ? "Dishes in this category go back to their regular prices, unless they have their own special." : "It isn't running now, so no price changes.";
    const regular = formatPrice(s.regularPrice, s.currency);
    // Two categories can have the same name; what guests see tells which one the dish is in
    const own = Array.isArray(menus) ? menus.find((m) => m.id === s.menuId)?.dishes?.find((d) => d.id === s.menuItemId)?.categoryId : undefined;
    const other = categorySpecials.find((c) => (c.status === "ACTIVE" || c.status === "SCHEDULED") && c.menuId === s.menuId && (own ? c.categoryId === own : c.categoryName === s.categoryName));
    const price = other ? categoryPrice(s.regularPrice, other.discountPercent) : null;
    if (other && price !== null) return `${s.itemName} then costs ${formatPrice(price, s.currency)} while the ${other.discountPercent}% off ${other.categoryName} special runs, and otherwise its regular price, ${regular}.`;
    return `${s.itemName} ${s.status === "ACTIVE" ? "goes back to" : "keeps"} its regular price, ${regular}.`;
}

/** The choices under the name of their menu */
export function byMenu<T extends { menuId: string; menuName: string }>(options: T[]) {
    const menus = new Map<string, { id: string; name: string; options: T[] }>();
    for (const o of options) {
        if (!menus.has(o.menuId)) menus.set(o.menuId, { id: o.menuId, name: o.menuName, options: [] });
        menus.get(o.menuId)!.options.push(o);
    }
    return [...menus.values()];
}
