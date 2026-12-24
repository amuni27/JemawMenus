import { expect, test } from "@playwright/test";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, guestMenuPath, ownerPassword } from "./support/owner";

// AGF-S2-41 J42: with menu palettes off (the default), owners see no color choice, publishing is refused and the guest
// response has no palette. Smoke project's backend, which leaves the switch at its default.

test.use({ storageState: AUTH_FILE });

test("J42 menu palettes are off by default", async ({ page, request }) => {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    const headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
    const path = `/api/business/${BUSINESS_ID}/menu-palette`;
    expect(await (await request.get(path, { headers })).json()).toEqual({ enabled: false, palette: "classic", rowVersion: null });
    expect((await request.put(path, { headers, data: { palette: "honey", rowVersion: null } })).status()).toBe(409);
    const menu = await (await request.get(`/venue${guestMenuPath}`)).json();
    expect(menu.business).not.toHaveProperty("menuPalette");

    const setting = () => page.waitForResponse((r) => new URL(r.url()).pathname === path);
    for (const url of [`/${BUSINESS_ID}/admin/account`, `/${BUSINESS_ID}/admin/menus/${menu.menus[0].id}`, `/${BUSINESS_ID}/admin/menus/${menu.menus[0].id}/preview?colors=1`]) {
        const answered = setting();
        await page.goto(url);
        await answered;
        await expect(page.getByRole("heading").first()).toBeVisible();
        await expect(page.getByText(/menu colors/i), url).toHaveCount(0);
    }
    await expect(page.locator("[data-menu-palette], [data-choosing-colors]")).toHaveCount(0);
});
