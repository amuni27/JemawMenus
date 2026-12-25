// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { publicMenuUrl } from "../../utils/publicMenuUrl";

// AGF-S2-09, S2-24 and S2-59 (Concept B+): what guests see now, what needs attention, how often the menu was opened, menus,
// specials and quick actions. Everything comes from the owner's own APIs; each part loads and fails on its own.

const listMenus = vi.fn();
const previewMenu = vi.fn();
vi.mock("../../api/menuApi", () => ({ default: { listMenus, previewMenu } }));
const getViews = vi.fn();
vi.mock("../../api/menuViewsApi", () => ({ default: { get: getViews } }));
const listSpecials = vi.fn();
vi.mock("../../api/specialsApi", () => ({ default: { list: listSpecials } }));
const listCategorySpecials = vi.fn();
vi.mock("../../api/categorySpecialsApi", () => ({ default: { list: listCategorySpecials } }));
const getPlan = vi.fn();
vi.mock("../../api/planApi", () => ({ default: { get: getPlan } }));
const getDish = vi.fn();
const setDish = vi.fn();
vi.mock("../../api/dishStatusApi", () => ({ default: { get: getDish, set: setDish } }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ business: { id: "biz-1", timeZone: "Africa/Addis_Ababa", open24_7: true } }) }));

const { default: Dashboard } = await import("./Dashboard.tsx");

const menu = (id: string, name: string, active: boolean, visibility = "PUBLIC") => ({ id, name, active, visibility });
const LIVE = [menu("m1", "All-Day", true), menu("m2", "Brunch", true)];
/** The preview's answer: dishes guests can see. "!" marks a sold-out one. */
const preview = (...names: string[]) => ({ data: { menus: [{ categories: names.length ? [{ id: "k1", name: "Mains", items: names.map((n) => ({ id: n.replace("!", ""), name: n.replace("!", ""), status: n.endsWith("!") ? "OUT_OF_STOCK" : "AVAILABLE" })) }] : [] }] } });
const guestsSee = (byMenu: Record<string, string[]>) => previewMenu.mockImplementation((id: string) => Promise.resolve(preview(...(byMenu[id] ?? []))));
const views = (each: number, age = 90) => ({ data: { timeZone: "Africa/Addis_Ababa", today: each, days: Array.from({ length: 90 }, (_, i) =>
    ({ date: new Date(Date.UTC(2026, 11, 25) - (89 - i) * 864e5).toISOString().slice(0, 10), views: i >= 90 - age ? each : 0 })) } });
const is = (status: string) => Promise.resolve({ data: { status } });
const special = (over: object) => ({ id: "s1", menuItemId: "Tibs", itemName: "Tibs", menuId: "m1", menuName: "All-Day", regularPrice: 10, specialPrice: 8, daysOfWeek: [], paused: false, status: "ACTIVE", ...over });

beforeEach(() => {
    [listMenus, previewMenu, getViews, listSpecials, listCategorySpecials, getPlan, getDish, setDish].forEach((m) => m.mockReset());
    listMenus.mockResolvedValue({ data: LIVE });
    guestsSee({ m1: ["Tibs"], m2: ["Coffee"] });
    getViews.mockResolvedValue(views(2));
    listSpecials.mockResolvedValue({ data: [] });
    listCategorySpecials.mockResolvedValue({ data: [] });
    getPlan.mockResolvedValue({ data: { visible: false } });
    setDish.mockImplementation((_id: string, s: string) => is(s));
});
afterEach(() => cleanup());

function renderDashboard() {
    return render(
        <MemoryRouter initialEntries={["/biz-1/admin"]}>
            <Link to="/elsewhere">Leave</Link><Link to="/biz-1/admin">Return</Link>
            <Routes><Route path="/:tenantSlug/admin" element={<Dashboard />} /><Route path="/elsewhere" element={<p>Elsewhere</p>} /></Routes>
        </MemoryRouter>
    );
}
const box = (name: string) => screen.findByRole("region", { name });
const href = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

