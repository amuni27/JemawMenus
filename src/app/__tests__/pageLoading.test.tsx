// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

// AGF-S2-40 (AC5–AC7): owner and admin pages arrive when opened. While one is on its way there is a loading message (the side
// menu stays), and one that can't be loaded shows the Reload screen. The guest menu never waits.

const gate = vi.hoisted(() => {
    let open = () => {};
    const opened = new Promise<void>((resolve) => { open = resolve; });
    return { opened, open: () => open() };
});
const auth = vi.hoisted(() => ({ ready: true, isAuthenticated: true, endReason: null, user: { fullName: "Owner" }, business: { id: "biz-1", name: "Cafe" }, logout: () => {} }));
const layoutLoaded = vi.hoisted(() => vi.fn());

vi.mock("../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../api/restaurantAdsApi", () => ({ default: { list: () => new Promise(() => {}) } }));
vi.mock("../../api/planApi", () => ({ default: { get: () => new Promise(() => {}) } }));
vi.mock("../../components/auth/EmailVerificationBanner", () => ({ default: () => null }));
vi.mock("../../components/layout/AdminLayout.tsx", async (original) => { layoutLoaded(); return original(); });
vi.mock("../../pages/customer/CustomerMenu.tsx", () => ({ default: () => <p>Guest menu page</p> }));
vi.mock("../../pages/admin/Dashboard", async () => { await gate.opened; return { default: () => <p>Dashboard page</p> }; });
vi.mock("../../pages/admin/SpecialsPage.tsx", () => { throw new Error("Failed to fetch dynamically imported module"); });
vi.mock("../../pages/public/Login", () => ({ default: () => <p>Login page</p> }));

const { routes } = await import("../routes.tsx");

function renderAt(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(<RouterProvider router={router} />);
    return router;
}

beforeEach(() => { auth.isAuthenticated = true; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("pages that load when opened (AGF-S2-40)", () => {
    it("shows the guest menu at once, without a loading message", () => {
        renderAt("/biz-1/menu");
        expect(screen.getByText("Guest menu page")).toBeTruthy(); // no waiting: it is in the first download
        expect(screen.queryByText("Loading…")).toBeNull();
    });

    it("sends a signed-out visitor to login without loading the owner area", async () => {
        auth.isAuthenticated = false;
        const router = renderAt("/biz-1/admin/specials");
        expect(await screen.findByText("Login page")).toBeTruthy();
        expect(router.state.location.pathname).toBe("/auth/login");
        expect(new URLSearchParams(router.state.location.search).get("next")).toBe("/biz-1/admin/specials");
        expect(layoutLoaded).not.toHaveBeenCalled();
    });

    it("keeps the side menu and says Loading while an owner page is on its way", async () => {
        renderAt("/biz-1/admin");
        expect(await screen.findByRole("link", { name: /Menus/ }, { timeout: 5000 })).toBeTruthy();
        expect(screen.getByText("Loading…").getAttribute("role")).toBe("status");
        expect(screen.queryByText("Dashboard page")).toBeNull();

        await act(async () => { gate.open(); });
        expect(await screen.findByText("Dashboard page")).toBeTruthy();
        expect(screen.queryByText("Loading…")).toBeNull();
    });

    it("shows the Reload screen when a page can't be loaded, without technical details", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        renderAt("/biz-1/admin/specials");
        expect(await screen.findByRole("heading", { name: "Something went wrong" }, { timeout: 5000 })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
        expect(document.body.textContent).not.toMatch(/dynamically|fetch|module/i);
    });
});
