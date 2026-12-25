// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

// AGF-S2-55: the approved sidebar. It names the restaurant, Settings opens the Account page, and on phones it is a menu that
// opens and closes with the keyboard too. Layout, scrolling and sizes are checked in the browser (J47).

vi.mock("../../api/restaurantAdsApi", () => ({ default: { list: () => Promise.resolve({ data: { canManage: false, nonArchivedCount: 0, ads: [] } }) } }));
vi.mock("../../api/planApi", () => ({ default: { get: () => Promise.resolve({ data: { visible: false } }) } }));
const auth = vi.hoisted(() => ({ user: {} as { fullName?: string; email: string }, business: { id: "own-biz", name: "Abol Café" }, logout: vi.fn() }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => auth }));

const { default: AdminLayout } = await import("./AdminLayout.tsx");

beforeEach(() => { auth.user = { fullName: "sara Bekele", email: "owner@example.com" }; auth.logout.mockReset(); });
afterEach(cleanup);

function renderAt(path = "/own-biz/admin/menus") {
    render(
        <MemoryRouter initialEntries={[path]}>
            <Routes>
                <Route path="/:tenantSlug/admin" element={<AdminLayout />}>
                    <Route path="menus" element={<p>Menus page</p>} />
                    <Route path="specials" element={<p>Specials page</p>} />
                    <Route path="account" element={<p>Account page</p>} />
                </Route>
            </Routes>
        </MemoryRouter>
    );
}
const sidebar = () => within(screen.getByRole("complementary", { hidden: true }));
const settings = () => sidebar().getByRole("link", { name: "Settings" });
const profile = () => sidebar().getByRole("button", { name: /owner@example\.com/ });
const menuButton = () => screen.getByRole("button", { name: "Open menu", hidden: true });
const isOpen = () => menuButton().getAttribute("aria-expanded") === "true";
const page = () => screen.getByRole("main", { hidden: true });

describe("the owner's sidebar", () => {
    it("names Agafari, the restaurant and the workspace, and no longer says Venue", () => {
        renderAt();
        expect(sidebar().getByText("AGAFARI")).toBeTruthy();
        expect(sidebar().getByRole("heading", { level: 1, name: "Abol Café" })).toBeTruthy();
        expect(sidebar().getByText("Restaurant workspace")).toBeTruthy();
        expect(screen.queryByText("Venue")).toBeNull();
    });

    it("Settings opens the Account page and is current there; Help & feedback waits for a destination", async () => {
        renderAt();
        expect(settings().getAttribute("aria-current")).toBeNull();
        expect(sidebar().queryByText("Help & feedback")).toBeNull();
        fireEvent.click(settings());
        expect(await screen.findByText("Account page")).toBeTruthy();
        expect(settings().getAttribute("aria-current")).toBe("page");
        expect(sidebar().getByRole("link", { name: "Menus" }).getAttribute("aria-current")).toBeNull();
    });

    it("the avatar shows the owner's own first letter, or the email's when no name is stored", () => {
        renderAt();
        expect(profile().querySelector("[aria-hidden=true]")!.textContent).toBe("S");
        cleanup();
        auth.user = { email: "owner@example.com" };
        renderAt();
        expect(profile().querySelector("[aria-hidden=true]")!.textContent).toBe("O");
    });

    it("the profile menu says whether it is open; Escape and a click elsewhere close it", () => {
        renderAt();
        expect(profile().getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(profile());
        expect(profile().getAttribute("aria-expanded")).toBe("true");
        fireEvent.keyDown(sidebar().getByRole("button", { name: "Sign out" }), { key: "Escape" });
        expect(profile().getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(profile());
        expect(sidebar().queryByRole("button", { name: "Sign out" })).toBeNull();
        fireEvent.click(profile());
        fireEvent.mouseDown(page());
        expect(profile().getAttribute("aria-expanded")).toBe("false");
    });

    it("the profile menu still opens the account and signs out", async () => {
        renderAt();
        fireEvent.click(profile());
        fireEvent.click(sidebar().getByRole("link", { name: "Account" }));
        expect(await screen.findByText("Account page")).toBeTruthy();
        expect(profile().getAttribute("aria-expanded")).toBe("false");
        fireEvent.click(profile());
        fireEvent.click(sidebar().getByRole("button", { name: "Sign out" }));
        expect(auth.logout).toHaveBeenCalledTimes(1);
    });
});

describe("the owner's phone menu", () => {
    it("opens, moves the focus into it and keeps the page behind out of reach", () => {
        renderAt();
        expect(isOpen()).toBe(false);
        fireEvent.click(menuButton());
        expect(isOpen()).toBe(true);
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close menu" }));
        expect(page().closest("[inert]")).toBeTruthy();
    });

    it.each([
        ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
        ["the close button", () => fireEvent.click(screen.getByRole("button", { name: "Close menu" }))],
        ["a tap outside", () => fireEvent.click(document.querySelector(".os-shade")!)],
    ])("%s closes it and returns to the menu button", (_way, close) => {
        renderAt();
        fireEvent.click(menuButton());
        close();
        expect(isOpen()).toBe(false);
        expect(page().closest("[inert]")).toBeNull();
        expect(document.activeElement).toBe(menuButton());
    });

    it("Escape closes the profile menu first, then the phone menu", () => {
        renderAt();
        fireEvent.click(menuButton());
        fireEvent.click(profile());
        fireEvent.keyDown(document, { key: "Escape" });
        expect(profile().getAttribute("aria-expanded")).toBe("false");
        expect(isOpen()).toBe(true);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(isOpen()).toBe(false);
    });

    it.each([
        ["Specials", "Specials page", () => fireEvent.click(sidebar().getByRole("link", { name: "Specials" }))],
        ["Settings", "Account page", () => fireEvent.click(settings())],
        ["Account", "Account page", () => { fireEvent.click(profile()); fireEvent.click(sidebar().getByRole("link", { name: "Account" })); }],
    ])("choosing %s closes it and moves the focus to the page", async (_name, text, choose) => {
        renderAt();
        fireEvent.click(menuButton());
        choose();
        expect(await screen.findByText(text)).toBeTruthy();
        expect(isOpen()).toBe(false);
        await waitFor(() => expect(document.activeElement).toBe(page()));
    });

    it("leaves the focus alone when a page is chosen in the sidebar", async () => {
        renderAt();
        const link = sidebar().getByRole("link", { name: "Specials" });
        link.focus();
        fireEvent.click(link);
        expect(await screen.findByText("Specials page")).toBeTruthy();
        expect(document.activeElement).toBe(link);
    });
});