describe("what guests see", () => {
    it("says guests can see the menu, by the server's own rule, and shows each menu's state", async () => {
        listMenus.mockResolvedValue({ data: [...LIVE, menu("m3", "Staff", true, "PRIVATE"), menu("m4", "Drafts", false)] });
        guestsSee({ m1: ["Tibs", "Shiro!"], m2: ["Coffee"] });
        renderDashboard();
        expect((await box("Guests can see your menu")).textContent).toContain("2 menus, 3 dishes · Open 24 hours");
        const rows = within(await box("Menus")).getAllByRole("listitem").map((li) => li.textContent);
        expect(rows).toEqual(["All-Day2 dishes, 1 sold outLive", "Brunch1 dishLive", "StaffHidden from guestsPrivate", "DraftsNot publishedUnpublished"]);
        // only menus guests can open are asked for, through the owner preview, which adds no view
        expect(previewMenu.mock.calls.map((c) => c[0])).toEqual(["m1", "m2"]);
    });

    it("warns when no menu is live, with a link to Menus (S2-09 AC1)", async () => {
        listMenus.mockResolvedValue({ data: [menu("m3", "Staff", true, "PRIVATE"), menu("m4", "Drafts", false)] });
        renderDashboard();
        const warning = await box("Guests see “Menu coming soon”");
        expect(warning.textContent).toContain("Staff is private. Guests see only menus that are published and public.");
        expect(within(warning).getByRole("link", { name: "Go to Menus" }).getAttribute("href")).toBe("/biz-1/admin/menus");
        expect(warning.textContent).not.toMatch(/sold out|attention/);
    });

    it("warns when the only live menu has no dish guests can see", async () => {
        listMenus.mockResolvedValue({ data: [LIVE[0]] });
        guestsSee({});
        renderDashboard();
        const warning = await box("Guests see “Menu coming soon”");
        expect(warning.textContent).toContain("All-Day is published, but guests can see none of its dishes.");
        expect(within(warning).getByRole("link", { name: "Add or show dishes" }).getAttribute("href")).toBe("/biz-1/admin/menus/m1");
        expect((await box("Menus")).textContent).toContain("No dishes guests can see");
    });

    it("lists a live menu without visible dishes beside one that works, and says when all is well", async () => {
        guestsSee({ m1: ["Tibs"] });
        renderDashboard();
        expect((await box("Guests can see your menu")).textContent).toContain("Guests can't see Brunch");
        cleanup();
        guestsSee({ m1: ["Tibs"], m2: ["Coffee"] });
        renderDashboard();
        expect((await box("Guests can see your menu")).textContent).toContain("Nothing needs attention. No dishes are sold out.");
    });

    it("offers the quick actions: edit menus, QR code, create menu, open guest menu in a new tab", async () => {
        renderDashboard();
        const guest = await screen.findByRole("link", { name: /Open guest menu/ }) as HTMLAnchorElement;
        expect(guest.getAttribute("href")).toBe(publicMenuUrl("biz-1"));
        expect(guest.target).toBe("_blank");
        expect(guest.rel).toContain("noopener");
        expect([href("Edit menus"), href("QR code"), href("Create menu")]).toEqual(["/biz-1/admin/menus", "/biz-1/admin/qrcode", "/biz-1/admin/menus/new"]);
    });

    // AGF-S2-20: an invalid configured address fails closed
    it("shows 'Guest menu link unavailable' instead of the guest link when the address is invalid", async () => {
        vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "http://menu.example.test");
        renderDashboard();
        expect(await screen.findByText("Guest menu link unavailable")).toBeTruthy();
        expect(screen.queryByRole("link", { name: /Open guest menu/ })).toBeNull();
        vi.unstubAllEnvs();
    });
});

