import { beforeEach, describe, expect, it, vi } from "vitest";

// AGF-S2-59, docs UNDO.md: the server overwrites a dish's status without looking, so the page looks first (R1), sends only
// the status (R2) and checks what is true after a failure (R4).

const get = vi.fn();
const set = vi.fn();
vi.mock("../../api/dishStatusApi", () => ({ default: { get, set } }));
const { changeStock, checkStock } = await import("./dishChange");

const is = (status: string) => Promise.resolve({ data: { id: "d1", status } });
const refused = (status: number) => Promise.reject({ response: { status } });
const lost = () => Promise.reject({ code: "ERR_NETWORK", message: "Network Error" });
const timedOut = () => Promise.reject({ code: "ECONNABORTED", message: "timeout" });

beforeEach(() => { get.mockReset(); set.mockReset(); set.mockImplementation((_id: string, s: string) => is(s)); });

describe("look first, then change (R1)", () => {
    it("reads the dish, then sends only the new status", async () => {
        const order: string[] = [];
        get.mockImplementation(() => { order.push("look"); return is("OUT_OF_STOCK"); });
        set.mockImplementation(() => { order.push("change"); return is("AVAILABLE"); });
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "done", now: "AVAILABLE" });
        expect(order).toEqual(["look", "change"]);
        expect(set.mock.calls).toEqual([["d1", "AVAILABLE"]]);
    });

    it("undoes with the opposite status only while the dish is available", async () => {
        get.mockReturnValue(is("AVAILABLE"));
        expect(await changeStock("d1", "OUT_OF_STOCK")).toEqual({ result: "done", now: "OUT_OF_STOCK" });
        expect(set.mock.calls).toEqual([["d1", "OUT_OF_STOCK"]]);
    });

    it.each(["AVAILABLE", "OUT_OF_STOCK"] as const)("never makes a dish public that was hidden meanwhile (to %s)", async (to) => {
        get.mockReturnValue(is("UNAVAILABLE"));
        expect(await changeStock("d1", to)).toEqual({ result: "hidden", now: "UNAVAILABLE" });
        expect(set).not.toHaveBeenCalled();
    });

    it.each(["AVAILABLE", "OUT_OF_STOCK"] as const)("sends nothing when someone else already set it to %s", async (to) => {
        get.mockReturnValue(is(to));
        expect(await changeStock("d1", to)).toEqual({ result: "already", now: to });
        expect(set).not.toHaveBeenCalled();
    });

    it("sends nothing for a deleted dish, or when the look itself fails", async () => {
        get.mockImplementation(() => refused(404));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "gone", now: "GONE" });
        get.mockImplementation(lost);
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "unread" });
        expect(set).not.toHaveBeenCalled();
    });
});

describe("a failure is checked, not guessed (R4)", () => {
    it("after a refusal: still sold out, or saved after all", async () => {
        set.mockImplementation(() => refused(500));
        get.mockReturnValue(is("OUT_OF_STOCK"));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "failed", now: "OUT_OF_STOCK" });
        get.mockReset().mockReturnValueOnce(is("OUT_OF_STOCK")).mockReturnValueOnce(is("AVAILABLE"));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "done", now: "AVAILABLE" });
        expect(set).toHaveBeenCalledTimes(2);
    });

    it("dish deleted or hidden between the look and the change", async () => {
        set.mockImplementation(() => refused(404));
        get.mockReturnValueOnce(is("OUT_OF_STOCK")).mockImplementationOnce(() => refused(404));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "gone", now: "GONE" });
        set.mockImplementation(() => refused(500));
        get.mockReturnValueOnce(is("OUT_OF_STOCK")).mockReturnValueOnce(is("UNAVAILABLE"));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "hidden", now: "UNAVAILABLE" });
    });

    it("stays unknown when nothing answers, and when a request that timed out may still arrive", async () => {
        set.mockImplementation(lost);
        get.mockReturnValueOnce(is("OUT_OF_STOCK")).mockImplementationOnce(lost);
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "unsure" });
        set.mockImplementation(timedOut);
        get.mockReturnValue(is("OUT_OF_STOCK"));
        expect(await changeStock("d1", "AVAILABLE")).toEqual({ result: "unsure" });
    });

    it("'Check again' only reads", async () => {
        get.mockReturnValueOnce(is("AVAILABLE")).mockReturnValueOnce(is("OUT_OF_STOCK")).mockReturnValueOnce(is("UNAVAILABLE")).mockImplementationOnce(lost);
        expect(await checkStock("d1", "AVAILABLE")).toEqual({ result: "done", now: "AVAILABLE" });
        expect(await checkStock("d1", "AVAILABLE")).toEqual({ result: "failed", now: "OUT_OF_STOCK" });
        expect(await checkStock("d1", "AVAILABLE")).toEqual({ result: "hidden", now: "UNAVAILABLE" });
        expect(await checkStock("d1", "AVAILABLE")).toEqual({ result: "unsure" });
        expect(set).not.toHaveBeenCalled();
    });
});
