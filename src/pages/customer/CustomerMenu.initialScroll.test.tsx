// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-37: the guest menu opens at the top of the page; only a guest choosing another menu scrolls to the list.

type State = { business?: Record<string, unknown>; menus: unknown[]; loading: boolean; error: string };
const menuData = vi.hoisted(() => ({ value: {} as State }));
vi.mock("../../hooks/usePublicBusinessMenu", () => ({ usePublicBusinessMenu: () => menuData.value }));

const { default: CustomerMenu } = await import("./CustomerMenu.tsx");

const menu = (id: string, name: string, dish: string) => ({
    id, name, currency: "ETB",
    categories: [{ id: `${id}-c1`, menuId: id, name: `${name} mains`, sortOrder: 0, items: [{ id: `${id}-i1`, name: dish, price: 100, status: "AVAILABLE" }] }],
});
const LOADING: State = { menus: [], loading: true, error: "" };
const loaded = (): State => ({ business: { id: "biz-1", name: "Abol Cafe" }, menus: [menu("m1", "Lunch", "Doro Wat"), menu("m2", "Dinner", "Kitfo")], loading: false, error: "" });

/** Vertical page scrolls, in order: the list's start marker, or window.scrollTo. The category tabs' own sideways scroll is not one. */
let pageScrolls: string[] = [];

beforeEach(() => {
    pageScrolls = [];
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    Element.prototype.scrollIntoView = function (this: Element) {
        if (!this.hasAttribute("data-cat-tab")) pageScrolls.push("list");
    };
    window.scrollTo = (() => { pageScrolls.push("window"); }) as typeof window.scrollTo;
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    sessionStorage.clear();
});

const page = (path: string) => (
    <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/:tenantSlug/menu" element={<CustomerMenu />}>
                    <Route path="item/:itemId" element={<h1>Dish detail</h1>} />
                </Route>
            </Routes>
        </MemoryRouter>
    </ToastProvider>
);
const settle = () => act(() => { vi.advanceTimersByTime(1000); });

/** Opens the page while the menus are still loading, then lets them arrive, as for a real guest. */
function open(path = "/biz-1/menu") {
    menuData.value = LOADING;
    const view = render(page(path));
    settle();
    menuData.value = loaded();
    view.rerender(page(path));
    settle();
    return view;
}

function chooseMenu(name: string) {
    fireEvent.click(screen.getByRole("button", { name: "Select menu category" }));
    const sheet = screen.getByText("Choose a menu").closest("div.fixed") as HTMLElement;
    fireEvent.click(within(sheet).getByRole("button", { name: new RegExp(`^${name}`) }));
    settle();
}
const dish = (name: string) => within(screen.getByRole("main")).queryByRole("heading", { level: 3, name });

describe("guest menu scroll position (AGF-S2-37)", () => {
    it("stays at the top when the menus arrive after the page opened", () => {
        open();
        expect(dish("Doro Wat")).toBeTruthy();
        expect(pageScrolls).toEqual([]);
    });

    it("stays at the top when the menus are there from the start", () => {
        menuData.value = loaded();
        render(page("/biz-1/menu"));
        settle();
        expect(dish("Doro Wat")).toBeTruthy();
        expect(pageScrolls).toEqual([]);
    });

    it("stays at the top when the menus are refreshed without the guest choosing another one", () => {
        const view = open();
        menuData.value = loaded(); // new objects, same menus
        view.rerender(page("/biz-1/menu"));
        settle();
        expect(pageScrolls).toEqual([]);
    });

    it("stays at the top when a dish link is opened directly", () => {
        open("/biz-1/menu/item/m1-i1");
        expect(screen.getByRole("heading", { name: "Dish detail" })).toBeTruthy();
        expect(pageScrolls).toEqual([]);
    });

    it("scrolls to the start of the list once each time the guest chooses another menu", () => {
        open();
        chooseMenu("Dinner");
        expect(dish("Kitfo")).toBeTruthy();
        expect(pageScrolls).toEqual(["list"]);

        chooseMenu("Lunch");
        expect(dish("Doro Wat")).toBeTruthy();
        expect(pageScrolls).toEqual(["list", "list"]);
    });

    it("doesn't scroll when the guest picks the menu already shown", () => {
        open();
        chooseMenu("Lunch");
        expect(pageScrolls).toEqual([]);
    });

    it("still scrolls to a category from its tab", () => {
        open();
        fireEvent.click(screen.getByRole("button", { name: "Lunch mains" }));
        settle();
        expect(pageScrolls).toEqual(["window"]);
    });
});
