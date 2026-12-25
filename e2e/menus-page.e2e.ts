import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-56 J53: the owner's Menus page in the approved design, and the windows that delete a menu, category or dish or
// duplicate a menu. Real backend, no stubs. Only menus created here are changed or deleted. Browser zoom of 200% halves the
// window: 1440 × 900 becomes 720 × 450, and 768 × 1024 becomes 384 × 512.

const LIST = `/${BUSINESS_ID}/admin/menus`;
const SIZES = [[320, 640], [375, 812], [390, 844], [768, 1024], [800, 1024], [1023, 768], [1024, 768], [1440, 900], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NAMES = {
    long: uniqueName("Traditional Ethiopian Coffee Ceremony, Homemade Pastries and Seasonal Holiday Specialties for Large Family Groups"),
    word: uniqueName("W".repeat(90)).replace(" ", ""),
    amharic: uniqueName("የጾም ምግብ ዝርዝር"),
    live: uniqueName("Late Breakfast"),
    plain: uniqueName("Tasting"),
};
const LONG_TEXT = "A description that goes on for a while, to see what the page does when an owner writes more than a few words. ".repeat(3);
const ids: Record<string, string> = {};
let headers: Record<string, string> = {};

async function post(request: APIRequestContext, path: string, data: object) {
    const response = await request.post(`/api/menus${path}`, { headers, data });
    expect(response.status(), path).toBe(201);
    return (await response.json()).id as string;
}
const menusOf = async (request: APIRequestContext) => (await (await request.get("/api/menus", { headers })).json()) as { id: string; name: string; active: boolean; visibility: string; menuTypeName: string }[];

const row = (page: Page, name: string) => page.locator("[data-menu-row]:visible").filter({ has: page.getByRole("link", { name, exact: true }) });
const more = (page: Page, name: string) => row(page, name).getByRole("button", { name: `More actions for ${name}` });
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Fully inside the window and not covered by anything. */
const reachable = (control: Locator) => control.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});
const axe = async (page: Page) => (await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
async function openList(page: Page) {
    await page.goto(LIST);
    await expect(row(page, NAMES.plain).or(row(page, NAMES.live)).first()).toBeVisible();
}

/** The keyboard behavior every window has: it starts on `first`, Tab and Shift+Tab stay inside, the page behind is out of reach. */
async function staysInside(page: Page, title: string, first: Locator) {
    const dialog = page.getByRole("dialog", { name: title });
    await expect(first).toBeFocused();
    const controls = await dialog.locator("button, input").count();
    for (const key of ["Tab", "Shift+Tab"]) {
        const seen = new Set<string>();
        for (let i = 0; i < controls * 2; i++) {
            await page.keyboard.press(key);
            expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `${key} ${i + 1}`).toBe(true);
            seen.add(await page.evaluate(() => document.activeElement!.outerHTML));
        }
        expect(seen.size, `every control with ${key}`).toBe(controls);
        await expect(first).toBeFocused(); // two full rounds
    }
    expect(await page.evaluate(() => Boolean(document.querySelector("main")!.closest("[inert]")))).toBe(true);
    return dialog;
}

