// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "../ui/ToastContext";

// AGF-S2-39: the settings window shows the saved hours exactly, checks them before saving, and never saves over hours it
// couldn't load.

const getBusinessHours = vi.fn();
const updateBusinessHours = vi.fn();
vi.mock("../../api/profileApi", () => ({ profileApi: { getBusinessHours, updateBusinessHours } }));
const { default: BusinessHoursModal } = await import("./BusinessHoursModal.tsx");

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const stored = (open: Record<string, [string, string]>) => DAYS.map((d) => ({
    id: d, dayOfWeek: d, isOpen: !!open[d], startTime: open[d]?.[0] ?? null, endTime: open[d]?.[1] ?? null,
}));
const onSaved = vi.fn();
const onClose = vi.fn();
const business = (open24_7 = false) => ({ id: "b1", name: "Late Bar", open24_7, createdAt: new Date(), updatedAt: new Date() }) as never;

function open(open24_7 = false) {
    const biz = business(open24_7);
    return render(<ToastProvider><BusinessHoursModal open onClose={onClose} onSaved={onSaved} business={biz} /></ToastProvider>);
}
const save = () => screen.getByRole("button", { name: "Save Hours" }) as HTMLButtonElement;
const time = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const day = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const type = (name: string, value: string) => { fireEvent.change(time(name), { target: { value } }); fireEvent.blur(time(name)); };

beforeEach(() => {
    vi.clearAllMocks();
    getBusinessHours.mockReset().mockResolvedValue({ data: stored({ FRIDAY: ["18:00", "02:00"], SATURDAY: ["10:00", "22:00"] }) });
    updateBusinessHours.mockReset().mockResolvedValue({ data: [] });
});
afterEach(() => cleanup());

describe("saved hours", () => {
    it("are shown exactly and sent back unchanged (AC1, AC10)", async () => {
        open();
        await waitFor(() => expect(time("Friday opening time").value).toBe("18:00"));
        expect(time("Friday closing time").value).toBe("02:00");
        expect(screen.getByText("Closes at 02:00 on Saturday.")).toBeTruthy(); // AC9
        expect(day("Friday").checked).toBe(true);
        expect(day("Sunday").checked).toBe(false);

        fireEvent.click(save());
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        const sent = updateBusinessHours.mock.calls[0][1];
        expect(sent.open24_7).toBe(false);
        expect(sent.businessHours.filter((h: { isOpen: boolean }) => h.isOpen)).toEqual([
            { dayOfWeek: "FRIDAY", isOpen: true, startTime: "18:00", endTime: "02:00" },
            { dayOfWeek: "SATURDAY", isOpen: true, startTime: "10:00", endTime: "22:00" },
        ]);
    });

    it("a newly opened day starts blank, with no suggested hours (D4)", async () => {
        open();
        await waitFor(() => expect(day("Friday").checked).toBe(true));
        fireEvent.click(day("Sunday"));
        expect([time("Sunday opening time").value, time("Sunday closing time").value]).toEqual(["", ""]);
    });

    it("show a day missing from old data as closed, as guests see it, and stay editable", async () => {
        getBusinessHours.mockResolvedValue({ data: stored({ FRIDAY: ["18:00", "22:00"] }).slice(4, 5) });
        open();
        await waitFor(() => expect(time("Friday opening time").value).toBe("18:00"));
        expect(NAMES.filter((name) => day(name).checked)).toEqual(["Friday"]);
        expect(save().disabled).toBe(false);
    });

    it("can be entered for the first time when none are stored (404)", async () => {
        getBusinessHours.mockRejectedValue({ response: { status: 404, data: { message: "No business hour found" } } });
        open();
        await waitFor(() => expect(save().disabled).toBe(false));
        fireEvent.click(day("Monday"));
        type("Monday opening time", "08:00");
        type("Monday closing time", "22:00");
        fireEvent.click(save());
        await waitFor(() => expect(updateBusinessHours).toHaveBeenCalledTimes(1));
    });
});

