import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";

// AGF-S2-51 J49: the Super Admin Overview with real data: the figures are the API's, the charts can be read by keyboard and as
// a table, the page only reads, and it fits every width. Failing sources and empty states are covered by unit tests.

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PARTS = ["Restaurants", "On a plan", "Plan requests waiting", "Unresolved exceptions", "Needs attention", "What's switched on", "Restaurants over time", "Restaurants by plan", "Ad deliveries", "Ads by status", "Recent admin activity"];
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("J49 the Overview shows what the platform holds, reads only, and works by keyboard at every width", async ({ page, request }) => {
    const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
    if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
    await page.goto("/super-admin/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/^Updated /)).toBeVisible();
    const token = await page.evaluate(() => localStorage.getItem("adminToken"));
    const list = await (await request.get("/api/admin/businesses?size=100", { headers: { Authorization: `Bearer ${token}` } })).json();
    const total = list.total as number;

    const calls: string[] = [];
    page.on("request", (r) => { if (r.url().includes("/api/")) calls.push(r.method()); });
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText(/^Updated /)).toBeVisible();
    expect(calls.length).toBeGreaterThan(8);
    expect(calls.every((m) => m === "GET")).toBe(true);

    for (const name of PARTS) await expect(part(page, name), name).toBeVisible();
    await expect(page.getByText(/Couldn't|Loading…/)).toHaveCount(0);
    await expect(part(page, "Restaurants")).toContainText(String(total));
    const bars = await part(page, "Restaurants by plan").getByRole("listitem").locator("strong").allTextContents();
    expect(bars.reduce((sum, n) => sum + Number(n), 0)).toBe(total);

    const growth = part(page, "Restaurants over time");
    await growth.getByRole("img").focus();
    await page.keyboard.press("End");
    await expect(growth.getByTestId("chart-value")).toHaveText(new RegExp(`\\(so far\\): ${total} restaurants?$`));
    await page.getByText("Show as a table").first().click();
    await expect(growth.getByRole("table").getByRole("row").last()).toContainText(String(total));

    for (const width of [1440, 1280, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `at ${width}`).toBeLessThanOrEqual(0);
        const { violations } = await (await settledAxe(page)).withTags(RULES).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `at ${width}`).toEqual([]);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await part(page, "Plan requests waiting").getByRole("link").click();
    await expect(page).toHaveURL(/\/super-admin\/plan-requests$/);
});
