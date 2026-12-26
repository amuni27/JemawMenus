// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// AGF-S2-20: the QR page encodes the configured guest menu address, prints the A5 sheet and the table tent, downloads
// with safe file names, and shows no QR at all when the configured address is invalid (fail closed, D2).

const qrProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }));
vi.mock("react-qr-code", () => ({
    default: (props: Record<string, unknown>) => {
        qrProps.last = props;
        return <svg data-testid="qr" data-value={String(props.value)} viewBox="0 0 37 37"><path d="M0 0h1v1H0z" /></svg>;
    },
}));

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => auth.value }));

const listMenus = vi.hoisted(() => vi.fn());
vi.mock("../../api/menuApi", () => ({ default: { listMenus } }));

const { default: QRPage } = await import("./QRPage.tsx");

let written = "";
beforeEach(() => {
    qrProps.last = null;
    written = "";
    listMenus.mockReset().mockResolvedValue({ data: [{ id: "m1", name: "Lunch", active: true, visibility: "PUBLIC" }] });
    auth.value = { business: { id: "biz-1", name: `Abol <Café>`, logoUrl: "https://images.test.invalid/logo.png" } };
    vi.stubGlobal("open", vi.fn(() => ({
        document: { open: vi.fn(), write: (html: string) => { written += html; }, close: vi.fn() },
        focus: vi.fn(),
    })));
});
afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const renderPage = () => render(<MemoryRouter><QRPage /></MemoryRouter>);

describe("QR page", () => {
    // AC2, AC11
    it("encodes exactly the displayed, configured guest menu address with error correction M", () => {
        vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "http://localhost:5175/");
        renderPage();

        expect(qrProps.last?.value).toBe("http://localhost:5175/biz-1/menu");
        expect(qrProps.last?.level).toBe("M");
        expect(screen.getByRole("link", { name: "http://localhost:5175/biz-1/menu" })).toBeTruthy();
    });

    // AC1
    it("keeps the existing address when nothing is configured", () => {
        vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "");
        renderPage();
        expect(qrProps.last?.value).toBe("https://agafari-menu.onrender.com/biz-1/menu");
    });

    // AC13
    it("offers PNG, SVG, A5 sheet and table tent actions", () => {
        renderPage();
        for (const name of ["Download PNG", "Download SVG", "Print A5 sheet", "Print table tent"]) {
            expect(screen.getByRole("button", { name })).toBeTruthy();
        }
        expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
    });

    // AC4, AC13
    it("shows an alert and no QR, download or print when the configured address is invalid", () => {
        vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "ftp://menu.example.test");
        renderPage();

        expect(screen.getByRole("alert").textContent).toContain("The guest menu address isn't configured correctly");
        expect(screen.queryByTestId("qr")).toBeNull();
        expect(qrProps.last).toBeNull();
        expect(screen.queryByRole("button", { name: /Download|Print/ })).toBeNull();
    });

    // AC6, AC9
    it("prints the A5 sheet with the escaped name, logo, QR and address", () => {
        vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "http://localhost:5175");
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Print A5 sheet" }));

        expect(window.open).toHaveBeenCalledTimes(1);
        expect(written).toContain("size: A5 portrait");
        expect(written).toContain("Abol &lt;Café&gt;");
        expect(written).not.toContain("Abol <Café>");
        expect(written).toContain('src="https://images.test.invalid/logo.png"');
        expect(written).toContain('data-value="http://localhost:5175/biz-1/menu"');
        expect(written).toContain("http://localhost:5175/biz-1/menu</");
    });

    // AC7, AC8
    it("prints the table tent, without a logo when the restaurant has none", () => {
        auth.value = { business: { id: "biz-1", name: "Abol", logoUrl: null } };
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "Print table tent" }));

        expect(written).toContain("size: A4 landscape");
        expect(written).toContain('class="panel flipped"');
        expect(written).not.toContain("<img");
    });

    // AC9, AC10
    it("downloads the SVG with a safe file name", () => {
        const created = vi.fn(() => "blob:qr");
        vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }));
        const names: string[] = [];
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            names.push(this.download);
        });
        renderPage();

        fireEvent.click(screen.getByRole("button", { name: "Download SVG" }));

        expect(created).toHaveBeenCalledTimes(1);
        expect(names).toEqual(["abol-caf-qr.svg"]);
    });
});

