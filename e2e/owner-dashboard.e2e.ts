import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-59 J56: the owner dashboard in the approved design (Concept B+). "Back in stock" and Undo run against the real backend,
// also when a colleague changes the dish meanwhile. No answer is replaced, so the charts show today only: longer histories are in
// dashboardData.test.ts, lost answers in dishChange.test.ts. Browser zoom of 200% halves the window: 1440 × 900 becomes 720 × 450.

const HOME = `/${BUSINESS_ID}/admin`;
const SIZES = [[320, 640], [390, 844], [767, 900], [768, 1024], [1023, 768], [1024, 768], [1200, 800], [1440, 900], [1920, 1080], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const MENU = uniqueName("Late lunch"), DISH = uniqueName("Ayib"), OTHER = uniqueName("Traditional slow-cooked Doro Wat with homemade cheese and two kinds of injera");
let headers: Record<string, string> = {};
let menuId = "", dishId = "", otherId = "", categoryId = "";

const rowOf = (page: Page, name: string) => page.locator(".db-outs > li").filter({ hasText: name });
const button = (page: Page, name: string, label: string) => rowOf(page, name).getByRole("button", { name: label });
const axe = async (page: Page) => (await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
const outside = (page: Page) => page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ...Array.from(document.querySelectorAll(".db-page :is(a, button, summary, p, h2, h3, b, dd, td)")).filter((e) => {
        const r = e.getBoundingClientRect();
        const box = e.closest(".db-s")?.getBoundingClientRect() ?? { left: 0, right: document.documentElement.clientWidth };
        return r.width > 1 && !e.closest(".db-sr") && (r.left < box.left - 1 || r.right > box.right + 1);
    }).map((e) => e.textContent)]);
const status = async (request: APIRequestContext, id: string, to?: string) => {
    const answer = to ? await request.put(`/api/items/${id}/status`, { headers, data: { status: to } }) : await request.get(`/api/items/${id}`, { headers });
    expect(answer.status()).toBe(200);
    return ((await answer.json()) as { status: string }).status;
};
async function open(page: Page, dish = DISH) {
    await page.goto(HOME);
    await expect(page.getByRole("heading", { name: "Guests can see your menu" })).toBeVisible();
    await page.locator(".db-so summary").click();
    await expect(rowOf(page, dish)).toBeVisible();
}

