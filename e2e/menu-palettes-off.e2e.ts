import { expect, test } from "@playwright/test";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, guestMenuPath, guestPage, ownerPassword } from "./support/owner";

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

// AGF-S2-46: Classic's green on a dish's 404 only; pages without a known restaurant keep the Agafari rose
test("J42 with palettes off, a dish that isn't on the menu is shown in Classic's green", async ({ browser }) => {
    const guest = await guestPage(browser);
    const color = (name: string) => guest.getByRole("link", { name }).evaluate((e) => getComputedStyle(e).backgroundColor);
    await guest.goto(`${guestMenuPath}/item/00000000-0000-4000-8000-00000000dead`);
    await expect(guest.getByRole("heading", { level: 1, name: "This dish isn't on the menu right now" })).toBeVisible();
    await expect(guest.locator("[data-menu-palette]")).toHaveCount(0);
    expect(await color("Back to the menu")).toBe("rgb(4, 120, 87)");
    expect(await guest.getByText("AGAFARI MENU").evaluate((e) => getComputedStyle(e).color)).toBe("rgb(4, 120, 87)");

    await guest.goto("/00000000-0000-4000-8000-00000000dead/menu");
    await expect(guest.getByRole("heading", { level: 1, name: "We can't find this restaurant's menu" })).toBeVisible();
    expect(await color("Go to the Agafari home page")).toBe("rgb(225, 29, 72)");
    await guest.context().close();
});
