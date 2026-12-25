import type { Page } from "@playwright/test";

/** AGF-S2-50: opens a Super Admin page from the portal's menu, as on a phone (below 1024 px the links are in a menu). */
export async function openFromMenu(page: Page, name: string) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Super Admin" }).getByRole("link", { name }).click(); // the Overview links to pages too
}
