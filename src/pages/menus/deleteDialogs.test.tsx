// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-56 (D1, D2): deleting a menu, a category or a dish asks in one shared window. It says what is deleted, starts on
// Cancel, keeps the keyboard inside, and gives the focus back. Tested through the real pages, as an owner uses them.

const listMenus = vi.fn(), getMenu = vi.fn(), deleteMenu = vi.fn(), deleteCategory = vi.fn(), remove = vi.fn();
vi.mock("../../api/planApi", () => ({ default: { get: () => Promise.resolve({ data: { visible: false } }) } }));
vi.mock("../../api/menuApi", () => ({ default: { listMenus, getMenu, deleteMenu, listMenuTypes: vi.fn(), updateMenu: vi.fn() } }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ business: { id: "biz-1" } }) }));
vi.mock("../../components/menu/ItemModal.tsx", () => ({ default: () => null }));
vi.mock("../../api/categoriesApi.ts", () => ({
    default: { getCategories: vi.fn().mockResolvedValue({ data: [{ id: "c1", menuId: "m1", name: "Mains", sortOrder: 0, active: true }] }),
        reorderCategories: vi.fn(), createCategory: vi.fn(), updateCategory: vi.fn(), deleteCategory },
}));
vi.mock("../../api/itemsApi.ts", () => ({ default: {
    list: vi.fn().mockResolvedValue({ data: [{ id: "x", menuId: "m1", categoryId: "c1", name: "Kitfo", price: 10, ingredients: ["x"], status: "AVAILABLE", sortOrder: 0, createdAt: "", updatedAt: "" }] }),
    reorder: vi.fn(), create: vi.fn(), update: vi.fn(), updateStatus: vi.fn(), remove } }));

const { default: MenusListPage } = await import("./MenusListPage.tsx");
const { default: MenuDetailPage } = await import("./MenuDetailPage.tsx");

const MENU = { id: "m1", businessId: "biz-1", name: "Dinner Menu", menuTypeName: "Dinner", active: false, visibility: "PUBLIC", createdAt: "2026-01-02T00:00:00Z", updatedAt: "" };

function renderAt(path: string) {
    render(
        <ToastProvider>
            <MemoryRouter initialEntries={[path]}>
                <Routes>
                    <Route path="/:tenantSlug/admin/menus" element={<MenusListPage />} />
                    <Route path="/:tenantSlug/admin/menus/:menuId" element={<MenuDetailPage />} />
                </Routes>
            </MemoryRouter>
        </ToastProvider>,
    );
}
/** The trash button of a category or dish (it has no name of its own) */
const trash = (row: HTMLElement) => row.querySelector(".lucide-trash-2")!.closest("button")!;
const inList = async (list: string, name: string) => {
    const lists = await screen.findByRole("list", { name: list });
    return trash(await waitFor(() => within(lists).getAllByRole("listitem").find((li) => li.getAttribute("data-name") === name)!));
};

type Flow = { kind: string; name: string; path: string; request: typeof deleteMenu; id: string; text: RegExp; trigger: () => Promise<HTMLElement>; press: (t: HTMLElement) => void };
const flows: Flow[] = [
    { kind: "menu", name: "Dinner Menu", path: "/biz-1/admin/menus", request: deleteMenu, id: "m1", text: /^Dinner Menu and all its categories, dishes and specials will be deleted\. This can't be undone\.$/,
        // the action is inside "More", which stays when the window closes
        trigger: async () => (await screen.findAllByRole("button", { name: "More actions for Dinner Menu" }))[0],
        press: (t) => { fireEvent.click(t); fireEvent.click(screen.getByRole("button", { name: "Delete Dinner Menu" })); } },
    { kind: "category", name: "Mains", path: "/biz-1/admin/menus/m1", request: deleteCategory, id: "c1", text: /^Mains, and its special if it has one, will be deleted\. This can't be undone\.$/,
        trigger: () => inList("Categories", "Mains"), press: (t) => { fireEvent.click(t); } },
    { kind: "dish", name: "Kitfo", path: "/biz-1/admin/menus/m1", request: remove, id: "x", text: /^Kitfo, and its special if it has one, will be deleted\. This can't be undone\.$/,
        trigger: () => inList("Items", "Kitfo"), press: (t) => { fireEvent.click(t); } },
];

beforeEach(() => {
    listMenus.mockReset().mockResolvedValue({ data: [MENU] });
    getMenu.mockReset().mockResolvedValue({ data: MENU });
    [deleteMenu, deleteCategory, remove].forEach((m) => m.mockReset().mockResolvedValue({}));
});
afterEach(() => cleanup());

const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });

describe.each(flows)("deleting a $kind", ({ kind, path, request, id, text, trigger, press }) => {
    const open = async () => {
        renderAt(path);
        const from = await trigger();
        press(from);
        return { from, dialog: await screen.findByRole("dialog", { name: `Delete ${kind}` }) };
    };
    const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

    it("says what is deleted, in the title, the text and the button", async () => {
        const { dialog } = await open();
        expect(dialog.getAttribute("aria-modal")).toBe("true");
        expect(within(dialog).getByRole("heading", { name: `Delete ${kind}` })).toBeTruthy();
        expect(within(dialog).getByText((_, e) => e?.tagName === "P" && text.test(e.textContent ?? ""))).toBeTruthy();
        expect(within(dialog).getByRole("button", { name: `Delete ${kind}` })).toBeTruthy();
    });

    it("starts on Cancel, keeps Tab inside, and the page behind can't be used", async () => {
        const { from } = await open();
        expect(document.activeElement).toBe(button("Cancel"));
        button(`Delete ${kind}`).focus();
        tab();
        expect(document.activeElement).toBe(button("Close"));
        tab(true);
        expect(document.activeElement).toBe(button(`Delete ${kind}`));
        expect(from.closest("[inert]")).toBeTruthy();
    });

    it.each(["Escape", "Cancel", "Close"])("%s closes it without a request and gives the focus back", async (way) => {
        const { from } = await open();
        if (way === "Escape") fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        else fireEvent.click(button(way));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(document.activeElement).toBe(from);
        expect(from.closest("[inert]")).toBeNull();
        expect(request).not.toHaveBeenCalled();
    });

    it("sends one request, can't be closed meanwhile, and then closes", async () => {
        let done: (v: unknown) => void = () => {};
        request.mockReturnValue(new Promise((r) => { done = r; }));
        const { dialog } = await open();
        fireEvent.click(button(`Delete ${kind}`));
        const busy = await screen.findByRole("button", { name: "Deleting…" });
        expect(within(dialog).getByRole("status").textContent).toBe("Deleting…");
        expect(dialog.contains(document.activeElement)).toBe(true);
        fireEvent.click(busy);
        fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        tab();
        expect(dialog.contains(document.activeElement)).toBe(true);
        expect(screen.getByRole("dialog")).toBeTruthy();
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0]).toContain(id);
        done({});
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("shows the server's message after a failure, and trying again works", async () => {
        request.mockRejectedValueOnce({ response: { status: 400, data: { message: "Category has items; delete items first" } } });
        await open();
        button(`Delete ${kind}`).focus(); // as a real click does
        fireEvent.click(button(`Delete ${kind}`));
        expect((await screen.findByRole("alert")).textContent).toBe("Category has items; delete items first");
        expect(document.activeElement).toBe(button(`Delete ${kind}`));
        fireEvent.click(button(`Delete ${kind}`));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(request).toHaveBeenCalledTimes(2);
    });
});
