// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-38: a category tab lands its category just below the sticky bar (which itself sits below the sticky header on
// wide screens), and stays highlighted until the guest scrolls or chooses something else.

const menuData = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../hooks/usePublicBusinessMenu", () => ({ usePublicBusinessMenu: () => menuData.value }));

const { default: CustomerMenu } = await import("./CustomerMenu.tsx");

const category = (id: string, name: string, menuId: string, sortOrder: number) =>
    ({ id, menuId, name, sortOrder, items: [{ id: `${id}-i`, name: `${name} dish`, price: 100, status: "AVAILABLE" }] });
const lunch = { id: "m1", name: "Lunch", currency: "ETB", categories: [category("mains", "Mains", "m1", 0), category("desserts", "Desserts", "m1", 1), category("drinks", "Drinks", "m1", 2)] };
const dinner = { id: "m2", name: "Dinner", currency: "ETB", categories: [category("grill", "Grill", "m2", 0)] };

// The page's geometry: the bar is 53 px high and sticks `barTop` px below the top of the screen.
const BAR = 53;
let barTop = 0;
let maxScroll = 5000;
let sectionTop = 900;
let scrolledTo: number[] = [];
let listScrollMargins: string[] = [];

type FakeObserver = { callback: IntersectionObserverCallback; margin: string; elements: Element[]; connected: boolean };
let observers: FakeObserver[] = [];

beforeEach(() => {
    barTop = 0; maxScroll = 5000; sectionTop = 900; scrolledTo = []; listScrollMargins = []; observers = [];
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
    vi.stubGlobal("IntersectionObserver", class {
        private o: FakeObserver;
        constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit) {
            this.o = { callback, margin: options.rootMargin ?? "", elements: [], connected: true };
            observers.push(this.o);
        }
        observe(el: Element) { this.o.elements.push(el); }
        unobserve() {}
        disconnect() { this.o.connected = false; }
    });
    const realStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
        const style = realStyle(el, pseudo);
        return el.classList.contains("sticky") ? new Proxy(style, { get: (t, k) => (k === "top" ? `${barTop}px` : Reflect.get(t, k)) }) : style;
    });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        if (this.classList.contains("sticky")) return new DOMRect(0, barTop, 1000, BAR);
        if (this.hasAttribute("data-cat-id")) return new DOMRect(0, sectionTop - window.scrollY, 1000, 400);
        return new DOMRect(0, 0, 0, 0);
    });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(document.documentElement, "scrollHeight", { get: () => maxScroll + 800, configurable: true });
    pageAt(0);
    window.scrollTo = ((o: ScrollToOptions) => { scrolledTo.push(o.top!); }) as typeof window.scrollTo;
    Element.prototype.scrollIntoView = function (this: HTMLElement) {
        if (!this.hasAttribute("data-cat-tab")) listScrollMargins.push(this.style.scrollMarginTop || "0px");
    };
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    Reflect.deleteProperty(document.documentElement, "scrollHeight");
    sessionStorage.clear();
});

function pageAt(y: number) { Object.defineProperty(window, "scrollY", { value: y, configurable: true }); }
/** One scroll step of the page, by the browser's animation or by the guest. */
function scrollStep(y: number) { act(() => { pageAt(y); fireEvent.scroll(window); }); }
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