describe("hours that couldn't be loaded (AC11)", () => {
    it.each([
        ["a server error", () => getBusinessHours.mockRejectedValueOnce({ response: { status: 500, data: {} } })],
        ["no connection", () => getBusinessHours.mockRejectedValueOnce({ code: "ERR_NETWORK", message: "Network Error" })],
        ["an unreadable answer", () => getBusinessHours.mockResolvedValueOnce({ data: "<html></html>" })],
        ["an empty answer", () => getBusinessHours.mockResolvedValueOnce({ data: [] })],
        ["unknown entries", () => getBusinessHours.mockResolvedValueOnce({ data: [{ day: 1 }] })],
    ])("can't be overwritten after %s, and load on Try again", async (_, fail) => {
        fail();
        open();
        expect(await screen.findByText("We couldn't load your current hours. Try again.")).toBeTruthy();
        expect(save().disabled).toBe(true);
        expect(screen.queryByRole("checkbox")).toBeNull(); // neither a day nor Open 24/7 can be chosen
        fireEvent.click(save());
        expect(updateBusinessHours).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await waitFor(() => expect(time("Friday closing time").value).toBe("02:00"));
        expect(save().disabled).toBe(false);
    });

    it("can't be saved while they are still loading", async () => {
        let answer: (v: unknown) => void = () => {};
        getBusinessHours.mockReturnValue(new Promise((r) => { answer = r; }));
        open();
        expect(save().disabled).toBe(true);
        expect(screen.queryByRole("checkbox")).toBeNull();
        await act(async () => answer({ data: stored({ FRIDAY: ["18:00", "02:00"] }) }));
        expect(save().disabled).toBe(false);
    });

    it("a late answer for a closed window doesn't replace the reopened one", async () => {
        let late: (v: unknown) => void = () => {};
        getBusinessHours.mockReturnValueOnce(new Promise((r) => { late = r; }));
        const biz = business();
        const ui = (isOpen: boolean) => <ToastProvider><BusinessHoursModal open={isOpen} onClose={onClose} onSaved={onSaved} business={biz} /></ToastProvider>;
        const view = render(ui(true));
        view.rerender(ui(false));
        view.rerender(ui(true));
        await waitFor(() => expect(time("Friday opening time").value).toBe("18:00"));
        await act(async () => late({ data: stored({ FRIDAY: ["09:00", "10:00"] }) }));
        expect(time("Friday opening time").value).toBe("18:00");
    });
});

describe("checks before saving", () => {
    it("shows an overlap on the right day, moves to it and sends nothing; correcting it saves (AC4)", async () => {
        open();
        await waitFor(() => expect(day("Friday").checked).toBe(true));
        type("Saturday opening time", "01:00");
        const message = "Friday's hours end at 02:00 on Saturday, after Saturday opens at 01:00.";
        expect(screen.getByText(message)).toBeTruthy(); // before saving
        fireEvent.click(save());
        expect(updateBusinessHours).not.toHaveBeenCalled();
        const field = time("Friday closing time");
        expect(document.activeElement).toBe(field);
        expect(field.getAttribute("aria-invalid")).toBe("true");
        expect(document.getElementById(field.getAttribute("aria-describedby")!)!.textContent).toBe(message);

        type("Friday closing time", "01:00");
        expect(screen.queryByText(message)).toBeNull();
        fireEvent.click(save());
        await waitFor(() => expect(updateBusinessHours).toHaveBeenCalledTimes(1));
    });

    it("shows a backend error under its day until the hours change (AC8)", async () => {
        updateBusinessHours.mockRejectedValueOnce({ response: { status: 400, data: { message: "Validation failed",
            fieldErrors: [{ field: "businessHours[4].endTime", message: "Backend says no" }] } } });
        open();
        await waitFor(() => expect(day("Friday").checked).toBe(true));
        fireEvent.click(save());
        expect(await screen.findByText("Backend says no")).toBeTruthy();
        expect(time("Friday closing time").getAttribute("aria-invalid")).toBe("true");
        expect(screen.queryByText("Validation failed")).toBeNull();
        expect(time("Friday closing time").value).toBe("02:00"); // kept
        type("Friday closing time", "03:00");
        expect(screen.queryByText("Backend says no")).toBeNull();
    });

    it("saves Open 24/7 without days, and starts blank when it is turned off (matrix 15)", async () => {
        open(true);
        expect(getBusinessHours).not.toHaveBeenCalled();
        fireEvent.click(save());
        await waitFor(() => expect(updateBusinessHours).toHaveBeenCalledWith("b1", { open24_7: true, businessHours: [] }));
        fireEvent.click(screen.getByRole("checkbox", { name: "Open 24 / 7" }));
        fireEvent.click(day("Monday"));
        expect(time("Monday opening time").value).toBe("");
    });
});
