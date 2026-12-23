// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-39: the registration Hours step suggests no hours, explains what is missing under the day concerned, and sends
// nothing until the hours are valid.

const register = vi.fn();
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ register, loading: false }) }));
vi.mock("react-phone-number-input", () => ({
    default: (props: { placeholder?: string; value?: string; onChange: (v: string) => void }) => (
        <input aria-label={props.placeholder} value={props.value ?? ""} onChange={(e) => props.onChange(e.target.value)} />
    ),
    isValidPhoneNumber: () => true,
}));
const { default: RegisterWizard } = await import("./RegisterWizard.tsx");

beforeEach(() => register.mockReset().mockResolvedValue(undefined));
afterEach(() => cleanup());

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NO_OPEN_DAY = "Choose at least one open day, or select Open 24/7.";
const fieldBox = (label: string) => screen.getByText(label).parentElement as HTMLElement;
const typeInto = (label: string, value: string) => fireEvent.change(within(fieldBox(label)).getByRole("textbox"), { target: { value } });
const next = () => fireEvent.click(screen.getByRole("button", { name: /next/i }));
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Complete Signup" }));
const day = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const time = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => { fireEvent.change(time(name), { target: { value } }); fireEvent.blur(time(name)); };
const setDay = (name: string, start: string, end: string) => {
    fireEvent.click(day(name));
    type(`${name} opening time`, start);
    type(`${name} closing time`, end);
};

function toHours(shortName = "late-bar") {
    render(<ToastProvider><MemoryRouter><RegisterWizard /></MemoryRouter></ToastProvider>);
    typeInto("Full Name *", "Late Owner");
    typeInto("Email *", "owner@example.com");
    const pw = document.querySelectorAll("input[type=password]");
    fireEvent.change(pw[0], { target: { value: "Str0ng!Pass" } });
    fireEvent.change(pw[1], { target: { value: "Str0ng!Pass" } });
    next();
    typeInto("Business Name *", "Late Bar");
    fireEvent.change(screen.getByLabelText("Enter business phone number"), { target: { value: "+251911000000" } });
    typeInto("Google Maps link *", "https://maps.app.goo.gl/AbC123xyz");
    next();
    if (shortName) typeInto("Restaurant short name *", shortName);
}
const sentHours = () => register.mock.calls[0][0].businessHours;