describe("a new owner", () => {
    const steps = async () => within(await box("Get your menu online"));

    it("sees the first step instead of zeros", async () => {
        listMenus.mockResolvedValue({ data: [] });
        getViews.mockResolvedValue(views(0));
        renderDashboard();
        expect((await steps()).getByText("0 of 3 done")).toBeTruthy();
        expect(href("Create menu")).toBe("/biz-1/admin/menus/new");
        expect((await box("Guests see “Menu coming soon”")).textContent).toContain("No menu is published yet.");
        expect((await box("Guest menu views")).textContent).toContain("Your statistics will appear here");
        expect(screen.queryByText("Today so far")).toBeNull();
        expect(previewMenu).not.toHaveBeenCalled();
    });

    it("is led to dishes, then to publishing", async () => {
        listMenus.mockResolvedValue({ data: [menu("m4", "Lunch", false)] });
        getViews.mockResolvedValue(views(0));
        guestsSee({});
        renderDashboard();
        expect((await steps()).getByRole("link", { name: "Add dishes" }).getAttribute("href")).toBe("/biz-1/admin/menus/m4");
        cleanup();
        guestsSee({ m4: ["Tibs"] });
        renderDashboard();
        expect((await steps()).getByText("2 of 3 done")).toBeTruthy();
        expect((await steps()).getByRole("link", { name: "Go to menu" }).getAttribute("href")).toBe("/biz-1/admin/menus/m4");
    });

    it("is not an owner whose menus are all unpublished but were opened before", async () => {
        listMenus.mockResolvedValue({ data: [menu("m4", "Lunch", false)] });
        renderDashboard();
        expect(await screen.findByText("Today so far", { selector: "dt" })).toBeTruthy();
        expect(screen.queryByRole("region", { name: "Get your menu online" })).toBeNull();
    });
});

describe("numbers and charts", () => {
    it("names unit and period, marks today as unfinished and explains a view", async () => {
        renderDashboard();
        expect((await screen.findByTestId("views-today")).textContent).toBe("2 views");
        expect(getViews.mock.calls).toEqual([["biz-1", 90]]);
        const numbers = screen.getAllByRole("definition").map((d) => d.textContent);
        expect(numbers).toEqual(["2 viewsThe day isn't over yet", "14 views7 days before: 14", "60 viewsNov 26 to today", "2 viewsThu, Dec 24"]);
        expect(screen.getByText(/Reloads and your own visits count too, so this is not the number of guests/)).toBeTruthy();
    });

    it("has a text summary and a table with every day, and weekday averages as a table", async () => {
        renderDashboard();
        expect((await screen.findByRole("img", { name: /^Bar chart/ })).getAttribute("aria-label"))
            .toBe("Bar chart. Guest menu views per day, Nov 26 to today. Most views: 2 on Dec 24. Today so far: 2. All values are in the table below.");
        const days = within(screen.getByRole("region", { name: "Views per day, table", hidden: true })).getAllByRole("row", { hidden: true });
        expect(days).toHaveLength(31);
        expect(days[1].textContent).toBe("Fri, Dec 25 (so far)2");
        const weekdays = within(await box("Average views by weekday")).getByRole("table");
        expect(weekdays.textContent).toContain("Views per day, Oct 30 to Dec 24 (8 full weeks), rounded");
        expect(within(weekdays).getAllByRole("row")).toHaveLength(7);
    });

    it("doesn't compare or average too little data", async () => {
        getViews.mockResolvedValue(views(3, 5));
        renderDashboard();
        expect(await screen.findByText(/^Appears after four full weeks, about Jan 18/)).toBeTruthy();
        expect(screen.getAllByRole("definition")[1].textContent).toBe("–After 7 full days");
        expect(screen.getAllByRole("definition")[2].textContent).toBe("15 viewsCounted since Dec 21");
    });

    it("explains how to start when a published menu has no views yet", async () => {
        getViews.mockResolvedValue(views(0));
        renderDashboard();
        expect((await screen.findByText("No views yet")).closest("section")!.textContent).toContain("Put the QR code where guests can see it.");
    });
});

