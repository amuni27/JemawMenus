import dishStatusApi from "../../api/dishStatusApi";
import { isNotFound } from "../../utils/errorMessage";
import type { ItemStatus } from "../../types/menu";

// AGF-S2-59 (docs: owner-dashboard-b-plus/UNDO.md): "Back in stock" and its Undo. The server overwrites a dish's status without
// checking it, so a dish that a colleague hid meanwhile would become public again. Therefore: look first, change only what is
// as expected, and after a failure read the dish instead of guessing. What remains is the instant between look and change.

export type Target = "AVAILABLE" | "OUT_OF_STOCK";
export type Known = ItemStatus | "GONE";
export type Change = {
    /** already: someone else did it; unread: the look failed, nothing was sent; unsure: sent, but the outcome is unknown */
    result: "done" | "already" | "hidden" | "gone" | "failed" | "unread" | "unsure";
    /** The dish's status as the server last said; missing when unknown */
    now?: Known;
};

async function read(id: string): Promise<Known> {
    try {
        return (await dishStatusApi.get(id)).data.status;
    } catch (err) {
        if (isNotFound(err)) return "GONE";
        throw err;
    }
}

const opposite = (to: Target): Target => (to === "AVAILABLE" ? "OUT_OF_STOCK" : "AVAILABLE");
const other = (now: Known): Change => ({ result: now === "GONE" ? "gone" : "hidden", now });

export async function changeStock(id: string, to: Target): Promise<Change> {
    let now: Known;
    try {
        now = await read(id);
    } catch {
        return { result: "unread" };
    }
    if (now === to) return { result: "already", now };
    if (now !== opposite(to)) return other(now);
    try {
        await dishStatusApi.set(id, to);
        return { result: "done", now: to };
    } catch (err) {
        const change = await checkStock(id, to);
        // a request that timed out may still arrive, so "unchanged" isn't certain yet
        return change.result === "failed" && (err as { code?: string }).code === "ECONNABORTED" ? { result: "unsure" } : change;
    }
}

/** What became of a change that was sent. Only reads. */
export async function checkStock(id: string, to: Target): Promise<Change> {
    try {
        const now = await read(id);
        if (now === to) return { result: "done", now };
        return now === opposite(to) ? { result: "failed", now } : other(now);
    } catch {
        return { result: "unsure" };
    }
}
