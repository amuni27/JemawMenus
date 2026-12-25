// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-57: Create and Edit Menu in the approved design. What is saved is covered by menuForm, menuPublishing and
// MenuWizard.publish; this file covers names and descriptions of the fields, errors, the "After saving" box and the page frame.

const listMenuTypes = vi.fn(), createMenu = vi.fn(), updateMenu = vi.fn(), getMenu = vi.fn(), getPlan = vi.fn();
vi.mock("../../api/planApi", () => ({ default: { get: getPlan } }));
vi.mock("../../api/menuApi", () => ({ default: { listMenuTypes, createMenu, updateMenu, getMenu } }));
vi.mock("../../api/emailVerificationApi", () => ({ emailVerificationApi: { resend: vi.fn() } }));

const { default: MenuCreatePage } = await import("./MenuCreatePage.tsx");
const { default: MenuEditPage } = await import("./MenuEditPage.tsx");

const NETWORK = Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
const MENU = { id: "m1", businessId: "biz-1", name: "Staff Menu", nameAm: "", description: "For staff", menuTypeId: "t-lunch", visibility: "PUBLIC", active: true };
const refusal = (status: number, code: string, message: string) => ({ response: { status, data: { code, message } } });

beforeEach(() => {
    [listMenuTypes, createMenu, updateMenu, getMenu, getPlan].forEach((m) => m.mockReset());
    listMenuTypes.mockResolvedValue({ data: [{ id: "t-lunch", name: "Lunch" }, { id: "t-dinner", name: "Dinner" }] });
    getPlan.mockResolvedValue({ data: { visible: false } });
});
afterEach(() => cleanup());

