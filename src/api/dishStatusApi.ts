import apiAuth from "../services/apiAuth.ts";
import type { ItemStatus } from "../types/menu";

// AGF-S2-59: one dish's availability for the dashboard (own restaurant only; any other dish is a 404). The change overwrites
// whatever is stored, so it is only sent through components/dashboard/dishChange.ts, which reads the dish first.
const timeout = 10_000; // no answer after this long counts as "unknown"

const dishStatusApi = {
    get(itemId: string) {
        return apiAuth.get<{ status: ItemStatus }>(`/items/${itemId}`, { timeout });
    },
    set(itemId: string, status: ItemStatus) {
        return apiAuth.put<{ status: ItemStatus }>(`/items/${itemId}/status`, { status }, { timeout });
    },
};

export default dishStatusApi;
