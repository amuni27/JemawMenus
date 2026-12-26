import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-61 J58: the Specials page in the approved design (Concept B) against the real backend: what runs, what guests see, its
// windows and the keyboard. No answer is replaced, so lost answers (D1, D3) and the clock (D2) are in SpecialsPage.test.tsx.
// Browser zoom of 200% halves the window: 1440 × 900 becomes 720 × 450.

const PAGE = `/${BUSINESS_ID}/admin/specials`;
const SIZES = [[320, 640], [390, 844], [767, 900], [768, 1024], [899, 800], [900, 800], [1023, 768], [1024, 768], [1359, 800], [1360, 800], [1440, 900], [1920, 1080], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const MENU = uniqueName("All-day"), STAFF = uniqueName("Staff meals");
const LONG = uniqueName("Traditional slow-cooked Doro Wat with homemade cheese and two kinds of injera");
const RUNS = uniqueName("Tiramisu"), HIDDEN = uniqueName("Baklava"), LATER = uniqueName("Chechebsa"), PAUSED = uniqueName("Kitfo"), OVER = uniqueName("Genfo"), NEW = uniqueName("Fatira");
const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
/** A date in Addis Ababa, `days` from today */
const date = (days: number) => new Date(Date.now() + 3 * 36e5 + days * 864e5).toISOString().slice(0, 10);
const weekday = (days: number) => DAYS[new Date(`${date(days)}T00:00:00Z`).getUTCDay()];

let headers: Record<string, string> = {};
const menus: string[] = [];
const row = (page: Page, name: string) => page.locator(".sp-row").filter({ has: page.getByRole("heading", { name }) });
const axe = async (page: Page) => (await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
async function open(page: Page) {
    await page.goto(PAGE);
    await expect(row(page, RUNS)).toContainText("Guests see it");
}
/** What sticks out of its box or the window, and on phones what is too small to touch */
const misfits = (page: Page, root: string, boxes: string) => page.evaluate(([from, inside]) => {
    const rect = (e: Element) => e.getBoundingClientRect(), seen = Array.from(document.querySelectorAll(`${from} *`)).filter((e) => rect(e).width > 1 && !e.closest(".sp-sr, .mf-sr, .sp-pop, svg, option, optgroup"));
    const out = seen.filter((e) => { const r = rect(e), p = rect(e.parentElement!.closest(inside) ?? document.documentElement); return r.left < p.left - 1 || r.right > p.right + 1; });
    const small = innerWidth < 768 ? Array.from(document.querySelectorAll(`${from} :is(button, a, select, .sp-days label)`)).filter((e) => rect(e).width && rect(e).height < 43.5) : [];
    return [document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...out, ...small].map((e) => `${e.tagName}.${e.className} ${e.textContent}`)];
}, [root, boxes] as const);

test.describe("J58 Specials page", () => {
    test.use({ storageState: AUTH_FILE, viewport: { width: 1440, height: 900 } });

    test.beforeAll(async ({ request }) => {
        const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
        expect(login.status()).toBe(200);
        headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
        const add = async (path: string, data: object) => {
            const answer = await request.post(`/api${path}`, { headers, data });
            expect(answer.status(), path).toBe(201);
            const made = (await answer.json()) as { id: string; item?: { id: string } };
            return made.item?.id ?? made.id;
        };
        const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string }[];
        for (const [name, visibility] of [[MENU, "PUBLIC"], [STAFF, "PRIVATE"]]) {
            const id = await add("/menus", { name, menuTypeId: types[0].id, isActive: false });
            menus.push(id);
            const categoryId = await add(`/menus/${id}/categories`, { name: "Desserts" });
            const dishes: Record<string, string> = {};
            for (const dish of name === MENU ? [LONG, RUNS, HIDDEN, LATER, PAUSED, OVER, NEW] : ["Leftovers"]) dishes[dish] = await add(`/menus/${id}/items`, { name: dish, price: 100, categoryId, ingredients: ["flour"] });
            expect((await request.patch(`/api/menus/${id}`, { headers, data: { isActive: true, visibility } })).status()).toBe(200);
            if (name === STAFF) { await add("/category-specials", { categoryId, discountPercent: 15 }); continue; }
            const special = (dish: string, data: object = {}) => add("/specials", { menuItemId: dishes[dish], specialPrice: 80, ...data });
            await special(LONG, { daysOfWeek: [weekday(1)], startTime: "07:00", endTime: "11:00", note: "Order any traditional breakfast and enjoy it at a lower price with popcorn" });
            await special(RUNS, { note: "Holiday treats" });
            await special(HIDDEN);
            await special(LATER, { startsOn: date(2), endsOn: date(3), daysOfWeek: [weekday(5)] }); // never runs
            const paused = await special(PAUSED);
            expect((await request.patch(`/api/specials/${paused}`, { headers, data: { paused: true } })).status()).toBe(200);
            await special(OVER, { endsOn: date(-3) });
            expect((await request.put(`/api/items/${dishes[HIDDEN]}/status`, { headers, data: { status: "UNAVAILABLE" } })).status()).toBe(200);
            await add("/category-specials", { categoryId, discountPercent: 20, startsOn: date(4) });
        }
    });
    test.afterAll(async ({ request }) => { for (const id of menus) await request.delete(`/api/menus/${id}`, { headers }); });

    test("tells apart what runs, what comes next and what guests see", async ({ page }) => {
        await open(page);
        const expectRow = async (name: string, ...texts: (string | RegExp)[]) => { for (const text of texts) await expect(row(page, name)).toContainText(text); };
        await expectRow(RUNS, "Active now", "ETB 80.00", "20% less", "Runs all the time");
        await expectRow(HIDDEN, "Active now", "Guests can't see it", `is hidden in ${MENU}`);
        await expectRow(LONG, "Scheduled", "Starts tomorrow, 07:00");
        await expectRow(LATER, "Scheduled", "Never runs", /There is no \w+day between/);
        await expectRow(PAUSED, "Paused", "Off until you resume it");
        await expectRow(OVER, "Ended");
        await expect(page.locator(".sp-row").filter({ hasText: "15% off" })).toContainText(`${STAFF} is private, so guests can't open it.`);
        await page.getByRole("button", { name: /^Needs attention/ }).click();
        await expect(page.locator(".sp-row")).toHaveCount(3);
        await row(page, HIDDEN).getByRole("link", { name: /^Open menu/ }).click();
        await expect(page).toHaveURL(new RegExp(`/admin/menus/${menus[0]}$`));
    });

    test("fits every window and zoom, also with long names and open windows", async ({ page }) => {
        await open(page);
        await page.locator(".os-bar > span").evaluate((e) => { e.textContent = "Lalibela Traditional Restaurant & Coffee House"; });
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            expect(await misfits(page, ".sp-page", ".sp-btn, .sp-c1, .sp-c2, .sp-c3, .sp-c4, .sp-row, .sp-note, .sp-box"), `${width} × ${height}`).toEqual([0]);
        }
        for (const name of ["Add dish special", "Add category special"]) {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.getByRole("button", { name, exact: true }).click();
            await expect(page.locator(".sp-form optgroup").first()).toBeAttached();
            await page.locator(".sp-form select").selectOption({ index: 1 });
            for (const [width, height] of SIZES) {
                await page.setViewportSize({ width, height });
                expect(await misfits(page, ".st-window", ".st-body, .st-window"), `${name}, ${width} × ${height}`).toEqual([0]);
                expect(await page.locator(".st-window footer").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), "the buttons stay in view").toBe(true);
            }
            await page.getByRole("button", { name: "Cancel" }).click();
        }
    });

    test("passes the accessibility check, with its menu and windows", async ({ page }) => {
        await open(page);
        for (const width of [390, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            await row(page, RUNS).getByRole("button", { name: /^Actions for/ }).click();
            expect(await axe(page), `list, ${width}`).toEqual([]);
            await row(page, RUNS).getByRole("button", { name: "Delete" }).click();
            await expect(page.getByRole("dialog", { name: "Delete this special?" })).toContainText(`${RUNS} then costs ETB 80.00 while the 20% off Desserts special runs, and otherwise its regular price, ETB 100.00.`);
            expect(await axe(page), `Delete, ${width}`).toEqual([]);
            await page.keyboard.press("Escape");
            await page.getByRole("button", { name: "Add dish special", exact: true }).click();
            await page.getByRole("dialog").getByRole("button", { name: "Add dish special" }).click(); // with messages
            await expect(page.getByLabel("Dish", { exact: true })).toBeFocused();
            expect(await axe(page), `Add, ${width}`).toEqual([]);
            await page.getByRole("button", { name: "Cancel" }).click();
        }
    });

    test("adds, pauses, resumes and deletes with the keyboard, and the focus follows", async ({ page }) => {
        await open(page);
        const add = page.getByRole("button", { name: "Add dish special", exact: true }).first(), dialog = page.getByRole("dialog");
        await add.focus();
        await page.keyboard.press("Enter");
        await expect(dialog.getByRole("option", { name: `${NEW} · ETB 100.00` })).toBeAttached();
        await dialog.getByLabel("Dish", { exact: true }).selectOption({ label: `${NEW} · ETB 100.00` });
        await dialog.getByLabel("Special price (ETB)").fill("60");
        await expect(dialog).toContainText("Guests pay ETB 60.00 instead of ETB 100.00 (40% less).");
        await dialog.getByLabel("Last day (optional)").fill(date(1));
        await dialog.getByLabel("First day (optional)").fill(date(1));
        await dialog.getByRole("checkbox", { name: weekday(2).slice(0, 3) }).press("Space");
        await expect(dialog).toContainText("This special would never run");
        await dialog.getByRole("checkbox", { name: weekday(2).slice(0, 3) }).press("Space");
        await dialog.getByLabel("First day (optional)").fill("");
        await page.keyboard.press("Escape"); // something was entered
        await page.mouse.click(5, 5);
        await expect(dialog.getByLabel("Special price (ETB)")).toHaveValue("60");
        await dialog.getByRole("button", { name: "Add dish special" }).press("Enter");
        await expect(dialog).toHaveCount(0);
        await expect(add).toBeFocused();
        const mine = row(page, NEW);
        await expect(mine).toContainText("Active now");
        await expect(mine).toContainText("Special added.");

        await mine.getByRole("button", { name: /^Pause/ }).press("Enter");
        await expect(mine).toContainText("Paused. Guests no longer see this special.");
        await expect(mine.getByRole("button", { name: /^Actions for|^Resume/ }).and(page.locator(":focus"))).toHaveCount(1);
        await mine.getByRole("button", { name: /^Resume/ }).press("Enter");
        await expect(mine).toContainText("Resumed. It follows its schedule again.");
        await expect(mine).toContainText("Guests see it");

        await page.setViewportSize({ width: 390, height: 844 }); // on phones every action is in the menu
        await expect(mine.getByRole("button", { name: /^Pause/ })).toBeHidden();
        await mine.getByRole("button", { name: /^Actions for/ }).press("Enter");
        await expect(mine.locator(".sp-act:visible")).toHaveText(["Edit", "Pause", "Open menu", "Delete"]);
        await mine.getByRole("button", { name: "Edit", exact: true }).press("Enter");
        await expect(dialog.getByLabel("Special price (ETB)")).toHaveValue("60");
        await page.keyboard.press("Escape");
        await expect(mine.getByRole("button", { name: /^Actions for/ })).toBeFocused();
        await page.keyboard.press("Enter");
        await mine.getByRole("button", { name: "Delete" }).press("Enter");
        await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
        await dialog.getByRole("button", { name: "Delete special" }).press("Enter");
        await expect(mine).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 2, name: "Specials" })).toBeFocused();
        await expect(page.locator(".sp-good")).toContainText(`${NEW}: Special deleted.`);
    });
});
