import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { BUSINESS_ID, OWNER_EMAIL, guestMenuPath, guestPage, headerColors, ownerPassword, signIn } from "./support/owner";
import { settledAxe } from "./support/axe";

// AGF-S2-41 J41: an owner tries, publishes and restores menu palettes, and every palette is checked for guests at five
// widths. Runs in the ads project's demo backend (8082), the only one that releases menu palettes; J42 covers "not released".
// AGF-S2-62 J59: there the Super Admin turns them on, off and on again first. Real backend, no stubs. The specials are deleted and Agafari Classic is restored at the end.

const WIDTHS = [320, 375, 390, 768, 1024, 1440];
const DISH = "Doro Wat"; // a seeded Chef's Pick with an allergen, on special here
const PALETTES: Record<string, { brand: string; page: string; header: string }> = {
    classic: { brand: "rgb(4, 120, 87)", page: "rgb(255, 255, 255)", header: "rgb(255, 255, 255)" },
    "coffee-house": { brand: "rgb(111, 78, 55)", page: "rgb(250, 246, 241)", header: "rgb(243, 234, 225)" },
    berbere: { brand: "rgb(160, 65, 13)", page: "rgb(255, 247, 242)", header: "rgb(251, 235, 228)" },
    "blue-nile": { brand: "rgb(30, 58, 138)", page: "rgb(242, 245, 252)", header: "rgb(230, 236, 250)" },
    honey: { brand: "rgb(138, 90, 0)", page: "rgb(247, 241, 227)", header: "rgb(246, 235, 207)" },
    jacaranda: { brand: "rgb(126, 47, 134)", page: "rgb(250, 244, 251)", header: "rgb(246, 232, 247)" },
};
const settingPath = `/api/business/${BUSINESS_ID}/menu-palette`;
const created: string[] = [];

async function ownerHeaders(request: APIRequestContext) {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    expect(login.status()).toBe(200);
    return { Authorization: `Bearer ${(await login.json()).token as string}` };
}

async function publish(request: APIRequestContext, palette: string) {
    const headers = await ownerHeaders(request);
    const { rowVersion } = await (await request.get(settingPath, { headers })).json();
    expect((await request.put(settingPath, { headers, data: { palette, rowVersion } })).status(), `publish ${palette}`).toBe(200);
}

/** The Super Admin's switch. One sign-in for the whole file, because sign-ins are limited. */
const switchPath = "/api/admin/menu-colors";
let adminToken = "";
async function turnColors(request: APIRequestContext, enabled: boolean) {
    if (!adminToken) {
        const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
        if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
        const login = await request.post("/api/admin/auth/login", { data: { email, password } });
        expect(login.status()).toBe(200);
        adminToken = (await login.json()).token as string;
    }
    const headers = { Authorization: `Bearer ${adminToken}` };
    const { rowVersion } = await (await request.get(switchPath, { headers })).json();
    expect((await request.put(switchPath, { headers, data: { enabled, rowVersion } })).status(), `menu colors ${enabled}`).toBe(200);
}

type Named = { id?: string; name?: string; price?: number; items?: unknown };
function find(node: unknown, matches: (n: Named) => boolean): Named | undefined {
    if (node === null || typeof node !== "object") return undefined;
    if (!Array.isArray(node) && matches(node as Named)) return node as Named;
    for (const child of Object.values(node)) {
        const hit = find(child, matches);
        if (hit) return hit;
    }
    return undefined;
}

/** Colors fade when they change, so they are read until they match. */
const expectBackground = (page: Page, selector: string, color: string, what: string) => expect.poll(() =>
    page.locator(selector).first().evaluate((e) => getComputedStyle(e).backgroundColor), what).toBe(color);
const selectedTab = "[data-cat-tab][aria-current=true]";
const guestRoot = "[data-guest-page]";

async function openMenu(page: Page) {
    await page.goto(guestMenuPath);
    await expect(page.getByRole("region", { name: "Specials" })).toBeVisible();
}

