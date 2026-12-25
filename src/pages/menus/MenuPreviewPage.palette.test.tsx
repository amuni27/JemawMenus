// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, Link, Outlet, RouterProvider } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-41: the owner tries a palette on their own menu, publishes it or restores Agafari Classic (AC3, AC5–AC7, AC9, AC13).

const previewMenu = vi.fn();
vi.mock("../../api/menuApi", () => ({ default: { previewMenu } }));
vi.mock("../../api/publicMenueApi.ts", () => ({ default: { listMenuTypes: vi.fn(), findItem: vi.fn() } }));
const palette = { get: vi.fn(), publish: vi.fn() };
vi.mock("../../api/menuPaletteApi", () => ({ default: palette }));

const { default: MenuPreviewPage } = await import("./MenuPreviewPage.tsx");
const { default: MenuItemDetail } = await import("../customer/MenuItemDetail.tsx");

const setting = (name: string, rowVersion: number | null, enabled = true) => ({ data: { enabled, palette: name, rowVersion } });
const dish = { id: "a1", name: "Doro Wat", price: 120, status: "AVAILABLE", currency: "ETB" };

beforeAll(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    Element.prototype.scrollIntoView = () => {};
    window.scrollTo = () => {};
});
beforeEach(() => {
    [previewMenu, palette.get, palette.publish].forEach((m) => m.mockReset());
    previewMenu.mockResolvedValue({ data: { business: { id: "biz-1", name: "Abol Cafe", open24_7: true, hours: [] },
        menus: [{ id: "m1", name: "Dinner", currency: "ETB", active: true, visibility: "PUBLIC", categories: [{ id: "c1", menuId: "m1", name: "Mains", sortOrder: 0, items: [dish] }] }] } });
    palette.get.mockResolvedValue(setting("classic", null));
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

function open(path = "/biz-1/admin/menus/m1/preview?colors=1") {
    const router = createMemoryRouter([{
        element: <ToastProvider><Outlet /></ToastProvider>,
        children: [
            { path: "/:tenantSlug/admin/menus/:menuId/preview", element: <MenuPreviewPage />, children: [{ path: "item/:itemId", element: <><MenuItemDetail /><Link to="..">Up</Link></> }] },
            { path: "/:tenantSlug/admin/menus/:menuId", element: <p>Menu page</p> },
        ],
    }], { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
}
const panel = () => screen.findByRole("region", { name: "Menu colors" });
const choose = async (name: string) => fireEvent.click(within(await panel()).getByRole("radio", { name: new RegExp(`^${name}`) }));
const shown = () => document.querySelector("[data-menu-palette]")?.getAttribute("data-menu-palette") ?? "classic";
const button = (name: string) => screen.queryByRole("button", { name }) as HTMLButtonElement | null;

describe("choosing menu colors", () => {
    it("offers the six named palettes with the published one selected, and no color fields", async () => {
        palette.get.mockResolvedValue(setting("honey", 3));
        open();
        const radios = within(await panel()).getAllByRole("radio") as HTMLInputElement[];
        expect(radios.map((r) => r.value)).toEqual(["classic", "coffee-house", "berbere", "blue-nile", "honey", "jacaranda"]);
        expect(radios.find((r) => r.checked)!.value).toBe("honey");
        expect(screen.getByRole("radio", { name: "Honey, published" })).toBeTruthy();
        expect(document.querySelectorAll('input[type="color"], [aria-label*="hex" i]')).toHaveLength(0);
        expect(palette.get).toHaveBeenCalledWith("biz-1");
        expect(shown()).toBe("honey");
    });

    it("shows a choice on the owner's menu at once and publishes only when asked", async () => {
        open();
        await choose("Berbere");
        expect(shown()).toBe("berbere");
        expect(palette.publish).not.toHaveBeenCalled();
        palette.publish.mockResolvedValue(setting("berbere", 0));
        fireEvent.click(button("Publish colors")!);
        expect(await screen.findByText("Published. Your menus now use Berbere.")).toBeTruthy();
        expect(palette.publish).toHaveBeenCalledExactlyOnceWith("biz-1", "berbere", null);
        expect(button("Publish colors")!.disabled).toBe(true);
    });

    it("can't publish what is already published", async () => {
        open();
        await panel();
        expect(button("Publish colors")!.disabled).toBe(true);
        expect(button("Restore Agafari Classic")).toBeNull();
    });

    it("restores Agafari Classic", async () => {
        palette.get.mockResolvedValue(setting("jacaranda", 4));
        palette.publish.mockResolvedValue(setting("classic", 5));
        open();
        await panel();
        fireEvent.click(button("Restore Agafari Classic")!);
        expect(await screen.findByText("Published. Your menus now use Agafari Classic.")).toBeTruthy();
        expect(palette.publish).toHaveBeenCalledExactlyOnceWith("biz-1", "classic", 4);
        expect(shown()).toBe("classic");
        expect(button("Restore Agafari Classic")).toBeNull();
    });

    it("never overwrites a newer choice: it says what changed and keeps the owner's choice to publish again", async () => {
        open();
        await choose("Berbere");
        palette.publish.mockRejectedValueOnce({ response: { status: 409, data: { code: "MENU_PALETTE_VERSION_CONFLICT", message: "x" } } });
        palette.get.mockResolvedValue(setting("honey", 7));
        fireEvent.click(button("Publish colors")!);
        expect((await screen.findByRole("alert")).textContent).toBe("The colors were changed in another tab or device. Your menus now use Honey. Publish again to replace it.");
        expect(shown()).toBe("berbere");
        palette.publish.mockResolvedValue(setting("berbere", 8));
        fireEvent.click(button("Publish colors")!);
        await waitFor(() => expect(palette.publish).toHaveBeenLastCalledWith("biz-1", "berbere", 7));
        await screen.findByText("Published. Your menus now use Berbere.");
    });

    it("explains a failure and keeps the choice", async () => {
        open();
        await choose("Honey");
        palette.publish.mockRejectedValue({ response: { status: 409, data: { message: "Menu colors aren't available yet. Your menu keeps its current look." } } });
        fireEvent.click(button("Publish colors")!);
        expect((await screen.findByRole("alert")).textContent).toContain("Menu colors aren't available yet");
        expect(shown()).toBe("honey");
        expect(button("Publish colors")!.disabled).toBe(false);
    });

    it("warns before leaving with an unpublished choice, but not when opening a dish in the preview", async () => {
        const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
        const router = open();
        await choose("Honey");
        fireEvent.click(screen.getByRole("link", { name: "Doro Wat" }));
        expect(await screen.findByRole("heading", { level: 1, name: "Doro Wat" })).toBeTruthy();
        expect(shown()).toBe("honey");
        expect(confirm).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("link", { name: "Back to menu" }));
        await waitFor(() => expect(confirm).toHaveBeenCalledExactlyOnceWith("Leave without publishing? Your menus keep Agafari Classic."));
        expect(router.state.location.pathname).toContain("/preview");

        const leaving = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(leaving);
        expect(leaving.defaultPrevented).toBe(true);

        confirm.mockReturnValue(true);
        fireEvent.click(screen.getByRole("link", { name: "Back to menu" }));
        expect(await screen.findByText("Menu page")).toBeTruthy();
    });

    it("leaves freely when nothing is unpublished", async () => {
        const confirm = vi.spyOn(window, "confirm");
        open();
        await choose("Honey");
        await choose("Agafari Classic");
        const leaving = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(leaving);
        expect(leaving.defaultPrevented).toBe(false);
        fireEvent.click(screen.getByRole("link", { name: "Back to menu" }));
        expect(await screen.findByText("Menu page")).toBeTruthy();
        expect(confirm).not.toHaveBeenCalled();
    });

    it("opens from the preview's own button too", async () => {
        open("/biz-1/admin/menus/m1/preview");
        const openPanel = await screen.findByRole("button", { name: "Menu colors" });
        expect(screen.queryByRole("region", { name: "Menu colors" })).toBeNull();
        fireEvent.click(openPanel);
        expect(await panel()).toBeTruthy();
        expect(button("Menu colors")).toBeNull();
    });

    it.each([["the switch is off", () => palette.get.mockResolvedValue(setting("classic", null, false))],
        ["the setting can't be read", () => palette.get.mockRejectedValue(new Error("down"))]])("shows no color choice while %s; the preview still works", async (_, arrange) => {
        arrange();
        open();
        expect(await screen.findByRole("link", { name: "Doro Wat" })).toBeTruthy();
        await waitFor(() => expect(palette.get).toHaveBeenCalled());
        expect(screen.queryByRole("region", { name: "Menu colors" })).toBeNull();
        expect(button("Menu colors")).toBeNull();
        expect(shown()).toBe("classic");
    });
});
