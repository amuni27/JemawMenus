import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-57 J54: Create and Edit Menu in the approved design. Real backend, no stubs; J17 covers a refused publish.
// Only menus created here are changed, and they are deleted at the end.
// Browser zoom of 200% halves the window: 1440 × 900 becomes 720 × 450.

const LIST = `/${BUSINESS_ID}/admin/menus`;
const SIZES = [[320, 640], [390, 844], [767, 900], [768, 1024], [1023, 768], [1024, 768], [1200, 800], [1440, 900], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const LONG = uniqueName("Traditional Ethiopian Coffee Ceremony, Homemade Pastries and Seasonal Holiday Specialties for Large Family Groups");
const created = new Set<string>();
let headers: Record<string, string> = {};
let id = "";

const name = (page: Page) => page.getByRole("textbox", { name: "Menu Name" });
const type = (page: Page) => page.getByRole("combobox", { name: "Menu Type" });
const text = (page: Page) => page.getByRole("textbox", { name: "Description (optional)" });
const published = (page: Page) => page.getByRole("checkbox", { name: "Published", exact: true });
const box = (page: Page) => page.getByTestId("after-saving");
const saveMenu = (page: Page) => page.getByRole("button", { name: "Save Menu" });
const axe = async (page: Page) => (await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
const outside = (page: Page) => page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ...Array.from(document.querySelectorAll("main :is(a, button, input, select, textarea, p, h2, h3, label, legend)")).filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && (r.left < 0 || r.right > document.documentElement.clientWidth);
    }).map((e) => e.textContent)]);
async function open(page: Page, path = "new") {
    await page.goto(`${LIST}/${path}`);
    await expect(type(page).getByRole("option", { name: "Dinner" })).toBeAttached();
}

