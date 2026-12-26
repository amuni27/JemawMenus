import menuApi from "../../api/menuApi";
import type { CheckedMenu, Dish } from "./dashboardData";

/** The menu as guests see it (AGF-S2-59, AGF-S2-61). The owner preview uses the guest menu's own rule and doesn't count as a view. */
export async function checkMenu(menuId: string): Promise<Pick<CheckedMenu, "dishes" | "categories">> {
    try {
        const { data } = await menuApi.previewMenu(menuId) as { data: { menus?: { categories?: { id: string; items?: Dish[] }[] }[] } };
        const categories = data.menus?.[0]?.categories ?? [];
        return { dishes: categories.flatMap((c) => (c.items ?? []).map(({ id, name, status }) => ({ id, name, status, categoryId: c.id }))), categories: categories.map((c) => c.id) };
    } catch {
        return { dishes: null };
    }
}
