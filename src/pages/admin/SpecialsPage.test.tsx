// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-25 (checkpoint A): the owner's Specials page lists each special with its dish, prices, schedule and status
// (computed by the backend in the restaurant's time), and lets the owner add, edit, pause/resume and delete.

const api = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }));
vi.mock("../../api/specialsApi", () => ({ default: api }));
// AGF-S2-36: category specials load beside dish specials
const catApi = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }));
vi.mock("../../api/categorySpecialsApi", () => ({ default: catApi }));
const menuApi = vi.hoisted(() => ({ listMenus: vi.fn(), listItems: vi.fn(), previewMenu: vi.fn() }));
vi.mock("../../api/menuApi", () => ({ default: menuApi }));
const getCategories = vi.hoisted(() => vi.fn());
vi.mock("../../api/categoriesApi", () => ({ default: { getCategories } }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ business: { id: "biz-1", timeZone: "Africa/Addis_Ababa", currency: "ETB" } }) }));

const { default: SpecialsPage } = await import("./SpecialsPage.tsx");

const special = (extra: Record<string, unknown> = {}) => ({
    id: "s1", menuItemId: "i1", itemName: "Doro Wat", menuId: "m1", menuName: "Lunch", categoryName: "Mains",
    regularPrice: 420, specialPrice: 350, currency: "ETB", note: "Happy hour", noteAm: null, startsOn: null, endsOn: null,
    daysOfWeek: ["MONDAY", "FRIDAY"], startTime: "16:00", endTime: "18:00", paused: false, status: "ACTIVE", ...extra,
});

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T14:20:00Z") }); // Friday, 17:20 in Addis Ababa
    Object.values(api).forEach((f) => f.mockReset());
    Object.values(catApi).forEach((f) => f.mockReset());
    catApi.list.mockResolvedValue({ data: [] });
    catApi.update.mockResolvedValue({ data: {} });
    catApi.remove.mockResolvedValue({});
    api.update.mockResolvedValue({ data: {} });
    api.remove.mockResolvedValue({});
    [...Object.values(menuApi), getCategories].forEach((f) => f.mockReset().mockResolvedValue({ data: [] }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

function renderPage() {
    render(
        <ToastProvider>
            <MemoryRouter initialEntries={["/biz-1/admin/specials"]}>
                <Routes><Route path="/:tenantSlug/admin/specials" element={<SpecialsPage />} /></Routes>
            </MemoryRouter>
        </ToastProvider>
    );
}

/** Delete is in the special's own menu */
const chooseDelete = (item: HTMLElement) => {
    fireEvent.click(within(item).getByRole("button", { name: /^Actions for/ }));
    fireEvent.click(within(item).getByRole("button", { name: "Delete" }));
};
const row = (name: string) => screen.getByRole("heading", { name }).closest("li") as HTMLElement;

describe("specials page", () => {
    it("explains an empty list and offers to add a special", async () => {
        api.list.mockResolvedValue({ data: [] });
        renderPage();
        expect(await screen.findByText(/No specials yet/)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Add dish special" })).toBeTruthy();
    });

    it("lists dish, menu, prices, schedule and status", async () => {
        api.list.mockResolvedValue({ data: [
            special(),
            special({ id: "s2", menuItemId: "i2", itemName: "Shiro", daysOfWeek: [], startTime: null, endTime: null,
                startsOn: "2026-11-10", endsOn: "2026-11-30", status: "SCHEDULED", note: null }),
            special({ id: "s3", menuItemId: "i3", itemName: "Tibs", status: "ENDED" }),
            special({ id: "s4", menuItemId: "i4", itemName: "Kitfo", paused: true, status: "PAUSED" }),
        ] });
        renderPage();
        const doro = within(await screen.findByRole("heading", { name: "Doro Wat" }).then((h) => h.closest("li") as HTMLElement));
        expect(doro.getByText("Active now")).toBeTruthy();
        expect(doro.getByText("Mains · Lunch")).toBeTruthy();
        expect(doro.getByText("ETB 350.00")).toBeTruthy();
        expect(doro.getByText("ETB 420.00").tagName).toBe("S"); // regular price struck through
        expect(doro.getByText("Mon, Fri, 16:00–18:00")).toBeTruthy();
        expect(doro.getByText("“Happy hour”")).toBeTruthy();
        expect(within(row("Shiro")).getByText("Scheduled")).toBeTruthy();
        expect(within(row("Shiro")).getByText("Nov 10 to Nov 30")).toBeTruthy();
        expect(within(row("Tibs")).getByText("Ended")).toBeTruthy();
        expect(within(row("Kitfo")).getByText("Paused")).toBeTruthy();
        expect(within(row("Kitfo")).getByRole("button", { name: /^Resume/ })).toBeTruthy();
        expect(within(row("Doro Wat")).getByRole("button", { name: /^Pause/ })).toBeTruthy();
    });

    it("pauses and resumes a special", async () => {
        api.list.mockResolvedValue({ data: [special(), special({ id: "s4", menuItemId: "i4", itemName: "Kitfo", paused: true, status: "PAUSED" })] });
        renderPage();
        fireEvent.click(within(await screen.findByRole("heading", { name: "Doro Wat" }).then((h) => h.closest("li") as HTMLElement)).getByRole("button", { name: /^Pause/ }));
        await waitFor(() => expect(api.update).toHaveBeenCalledWith("s1", { paused: true }));
        fireEvent.click(within(row("Kitfo")).getByRole("button", { name: /^Resume/ }));
        await waitFor(() => expect(api.update).toHaveBeenCalledWith("s4", { paused: false }));
    });

    it("deletes a special after confirmation", async () => {
        api.list.mockResolvedValue({ data: [special()] });
        renderPage();
        chooseDelete(await screen.findByRole("heading", { name: "Doro Wat" }).then((h) => h.closest("li") as HTMLElement));
        expect(api.remove).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Delete special" }));
        await waitFor(() => expect(api.remove).toHaveBeenCalledWith("s1"));
    });

    it("shows a load error with a retry", async () => {
        api.list.mockRejectedValueOnce({ response: { status: 500, data: { message: "boom" } } }).mockResolvedValueOnce({ data: [] });
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
        expect(await screen.findByText(/No specials yet/)).toBeTruthy();
    });

    // checkpoint B: PO-approved read-time price guard
    it("flags a special whose dish now costs the same or less", async () => {
        api.list.mockResolvedValue({ data: [special({ regularPrice: 340, status: "NOT_A_DISCOUNT" })] });
        renderPage();
        const doro = within(await screen.findByRole("heading", { name: "Doro Wat" }).then((h) => h.closest("li") as HTMLElement));
        expect(doro.getByText("Not a discount")).toBeTruthy();
        expect(doro.getByText(/regular price \(ETB 340\.00\) is now at or below the special price \(ETB 350\.00\)/)).toBeTruthy();
    });

    // ---- AGF-S2-36: category specials beside dish specials -------------------------------------------------------

    const categorySpecial = (extra: Record<string, unknown> = {}) => ({
        id: "cs1", categoryId: "c2", categoryName: "Desserts", menuId: "m1", menuName: "Lunch", discountPercent: 20,
        note: "Sweet hour", noteAm: null, startsOn: null, endsOn: null, daysOfWeek: [], startTime: "16:00", endTime: "18:00",
        paused: false, status: "ACTIVE", eligibleDishes: 3, ...extra,
    });

    it("lists category specials with their percentage, kind and status", async () => {
        api.list.mockResolvedValue({ data: [special()] });
        catApi.list.mockResolvedValue({ data: [categorySpecial(), categorySpecial({ id: "cs2", categoryId: "c9", categoryName: "Seasonal", eligibleDishes: 0, status: "SCHEDULED" })] });
        renderPage();
        const desserts = within(await screen.findByRole("heading", { name: "Desserts" }).then((h) => h.closest("li") as HTMLElement));
        expect(desserts.getByText("20% off")).toBeTruthy();
        expect(desserts.getByText("Whole category · Lunch")).toBeTruthy();
        expect(desserts.getByText("Every day, 16:00–18:00")).toBeTruthy();
        expect(desserts.getByText("Active now")).toBeTruthy();
        expect(within(row("Seasonal")).getByText(/No eligible dishes/)).toBeTruthy();
        expect(within(row("Doro Wat")).getByText("Mains · Lunch")).toBeTruthy(); // dish specials unchanged
    });

    it("keeps Add dish special for dish specials and adds Add category special", async () => {
        api.list.mockResolvedValue({ data: [] });
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "Add dish special" }));
        expect(await screen.findByRole("heading", { name: "Add dish special" })).toBeTruthy(); // dish dialog, as before
        cleanup();
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "Add category special" }));
        expect(await screen.findByRole("heading", { name: "Add category special" })).toBeTruthy();
    });

    it("pauses and deletes a category special", async () => {
        api.list.mockResolvedValue({ data: [] });
        catApi.list.mockResolvedValue({ data: [categorySpecial()] });
        renderPage();
        fireEvent.click(within(await screen.findByRole("heading", { name: "Desserts" }).then((h) => h.closest("li") as HTMLElement)).getByRole("button", { name: /^Pause/ }));
        await waitFor(() => expect(catApi.update).toHaveBeenCalledWith("cs1", { paused: true }));
        chooseDelete(row("Desserts"));
        fireEvent.click(screen.getByRole("button", { name: "Delete special" }));
        await waitFor(() => expect(catApi.remove).toHaveBeenCalledWith("cs1"));
        expect(api.remove).not.toHaveBeenCalled();
    });

    // ---- AGF-S2-61: Concept B and the fixes D1 to D7 ----------------------------------------------------------------

    const live = { id: "m1", name: "Lunch", active: true, visibility: "PUBLIC" };
    const preview = (...ids: string[]) => ({ data: { menus: [{ categories: [{ id: "c1", name: "Mains", items: ids.map((id) => ({ id, name: id, status: "AVAILABLE" })) }] }] } });
    const offline = { code: "ERR_NETWORK", message: "Network Error" };
    const found = async (name: string) => (await screen.findByRole("heading", { name })).closest("li") as HTMLElement;
    const filter = (name: RegExp) => screen.getByRole("button", { name });

    it("groups by status and filters, with counts", async () => {
        api.list.mockResolvedValue({ data: [special({ id: "s3", itemName: "Tibs", status: "ENDED", endsOn: "2026-11-01" }), special(), special({ id: "s5", itemName: "Kitfo", regularPrice: 340, status: "NOT_A_DISCOUNT" })] });
        catApi.list.mockResolvedValue({ data: [categorySpecial({ status: "PAUSED", paused: true })] });
        renderPage();
        await found("Doro Wat");
        expect(screen.getAllByRole("list").map((l) => l.getAttribute("aria-label"))).toEqual(["Active now specials", "Not a discount specials", "Paused specials", "Ended specials"]);
        expect(filter(/^All 4/).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(filter(/^Paused 1/));
        expect(screen.getAllByRole("listitem")).toHaveLength(1);
        expect(row("Desserts")).toBeTruthy();
        fireEvent.click(filter(/^Scheduled 0/));
        expect(screen.getByText("No scheduled specials.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Show all specials" }));
        fireEvent.click(screen.getByRole("button", { name: "Show them" }));
        expect(screen.getAllByRole("listitem").map((l) => within(l).getByRole("heading").textContent)).toEqual(["Kitfo"]);
    });

    it("D6: tells apart what runs and what guests see, and says when it couldn't be checked", async () => {
        menuApi.listMenus.mockResolvedValue({ data: [live, { ...live, id: "m2", name: "Staff", visibility: "PRIVATE" }] });
        menuApi.previewMenu.mockResolvedValue(preview("i1"));
        api.list.mockResolvedValue({ data: [special(), special({ id: "s2", menuItemId: "i2", itemName: "Shiro" }), special({ id: "s3", menuItemId: "i3", itemName: "Tibs", menuId: "m2", menuName: "Staff" })] });
        renderPage();
        const doro = within(await found("Doro Wat"));
        await doro.findByText("Guests see it");
        expect(within(row("Shiro")).getByText("Guests can't see it")).toBeTruthy();
        expect(within(row("Shiro")).getByText("Active now")).toBeTruthy();
        expect(within(row("Shiro")).getByRole("link", { name: /^Open menu/ }).getAttribute("href")).toBe("/biz-1/admin/menus/m1");
        expect(within(row("Tibs")).getByText(/Staff is private/)).toBeTruthy();
        expect(within(row("Tibs")).getByRole("link", { name: /^Go to Menus/ }).getAttribute("href")).toBe("/biz-1/admin/menus");
        expect(menuApi.previewMenu).toHaveBeenCalledTimes(1); // guests can't open the private one
        cleanup();
        menuApi.listMenus.mockRejectedValueOnce(offline);
        renderPage();
        expect(await screen.findByText("What guests see couldn't be checked")).toBeTruthy();
        expect(screen.queryByText("Guests see it")).toBeNull();
        expect(within(row("Doro Wat")).getByText("Not checked")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await within(row("Doro Wat")).findByText("Guests see it");
    });

    it("D3: shows the specials when the dishes can't be loaded; only the window says so", async () => {
        api.list.mockResolvedValue({ data: [special()] });
        renderPage();
        await found("Doro Wat");
        menuApi.listMenus.mockResolvedValue({ data: [live] });
        menuApi.listItems.mockRejectedValueOnce(offline).mockResolvedValue({ data: [{ id: "i2", name: "Shiro", price: 220 }] });
        fireEvent.click(screen.getByRole("button", { name: "Add dish special" }));
        const dialog = within(await screen.findByRole("dialog", { name: "Add dish special" }));
        expect(await dialog.findByText("The dishes couldn't be loaded.")).toBeTruthy();
        expect(row("Doro Wat")).toBeTruthy();
        fireEvent.click(dialog.getByRole("button", { name: "Try again" }));
        expect(await dialog.findByRole("option", { name: "Shiro · ETB 220.00" })).toBeTruthy();
    });

    const addShiro = async () => {
        menuApi.listMenus.mockResolvedValue({ data: [live] });
        menuApi.listItems.mockResolvedValue({ data: [{ id: "i2", name: "Shiro", price: 220 }] });
        fireEvent.click(await screen.findByRole("button", { name: "Add dish special" }));
        const dialog = within(await screen.findByRole("dialog"));
        await dialog.findByRole("option", { name: "Shiro · ETB 220.00" });
        fireEvent.change(dialog.getByLabelText("Dish"), { target: { value: "i2" } });
        fireEvent.change(dialog.getByLabelText("Special price (ETB)"), { target: { value: "200" } });
        fireEvent.click(dialog.getByRole("button", { name: "Add dish special" }));
    };

    it("D1: a saved special whose list can't be refreshed is reported as saved, and shown", async () => {
        api.list.mockResolvedValueOnce({ data: [special()] }).mockRejectedValueOnce(offline).mockResolvedValue({ data: [special()] });
        api.create.mockResolvedValue({ data: special({ id: "s9", menuItemId: "i2", itemName: "Shiro", specialPrice: 200, regularPrice: 220 }) });
        renderPage();
        await found("Doro Wat");
        await addShiro();
        expect(await screen.findByText("Special added, but the list couldn't be refreshed")).toBeTruthy();
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(row("Shiro")).toBeTruthy();
        expect(api.create).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
        await waitFor(() => expect(screen.queryByText(/couldn't be refreshed/)).toBeNull());
    });

    it("D1: the same for pause and delete, never together with a failure", async () => {
        api.list.mockResolvedValueOnce({ data: [special()] }).mockRejectedValue(offline);
        api.update.mockResolvedValue({ data: special({ paused: true, status: "PAUSED" }) });
        renderPage();
        fireEvent.click(within(await found("Doro Wat")).getByRole("button", { name: /^Pause/ }));
        expect(await screen.findByText("Special paused, but the list couldn't be refreshed")).toBeTruthy();
        expect(within(row("Doro Wat")).getByRole("button", { name: /^Resume/ })).toBeTruthy();
        expect(screen.queryByText(/Couldn't pause/)).toBeNull();
        chooseDelete(row("Doro Wat"));
        fireEvent.click(screen.getByRole("button", { name: "Delete special" }));
        expect(await screen.findByText("Special deleted, but the list couldn't be refreshed")).toBeTruthy();
        expect(screen.queryByRole("heading", { name: "Doro Wat" })).toBeNull();
    });

    it("says beside the special when pausing failed, and lets the owner try again", async () => {
        api.list.mockResolvedValue({ data: [special()] });
        api.update.mockRejectedValueOnce(offline);
        renderPage();
        fireEvent.click(within(await found("Doro Wat")).getByRole("button", { name: /^Pause/ }));
        const alert = await within(row("Doro Wat")).findByRole("alert");
        expect(alert.textContent).toContain("Couldn't pause this special. Could not reach the server.");
        fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
        await waitFor(() => expect(api.update).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(within(row("Doro Wat")).queryByRole("alert")).toBeNull());
    });

    it("keeps the Delete window open with the reason when deleting failed", async () => {
        api.list.mockResolvedValue({ data: [special()] });
        api.remove.mockRejectedValueOnce(offline);
        renderPage();
        chooseDelete(await found("Doro Wat"));
        const dialog = within(screen.getByRole("dialog", { name: "Delete this special?" }));
        expect(dialog.getByText(/goes back to its regular price, ETB 420\.00/)).toBeTruthy();
        fireEvent.click(dialog.getByRole("button", { name: "Delete special" }));
        expect((await dialog.findByRole("alert")).textContent).toContain("Could not reach the server.");
        expect(row("Doro Wat")).toBeTruthy();
    });

    it("D2: asks the server again when a special ends, and when the owner returns to the tab", async () => {
        vi.useFakeTimers({ now: new Date("2026-12-25T14:58:30Z"), shouldAdvanceTime: true }); // 17:58:30 in Addis Ababa, a Friday
        api.list.mockResolvedValue({ data: [special()] });
        renderPage();
        await found("Doro Wat");
        await act(() => vi.advanceTimersByTimeAsync(60_000));
        expect(api.list).toHaveBeenCalledTimes(1);
        api.list.mockResolvedValue({ data: [special({ status: "SCHEDULED" })] });
        await act(() => vi.advanceTimersByTimeAsync(60_000)); // past 18:00
        expect(api.list).toHaveBeenCalledTimes(2);
        expect(within(row("Doro Wat")).getByText("Scheduled")).toBeTruthy();
        expect(within(row("Doro Wat")).getByText("Starts Mon, Dec 28, 16:00")).toBeTruthy();
        await act(() => vi.advanceTimersByTimeAsync(300_000));
        expect(api.list).toHaveBeenCalledTimes(2); // not again without a reason
        await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
        expect(api.list).toHaveBeenCalledTimes(3);
    });

    it("D2: a wrong clock on the owner's device doesn't cause endless requests", async () => {
        vi.useFakeTimers({ now: new Date("2026-12-25T18:00:00Z"), shouldAdvanceTime: true }); // the server still says "active"
        api.list.mockResolvedValue({ data: [special()] });
        renderPage();
        await found("Doro Wat");
        for (let i = 0; i < 30; i++) await act(() => vi.advanceTimersByTimeAsync(20_000)); // ten minutes, one look at the clock at a time
        expect(api.list.mock.calls.length).toBeGreaterThan(1);
        expect(api.list.mock.calls.length).toBeLessThanOrEqual(4);
        expect(within(row("Doro Wat")).getByText("Active now")).toBeTruthy(); // the server's status counts
    });
});
