// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-56: the Menus page in the approved design (concept C). Desktop table and phone cards are both in the document;
// the styles show one of them, so the tests read the table and check that the cards agree.

const listMenus = vi.fn(), deleteMenu = vi.fn();
vi.mock("../../api/menuApi", () => ({ default: { listMenus, deleteMenu } }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ business: { id: "biz-1" } }) }));

const { default: MenusListPage } = await import("./MenusListPage.tsx");

const menu = (name: string, day: number, status: "Live" | "Private" | "Unpublished", more = {}) => ({
    id: name.toLowerCase().replace(/ /g, "-"), businessId: "biz-1", name, menuTypeName: "Lunch", active: status !== "Unpublished",
    visibility: status === "Private" ? "PRIVATE" : "PUBLIC", createdAt: `2026-01-${String(day).padStart(2, "0")}T08:00:00Z`, updatedAt: "2026-02-01T00:00:00Z", ...more,
});
const FOUR = [menu("Brunch", 4, "Unpublished"), menu("Staff", 3, "Private"), menu("Breakfast", 2, "Live"), menu("All Day", 1, "Live")];

async function show(menus: object[]) {
    listMenus.mockResolvedValue({ data: menus });
    render(
        <ToastProvider>
            <MemoryRouter initialEntries={["/biz-1/admin/menus"]}>
                <Routes><Route path="/:tenantSlug/admin/menus" element={<MenusListPage />} /></Routes>
            </MemoryRouter>
        </ToastProvider>,
    );
    if (menus.length) await screen.findByRole("table", { name: "Your menus" });
}
const rowNames = () => Array.from(screen.getByRole("table").querySelectorAll("[data-menu-row] th a")).map((a) => a.textContent);
const cardNames = () => screen.getAllByRole("list").flatMap((l) => Array.from(l.querySelectorAll("li[data-menu-row] [data-menu-name]")).map((a) => a.textContent));
const row = (name: string) => within(screen.getByRole("table")).getByRole("link", { name }).closest("tr") as HTMLElement;

beforeEach(() => { listMenus.mockReset(); deleteMenu.mockReset().mockResolvedValue({}); });
afterEach(() => cleanup());

describe("Menus page: order and groups", () => {
    it("lists live menus first, newest first inside each part, with headings from four menus on", async () => {
        await show([FOUR[3], FOUR[0], FOUR[2], FOUR[1]]); // whatever order arrives
        expect(rowNames()).toEqual(["Breakfast", "All Day", "Brunch", "Staff"]);
        expect(cardNames()).toEqual(rowNames());
        expect(screen.getAllByText("Guests can see (2)")).toHaveLength(2);
        expect(screen.getAllByText("Hidden from guests (2)")).toHaveLength(2);
        expect(screen.getByText("4 menus, 2 live. Guests open live menus with your QR code.")).toBeTruthy();
    });

    it("needs no headings for three menus, but live ones still come first", async () => {
        await show(FOUR.slice(0, 3));
        expect(rowNames()).toEqual(["Breakfast", "Brunch", "Staff"]);
        expect(screen.queryByText(/^Guests can see/)).toBeNull();
        expect(screen.queryByText(/^Hidden from guests/)).toBeNull();
    });

    it("needs no headings when all menus are of one kind", async () => {
        await show([1, 2, 3, 4].map((d) => menu(`Menu ${d}`, d, "Live")));
        expect(rowNames()).toEqual(["Menu 4", "Menu 3", "Menu 2", "Menu 1"]);
        expect(screen.queryByText(/^Guests can see/)).toBeNull();
    });

    it("orders fractions of a second correctly, and equal times always the same way", async () => {
        const at = (name: string, createdAt: string) => menu(name, 1, "Unpublished", { createdAt });
        const menus = [at("A", "2026-01-01T08:00:00Z"), at("B", "2026-01-01T08:00:00.533Z"), at("C", "2026-01-01T08:00:00.533624Z"), at("E", "2025-01-01T08:00:00Z"), at("D", "2025-01-01T08:00:00Z")];
        await show(menus);
        expect(rowNames()).toEqual(["C", "B", "A", "D", "E"]);
    });

    it("keeps the order that arrived when a time is missing, instead of inventing one", async () => {
        await show([menu("Old", 1, "Unpublished"), menu("Unknown", 1, "Unpublished", { createdAt: null }), menu("New", 9, "Unpublished")]);
        expect(rowNames()).toEqual(["Old", "Unknown", "New"]);
    });
});