describe("specials", () => {
    it("lists what runs now and warns about what guests don't get", async () => {
        listSpecials.mockResolvedValue({ data: [special({ endTime: "17:00" }), special({ id: "s2", itemName: "Doro Wat", status: "NOT_A_DISCOUNT" }), special({ id: "s3", itemName: "Kitfo", menuItemId: "hidden" })] });
        listCategorySpecials.mockResolvedValue({ data: [{ ...special({ id: "c1" }), categoryId: "k1", categoryName: "Mains", discountPercent: 10, eligibleDishes: 1 }] });
        renderDashboard();
        await screen.findByText("Special on Doro Wat isn't shown");
        const running = within(await box("Specials running now"));
        expect(running.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["TibsToday until 17:00", "Mains, 10% offEvery day"]);
        const kitfo = screen.getByText("Special on Kitfo can't be seen").closest("li")!;
        expect(kitfo.textContent).toContain("This dish, or its category, is hidden in All-Day.");
        expect(within(kitfo).getByRole("link", { name: "Open menu All-Day" }).getAttribute("href")).toBe("/biz-1/admin/menus/m1");
        expect(href("Go to Specials for Doro Wat")).toBe("/biz-1/admin/specials");
    });

    it("shows the three most serious warnings; the others are one press away", async () => {
        guestsSee({ m1: ["Tibs"] });
        listSpecials.mockResolvedValue({ data: ["A", "B", "C", "D"].map((n) => special({ id: n, itemName: n, status: "NOT_A_DISCOUNT" })) });
        renderDashboard();
        await screen.findByText("Guests can't see Brunch");
        await screen.findByText("Special on B isn't shown");
        expect(screen.queryByText("Special on C isn't shown")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
        expect(screen.getByText("Special on D isn't shown")).toBeTruthy();
    });
});

describe("a part that fails", () => {
    it("menus: says so without guessing, keeps the views, and loads again (S2-09 AC3)", async () => {
        listMenus.mockRejectedValueOnce(new Error("down"));
        renderDashboard();
        expect(screen.getByText("Loading your dashboard…")).toBeTruthy();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("So we can't say what guests see right now, or what is sold out.");
        expect(await screen.findByTestId("views-today")).toBeTruthy();
        expect(document.body.textContent).not.toMatch(/Nothing needs attention|coming soon|Guests can see your menu/);
        fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
        expect(await box("Guests can see your menu")).toBeTruthy();
        expect(listMenus).toHaveBeenCalledTimes(2);
    });

    it("one menu: is named and left out of the numbers, until it can be checked", async () => {
        previewMenu.mockImplementation((id: string) => (id === "m2" ? Promise.reject(new Error("down")) : Promise.resolve(preview("Tibs"))));
        renderDashboard();
        const panel = await box("Guests can see your menu");
        expect(panel.textContent).toContain("1 menu, 1 dish");
        expect(panel.textContent).toContain("Brunch couldn't be checked");
        expect(panel.textContent).not.toContain("No dishes are sold out");
        guestsSee({ m1: ["Tibs"], m2: ["Coffee", "Tea"] });
        fireEvent.click(within(panel).getByRole("button", { name: "Try again to check Brunch" }));
        await waitFor(() => expect(panel.textContent).toContain("2 menus, 3 dishes"));
        expect(previewMenu.mock.calls.map((c) => c[0])).toEqual(["m1", "m2", "m2"]);
    });

    it("every live menu: doesn't claim that guests see nothing", async () => {
        previewMenu.mockRejectedValue(new Error("down"));
        renderDashboard();
        expect((await screen.findByRole("alert")).textContent).toContain("Your menus couldn't be loaded");
        expect(document.body.textContent).not.toContain("coming soon");
    });

    it("views: keeps the rest and loads again", async () => {
        getViews.mockRejectedValueOnce(new Error("down"));
        renderDashboard();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Views couldn't be loaded");
        expect(await box("Guests can see your menu")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
        expect(await screen.findByTestId("views-today")).toBeTruthy();
    });

    it("specials: says that a problem would not show", async () => {
        listCategorySpecials.mockRejectedValue(new Error("down"));
        renderDashboard();
        expect((await screen.findByText("Specials couldn't be checked")).closest("li")!.textContent).toContain("A problem with a special would not show here.");
        expect((await box("Specials running now")).textContent).toContain("Specials couldn't be loaded");
        expect(document.body.textContent).not.toMatch(/Nothing needs attention|No special is running/);
    });
});

describe("the plan", () => {
    it("shows nothing while plans are off, then the summary and a failed payment", async () => {
        renderDashboard();
        await box("Guests can see your menu");
        expect(screen.queryByRole("region", { name: "Plan" })).toBeNull();
        cleanup();
        getPlan.mockResolvedValue({ data: { visible: true, current: { planCode: "MODEL_4", status: "PAST_DUE" }, renewal: { state: "PAST_DUE", graceUntil: "2027-01-02T00:00:00Z", timeZone: "UTC" } } });
        renderDashboard();
        expect((await screen.findByText("Your last payment didn't go through")).closest("li")!.textContent).toContain("Update your card by 1/1/2027 to keep your plan.");
        expect((await box("Plan")).textContent).toContain("Ad-Free · Past due");
        expect(href("Open plan")).toBe("/biz-1/admin/plans");
    });
});

// The outcomes of the change itself are in dishChange.test.ts
describe("sold-out dishes: Back in stock and Undo", () => {
    const row = (name: string) => within(screen.getAllByRole("listitem", { hidden: true }).find((li) => li.closest(".db-outs") && li.textContent!.startsWith(name))!);
    const press = async (name: string, label: string) => {
        const b = row(name).getByRole("button", { name: `${label} ${name}`, hidden: true });
        b.focus();
        fireEvent.click(b);
        return b;
    };
    const said = () => screen.getByTestId("dish-news").textContent;
    beforeEach(() => guestsSee({ m1: ["Tibs!", "Shiro!"], m2: ["Coffee"] }));
    const open = async () => { const r = renderDashboard(); await screen.findByText("2 dishes sold out"); return r; };

    it("puts a dish back and takes it back, keeping focus on the row and saying what happened", async () => {
        await open();
        getDish.mockReturnValueOnce(is("OUT_OF_STOCK"));
        await press("Tibs", "Back in stock");
        const undo = await row("Tibs").findByRole("button", { name: "Undo Tibs back in stock", hidden: true });
        expect(document.activeElement).toBe(undo);
        expect(said()).toBe("Tibs is back in stock.");
        expect(screen.getByText("1 dish sold out")).toBeTruthy();
        expect((await box("Menus")).textContent).toContain("2 dishes, 1 sold out");

        getDish.mockReturnValueOnce(is("AVAILABLE"));
        fireEvent.click(undo);
        const again = await row("Tibs").findByRole("button", { name: "Back in stock Tibs", hidden: true });
        expect(document.activeElement).toBe(again);
        expect(said()).toBe("Tibs is sold out again.");
        expect(screen.getByText("2 dishes sold out")).toBeTruthy();
        expect(setDish.mock.calls).toEqual([["Tibs", "AVAILABLE"], ["Tibs", "OUT_OF_STOCK"]]);
    });

    it("sends one change for a double press, while other dishes stay usable", async () => {
        await open();
        let answer: (a: unknown) => void = () => {};
        getDish.mockImplementationOnce(() => new Promise((r) => { answer = r; })).mockReturnValue(is("OUT_OF_STOCK"));
        const b = await press("Tibs", "Back in stock");
        fireEvent.click(b);
        expect(b.getAttribute("aria-disabled")).toBe("true");
        await press("Shiro", "Back in stock");
        await row("Shiro").findByRole("button", { name: "Undo Shiro back in stock", hidden: true });
        answer({ data: { status: "OUT_OF_STOCK" } });
        await row("Tibs").findByRole("button", { name: "Undo Tibs back in stock", hidden: true });
        expect(setDish).toHaveBeenCalledTimes(2);
        expect(screen.getByText("No dishes sold out")).toBeTruthy();
    });

    it("changes nothing when the dish was hidden meanwhile, before the change and before Undo", async () => {
        await open();
        getDish.mockReturnValueOnce(is("UNAVAILABLE"));
        await press("Tibs", "Back in stock");
        await row("Tibs").findByText("This dish was hidden after you opened the page. Nothing was changed.");
        expect(setDish).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(row("Tibs").getByRole("link", { name: "Open menu All-Day", hidden: true }));
        expect((await box("Guests can see your menu")).textContent).toContain("2 menus, 2 dishes");

        getDish.mockReturnValueOnce(is("OUT_OF_STOCK")).mockReturnValueOnce(is("UNAVAILABLE"));
        await press("Shiro", "Back in stock");
        fireEvent.click(await row("Shiro").findByRole("button", { name: "Undo Shiro back in stock", hidden: true }));
        await row("Shiro").findByText("This dish was hidden in the meantime, so Undo changed nothing.");
        expect(setDish.mock.calls).toEqual([["Shiro", "AVAILABLE"]]);
    });

    it("offers no Undo for someone else's change, nor for a deleted dish", async () => {
        await open();
        getDish.mockReturnValueOnce(is("AVAILABLE"));
        await press("Tibs", "Back in stock");
        await row("Tibs").findByText("Already back in stock");
        getDish.mockReturnValueOnce(Promise.reject({ response: { status: 404 } }));
        await press("Shiro", "Back in stock");
        await row("Shiro").findByText("This dish no longer exists.");
        expect(screen.queryByRole("button", { name: /^Undo/, hidden: true })).toBeNull();
        expect(setDish).not.toHaveBeenCalled();
    });

    it("after a refusal says what is true and offers another try; unknown stays unknown", async () => {
        await open();
        getDish.mockReturnValue(is("OUT_OF_STOCK"));
        setDish.mockReturnValueOnce(Promise.reject({ response: { status: 500 } }));
        await press("Tibs", "Back in stock");
        await row("Tibs").findByText("Couldn't be changed. Still sold out.");
        expect(screen.getByText("2 dishes sold out")).toBeTruthy();

        setDish.mockReturnValueOnce(Promise.reject({ code: "ERR_NETWORK" }));
        getDish.mockReset().mockReturnValueOnce(is("OUT_OF_STOCK")).mockReturnValueOnce(Promise.reject({ code: "ERR_NETWORK" }));
        await press("Tibs", "Try again");
        await row("Tibs").findByText("No answer. We don't know yet if it was saved.");
        getDish.mockReturnValueOnce(is("AVAILABLE"));
        await press("Tibs", "Check again");
        await row("Tibs").findByText("In stock for guests again");
        expect(setDish).toHaveBeenCalledTimes(2); // "Check again" sent nothing
    });

    it("leaving while saving is quiet; coming back shows the server's state without Undo", async () => {
        await open();
        let answer: (a: unknown) => void = () => {};
        getDish.mockReturnValueOnce(is("OUT_OF_STOCK"));
        setDish.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
        const errors = vi.spyOn(console, "error").mockImplementation(() => {});
        await press("Tibs", "Back in stock");
        await waitFor(() => expect(setDish).toHaveBeenCalled());
        fireEvent.click(screen.getByRole("link", { name: "Leave" }));
        answer({ data: { status: "AVAILABLE" } });
        expect(await screen.findByText("Elsewhere")).toBeTruthy();
        guestsSee({ m1: ["Tibs", "Shiro!"], m2: ["Coffee"] });
        fireEvent.click(screen.getByRole("link", { name: "Return" }));
        expect(await screen.findByText("1 dish sold out")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /^Undo/, hidden: true })).toBeNull();
        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
    });

    it("lists five dishes and links to the others in their menu's sold-out list (S2-09 AC2)", async () => {
        guestsSee({ m1: ["A!", "B!", "C!", "D!"], m2: ["E!", "F!", "G!"] });
        renderDashboard();
        expect((await screen.findByText("7 dishes sold out")).parentElement!.textContent).toContain("A, B, C and 4 more");
        expect(document.querySelectorAll(".db-outs li")).toHaveLength(5);
        expect(screen.getByText(/^2 more dishes in/).querySelector("a")!.getAttribute("href")).toBe("/biz-1/admin/menus/m2?stock=sold-out");
    });
});
