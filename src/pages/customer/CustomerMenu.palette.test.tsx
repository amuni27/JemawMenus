// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-41: guests see the published palette; Classic, no palette and an unknown name leave the page as it was (AC1,
// AC10). D-41-11: the selected category is announced, in Classic too.

const menuData = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../hooks/usePublicBusinessMenu", () => ({ usePublicBusinessMenu: () => menuData.value }));
const { default: CustomerMenu } = await import("./CustomerMenu.tsx");

beforeAll(() => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
    Element.prototype.scrollIntoView = () => {};
    window.scrollTo = () => {};
});
afterEach(cleanup);

const category = (id: string, name: string, sortOrder: number) =>
    ({ id, menuId: "m1", name, sortOrder, items: [{ id: `${id}-i`, name: `${name} dish`, price: 100, status: "AVAILABLE", featured: true }] });

function open(menuPalette?: string | null) {
    menuData.value = {
        business: { id: "biz-1", name: "Abol Cafe", open24_7: true, hours: [], ...(menuPalette === undefined ? {} : { menuPalette }) },
        menus: [{ id: "m1", name: "Lunch", currency: "ETB", categories: [category("mains", "Mains", 0), category("drinks", "Drinks", 1)] }],
        loading: false, error: "", notFound: false,
    };
    return render(
        <ToastProvider><MemoryRouter initialEntries={["/biz-1/menu"]}><Routes><Route path="/:tenantSlug/menu" element={<CustomerMenu />} /></Routes></MemoryRouter></ToastProvider>
    ).container;
}
const themed = () => document.querySelectorAll("[data-menu-palette]");
const html = (c: HTMLElement) => c.innerHTML.replace(/_r_\w+_|:r\w+:/g, "id"); // React's generated ids

describe("guest menu palette", () => {
    it("uses the published palette", () => {
        open("coffee-house");
        expect(themed()).toHaveLength(1);
        expect((themed()[0] as HTMLElement).style.getPropertyValue("--mp-brand")).toBe("#6F4E37");
        expect(themed()[0].contains(screen.getByRole("heading", { name: "Mains" }))).toBe(true);
    });

    it("is the same page for Classic, no palette and an unknown name", () => {
        const today = html(open());
        cleanup();
        expect(today).not.toContain("--mp-");
        for (const name of ["classic", null, "midnight"]) {
            expect(html(open(name)), String(name)).toBe(today);
            expect(themed()).toHaveLength(0);
            cleanup();
        }
    });

    it("tells screen readers which one category is selected", () => {
        open();
        const current = () => [...document.querySelectorAll("[aria-current]")].map((e) => [e.textContent, e.getAttribute("aria-current")]);
        expect(current()).toEqual([["All", "true"]]);
        fireEvent.click(screen.getByRole("button", { name: "Drinks" }));
        expect(current()).toEqual([["Drinks", "true"]]);
    });
});