describe("Menus page: a menu's row", () => {
    it("shows the stored type, description and status", async () => {
        await show([menu("Brunch", 1, "Unpublished", { menuTypeName: "Breakfast", description: "Weekends until 2 pm" }), FOUR[1], FOUR[2]]);
        expect(within(row("Brunch")).getByText("Breakfast")).toBeTruthy();
        expect(within(row("Brunch")).getByText("Weekends until 2 pm")).toBeTruthy();
        for (const [name, status] of [["Brunch", "Unpublished"], ["Staff", "Private"], ["Breakfast", "Live"]]) {
            const badge = within(row(name)).getByTestId("menu-status");
            expect(badge.textContent).toBe(status);
            expect(badge.querySelector("svg")).toBeTruthy(); // never by color alone
        }
    });

    it("leads to the editor and to the details form, and names the menu in every action", async () => {
        await show([FOUR[0]]);
        const r = within(row("Brunch"));
        expect(r.getByRole("link", { name: "Brunch" }).getAttribute("href")).toBe("/biz-1/admin/menus/brunch");
        expect(r.getByRole("link", { name: "Edit dishes of Brunch" }).getAttribute("href")).toBe("/biz-1/admin/menus/brunch");
        fireEvent.click(r.getByRole("button", { name: "More actions for Brunch" }));
        expect(r.getByRole("link", { name: "Edit details of Brunch" }).getAttribute("href")).toBe("/biz-1/admin/menus/brunch/edit");
    });

    it("'More' holds Edit details, Duplicate and Delete, in this order; Escape and a click elsewhere close it", async () => {
        await show([FOUR[0], FOUR[1]]);
        const more = within(row("Brunch")).getByRole("button", { name: "More actions for Brunch" });
        expect(screen.queryByRole("button", { name: "Delete Brunch" })).toBeNull();
        expect(more.getAttribute("aria-expanded")).toBe("false");

        fireEvent.click(more);
        expect(more.getAttribute("aria-expanded")).toBe("true");
        const box = document.getElementById(more.getAttribute("aria-controls")!)!;
        expect(Array.from(box.querySelectorAll("a, button")).map((e) => e.textContent)).toEqual(["Edit details", "Duplicate", "Delete"]);

        (box.querySelector("button") as HTMLElement).focus();
        fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        expect(more.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(more);

        fireEvent.click(more);
        fireEvent.pointerDown(document.body);
        expect(more.getAttribute("aria-expanded")).toBe("false");

        fireEvent.click(more);
        const other = within(row("Staff")).getByRole("button", { name: "More actions for Staff" });
        fireEvent.focusIn(other);
        expect(more.getAttribute("aria-expanded")).toBe("false");
    });
});

describe("Menus page: deleting", () => {
    const remove = (name: string) => {
        fireEvent.click(within(row(name)).getByRole("button", { name: `More actions for ${name}` }));
        fireEvent.click(within(row(name)).getByRole("button", { name: `Delete ${name}` }));
    };

    it("warns only for a live menu", async () => {
        await show([FOUR[2], FOUR[0]]);
        remove("Breakfast");
        expect(screen.getByText("This menu is live. Guests will no longer see it.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        remove("Brunch");
        expect(screen.queryByText(/This menu is live/)).toBeNull();
    });

    it("removes the row at once, keeps the list in view, and moves the focus to the title", async () => {
        await show([FOUR[2], FOUR[0]]);
        let reload: (v: unknown) => void = () => {};
        listMenus.mockReturnValue(new Promise((r) => { reload = r; }));
        remove("Brunch");
        fireEvent.click(screen.getByRole("button", { name: "Delete menu" }));

        await waitFor(() => expect(rowNames()).toEqual(["Breakfast"])); // while the list is still being read again
        expect(deleteMenu).toHaveBeenCalledExactlyOnceWith("brunch");
        expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: "Menus" }));
        expect(screen.getByRole("status").textContent).toBe("Menu deleted: Brunch");
        reload({ data: [FOUR[2]] });
        await waitFor(() => expect(listMenus).toHaveBeenCalledTimes(2));
        expect(rowNames()).toEqual(["Breakfast"]);
    });

    it("shows the empty page after the last menu", async () => {
        await show([FOUR[0]]);
        listMenus.mockResolvedValue({ data: [] });
        remove("Brunch");
        fireEvent.click(screen.getByRole("button", { name: "Delete menu" }));
        expect(await screen.findByText("No menus yet")).toBeTruthy();
    });
});

describe("Menus page: other states", () => {
    it("says that it is loading", async () => {
        listMenus.mockReturnValue(new Promise(() => {}));
        render(<ToastProvider><MemoryRouter><MenusListPage /></MemoryRouter></ToastProvider>);
        expect(screen.getByText("Loading menus")).toBeTruthy();
        expect(screen.queryByText("No menus yet")).toBeNull();
    });

    it("explains the first step when there is no menu, with one button", async () => {
        await show([]);
        expect(await screen.findByText("No menus yet")).toBeTruthy();
        expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Create your first menu", "/biz-1/admin/menus/new"]]);
    });

    it("says so when guests don't see a menu, and advises to publish only if there is something to publish", async () => {
        await show([FOUR[0], FOUR[1]]);
        expect(screen.getByText(/None of your menus is live, so guests don't see a menu yet\./).textContent).toContain("Choose “Edit dishes” to open a menu and publish it.");
        cleanup();
        await show([FOUR[1]]);
        expect(screen.getByText(/None of your menus is live/).textContent).not.toContain("publish");
        cleanup();
        await show([FOUR[2]]);
        expect(screen.queryByText(/None of your menus is live/)).toBeNull();
        expect(screen.getByText("1 menu, 1 live. Guests open live menus with your QR code.")).toBeTruthy();
    });
});