test.describe("J53 Menus page", () => {
    test.use({ storageState: AUTH_FILE });

    test.beforeAll(async ({ request }) => {
        const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
        expect(login.status()).toBe(200);
        headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
        const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string; name: string }[];
        for (const [key, name] of Object.entries(NAMES)) {
            ids[key] = await post(request, "", { name, menuTypeId: types.find((t) => t.name === "Dinner")!.id, isActive: false, ...(key === "long" ? { description: LONG_TEXT.slice(0, 250) } : {}) });
        }
        for (const [key, name] of [["live", "Mains"], ["plain", "Mains"], ["plain", "Empty shelf"], ["amharic", "Mains"]]) {
            const categoryId = await post(request, `/${ids[key]}/categories`, { name });
            if (name === "Mains") await post(request, `/${ids[key]}/items`, { name: "Shiro", price: 100, categoryId, ingredients: ["chickpeas"] });
        }
        for (const [key, visibility] of [["live", "PUBLIC"], ["amharic", "PRIVATE"]])
            expect((await request.patch(`/api/menus/${ids[key]}`, { headers, data: { isActive: true, visibility } })).status()).toBe(200);
    });
    test.afterAll(async ({ request }) => {
        for (const id of Object.values(ids)) await request.delete(`/api/menus/${id}`, { headers });
    });

    test("nothing scrolls sideways or is cut off, with long names, open menus and open windows", async ({ page }) => {
        for (const [width, height] of SIZES) {
            const at = `at ${width} × ${height}`;
            await page.setViewportSize({ width, height });
            await openList(page);
            expect(await sideways(page), at).toBeLessThanOrEqual(0);
            await expect(page.getByRole("table", { name: "Your menus" }), at).toBeVisible({ visible: width >= 1024 });
            const outside = await page.locator("main").evaluate((main) => Array.from(main.querySelectorAll("a, button, p, h2, [data-testid=menu-status]")).filter((e) => {
                const r = e.getBoundingClientRect();
                return r.width > 1 && (r.left < 0 || r.right > document.documentElement.clientWidth);
            }).map((e) => e.textContent));
            expect(outside, at).toEqual([]);
            if (width >= 1024) expect(await row(page, NAMES.plain).locator("td").first().evaluate((td) => { // "Dinner", on one line
                const text = document.createRange();
                text.selectNodeContents(td);
                return text.getClientRects().length;
            }), at).toBe(1);

            const rows = page.locator("[data-menu-row]:visible");
            for (const one of [rows.first(), rows.last()]) {
                await one.getByRole("button", { name: /^More actions/ }).click();
                for (const action of [/^Edit details/, /^Duplicate/, /^Delete/]) {
                    const control = one.locator("a, button").and(page.getByLabel(action));
                    await control.scrollIntoViewIfNeeded();
                    expect(await reachable(control), `${action} ${at}`).toBe(true);
                }
                expect(await sideways(page), at).toBeLessThanOrEqual(0);
                await page.keyboard.press("Escape");
            }

            for (const name of [NAMES.long, NAMES.word]) {
                await more(page, name).click();
                await page.getByRole("button", { name: `Delete ${name}` }).click();
                const dialog = page.getByRole("dialog", { name: "Delete menu" });
                for (const control of await dialog.getByRole("button").all()) {
                    await control.scrollIntoViewIfNeeded();
                    expect(await reachable(control), `window ${at}`).toBe(true);
                }
                expect(await dialog.evaluate((d) => d.parentElement!.scrollWidth - d.parentElement!.clientWidth), `window ${at}`).toBeLessThanOrEqual(0);
                expect(await sideways(page), at).toBeLessThanOrEqual(0);
                await page.keyboard.press("Escape");
                await expect(dialog).toHaveCount(0);
            }

            if (width < 768) {
                await page.getByRole("button", { name: "Open menu" }).click();
                await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
                expect(await sideways(page), `phone menu ${at}`).toBeLessThanOrEqual(0);
                await page.getByRole("button", { name: "Close menu" }).click();
            }
        }
    });

    test("live menus come first, each part newest first, with the type and status the API gives", async ({ page, request }) => {
        await openList(page);
        const all = await menusOf(request); // newest first
        const live = all.filter((m) => m.active && m.visibility === "PUBLIC"), hidden = all.filter((m) => !live.includes(m));
        const shown = await page.locator("tr[data-menu-row]").evaluateAll((rows) => rows.map((r) => [r.querySelector("[data-menu-name]")!.textContent, r.children[1].textContent, r.querySelector("[data-testid=menu-status]")!.textContent]));
        expect(shown).toEqual([...live, ...hidden].map((m) => [m.name, m.menuTypeName, live.includes(m) ? "Live" : m.active ? "Private" : "Unpublished"]));
        await expect(page.getByRole("table").getByText(`Guests can see (${live.length})`)).toBeVisible();
        await expect(page.getByRole("table").getByText(`Hidden from guests (${hidden.length})`)).toBeVisible();
        await row(page, NAMES.plain).getByRole("link", { name: "Edit dishes" }).click();
        await expect(page).toHaveURL(new RegExp(`${ids.plain}$`));
        await page.goBack();
        await more(page, NAMES.plain).click();
        await page.getByRole("link", { name: `Edit details of ${NAMES.plain}` }).click();
        await expect(page).toHaveURL(new RegExp(`${ids.plain}/edit$`));
    });

    test("deleting a menu by keyboard: 'More', the window, Cancel, and then for real", async ({ page, request }) => {
        await openList(page);
        const button = more(page, NAMES.word);
        await button.focus();
        await page.keyboard.press("Enter");
        for (const name of ["Edit details of", "Duplicate", "Delete"]) {
            await page.keyboard.press("Tab");
            await expect(page.locator(":focus")).toHaveAccessibleName(`${name} ${NAMES.word}`);
        }
        await page.keyboard.press("Escape");
        await expect(button).toBeFocused();
        await expect(page.getByRole("button", { name: `Delete ${NAMES.word}` })).toHaveCount(0);

        const ask = async () => {
            await page.keyboard.press("Enter");
            for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
            await page.keyboard.press("Enter");
        };
        await ask();
        const cancel = page.getByRole("button", { name: "Cancel" });
        const dialog = await staysInside(page, "Delete menu", cancel);
        await expect(dialog).toContainText(`${NAMES.word} and all its categories, dishes and specials will be deleted. This can't be undone.`);
        await expect(dialog).not.toContainText("This menu is live");
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(button).toBeFocused();
        await ask();
        await page.keyboard.press("Enter"); // on Cancel
        await expect(dialog).toHaveCount(0);
        await expect(button).toBeFocused();
        expect((await menusOf(request)).some((m) => m.id === ids.word)).toBe(true);

        const others = (await menusOf(request)).length - 1;
        await ask();
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Delete menu" })).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(dialog).toHaveCount(0);
        await expect(row(page, NAMES.word)).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 2, name: "Menus" })).toBeFocused();
        const left = await menusOf(request);
        expect(left).toHaveLength(others);
        expect(left.some((m) => m.id === ids.word)).toBe(false);
    });

    test("with the mouse: a live menu gets a warning; the page behind can't be used; duplicating keeps the type", async ({ page, request }) => {
        await openList(page);
        await more(page, NAMES.live).click();
        await page.getByRole("button", { name: `Delete ${NAMES.live}` }).click();
        const dialog = page.getByRole("dialog", { name: "Delete menu" });
        await expect(dialog).toContainText("This menu is live. Guests will no longer see it.");
        const link = (await row(page, NAMES.live).getByRole("link", { name: "Edit dishes" }).boundingBox())!;
        await page.mouse.click(link.x + 5, link.y + 5); // the shade closes the window, the link behind it doesn't open
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`${LIST}$`));
        await expect(more(page, NAMES.live)).toBeFocused();

        await more(page, NAMES.live).click();
        await page.getByRole("button", { name: `Duplicate ${NAMES.live}` }).click();
        const name = page.getByLabel("Name of the new menu");
        const copy = await staysInside(page, "Duplicate menu", name);
        await expect(copy).toContainText("The new menu keeps the type Dinner unless you change it later in “Edit details”.");
        await page.keyboard.press("Escape");
        await expect(copy).toHaveCount(0);
        await expect(more(page, NAMES.live)).toBeFocused();

        await more(page, NAMES.live).click();
        await page.getByRole("button", { name: `Duplicate ${NAMES.live}` }).click();
        await copy.getByRole("button", { name: "Duplicate" }).click();
        await expect(page).not.toHaveURL(new RegExp(`${LIST}$`));
        ids.copy = page.url().split("/").at(-1)!;
        const made = (await menusOf(request)).find((m) => m.id === ids.copy)!;
        expect(made).toMatchObject({ name: `${NAMES.live} (copy)`, menuTypeName: "Dinner", active: false });
        expect(await page.locator("[inert]").count()).toBe(0);
    });

    test("deleting a category and a dish in the menu editor names them, and the backend's refusal is shown", async ({ page, request }) => {
        await page.goto(`${LIST}/${ids.plain}`);
        const trash = (list: string, name: string) => page.getByRole("list", { name: list }).getByRole("listitem").filter({ hasText: name }).locator("button:has(.lucide-trash-2)");
        const cancel = page.getByRole("button", { name: "Cancel" });
        const gone = async (kind: string) => {
            await page.getByRole("button", { name: `Delete ${kind}` }).click();
            await expect(page.getByRole("dialog")).toHaveCount(0);
        };

        await trash("Categories", "Mains").click();
        const category = await staysInside(page, "Delete category", cancel);
        await expect(category).toContainText("Mains, and its special if it has one, will be deleted. This can't be undone.");
        await page.getByRole("button", { name: "Delete category" }).click();
        await expect(category.getByRole("alert")).toHaveText("Category has items; delete items first");
        expect(await axe(page)).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(trash("Categories", "Mains")).toBeFocused();

        await trash("Items", "Shiro").click();
        const dish = await staysInside(page, "Delete dish", cancel);
        await expect(dish).toContainText("Shiro, and its special if it has one, will be deleted. This can't be undone.");
        await page.keyboard.press("Escape");
        await expect(trash("Items", "Shiro")).toBeFocused();
        await trash("Items", "Shiro").click();
        await gone("dish");
        await expect(page.getByRole("list", { name: "Items" }).filter({ hasText: "Shiro" })).toHaveCount(0);
        await trash("Categories", "Empty shelf").click();
        await gone("category");
        const left = (await (await request.get(`/api/menus/${ids.plain}/categories`, { headers })).json()) as { name: string }[];
        expect(left.map((c) => c.name)).toEqual(["Mains"]);
    });

    for (const [width, height] of [[1440, 900], [390, 844]]) {
        test(`no accessibility findings at ${width} × ${height}: list, "More", both windows, and without a connection`, async ({ page, context }) => {
            await page.setViewportSize({ width, height });
            await openList(page);
            expect(await axe(page), "list").toEqual([]);
            await more(page, NAMES.live).click();
            expect(await axe(page), "More").toEqual([]);
            for (const action of ["Duplicate", "Delete"]) {
                if (action === "Delete") await more(page, NAMES.live).click();
                await page.getByRole("button", { name: `${action} ${NAMES.live}` }).click();
                await expect(page.getByRole("dialog", { name: `${action} menu` })).toBeVisible();
                expect(await axe(page), action).toEqual([]);
                await page.keyboard.press("Escape");
            }

            const go = async (name: string) => {
                if (width < 768) await page.getByRole("button", { name: "Open menu" }).click();
                await page.locator("#owner-menu").getByRole("link", { name }).click();
            };
            await go("Dashboard");
            await expect(page.getByRole("heading", { level: 2, name: "Dashboard" })).toBeVisible();
            await page.waitForLoadState("networkidle");
            await context.setOffline(true);
            await go("Menus");
            await expect(page.locator("main").getByRole("alert")).toContainText("Could not reach the server");
            expect(await axe(page), "error").toEqual([]);
            await context.setOffline(false);
            await page.getByRole("button", { name: "Retry" }).click();
            await expect(row(page, NAMES.live)).toBeVisible();
        });
    }
});
