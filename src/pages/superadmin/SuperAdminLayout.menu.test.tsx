// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// AGF-S2-50: the portal's frame. The links are grouped by topic, the account card shows who is signed in, and on small screens
// the sidebar is a menu that opens and closes with the keyboard too. Layout and sizes are checked in the browser (J48).

const me = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({ ...(await orig<typeof import("../../api/adminApi")>()), adminApi: { me, exceptionSummary: () => Promise.resolve({ data: { unresolved: 0, open: 0, escalated: 0, autoHandling: 0, overdue: 0 } }) } }));

const { default: SuperAdminLayout } = await import("./SuperAdminLayout.tsx");
const { ADMIN_TOKEN_KEY } = await import("../../api/adminApi");

beforeEach(() => {
    localStorage.setItem(ADMIN_TOKEN_KEY, "admin-token");
    me.mockReset();
    me.mockResolvedValue({ data: { id: "a1", email: "root@admin.test", fullName: "Sara Admin", role: "ADMIN" } });
});
afterEach(() => { cleanup(); localStorage.clear(); });

async function renderPortal() {
    render(
        <MemoryRouter initialEntries={["/super-admin"]}>
            <Routes>
                <Route path="/super-admin" element={<SuperAdminLayout />}>
                    <Route index element={<p>Overview page</p>} />
                    <Route path="audit" element={<p>Audit page</p>} />
                </Route>
            </Routes>
        </MemoryRouter>
    );
    await screen.findByText("Overview page");
}
const menuButton = () => screen.getByRole("button", { name: "Open menu", hidden: true });
const isOpen = () => menuButton().getAttribute("aria-expanded") === "true";
const page = () => screen.getByRole("main", { hidden: true });

describe("Super Admin frame", () => {
    it("groups the eleven links by topic and marks the current page", async () => {
        await renderPortal();
        const nav = screen.getByRole("navigation", { name: "Super Admin" });
        const links = (within_: HTMLElement) => within(within_).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
        expect(links(within(nav).getByRole("list", { name: "Restaurants" }))).toEqual([["Subscriptions", "/super-admin/subscriptions"], ["Plan requests", "/super-admin/plan-requests"]]);
        expect(links(within(nav).getByRole("list", { name: "Revenue" }))).toEqual([["Monetization", "/super-admin/monetization"], ["Prices", "/super-admin/prices"], ["Exceptions", "/super-admin/exceptions"]]);
        expect(links(within(nav).getByRole("list", { name: "Advertising" }))).toEqual([["Agafari ads", "/super-admin/ads"], ["Restaurant ads", "/super-admin/restaurant-ads"]]);
        expect(links(within(nav).getByRole("list", { name: "Control" }))).toEqual([["Publishing gate", "/super-admin/publishing-gate"], ["Menu colors", "/super-admin/menu-colors"], ["Audit log", "/super-admin/audit"]]);
        expect(within(nav).getAllByRole("link")).toHaveLength(11);
        expect(nav.querySelectorAll("[aria-current=page]")).toHaveLength(1);
        expect(nav.querySelector("[aria-current=page]")!.textContent).toBe("Overview");
    });

    it("shows the administrator's name and email", async () => {
        await renderPortal();
        expect(screen.getByText("Sara Admin")).toBeTruthy();
        expect(screen.getByText("root@admin.test")).toBeTruthy();
    });

    it("an account without a name shows Super Admin", async () => {
        me.mockResolvedValue({ data: { id: "a1", email: "root@admin.test", fullName: null, role: "ADMIN" } });
        await renderPortal();
        expect(screen.getByTestId("admin-name").textContent).toBe("Super Admin");
    });

    it("opens the menu, moves the focus into it and keeps the page behind out of reach", async () => {
        await renderPortal();
        expect(isOpen()).toBe(false);
        fireEvent.click(menuButton());
        expect(isOpen()).toBe(true);
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close menu" }));
        expect(page().closest("[inert]")).toBeTruthy();
    });

    it.each([
        ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
        ["the close button", () => fireEvent.click(screen.getByRole("button", { name: "Close menu" }))],
        ["a tap outside", () => fireEvent.click(document.querySelector(".sa-shade")!)],
    ])("%s closes the menu and returns to the menu button", async (_way, close) => {
        await renderPortal();
        fireEvent.click(menuButton());
        close();
        expect(isOpen()).toBe(false);
        expect(page().closest("[inert]")).toBeNull();
        expect(document.activeElement).toBe(menuButton());
    });

    it("choosing a page closes the menu and moves the focus to the page", async () => {
        await renderPortal();
        fireEvent.click(menuButton());
        fireEvent.click(screen.getByRole("link", { name: "Audit log" }));
        expect(await screen.findByText("Audit page")).toBeTruthy();
        expect(isOpen()).toBe(false);
        await waitFor(() => expect(document.activeElement).toBe(page()));
    });

    it("leaves the focus alone when the menu wasn't open", async () => {
        await renderPortal();
        expect(document.activeElement).toBe(document.body);
        const link = screen.getByRole("link", { name: "Audit log" });
        link.focus();
        fireEvent.click(link);
        expect(await screen.findByText("Audit page")).toBeTruthy();
        expect(document.activeElement).toBe(link);
    });
});