// AGF-S2-60: Concept B. Every action says what happened, also when it fails; nothing is claimed that isn't known.
describe("QR page, Concept B", () => {
    const URL_ = "http://localhost:5175/biz-1/menu";
    const button = (name: string) => screen.getByRole("button", { name });
    const said = (name: string) => within(screen.getByRole("region", { name })).getByRole("status").textContent;
    const settled = () => act(async () => { await Promise.resolve(); });
    beforeEach(() => { vi.stubEnv("VITE_PUBLIC_MENU_BASE_URL", "http://localhost:5175"); });

    it("shows the restaurant and opens the same address as the code in a new tab", async () => {
        renderPage(); await settled();
        expect(screen.getByRole("heading", { name: "Abol <Café>" })).toBeTruthy();
        const open = screen.getByRole("link", { name: /^Open guest menu/ });
        expect([open.getAttribute("href"), open.getAttribute("target"), open.getAttribute("rel")]).toEqual([URL_, "_blank", "noopener noreferrer"]);
        for (const qr of screen.getAllByTestId("qr")) expect(qr.getAttribute("data-value")).toBe(URL_); // the previews too
        expect(document.body.textContent).not.toMatch(/\bactive\b/i);
    });

    it("explains each action without changing its name", async () => {
        renderPage(); await settled();
        for (const [name, what] of [["Download PNG", /social media/], ["Download SVG", /print shops/], ["Print A5 sheet", /door/], ["Print table tent", /fold/]] as const) {
            const id = button(name).getAttribute("aria-describedby")!;
            expect(document.getElementById(id)?.textContent).toMatch(what);
        }
    });

    it("copies the address in the code and says so", async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        vi.stubGlobal("navigator", { clipboard: { writeText } });
        renderPage();
        fireEvent.click(button("Copy link"));
        await waitFor(() => expect(said("Your QR code")).toBe("Link copied."));
        expect(writeText).toHaveBeenCalledWith(URL_);
    });

    it("says when the link couldn't be copied", async () => {
        vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
        renderPage();
        fireEvent.click(button("Copy link"));
        await waitFor(() => expect(said("Your QR code")).toMatch(/^Couldn't copy the link/));
        expect(button("Copy link")).toBeTruthy();
    });

    it("says that the print page opened, never that something was printed", async () => {
        renderPage(); await settled();
        fireEvent.click(button("Print table tent"));
        expect(said("Print")).toBe("The print page opened in a new window.");
    });

    it("says when the browser blocked the print window", async () => {
        vi.stubGlobal("open", vi.fn(() => null));
        renderPage(); await settled();
        fireEvent.click(button("Print A5 sheet"));
        expect(said("Print")).toMatch(/^Your browser blocked the print window/);
        expect(written).toBe("");
    });

    it("prints the code without the border of the files, which the print pages add themselves", async () => {
        renderPage(); await settled();
        fireEvent.click(button("Print A5 sheet"));
        expect(written).toContain('viewBox="0 0 37 37"');
        expect(written).not.toContain('viewBox="-4');
    });

    it("downloads an SVG with a white border of four modules", async () => {
        let blob: Blob | undefined;
        vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => { blob = b; return "blob:qr"; }, revokeObjectURL: vi.fn() }));
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
        renderPage(); await settled();
        fireEvent.click(button("Download SVG"));
        expect(said("Download")).toBe("File downloaded.");
        const text = await new Promise<string>((done) => { const f = new FileReader(); f.onload = () => done(String(f.result)); f.readAsText(blob!); });
        expect(text).toContain('viewBox="-4 -4 45 45"');
    });

    it("says when the PNG couldn't be created, and lets the owner try again", async () => {
        vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:qr", revokeObjectURL: vi.fn() }));
        vi.stubGlobal("Image", class { onerror?: () => void; onload?: () => void; set src(_: string) { setTimeout(() => this.onerror?.()); } });
        renderPage(); await settled();
        fireEvent.click(button("Download PNG"));
        expect(button("Download PNG").getAttribute("aria-disabled")).toBe("true");
        await waitFor(() => expect(said("Download")).toMatch(/^The image couldn't be created/));
        expect(button("Download PNG").getAttribute("aria-disabled")).toBeNull();
    });

    it("warns only when the menus confirm that guests see none", async () => {
        const warning = () => screen.queryByText("Guests who scan now see “Menu coming soon”");
        listMenus.mockResolvedValue({ data: [{ id: "a", active: false }, { id: "b", active: true, visibility: "PRIVATE" }] });
        renderPage();
        await waitFor(() => expect(warning()).toBeTruthy());
        expect(screen.getByRole("link", { name: "Go to Menus" }).getAttribute("href")).toBe("/biz-1/admin/menus");
        cleanup();
        for (const answer of [() => Promise.resolve({ data: [{ id: "m1", active: true, visibility: "PUBLIC" }] }), () => Promise.reject(new Error("offline")), () => Promise.resolve({ data: "?" })]) {
            listMenus.mockImplementation(answer);
            renderPage(); await settled(); await settled();
            expect(warning()).toBeNull();
            expect(button("Print A5 sheet")).toBeTruthy();
            cleanup();
        }
    });

    it("doesn't blame the address when the restaurant is missing: loading, then Try again", async () => {
        auth.value = { business: null, loading: true };
        const view = renderPage();
        expect(screen.getByRole("status").textContent).toBe("Loading your QR code");
        expect(screen.queryByRole("alert")).toBeNull();
        const refresh = vi.fn().mockResolvedValue(false);
        auth.value = { business: null, loading: false, refresh };
        view.rerender(<MemoryRouter><QRPage /></MemoryRouter>);
        expect(screen.getByRole("alert").textContent).toContain("Your restaurant couldn't be loaded");
        expect(screen.queryByText(/isn't configured/)).toBeNull();
        fireEvent.click(button("Try again")); await settled();
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(listMenus).not.toHaveBeenCalled();
    });

    it("shows the first letter instead of a logo that can't be loaded, in the previews too", async () => {
        renderPage(); await settled();
        expect(document.querySelectorAll("img")).toHaveLength(3);
        fireEvent.error(document.querySelector("img")!);
        expect(document.querySelectorAll("img")).toHaveLength(0);
        expect(screen.getByText("A")).toBeTruthy();
    });
});
