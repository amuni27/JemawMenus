// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-44: a dish that was removed or hidden while the guest had the menu open must not stay listed after its 404.

const server = vi.hoisted(() => ({ menu: null as unknown, calls: [] as string[] }));
vi.mock("../../services/apiPublic.ts", () => ({
    default: {
        get: (url: string) => {
            server.calls.push(url);
            const fail = (status?: number) => Promise.reject(Object.assign(new Error("failed"), status ? { response: { status } } : { code: "ERR_NETWORK" }));
            if (url.endsWith("/menu")) {
                if (server.menu === "offline") return fail();
                return server.menu ? Promise.resolve({ data: server.menu }) : fail(404);
            }
            return fail(404); // every dish opened here is gone
        },
    },
}));

const { default: CustomerMenu } = await import("./CustomerMenu.tsx");
const { default: MenuItemDetail } = await import("./MenuItemDetail.tsx");

const dish = (id: string, name: string) => ({ id, name, price: "100", status: "AVAILABLE" });
const menu = (id: string, name: string, items: unknown[]) =>
    ({ id, name, currency: "ETB", categories: [{ id: `${id}-c`, menuId: id, name: `${name} dishes`, sortOrder: 0, items }] });
const place = (menus: unknown[]) => ({ business: { id: "biz-1", name: "Abol" }, menus });
const menuLoads = () => server.calls.filter((url) => url.endsWith("/menu")).length;
const GONE = "This dish isn't on the menu right now";

beforeAll(() => { window.scrollTo = () => {}; });
beforeEach(() => { server.calls = []; server.menu = place([menu("m1", "Lunch", [dish("d1", "Doro Wat"), dish("d2", "Shiro")])]); });
afterEach(() => { cleanup(); sessionStorage.clear(); });

const open = (path = "/biz-1/menu") => render(
    <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/:tenantSlug/menu" element={<CustomerMenu />}>
                    <Route path="item/:itemId" element={<MenuItemDetail />} />
                </Route>
            </Routes>
        </MemoryRouter>
    </ToastProvider>
);
const tap = async (name: string) => fireEvent.click(await screen.findByRole("link", { name }));
const back = () => tap("Back to the menu");

describe("a dish that is gone while the menu was open", () => {
    it("is no longer listed after 'Back to the menu'", async () => {
        open();
        await screen.findByRole("link", { name: "Doro Wat" });
        server.menu = place([menu("m1", "Lunch", [dish("d2", "Shiro")])]);
        await tap("Doro Wat");
        expect(await screen.findByRole("heading", { name: GONE })).toBeTruthy();
        await waitFor(() => expect(menuLoads()).toBe(2));
        expect(screen.getByRole("heading", { name: GONE })).toBeTruthy(); // the message stays while the menu is updated
        await back();
        expect(await screen.findByRole("link", { name: "Shiro" })).toBeTruthy();
        expect(screen.queryByRole("link", { name: "Doro Wat" })).toBeNull();
    });

    it("shows a current menu when the open menu itself was replaced, without asking again and again", async () => {
        open();
        await screen.findByRole("link", { name: "Doro Wat" });
        server.menu = place([menu("m9", "Lunch", [dish("d9", "Tibs")])]);
        await tap("Doro Wat");
        await waitFor(() => expect(menuLoads()).toBe(2));
        await back();
        expect(await screen.findByRole("link", { name: "Tibs" })).toBeTruthy();
        expect(screen.queryByText("Select a menu.")).toBeNull();
        await new Promise((r) => setTimeout(r, 50));
        expect(menuLoads()).toBe(2);
    });

    it("keeps the menu the guest has when it can't be updated", async () => {
        open();
        await screen.findByRole("link", { name: "Doro Wat" });
        server.menu = "offline";
        await tap("Doro Wat");
        await waitFor(() => expect(menuLoads()).toBe(2));
        await back();
        expect(await screen.findByRole("link", { name: "Shiro" })).toBeTruthy();
        expect(screen.queryByText(/temporarily unavailable|Could not reach/)).toBeNull();
    });

    it("says so when the whole restaurant is gone", async () => {
        open();
        await screen.findByRole("link", { name: "Doro Wat" });
        server.menu = null;
        await tap("Doro Wat");
        expect(await screen.findByRole("heading", { name: "We can't find this restaurant's menu" })).toBeTruthy();
    });

    it("doesn't load the menu twice for an old link: the menu is already current", async () => {
        open("/biz-1/menu/item/old-dish");
        expect(await screen.findByRole("heading", { name: GONE })).toBeTruthy();
        await new Promise((r) => setTimeout(r, 50));
        expect(menuLoads()).toBe(1);
    });
});