async function expectAccessible(page: Page, what: string) {
    const { violations } = await (await settledAxe(page)).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" ; ")}`), what).toEqual([]);
}

/** Meanings no palette may change (AC16): color and background of each, as shown. */
const fixedColors = (page: Page) => page.evaluate(() => {
    const look = (e?: Element | null) => { if (!e) return "missing"; const s = getComputedStyle(e); return `${s.color} on ${s.backgroundColor}`; };
    const byText = (text: RegExp) => Array.from(document.querySelectorAll("main span, main h3")).find((e) => e.children.length === 0 && text.test(e.textContent ?? ""));
    return {
        special: look(byText(/^special/i)), soldOut: look(byText(/^sold out$/i)), allergens: look(byText(/^Allergens$/)),
        open: look(document.querySelector('section[aria-label="Restaurant information"] span.font-semibold')),
        menuDot: look(document.querySelector('button[aria-label="Select menu category"] > span')),
    };
});

test.beforeAll(async ({ request }) => {
    const menu = await (await request.get(`/venue${guestMenuPath}`)).json();
    const headers = await ownerHeaders(request);
    const dish = find(menu, (n) => n.name === DISH && n.price !== undefined)!;
    const drinks = find(menu, (n) => /Drinks/.test(n.name ?? "") && Array.isArray(n.items))!;
    for (const [path, data] of [["/api/specials", { menuItemId: dish.id, specialPrice: dish.price! - 50, note: "Today only" }],
        ["/api/category-specials", { categoryId: drinks.id, discountPercent: 10 }]] as const) {
        const response = await request.post(path, { headers, data });
        expect(response.status(), `POST ${path}`).toBe(201);
        created.push(`${path}/${(await response.json()).id}`);
    }
});

test.afterAll(async ({ request }) => {
    const headers = await ownerHeaders(request);
    for (const path of created.splice(0)) expect((await request.delete(path, { headers })).ok(), `DELETE ${path}`).toBe(true);
    await turnColors(request, true);
    await publish(request, "classic");
});

test.describe("J59 the Super Admin's menu colors switch", () => {
    test("turning colors on, off and on again works at once, and the owner's choice is kept", async ({ page, browser, request }) => {
        await turnColors(request, false);
        const guest = await guestPage(browser);
        const headers = await ownerHeaders(request);
        const card = page.getByRole("region", { name: "For all restaurants" }), dialog = page.getByRole("dialog");
        const turn = async (to: "on" | "off") => {
            const button = card.getByRole("button", { name: /^Turn/ });
            await button.focus();
            await page.keyboard.press("Enter");
            await expect(dialog).toHaveAttribute("aria-label", `Turn ${to} menu colors?`);
            await dialog.getByRole("button", { name: `Turn ${to}` }).press("Enter");
            await expect(page.getByRole("status")).toHaveText(`Menu colors are now ${to}.`);
            await expect(button).toBeFocused();
        };
        await page.goto("/super-admin/login");
        await page.evaluate((token) => localStorage.setItem("adminToken", token), adminToken);
        await page.goto("/super-admin");
        await page.getByRole("link", { name: "Menu colors" }).click();
        await expect(card).toContainText("Off");
        expect((await request.put(settingPath, { headers, data: { palette: "honey", rowVersion: null } })).status(), "refused while off").toBe(409);

        await turn("on");
        await publish(request, "honey");
        await openMenu(guest);
        await expectBackground(guest, selectedTab, PALETTES.honey.brand, "guests see the published colors");

        await page.reload();
        await expect(card).toContainText("Restaurants with their own colors1");
        for (const width of [1440, 1024, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBeLessThanOrEqual(0);
            await expectAccessible(page, `switch at ${width}`);
            await card.getByRole("button", { name: "Turn off" }).click();
            await expect(dialog).toContainText("1 restaurant has its own colors. The choice is kept");
            await expectAccessible(page, `confirmation at ${width}`);
            await dialog.getByRole("button", { name: "Cancel" }).click();
        }
        await turn("off");
        await guest.reload();
        await expectBackground(guest, selectedTab, PALETTES.classic.brand, "all menus are Classic");
        await expect(guest.locator("[data-menu-palette]")).toHaveCount(0);

        await turnColors(request, true); // another admin, meanwhile
        await turnColors(request, false);
        await card.getByRole("button", { name: "Turn on" }).click();
        await dialog.getByRole("button", { name: "Turn on" }).click();
        await expect(page.getByRole("alert")).toHaveText("Another admin changed this setting. Menu colors are off. Check below and try again if needed.");
        await turn("on");
        await guest.reload();
        await expectBackground(guest, selectedTab, PALETTES.honey.brand, "the choice is back");

        await page.setViewportSize({ width: 1440, height: 900 });
        await page.getByRole("link", { name: "Audit log" }).click();
        await expect(page.getByText("Menu colors changed").first()).toBeVisible();
    });
});

test.describe("J41 menu palettes", () => {
    test.beforeAll(({ request }) => turnColors(request, true));

    test("the owner tries a palette, publishes it for every menu, and restores Agafari Classic", async ({ page, browser, request }) => {
        const guest = await guestPage(browser);
        await guest.setViewportSize({ width: 375, height: 812 });
        await publish(request, "classic");

        await page.setViewportSize({ width: 375, height: 812 });
        await signIn(page);
        await expect(page).toHaveURL(/\/admin/);
        await page.goto(`/${BUSINESS_ID}/admin/account`);
        await expect(page.getByText("All your menus use Agafari Classic.")).toBeVisible();
        await page.getByRole("link", { name: "Change menu colors" }).click();
        const panel = page.getByRole("region", { name: "Menu colors" });
        await expect(panel.getByRole("radio")).toHaveCount(6);
        await expectAccessible(page, "the preview with the colors open");

        // by keyboard: the panel has focus; Tab reaches the choices and arrow keys change them
        await expect(panel.getByRole("heading", { name: "Menu colors" })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(panel.getByRole("radio", { name: "Agafari Classic, published" })).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await expect(panel.getByRole("radio", { name: "Berbere" })).toBeChecked();
        await expectBackground(page, selectedTab, PALETTES.berbere.brand, "the preview shows the choice");
        const add = page.getByRole("button", { name: "Adding is off in preview" }).first();
        await expect(add).toBeDisabled();
        await expect.poll(() => add.evaluate((e) => getComputedStyle(e).backgroundColor), "the add button shows its color").toBe(PALETTES.berbere.brand);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

        await openMenu(guest);
        await expect(guest.locator("[data-menu-palette]"), "guests see nothing before Publish").toHaveCount(0);
        await expectBackground(guest, selectedTab, PALETTES.classic.brand, "still Classic");

        // leaving with an unpublished choice asks first
        page.once("dialog", (d) => { expect(d.message()).toBe("Leave without publishing? Your menus keep Agafari Classic."); void d.dismiss(); });
        await page.getByRole("link", { name: "Back to menu" }).click();
        await expect(panel).toBeVisible();

        await panel.getByRole("button", { name: "Publish colors" }).click();
        await expect(panel.getByText("Published. Your menus now use Berbere.")).toBeVisible();
        await guest.reload();
        await expectBackground(guest, selectedTab, PALETTES.berbere.brand, "guests see the published palette");
        await guest.getByRole("link", { name: DISH }).first().click();
        await expect(guest.getByRole("heading", { level: 1, name: DISH })).toBeVisible();
        await expectBackground(guest, guestRoot, PALETTES.berbere.page, "the dish page too");

        // another tab publishes; this one can't overwrite it unknowingly
        await publish(request, "honey");
        await panel.getByRole("radio", { name: "Jacaranda" }).check({ force: true });
        await panel.getByRole("button", { name: "Publish colors" }).click();
        await expect(panel.getByRole("alert")).toHaveText("The colors were changed in another tab or device. Your menus now use Honey. Publish again to replace it.");
        await guest.goto(guestMenuPath);
        await expectBackground(guest, selectedTab, PALETTES.honey.brand, "the other tab's choice stays");

        await panel.getByRole("button", { name: "Restore Agafari Classic" }).click();
        await expect(panel.getByText("Published. Your menus now use Agafari Classic.")).toBeVisible();
        await openMenu(guest);
        await expectBackground(guest, selectedTab, PALETTES.classic.brand, "Classic again");
        await expect(guest.locator("[data-menu-palette]")).toHaveCount(0);
        await guest.context().close();
    });

    for (const width of WIDTHS) {
        test(`every palette at ${width}px: colors, contrast, fixed meanings and no sideways scrolling`, async ({ browser, request }) => {
            test.setTimeout(120_000);
            const guest = await guestPage(browser);
            await guest.setViewportSize({ width, height: 900 });
            const meanings: Record<string, unknown> = {};
            for (const [palette, expected] of Object.entries(PALETTES)) {
                await publish(request, palette);
                await openMenu(guest);
                const what = `${palette} at ${width}px`;
                const fits = async (where: string) => expect(await guest.evaluate(() => document.documentElement.scrollWidth), `${what}, ${where}`).toBeLessThanOrEqual(width);
                await expectBackground(guest, selectedTab, expected.brand, what);
                await expectBackground(guest, guestRoot, expected.page, what);
                // AGF-S2-43: header and restaurant information in the soft color; Classic keeps white and gray
                await expect.poll(() => headerColors(guest), `${what}, header`).toEqual([expected.header, expected.header, palette === "classic" ? "rgb(249, 250, 251)" : expected.header]);
                await fits("menu");
                await expectAccessible(guest, `${what}, menu`);
                const onMenu = await fixedColors(guest);

                await guest.getByRole("link", { name: DISH }).first().click();
                await expect(guest.getByRole("heading", { level: 1, name: DISH })).toBeVisible();
                await fits("dish");
                await expectAccessible(guest, `${what}, dish`);
                meanings[palette] = { onMenu, onDish: await fixedColors(guest) };
            }
            expect(JSON.stringify(meanings.classic)).toMatch(/"special":"rgb.*"soldOut":"rgb.*"allergens":"rgb/); // really found
            for (const palette of Object.keys(PALETTES)) expect(meanings[palette], `${palette} keeps every fixed color`).toEqual(meanings.classic);
            await guest.context().close();
        });
    }

    // AGF-S2-45, S2-46: Classic uses its own green; the button is darker while hovered
    test("a dish that isn't on the menu: its page follows the palette", async ({ browser, request }) => {
        const NOT_FOUND: Record<string, [string, string]> = {
            classic: [PALETTES.classic.brand, "rgb(6, 95, 70)"],
            "coffee-house": [PALETTES["coffee-house"].brand, "rgb(87, 61, 43)"],
            berbere: [PALETTES.berbere.brand, "rgb(128, 52, 10)"],
            "blue-nile": [PALETTES["blue-nile"].brand, "rgb(23, 44, 105)"],
            honey: [PALETTES.honey.brand, "rgb(110, 72, 0)"],
            jacaranda: [PALETTES.jacaranda.brand, "rgb(100, 35, 105)"],
        };
        const guest = await guestPage(browser);
        await guest.setViewportSize({ width: 390, height: 844 });
        for (const [palette, [color, hovered]] of Object.entries(NOT_FOUND)) {
            await publish(request, palette);
            await guest.goto(`${guestMenuPath}/item/00000000-0000-4000-8000-00000000dead`);
            const heading = guest.getByRole("heading", { level: 1, name: "This dish isn't on the menu right now" });
            await expect(heading, palette).toBeFocused(); // announced by screen readers
            const back = guest.getByRole("link", { name: "Back to the menu" });
            const style = (what: "color" | "backgroundColor" | "outlineColor", of = back) => () => of.evaluate((e, key) => getComputedStyle(e)[key], what);
            await expect.poll(style("backgroundColor"), `${palette}, button`).toBe(color);
            await expect.poll(style("color", guest.getByText("AGAFARI MENU")), `${palette}, label`).toBe(color);
            await expect.poll(style("outlineColor", heading), `${palette}, no box around the heading`).toBe("rgba(0, 0, 0, 0)");
            await expectAccessible(guest, `${palette}, dish not found`);
            await back.hover();
            await expect.poll(style("backgroundColor"), `${palette}, button hovered`).toBe(hovered);
            await guest.mouse.move(0, 0);
            await back.focus();
            await guest.keyboard.press("Shift+Tab");
            await guest.keyboard.press("Tab");
            await expect(back).toBeFocused();
            if (palette === "classic") await expect.poll(() => back.evaluate((e) => getComputedStyle(e).boxShadow), "Classic, green ring around the focused button").toContain("rgb(4, 120, 87) 0px 0px 0px 4px");
            else await expect.poll(style("outlineColor"), `${palette}, button focused`).toBe("rgb(17, 24, 39)");
        }
        await guest.context().close();
    });

    test("Amharic, keyboard focus, search, filters and the guest's list work in a preset", async ({ browser, request }) => {
        await publish(request, "honey");
        for (const width of [320, 375]) {
            const guest = await amharicGuest(browser, width);
            await guest.goto(guestMenuPath);
            await expect(guest.getByRole("heading", { name: "ዶሮ ወጥ" }).first()).toBeVisible();
            expect(await guest.evaluate(() => document.documentElement.scrollWidth), `Amharic at ${width}px`).toBeLessThanOrEqual(width);
            await expectAccessible(guest, `Amharic at ${width}px`);

            // every control reached with Tab has the dark outline
            for (let i = 0; i < 12; i++) {
                await guest.keyboard.press("Tab");
                const outline = await guest.evaluate(() => { const s = getComputedStyle(document.activeElement!); return `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`; });
                expect(outline, `Tab ${i + 1}`).toBe("solid 2px rgb(17, 24, 39)");
            }

            const filter = guest.getByRole("group", { name: "Dietary filters" }).getByRole("button").first();
            await filter.click();
            await expect(filter).toHaveAttribute("aria-pressed", "true");
            await guest.mouse.move(0, 0); // not hovering
            await expect.poll(() => filter.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(PALETTES.honey.brand);
            await filter.click();
            await guest.getByRole("button", { name: "Search menu" }).click();
            await guest.getByLabel("Search menu items").fill("zzzz");
            await expect(guest.getByText('No items match "zzzz"')).toBeVisible();
            await expectAccessible(guest, "no results");
            await guest.getByRole("button", { name: "Clear search", exact: true }).click();
            await guest.getByRole("button", { name: /^Add / }).first().click();
            await guest.getByRole("button", { name: "View order" }).click();
            await expect(guest.getByRole("dialog", { name: "Waiter List" })).toBeVisible();
            await expect(guest.locator(".animate-toast")).toHaveCount(0, { timeout: 5_000 });
            await expectAccessible(guest, "the guest's list");
            await guest.context().close();
        }
    });
});

async function amharicGuest(browser: Browser, width: number): Promise<Page> {
    const guest = await guestPage(browser);
    await guest.setViewportSize({ width, height: 812 });
    await guest.addInitScript(() => localStorage.setItem("agafari:guest-language", JSON.stringify("am")));
    return guest;
}
