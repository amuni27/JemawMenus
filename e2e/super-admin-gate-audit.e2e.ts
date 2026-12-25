import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";

// AGF-S2-54 J52: Publishing gate and Audit log in the new design, with real data. The sign-off itself is J29. Changes nothing.

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function fits(page: Page, what: string) {
    for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what} at ${width}`).toBeLessThanOrEqual(0);
        const { violations } = await (await settledAxe(page)).withTags(RULES).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${what} at ${width}`).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
}

test("J52 the publishing gate and the audit log say what the backend says and fit every width", async ({ page, request }) => {
    test.setTimeout(90_000);
    const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
    if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/super-admin/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/^Updated /)).toBeVisible();
    const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("adminToken"))}` };
    const get = async (path: string) => (await request.get(`/api/admin${path}`, { headers })).json();

    await page.goto("/super-admin/publishing-gate");
    const groups = page.getByRole("list", { name: "Outcome" }).getByRole("listitem");
    for (const [market, radio] of [["ET", "Ethiopia (ET)"], ["US", "United States (US)"]]) {
        await page.getByRole("radio", { name: radio }).check();
        await expect(page.getByRole("button", { name: `Sign off ${market}…` })).toBeVisible();
        const { counts: c } = await get(`/publish-gate/dry-run?market=${market}`);
        await expect(groups).toHaveText([`Exempt ${c.exempt}`, `Allowed ${c.allowed}`, `Blocked ${c.blocked}`, `Couldn't evaluate ${c.errors}`]);
        await page.getByRole("button", { name: `Exempt (${c.exempt})` }).click();
        await expect(page.getByRole("table", { name: "Exempt" }).or(page.getByText("No restaurants in this section."))).toBeVisible();
        await page.getByRole("button", { name: `Published menus without a plan (${c.publishedWithoutPlan})` }).click();
        await expect(page.getByRole("table", { name: "Published menus without a plan" }).or(page.getByText("No published menus in this section."))).toBeVisible();
        await fits(page, `Publishing gate, ${market}, menus`);
        await page.getByRole("button", { name: `Needs review (${c.review})` }).click();
        await expect(page.getByRole("table", { name: "Needs review" }).or(page.getByText("No restaurants in this section."))).toBeVisible();
        await fits(page, `Publishing gate, ${market}, review`);
    }

    await page.goto("/super-admin/audit");
    const table = page.getByRole("table", { name: "Audit log" });
    await expect(table).toContainText("Admin signed in");
    const { items } = await get("/audit-events?page=0&size=25");
    await expect(table.getByRole("row").nth(1)).toContainText(items[0].action);
    await fits(page, "Audit log");
});
