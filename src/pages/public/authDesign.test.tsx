// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";
import WeekHoursFields from "../../components/account/WeekHoursFields";
import { blankWeek } from "../../utils/businessHours";

// AGF-S2-48: the redesigned login and registration name every field, connect help and errors to it, announce the steps, and
// send exactly what they sent before.

const register = vi.fn();
const login = vi.fn();
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => ({ register, login, loading: false }) }));
vi.mock("react-phone-number-input", () => ({
    default: ({ id, value, onChange, ...rest }: { id?: string; value?: string; onChange: (v: string) => void; "aria-invalid"?: boolean; "aria-describedby"?: string }) => (
        <input id={id} aria-invalid={rest["aria-invalid"]} aria-describedby={rest["aria-describedby"]} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    ),
    isValidPhoneNumber: () => true,
}));
const { default: RegisterWizard } = await import("./RegisterWizard.tsx");
const { default: Login } = await import("./Login.tsx");

beforeEach(() => { register.mockReset().mockResolvedValue(undefined); login.mockReset(); });
afterEach(() => cleanup());

const show = (page: React.ReactNode) => render(<ToastProvider><MemoryRouter>{page}</MemoryRouter></ToastProvider>);
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const go = () => screen.getByRole("button", { name: /^Continue/ }) as HTMLButtonElement;
const heading = () => screen.getByRole("heading", { level: 1 });
/** The text a screen reader adds after the field's name. */
const described = (e: HTMLElement) => (e.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)!.textContent).join(" ");

function personal() {
    show(<RegisterWizard />);
    type("Full Name *", " Demo Owner ");
    type("Email *", "Owner@Example.com ");
    type("Password *", "Str0ng!Pass");
    type("Confirm Password *", "Str0ng!Pass");
}
function ethiopia() {
    type("Business Name *", "Cafe");
    type("Business Phone *", "+251911000000");
    type("Google Maps link *", "https://maps.app.goo.gl/AbC123xyz");
}

describe("login (AGF-S2-48)", () => {
    it("names its fields and links to registration, password reset and the landing page", () => {
        show(<Login />);
        expect(heading().textContent).toBe("Welcome back.");
        expect(field("Email").type).toBe("email");
        expect(field("Password").type).toBe("password");
        const to = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
        expect([to("Create an account"), to("Forgot password?"), to("Agafari, home page"), to("Back to home")]).toEqual(["/auth/register", "/auth/forgot-password", "/", "/"]);
    });

    it("shows and hides the password without sending the form", () => {
        show(<Login />);
        type("Password", "secret-pass");
        fireEvent.click(screen.getByRole("button", { name: "Show password" }));
        expect([field("Password").type, field("Password").value]).toEqual(["text", "secret-pass"]);
        fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
        expect(field("Password").type).toBe("password");
        expect(login).not.toHaveBeenCalled();
    });

    it("announces a refused sign-in", async () => {
        login.mockRejectedValueOnce(new Error("no"));
        show(<Login />);
        type("Email", "owner@example.com");
        type("Password", "secret-pass");
        fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
        expect((await screen.findByRole("alert")).textContent).toBe("Sign in failed. Please try again.");
    });
});

describe("registration (AGF-S2-48)", () => {
    it("names every field of every step", () => {
        personal();
        for (const label of ["Full Name *", "Email *", "Phone", "Password *", "Confirm Password *"]) expect(field(label).tagName, label).toBe("INPUT");
        fireEvent.click(go());
        ethiopia();
        fireEvent.change(field("Country *"), { target: { value: "US" } });
        for (const label of ["Business Name *", "Business Phone *", "Street Address *", "City *", "State *", "ZIP Code *", "Time zone *", "Google Maps link (optional)"]) {
            expect(field(label), label).toBeTruthy();
        }
        fireEvent.change(field("Country *"), { target: { value: "ET" } });
        type("Business Phone *", "+251911000000");
        fireEvent.click(go());
        expect(field("Restaurant short name *")).toBeTruthy();
    });

    it("lists the steps, marks the current one and moves to the new step's heading both ways", () => {
        personal();
        const steps = () => within(screen.getByRole("list", { name: "Registration steps" })).getAllByRole("listitem");
        const current = () => steps().map((li) => li.getAttribute("aria-current"));
        expect(steps()).toHaveLength(3);
        expect(heading().textContent).toBe("First, about you.");
        expect(document.activeElement).toBe(document.body); // opening the page moves nothing
        fireEvent.click(go());
        expect(heading().textContent).toBe("Now, your restaurant.");
        expect(document.activeElement).toBe(heading());
        expect(current()).toEqual([null, "step", null]);
        expect(steps()[0].textContent).toContain("Done");
        fireEvent.click(screen.getByRole("button", { name: "Back" }));
        expect(document.activeElement).toBe(heading());
        expect(current()).toEqual(["step", null, null]);
        expect(field("Full Name *").value).toBe(" Demo Owner "); // nothing typed is lost
    });

    it("says why Continue isn't available and connects each problem to its field", () => {
        show(<RegisterWizard />);
        expect(go().disabled).toBe(true);
        expect(screen.getByText("Fill in the required fields to continue.")).toBeTruthy();
        type("Password *", "Str0ng!Pass");
        type("Confirm Password *", "Str0ng!Pas");
        expect(field("Confirm Password *").getAttribute("aria-invalid")).toBe("true");
        expect(described(field("Confirm Password *"))).toBe("Passwords do not match.");
        expect(screen.getByText("Correct the marked fields to continue.")).toBeTruthy();
        type("Phone", "+33123456789");
        expect(described(field("Phone"))).toBe("Enter a valid Ethiopian or US phone number.");
        expect(described(field("Password *"))).toContain("At least 8 characters");
    });

    it("sends exactly the same data as before", async () => {
        personal();
        fireEvent.click(go());
        ethiopia();
        fireEvent.click(go());
        fireEvent.click(screen.getByRole("checkbox", { name: "Open 24/7" }));
        type("Restaurant short name *", "Abol-Cafe");
        fireEvent.click(screen.getByRole("button", { name: "Complete signup" }));
        await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
        expect(register.mock.calls[0][0]).toEqual({
            fullName: "Demo Owner", email: "owner@example.com", phoneNumber: undefined, password: "Str0ng!Pass",
            businessName: "Cafe", businessPhone: "+251911000000", country: "ET", locationUrl: "https://maps.app.goo.gl/AbC123xyz",
            customSubdomain: "abol-cafe", currency: "ETB", open24_7: true, businessHours: [],
        });
    });
});

it("shows the same hours list on the account page, with that page's look (AGF-S2-58)", () => {
    const open = { enabled: true, start: "08:00", end: "22:00" };
    render(<WeekHoursFields week={{ ...blankWeek(), Mon: open, Tue: open }} onChange={() => {}} attempt={0} />);
    expect(screen.getByRole("button", { name: "Copy to all open days (Monday 08:00–22:00)" })).toBeTruthy();
    expect(screen.getAllByText("Closed")).toHaveLength(5);
    expect(document.querySelector("[class*='au-']")).toBeNull();
});