test.describe("J56 owner dashboard", () => {
    test.use({ storageState: AUTH_FILE, viewport: { width: 1440, height: 900 } });

    test.beforeAll(async ({ request }) => {
        const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
        expect(login.status()).toBe(200);
        headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
        const add = async (path: string, data: object) => {
            const answer = await request.post(`/api/menus${path}`, { headers, data });
            expect(answer.status(), path).toBe(201);
            const made = (await answer.json()) as { id: string; item?: { id: string } };
            return made.item?.id ?? made.id; // a new dish comes with its photo upload
        };
        const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string }[];
        menuId = await add("", { name: MENU, menuTypeId: types[0].id, isActive: false });
        categoryId = await add(`/${menuId}/categories`, { name: "Mains" });
        dishId = await add(`/${menuId}/items`, { name: DISH, price: 100, categoryId, ingredients: ["cheese"] });
        otherId = await add(`/${menuId}/items`, { name: OTHER, price: 200, categoryId, ingredients: ["chicken"] });
        expect((await request.patch(`/api/menus/${menuId}`, { headers, data: { isActive: true, visibility: "PUBLIC" } })).status()).toBe(200);
    });
    test.beforeEach(async ({ request }) => { for (const id of [dishId, otherId]) await status(request, id, "OUT_OF_STOCK"); });
    test.afterAll(async ({ request }) => { if (menuId) await request.delete(`/api/menus/${menuId}`, { headers }); });

    test("a dish goes back in stock and out again with the keyboard, and Undo keeps a new price", async ({ page, request }) => {
        await open(page);
        await button(page, DISH, "Back in stock").focus();
        await page.keyboard.press("Enter");
        await expect(button(page, DISH, "Undo")).toBeFocused();
        await expect(page.getByTestId("dish-news")).toHaveText(`${DISH} is back in stock.`);
        expect(await status(request, dishId)).toBe("AVAILABLE");

        expect((await request.patch(`/api/items/${dishId}`, { headers, data: { price: 123 } })).status()).toBe(200); // a colleague
        await page.keyboard.press("Enter");
        await expect(button(page, DISH, "Back in stock")).toBeFocused();
        const dish = (await (await request.get(`/api/items/${dishId}`, { headers })).json()) as { status: string; price: number };
        expect([dish.status, Number(dish.price)]).toEqual(["OUT_OF_STOCK", 123]);
    });

    test("a dish that a colleague hid meanwhile stays hidden, before the change and before Undo", async ({ page, request }) => {
        await open(page);
        await status(request, dishId, "UNAVAILABLE");
        await button(page, DISH, "Back in stock").click();
        await expect(rowOf(page, DISH)).toContainText("This dish was hidden after you opened the page. Nothing was changed.");
        expect(await status(request, dishId)).toBe("UNAVAILABLE");

        await button(page, OTHER, "Back in stock").click();
        await expect(button(page, OTHER, "Undo")).toBeVisible();
        await status(request, otherId, "UNAVAILABLE");
        await button(page, OTHER, "Undo").click();
        await expect(rowOf(page, OTHER)).toContainText("This dish was hidden in the meantime, so Undo changed nothing.");
        expect(await status(request, otherId)).toBe("UNAVAILABLE");
    });

    test("without a connection nothing is changed, and after leaving the page shows the real state without Undo", async ({ page, context, request }) => {
        await open(page);
        await context.setOffline(true);
        await button(page, DISH, "Back in stock").click();
        await expect(rowOf(page, DISH)).toContainText("Couldn't be checked, so nothing was changed.");
        await context.setOffline(false);
        expect(await status(request, dishId)).toBe("OUT_OF_STOCK");
        await button(page, DISH, "Try again").click();
        await expect(button(page, DISH, "Undo")).toBeFocused();

        await page.getByRole("navigation").getByRole("link", { name: "Menus" }).click();
        await expect(page.getByRole("heading", { level: 2, name: "Menus" })).toBeVisible();
        await page.getByRole("navigation").getByRole("link", { name: "Dashboard" }).click();
        await page.locator(".db-so summary").click();
        await expect(rowOf(page, OTHER)).toBeVisible();
        await expect(rowOf(page, DISH)).toHaveCount(0);
        expect(await status(request, dishId)).toBe("AVAILABLE");
    });

    test("opening the dashboard adds no menu view", async ({ page, request }) => {
        const views = async () => ((await (await request.get(`/api/business/${BUSINESS_ID}/menu-views?days=1`, { headers })).json()) as { today: number }).today;
        const before = await views();
        await open(page);
        await page.reload();
        await expect(page.getByRole("heading", { name: "Guests can see your menu" })).toBeVisible();
        expect(await views()).toBe(before);
    });

    async function fits(page: Page, state: string) {
        await page.locator(".db-page details").evaluateAll((all) => all.forEach((d) => { (d as HTMLDetailsElement).open = true; }));
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            expect(await outside(page), `${state} at ${width} × ${height}`).toEqual([0]);
            if ([390, 768, 1440].includes(width)) expect(await axe(page), `${state} at ${width}`).toEqual([]);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
    }

    test("the page fits every size and passes the accessibility check, also when nothing can be loaded", async ({ page, context, request }) => {
        test.slow();
        expect((await request.get(`/venue/${BUSINESS_ID}/menu`)).status()).toBe(200); // a guest: there is a view to show
        await open(page);
        await expect(page.getByRole("heading", { name: "Average views by weekday" })).toBeVisible();
        await fits(page, "normal");
        await page.locator(".db-bars > span").last().hover();
        await expect(page.getByTestId("views-readout")).toHaveText(/^\w{3}, \w{3} \d+: [\d,]+ views? so far$/);

        await page.getByRole("navigation").getByRole("link", { name: "Menus" }).click();
        await expect(page.getByRole("heading", { level: 2, name: "Menus" })).toBeVisible();
        await context.setOffline(true);
        await page.getByRole("navigation").getByRole("link", { name: "Dashboard" }).click();
        for (const text of ["Your menus couldn't be loaded", "Views couldn't be loaded", "Specials couldn't be loaded"]) await expect(page.getByText(text)).toBeVisible();
        await expect(page.locator(".db-page")).not.toContainText(/Nothing needs attention|coming soon|Guests can see your menu/);
        await fits(page, "nothing loaded");
        await context.setOffline(false);
        await page.getByText("Your menus couldn't be loaded").locator("../..").getByRole("button", { name: "Try again" }).click();
        await expect(page.getByRole("heading", { name: "Guests can see your menu" })).toBeVisible();
        await expect(page.getByRole("heading", { level: 2, name: "Dashboard" })).toBeFocused();
    });

    test("a new owner sees three steps instead of zeros, at every size", async ({ browser, request }) => {
        const stamp = Date.now().toString(36);
        const email = `dashboard-${stamp}@e2e.agafari.test`, password = `Aa1!${randomUUID()}`; // local, per-run test values
        const answer = await request.post("/api/auth/register", { data: { fullName: "New Owner", email, password, businessName: `Dashboard ${stamp}`, businessPhone: `+2519${String(Date.now()).slice(-8)}`,
            customSubdomain: `dashboard-${stamp}`, open24_7: true, country: "ET", locationUrl: "https://maps.app.goo.gl/AbC123xyz" } });
        expect(answer.status()).toBe(201);
        const page = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
        await page.goto("/auth/login");
        await page.getByPlaceholder("you@example.com").fill(email);
        await page.getByPlaceholder("********").fill(password);
        await page.getByRole("button", { name: "Sign in" }).click();
        await page.getByRole("navigation").getByRole("link", { name: "Dashboard" }).click();
        await expect(page.getByText("0 of 3 done")).toBeVisible();
        await expect(page.getByText("Your statistics will appear here")).toBeVisible();
        await fits(page, "new owner");
        await page.getByRole("link", { name: "Create menu" }).click();
        await expect(page).toHaveURL(/\/admin\/menus\/new$/);
        await page.context().close();
    });
});