describe("registration hours", () => {
    it("start with every day closed and no times, and say what is needed (AC6)", () => {
        toHours();
        for (const name of NAMES) {
            expect(day(name).checked).toBe(false);
            expect([time(`${name} opening time`).value, time(`${name} closing time`).value]).toEqual(["", ""]);
        }
        expect(screen.getByText(NO_OPEN_DAY)).toBeTruthy();
        expect(document.querySelector("[aria-invalid=true]")).toBeNull(); // guidance, not an error yet
    });

    it("send nothing without an open day, and move to the first day (AC7)", () => {
        toHours();
        submit();
        expect(register).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(day("Monday"));
        expect(screen.getByRole("alert").textContent).toBe(NO_OPEN_DAY);
    });

    it("show every missing time under its day and move to the first; correcting them registers (AC5, AC7)", async () => {
        toHours();
        fireEvent.click(day("Tuesday"));
        expect(screen.queryByText("Enter an opening time for Tuesday.")).toBeNull(); // not before the owner has a chance
        fireEvent.click(day("Friday"));
        type("Friday opening time", "18:00");
        submit();
        expect(register).not.toHaveBeenCalled();
        for (const message of ["Enter an opening time for Tuesday.", "Enter a closing time for Tuesday.", "Enter a closing time for Friday."]) {
            expect(screen.getByText(message)).toBeTruthy();
        }
        expect(document.activeElement).toBe(time("Tuesday opening time"));

        fireEvent.click(day("Tuesday"));
        type("Friday closing time", "02:00");
        submit();
        await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
        expect(sentHours()).toHaveLength(7);
        expect(sentHours()[4]).toEqual({ dayOfWeek: "FRIDAY", isOpen: true, startTime: "18:00", endTime: "02:00" });
        expect(sentHours()[1]).toEqual({ dayOfWeek: "TUESDAY", isOpen: false, startTime: null, endTime: null });
    });

    it("explain a missing time as soon as the owner leaves the field", () => {
        toHours();
        fireEvent.click(day("Friday"));
        fireEvent.blur(time("Friday opening time"));
        expect(screen.getByText("Enter an opening time for Friday.")).toBeTruthy();
        expect(screen.queryByText("Enter a closing time for Friday.")).toBeNull();
    });

    it("refuse equal times and show the next-day hint for overnight ones (AC5, AC9)", () => {
        toHours();
        setDay("Friday", "09:00", "09:00");
        expect(screen.getByText("Opening and closing times can't be the same.")).toBeTruthy();
        type("Friday closing time", "02:00");
        expect(screen.queryByText("Opening and closing times can't be the same.")).toBeNull();
        const hint = screen.getByText("Closes at 02:00 on Saturday.");
        expect(time("Friday closing time").getAttribute("aria-describedby")).toBe(hint.id);
    });

    it("keep the typed times when a day is closed and opened again", () => {
        toHours();
        setDay("Friday", "18:00", "02:00");
        fireEvent.click(day("Friday"));
        fireEvent.click(day("Friday"));
        expect([time("Friday opening time").value, time("Friday closing time").value]).toEqual(["18:00", "02:00"]);
    });

    it("copy one day's hours to all open days (D6)", async () => {
        toHours();
        setDay("Monday", "18:00", "02:00");
        expect(screen.queryByRole("button", { name: /Copy these hours/ })).toBeNull(); // no other open day
        fireEvent.click(day("Friday"));
        fireEvent.click(day("Sunday"));
        const copy = screen.getByRole("button", { name: "Copy these hours to all open days (Monday 18:00–02:00)" });
        fireEvent.click(copy);
        expect(document.body.contains(copy)).toBe(true); // keyboard focus isn't lost
        expect(screen.getByRole("status").textContent).toBe("Monday's hours copied to all open days.");
        submit();
        await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
        expect(sentHours().filter((h: { isOpen: boolean }) => h.isOpen).map((h: { dayOfWeek: string; startTime: string; endTime: string }) =>
            `${h.dayOfWeek} ${h.startTime}-${h.endTime}`)).toEqual(["MONDAY 18:00-02:00", "FRIDAY 18:00-02:00", "SUNDAY 18:00-02:00"]);
    });

    it("aren't needed for Open 24/7", async () => {
        toHours();
        fireEvent.click(screen.getByRole("checkbox", { name: "Open 24/7" }));
        submit();
        await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
        expect(register.mock.calls[0][0]).toMatchObject({ open24_7: true, businessHours: [] });
    });

    it("bring the owner back to the step with a backend error under its day, keeping every entry (AC8)", async () => {
        register.mockRejectedValueOnce({ response: { status: 400, data: { message: "Validation failed",
            fieldErrors: [{ field: "businessHours[4].endTime", message: "Backend says no" }] } } });
        toHours();
        setDay("Friday", "18:00", "02:00");
        submit();
        expect(await screen.findByText("Backend says no")).toBeTruthy();
        expect(time("Friday closing time").getAttribute("aria-invalid")).toBe("true");
        expect(time("Friday closing time").value).toBe("02:00");
        expect((within(fieldBox("Restaurant short name *")).getByRole("textbox") as HTMLInputElement).value).toBe("late-bar");
        expect(screen.queryByText("Validation failed")).toBeNull();
    });

    it("explain a missing short name too, instead of a button that does nothing", () => {
        toHours("");
        setDay("Friday", "18:00", "02:00");
        submit();
        expect(register).not.toHaveBeenCalled();
        const shortName = within(fieldBox("Restaurant short name *"));
        expect(shortName.getByText("Use 3 to 30 lowercase letters, numbers or single hyphens.")).toBeTruthy();
        expect(document.activeElement).toBe(shortName.getByRole("textbox"));
    });
});