test.describe("J54 Create and Edit Menu", () => {
    test.use({ storageState: AUTH_FILE });

    test.beforeAll(async ({ request }) => {
        const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
        expect(login.status()).toBe(200);
        headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
        const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string; name: string }[];
        const menu = await request.post("/api/menus", { headers, data: { name: LONG, description: "d".repeat(250), menuTypeId: types.find((t) => t.name === "Lunch")!.id, visibility: "PRIVATE", isActive: false } });
        expect(menu.status()).toBe(201);
        id = (await menu.json()).id as string;
        created.add(LONG);
    });
    test.afterAll(async ({ request }) => {
        const menus = (await (await request.get("/api/menus", { headers })).json()) as { id: string; name: string }[];
        for (const menu of menus.filter((m) => m.id === id || created.has(m.name))) await request.delete(`/api/menus/${menu.id}`, { headers });
    });

    test("fits every size, also with errors and long texts", async ({ page }) => {
        for (const [width, height] of SIZES) {
            const at = `at ${width} × ${height}`;
            await page.setViewportSize({ width, height });
            await open(page, `${id}/edit`);
            await expect(name(page)).toHaveValue(LONG);
            expect(await outside(page), `edit ${at}`).toEqual([0]);
            await open(page);
            expect(await outside(page), `create ${at}`).toEqual([0]);
            await saveMenu(page).click();
            await expect(page.getByText("Name is required")).toBeVisible();
            expect(await outside(page), `errors ${at}`).toEqual([0]);
        }
    });

    test("on a desktop the Save button is in view without scrolling, beside the details", async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        for (const [path, button] of [["new", "Save Menu"], [`${id}/edit`, "Save changes"]]) {
            await open(page, path);
            const save = (await page.getByRole("button", { name: button }).boundingBox())!, details = (await page.getByRole("region", { name: "Menu details" }).boundingBox())!;
            expect(save.y + save.height).toBeLessThan(900);
            expect(save.x).toBeGreaterThan(details.x + details.width);
            expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
        }
    });

    test("works by keyboard with visible focus, from an error to a saved menu", async ({ page }) => {
        const menu = uniqueName("Tasting");
        created.add(menu);
        await page.setViewportSize({ width: 1440, height: 900 });
        await open(page);
        await page.getByRole("link", { name: "Back to Menus" }).focus();
        for (const control of [name(page), page.getByRole("textbox", { name: "Name in Amharic (optional)" }), type(page), text(page), page.getByRole("radio", { name: "Public" }), published(page), page.getByRole("link", { name: "Cancel" }), saveMenu(page)]) {
            await page.keyboard.press("Tab");
            await expect(control).toBeFocused();
            expect(await control.evaluate((e) => [e, e.closest("label")].some((x) => x && getComputedStyle(x).outlineStyle === "solid" && parseFloat(getComputedStyle(x).outlineWidth) >= 2)), await control.innerText()).toBe(true);
        }
        await page.keyboard.press("Enter");
        await expect(name(page)).toBeFocused();
        await page.keyboard.type(menu);
        await expect(page.getByText("Name is required")).toHaveCount(0);
        await page.keyboard.press("Enter"); // in a field: nothing happens, as before
        await expect(name(page)).toBeFocused();
        await saveMenu(page).press("Enter");
        await expect(type(page)).toBeFocused();
        await type(page).selectOption({ label: "Dinner" });
        await page.getByRole("radio", { name: "Public" }).focus();
        await page.keyboard.press("ArrowDown");
        await expect(page.getByRole("radio", { name: "Private" })).toBeChecked();
        await expect(published(page)).not.toBeChecked();
        await saveMenu(page).press("Enter");
        await expect(page.getByText("Menu created as Unpublished — publish it when it's ready.")).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`${LIST}$`));
        const saved = ((await (await page.request.get("/api/menus", { headers })).json()) as { name: string; visibility: string; active: boolean }[]).find((m) => m.name === menu);
        expect(saved).toMatchObject({ visibility: "PRIVATE", active: false });
    });

    test("a description of 255 characters fits and is saved; no more can be typed", async ({ page }) => {
        await open(page, `${id}/edit`);
        await text(page).fill("");
        await text(page).pressSequentially("e".repeat(258));
        await expect(text(page)).toHaveValue("e".repeat(255));
        await expect(page.getByText("0 left.")).toBeVisible();
        await page.getByRole("button", { name: "Save changes" }).click();
        await expect(page).toHaveURL(new RegExp(`${LIST}$`));
        const saved = (await (await page.request.get(`/api/menus/${id}`, { headers })).json()) as { description: string; visibility: string; active: boolean };
        expect(saved).toMatchObject({ description: "e".repeat(255), visibility: "PRIVATE", active: false });
    });

    test("the box shows the status the Menus page shows after saving", async ({ page }) => {
        await open(page, `${id}/edit`);
        await expect(box(page)).toContainText("Unpublished");
        await published(page).check();
        await expect(box(page)).toContainText("After saving: Private now Unpublished");
        await page.getByRole("button", { name: "Save changes" }).click();
        await expect(page.locator("[data-menu-row]:visible").filter({ has: page.getByRole("link", { name: LONG, exact: true }) }).getByTestId("menu-status")).toHaveText("Private");
    });

    for (const [width, height] of [[1440, 900], [390, 844]]) {
        test(`the accessibility check finds nothing at ${width} px, in any state, and a failed load can be repeated`, async ({ page, context }) => {
            const offline = async (path: () => Promise<void>) => {
                await page.waitForLoadState("networkidle");
                await context.setOffline(true);
                await path();
            };
            const edit = async () => {
                await page.locator("[data-menu-row]:visible").filter({ has: page.getByRole("link", { name: LONG, exact: true }) }).getByRole("button", { name: `More actions for ${LONG}` }).click();
                await page.getByRole("link", { name: `Edit details of ${LONG}` }).click();
            };
            const create = () => page.locator("main").getByRole("link", { name: "Create Menu" }).click();
            await page.setViewportSize({ width, height });
            await open(page);
            expect(await axe(page), "create").toEqual([]);
            await saveMenu(page).click();
            await expect(page.getByText("Name is required")).toBeVisible();
            expect(await axe(page), "errors").toEqual([]);

            await page.getByRole("link", { name: "Cancel" }).click();
            await expect(page.getByRole("link", { name: LONG, exact: true }).locator("visible=true")).toBeVisible();
            await offline(create);
            await name(page).fill("Kept");
            await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
            expect(await axe(page), "types failed").toEqual([]);
            await context.setOffline(false);
            await page.getByRole("button", { name: "Try again" }).click();
            await expect(type(page).getByRole("option", { name: "Dinner" })).toBeAttached();
            await expect(type(page)).toBeFocused();
            await expect(name(page)).toHaveValue("Kept");

            await page.getByRole("link", { name: "Back to Menus" }).click();
            await edit();
            await expect(name(page)).toHaveValue(LONG);
            expect(await axe(page), "edit").toEqual([]);
            await page.getByRole("link", { name: "Back to Menus" }).click();
            await expect(page.getByRole("link", { name: LONG, exact: true }).locator("visible=true")).toBeVisible();
            await offline(edit);
            await expect(page.locator("main").getByRole("alert")).toContainText("Could not reach the server");
            expect(await axe(page), "load error").toEqual([]);
            await context.setOffline(false);
            await page.getByRole("button", { name: "Retry" }).click();
            await expect(name(page)).toHaveValue(LONG);
        });
    }
});