function open() {
    menuData.value = { business: { id: "biz-1", name: "Abol Cafe" }, menus: [lunch, dinner], loading: false, error: "" };
    render(
        <ToastProvider>
            <MemoryRouter initialEntries={["/biz-1/menu"]}>
                <Link to="/biz-1/menu/item/mains-i">open dish</Link>
                <Link to="/biz-1/menu">back to list</Link>
                <Routes><Route path="/:tenantSlug/menu" element={<CustomerMenu />}><Route path="item/:itemId" element={<h1>Dish detail</h1>} /></Route></Routes>
            </MemoryRouter>
        </ToastProvider>
    );
    wait(50);
}
const tab = (id: string) => document.querySelector<HTMLElement>(`[data-cat-tab="${id}"]`)!;
const highlighted = () => [...document.querySelectorAll<HTMLElement>("[data-cat-tab]")].filter((t) => t.getAttribute("aria-current") === "true").map((t) => t.dataset.catTab);
/** Taps a tab and lets the browser's smooth scroll run to its end (as far as the page allows). */
function tap(id: string) {
    fireEvent.click(tab(id));
    wait(20);
    const end = Math.min(scrolledTo.at(-1)!, maxScroll);
    for (const part of [0.3, 0.7, 1]) { scrollStep(end * part); wait(100); }
    wait(1500);
    return end;
}
/** The category observer reports the category now near the top of the list. */
function nearTop(id: string) {
    const el = document.querySelector(`[data-cat-id="${id}"]`)!;
    const o = observers.find((x) => x.connected && x.elements.includes(el));
    act(() => o?.callback([{ isIntersecting: true, target: el, boundingClientRect: new DOMRect(0, 200, 10, 10) } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
}

describe("category tabs (AGF-S2-38)", () => {
    it.each([[0, 835], [100, 735], [140, 695]])("lands the category below a bar that sticks %i px from the top", (top, expected) => {
        barTop = top;
        open();
        fireEvent.click(tab("desserts"));
        wait(20);
        expect(scrolledTo).toEqual([expected]); // 900 - where the bar's lower edge sits - 12
    });

    it("keeps the tapped tab highlighted when a short last category can't reach the top", () => {
        maxScroll = 600;
        open();
        tap("drinks");
        nearTop("desserts");
        wait(1000);
        expect(highlighted()).toEqual(["drinks"]);
    });

    it("follows the page again as soon as the guest scrolls", () => {
        maxScroll = 600;
        open();
        const end = tap("drinks");
        nearTop("desserts");
        expect(highlighted()).toEqual(["drinks"]);
        scrollStep(end - 40);
        expect(highlighted()).toEqual(["desserts"]);
        nearTop("mains");
        expect(highlighted()).toEqual(["mains"]);
    });

    it("follows the page when the guest interrupts the scroll", () => {
        open();
        fireEvent.click(tab("drinks"));
        wait(20);
        scrollStep(200);
        nearTop("mains");
        wait(1500);
        expect(highlighted()).toEqual(["mains"]);
    });

    it("moves the highlight to the next tab the guest taps", () => {
        open();
        tap("drinks");
        tap("mains");
        expect(highlighted()).toEqual(["mains"]);
        tap("ALL");
        expect(highlighted()).toEqual(["ALL"]);
    });

    it("follows the page after a menu change, whatever was tapped before", () => {
        open();
        tap("drinks");
        fireEvent.click(screen.getByRole("button", { name: "Select menu category" }));
        const sheet = screen.getByText("Choose a menu").closest("div.fixed") as HTMLElement;
        fireEvent.click(within(sheet).getByRole("button", { name: /^Dinner/ }));
        wait(20);
        expect(highlighted()).toEqual(["ALL"]);
        nearTop("grill");
        expect(highlighted()).toEqual(["grill"]);
    });

    it.each([[0, "0px"], [100, "100px"]])("starts the chosen menu's list below a header of %i px", (top, margin) => {
        barTop = top;
        open();
        fireEvent.click(screen.getByRole("button", { name: "Select menu category" }));
        const sheet = screen.getByText("Choose a menu").closest("div.fixed") as HTMLElement;
        fireEvent.click(within(sheet).getByRole("button", { name: /^Dinner/ }));
        wait(20);
        expect(listScrollMargins).toEqual([margin]);
    });

    it("watches the part of the screen below the header and the bar", () => {
        barTop = 100;
        open();
        const margins = observers.filter((o) => o.connected).map((o) => o.margin);
        expect(margins).toHaveLength(2);
        margins.forEach((m) => expect(parseFloat(m)).toBeLessThanOrEqual(-(100 + BAR)));
    });

    it("watches the list again after the guest returns from a dish", () => {
        open();
        fireEvent.click(screen.getByText("open dish"));
        expect(screen.getByText("Dish detail")).toBeTruthy();
        fireEvent.click(screen.getByText("back to list"));
        nearTop("desserts");
        expect(highlighted()).toEqual(["desserts"]);
    });
});