async function open(path = "new", ready = true) {
    render(
        <ToastProvider>
            <MemoryRouter initialEntries={[`/biz-1/admin/menus/${path}`]}>
                <Routes>
                    <Route path="/:tenantSlug/admin/menus" element={<p>Menus list</p>} />
                    <Route path="/:tenantSlug/admin/menus/new" element={<MenuCreatePage />} />
                    <Route path="/:tenantSlug/admin/menus/:menuId/edit" element={<MenuEditPage />} />
                </Routes>
            </MemoryRouter>
        </ToastProvider>
    );
    if (ready) await screen.findByRole("option", { name: "Lunch" });
}
const edit = async (menu = {}) => { getMenu.mockResolvedValue({ data: { ...MENU, ...menu } }); await open("m1/edit"); };
const name = () => screen.getByRole("textbox", { name: "Menu Name" }) as HTMLInputElement;
const type = () => screen.getByRole("combobox", { name: "Menu Type" }) as HTMLSelectElement;
const description = () => screen.getByRole("textbox", { name: "Description (optional)" }) as HTMLTextAreaElement;
const published = () => screen.getByRole("checkbox", { name: "Published" }) as HTMLInputElement;
const radio = (label: string) => screen.getByRole("radio", { name: label }) as HTMLInputElement;
const box = () => screen.getByTestId("after-saving").textContent;
const describedBy = (e: HTMLElement) => (e.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(" ");
const save = () => fireEvent.click(screen.getByRole("button", { name: /^(Save Menu|Save changes)$/ }));
const fill = () => { fireEvent.change(name(), { target: { value: "Dinner" } }); fireEvent.change(type(), { target: { value: "t-dinner" } }); };

describe("menu form: page frame", () => {
    it.each([
        ["Create menu", "Start with the basics", "Save Menu", () => open()],
        ["Edit menu", "Change this menu's details", "Save changes", () => edit()],
    ])("%s has a title, a sentence, two ways back and its button", async (title, sentence, button, show) => {
        await show();
        expect(screen.getByRole("heading", { level: 2, name: title })).toBeTruthy();
        expect(screen.getByText(sentence, { exact: false })).toBeTruthy();
        expect(screen.getByRole("button", { name: button })).toBeTruthy();
        for (const back of ["Back to Menus", "Cancel"]) expect(screen.getByRole("link", { name: back }).getAttribute("href")).toBe("/biz-1/admin/menus");
        for (const part of ["Menu details", "Publishing settings"]) expect(screen.getByRole("region", { name: part })).toBeTruthy();
    });

    it("Cancel leaves without saving", async () => {
        await open();
        fill();
        fireEvent.click(screen.getByRole("link", { name: "Cancel" }));
        expect(screen.getByText("Menus list")).toBeTruthy();
        expect(createMenu).not.toHaveBeenCalled();
    });

    it("keeps the title and the way back while the menu loads and when it can't load", async () => {
        let fail!: (e: unknown) => void;
        getMenu.mockReturnValueOnce(new Promise((_, r) => (fail = r))).mockResolvedValueOnce({ data: MENU });
        await open("m1/edit", false);
        expect(within(screen.getByRole("status")).getByText("Loading menu")).toBeTruthy();
        expect(screen.getByRole("link", { name: "Back to Menus" })).toBeTruthy();
        fail(NETWORK);
        expect((await screen.findByRole("alert")).textContent).toContain("Could not reach the server");
        expect(screen.getByRole("heading", { level: 2, name: "Edit menu" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        await waitFor(() => expect(name().value).toBe("Staff Menu"));
    });
});

describe("menu form: fields", () => {
    it("every field has a name, and its help belongs to it", async () => {
        await open();
        expect(name().required).toBe(true);
        expect(type().required).toBe(true);
        expect(describedBy(screen.getByRole("textbox", { name: "Name in Amharic (optional)" }))).toBe("Guests who choose Amharic see this name.");
        expect(describedBy(type())).toBe("Guests first see the menu whose type fits the time of day.");
        expect(describedBy(radio("Public"))).toBe("Guests can see it once it's published.");
        expect(describedBy(radio("Private"))).toBe("Only you can see it, even when published.");
        expect(describedBy(published())).toBe("Tick this when the menu is ready.");
        expect(screen.getByRole("option", { name: "Choose a type" })).toBeTruthy();
    });

    it("counts the 255 characters of the description down", async () => {
        await edit({ description: "" });
        expect(description().maxLength).toBe(255);
        expect(describedBy(description())).toBe("Shown on your Menus page. 255 left.");
        fireEvent.change(description(), { target: { value: "x".repeat(250) } });
        expect(describedBy(description())).toBe("Shown on your Menus page. 5 left.");
    });

    it("loads the menu types again without losing what was typed", async () => {
        listMenuTypes.mockReset();
        listMenuTypes.mockRejectedValueOnce(NETWORK).mockResolvedValueOnce({ data: [{ id: "t-lunch", name: "Lunch" }] });
        await open("new", false);
        const again = await screen.findByRole("button", { name: "Try again" });
        expect(describedBy(type())).toContain("Could not reach the server");
        fireEvent.change(name(), { target: { value: "Dinner" } });
        save(); // still offers the way out
        expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
        fireEvent.click(again);
        expect(type().disabled).toBe(true);
        await screen.findByRole("option", { name: "Lunch" });
        expect(document.activeElement).toBe(type());
        expect(name().value).toBe("Dinner");
        expect(screen.queryByText(/Could not reach the server/)).toBeNull();
    });
});

describe("menu form: errors", () => {
    it("links each error to its field, goes to the first one, and removes it once filled in", async () => {
        await open();
        save();
        expect(document.activeElement).toBe(name());
        expect(name().getAttribute("aria-invalid")).toBe("true");
        expect(describedBy(name())).toBe("Name is required");
        expect(describedBy(type())).toContain("Menu type is required");

        fireEvent.change(name(), { target: { value: " " } });
        expect(screen.getByText("Name is required")).toBeTruthy();
        fireEvent.change(name(), { target: { value: "Dinner" } });
        expect(screen.queryByText("Name is required")).toBeNull();
        expect(name().getAttribute("aria-invalid")).toBeNull();
        expect(screen.getByText("Menu type is required")).toBeTruthy();

        save();
        expect(document.activeElement).toBe(type());
        expect(createMenu).not.toHaveBeenCalled();
    });

    it("goes to the field the server refused", async () => {
        createMenu.mockRejectedValue({ response: { status: 400, data: { message: "Validation failed", fieldErrors: [{ field: "nameAm", message: "size must be between 0 and 255" }] } } });
        await open();
        fill();
        save();
        await screen.findByText("size must be between 0 and 255");
        const am = screen.getByRole("textbox", { name: "Name in Amharic (optional)" });
        expect(document.activeElement).toBe(am);
        expect(describedBy(am)).toContain("size must be between 0 and 255");
    });

    it("moves to a save error or a refusal above the form", async () => {
        createMenu.mockRejectedValueOnce({ response: { status: 409, data: { message: "Request conflicts with existing data" } } })
            .mockRejectedValueOnce(refusal(403, "EMAIL_NOT_VERIFIED", "Verify your email to publish menus."));
        await open();
        fill();
        save();
        const alert = await screen.findByRole("alert");
        await waitFor(() => expect(document.activeElement?.contains(alert)).toBe(true));
        expect(document.activeElement).not.toBe(document.body);
        fireEvent.click(published());
        save();
        const notice = await screen.findByRole("region", { name: "Publishing refused" });
        await waitFor(() => expect(document.activeElement?.contains(notice)).toBe(true));
        expect(document.activeElement).not.toBe(document.body);
    });
});

describe("menu form: Visibility and Published", () => {
    it("says what saving will do for all four combinations, and neither choice changes the other", async () => {
        await open();
        expect([radio("Public").checked, published().checked]).toEqual([true, false]);
        expect(box()).toBe("After saving: UnpublishedGuests can't see this menu until you publish it.");
        fireEvent.click(published());
        expect(radio("Public").checked).toBe(true);
        expect(box()).toBe("After saving: LiveGuests can see this menu with your QR code.");
        fireEvent.click(radio("Private"));
        expect(published().checked).toBe(true);
        expect(box()).toBe("After saving: PrivateIt's published, but only you can see it.");
        fireEvent.click(published());
        expect(radio("Private").checked).toBe(true);
        expect(box()).toBe("After saving: UnpublishedGuests can't see this menu. It would stay hidden after publishing, because it's Private.");
        expect(createMenu).not.toHaveBeenCalled();
    });

    it("Edit shows today's status only when saving would change it", async () => {
        await edit();
        expect(box()).toBe("After saving: LiveGuests can see this menu with your QR code.");
        fireEvent.click(published());
        expect(box()).toBe("After saving: Unpublished now LiveGuests can't see this menu until you publish it.");
        expect(updateMenu).not.toHaveBeenCalled();
    });

    it("doesn't promise Live while publishing needs a plan, and leaves the checkbox usable", async () => {
        getPlan.mockResolvedValue({ data: { visible: true, publishAllowed: false } });
        await open();
        await screen.findByText("Publishing needs a plan; you can save this menu as a draft.");
        expect(box()).toContain("Unpublished");
        fireEvent.click(published());
        expect(box()).toBe("Can't be published yet.Choose a plan first, or save it without publishing.");
        fireEvent.click(radio("Private")); // a private menu needs no plan
        expect(box()).toContain("After saving: Private");
        expect(published().disabled).toBe(false);
    });

    it("sends the owner to the Agafari team when plans can't be chosen in the app", async () => {
        getPlan.mockResolvedValue({ data: { visible: false, publishAllowed: false } });
        await open();
        await screen.findByText(/Publishing needs a plan/);
        fireEvent.click(published());
        expect(box()).toBe("Can't be published yet.Contact the Agafari team to choose a plan, or save it without publishing.");
    });

    it("a menu that is live already stays Live, even while publishing needs a plan", async () => {
        getPlan.mockResolvedValue({ data: { visible: true, publishAllowed: false } });
        await edit();
        await screen.findByText(/Publishing needs a plan/);
        expect(box()).toContain("After saving: Live");
    });

    it("after a refused email check it no longer says Live, until the choices change", async () => {
        createMenu.mockRejectedValue(refusal(403, "EMAIL_NOT_VERIFIED", "Verify your email to publish menus."));
        await open();
        fill();
        fireEvent.click(published());
        expect(box()).toContain("After saving: Live");
        save();
        await screen.findByRole("region", { name: "Publishing refused" });
        expect(box()).toBe("Can't be published yet.Verify your email first, or save it without publishing.");
        fireEvent.click(published());
        expect(box()).toContain("After saving: Unpublished");
    });
});
