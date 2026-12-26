import type { MenuViewDay } from "../../api/menuViewsApi";
import type { CategorySpecial, Special } from "../../types/special";
import type { MenuStatus } from "../../utils/menuStatus";
import type { Known } from "./dishChange";

// AGF-S2-59: what the owner dashboard says, worked out from existing answers only.

export const count = (n: number) => n.toLocaleString("en-US");
export const many = (n: number, one: string, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`;
export const dishes = (n: number) => many(n, "dish", "dishes");

// ---- dates ("2026-12-25", a day in the restaurant's time zone) ----
const DAY = 864e5;
const at = (date: string) => Date.parse(`${date}T00:00:00Z`);
const show = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(at(date));
export const shortDay = (date: string) => show(date, { month: "short", day: "numeric" });
export const namedDay = (date: string) => show(date, { weekday: "short", month: "short", day: "numeric" });

// ---- views ----
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const total = (days: MenuViewDay[]) => days.reduce((sum, d) => sum + d.views, 0);
export type ViewStats = ReturnType<typeof viewStats>;

/** `days`: consecutive, oldest first, ending today. Today isn't over, so comparisons and averages leave it out. */
export function viewStats(days: MenuViewDay[]) {
    const today = days[days.length - 1];
    const start = days.findIndex((d) => d.views > 0);
    const first = start < 0 ? null : days[start].date;
    const age = start < 0 ? 0 : days.length - start; // days since the first view, today included
    const last30 = days.slice(-30);
    const week = days.slice(-8, -1);
    const top = last30.slice(0, -1).reduce<MenuViewDay | null>((best, d) => (d.views > 0 && d.views >= (best?.views ?? 0) ? d : best), null);
    const weeks = Math.min(8, Math.floor((age - 1) / 7));
    const past = days.slice(-1 - weeks * 7, -1);
    return {
        today, first, last30,
        week: age >= 8 ? { from: week[0].date, to: week[6].date, views: total(week), before: age >= 15 ? total(days.slice(-15, -8)) : null } : null,
        month: { from: last30[0]?.date, views: total(last30), complete: age >= 30, first },
        busiest: top,
        weekdays: weeks < 4 ? null : {
            weeks, from: past[0].date, to: past[past.length - 1].date,
            rows: WEEK.map((name, i) => ({ name, average: Math.round(total(past.filter((d) => (new Date(at(d.date)).getUTCDay() + 6) % 7 === i)) / weeks) })),
        },
        /** The day the weekday averages appear */
        weekdaysFrom: first && new Date(at(first) + 28 * DAY).toISOString().slice(0, 10),
    };
}

/** Whole numbers for the axis, from 0 to at least `max`, with at most four steps. */
export function niceScale(max: number): number[] {
    let step = 1;
    for (let i = 0; max / step > 4; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
    return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}

// ---- menus as guests see them ----
export type Dish = { id: string; name: string; status: Known; categoryId?: string };
export type CheckedMenu = {
    id: string; name: string; status: MenuStatus;
    /** Dishes guests can see (the server's own rule); null: couldn't be checked; undefined: not asked, guests don't see this menu */
    dishes?: Dish[] | null;
    /** Categories guests can see */
    categories?: string[];
};
export const seenBy = (dish: Dish) => dish.status === "AVAILABLE" || dish.status === "OUT_OF_STOCK";
export const visible = (menu: CheckedMenu) => (menu.dishes ?? []).filter(seenBy);

// ---- warnings ----
export type Alert = {
    key: string; title: string; text: string; action: string;
    /** Tells links with the same words apart for screen readers */
    about?: string;
    to?: string; red?: boolean;
    /** Instead of a link: what to load again, "specials" or a menu's id */
    retry?: string;
};

/** Running specials that guests don't get. Nothing is said about a menu that couldn't be checked. */
export function specialAlerts(specials: Special[], categorySpecials: CategorySpecial[], menus: CheckedMenu[]): Alert[] {
    const alert = (id: string, about: string, title: string, text: string): Alert => ({ key: id, title, text, action: "Go to Specials", about: `for ${about}`, to: "specials" });
    // Dishes with the same name can be in several menus, so each text names the menu, and the button opens the place to fix it
    const unseen = (id: string, title: string, menu: CheckedMenu, text: string): Alert => menu.status === "Live"
        ? { key: id, title, text, action: "Open menu", about: menu.name, to: `menus/${menu.id}` }
        : { key: id, title, text: `Its menu, ${menu.name}, is ${menu.status === "Private" ? "private" : "not published"}.`, action: "Go to Menus", about: `for ${menu.name}`, to: "menus" };
    const menuOf = (s: { menuId: string }) => menus.find((m) => m.id === s.menuId);
    return [
        ...specials.flatMap((s) => {
            if (s.status === "NOT_A_DISCOUNT") return [alert(s.id, s.itemName, `Special on ${s.itemName} isn't shown`, `In ${s.menuName}, its special price is no longer lower than its normal price, so guests see the normal price.`)];
            const menu = menuOf(s);
            if (s.status !== "ACTIVE" || !menu || menu.dishes === null || visible(menu).some((d) => d.id === s.menuItemId)) return [];
            return [unseen(s.id, `Special on ${s.itemName} can't be seen`, menu, `This dish, or its category, is hidden in ${menu.name}. Show it there, or pause the special.`)];
        }),
        ...categorySpecials.flatMap((s) => {
            const menu = menuOf(s);
            if (s.status !== "ACTIVE" || !menu || menu.dishes === null || (s.eligibleDishes > 0 && menu.categories?.includes(s.categoryId))) return [];
            return [unseen(s.id, `${s.discountPercent}% off ${s.categoryName} changes nothing`, menu, `In ${menu.name}, guests can see no dish with a price in this category.`)];
        }),
    ];
}

/** When a running special ends, e.g. "Today until 17:00". `today` is the restaurant's date. */
export function specialTime(s: Pick<Special, "endsOn" | "endTime" | "daysOfWeek">, today: string): string {
    if (s.endsOn === today) return s.endTime ? `Last day, until ${s.endTime.slice(0, 5)}` : "Last day today";
    if (s.endTime) return `Today until ${s.endTime.slice(0, 5)}`;
    if (s.endsOn) return `Until ${shortDay(s.endsOn)}`;
    return s.daysOfWeek?.length && s.daysOfWeek.length < 7 ? "All day today" : "Every day";
}
