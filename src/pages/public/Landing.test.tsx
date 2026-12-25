// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// AGF-S2-47: the approved landing page, first version. It describes only what Agafari does today. Plans, the trial and the
// menu colors depend on settings this page can't read yet, so none of them is mentioned (AGF-S2-29 rules, updated).

const { default: Landing } = await import("./Landing.tsx");

afterEach(() => cleanup());

const renderLanding = () => render(<MemoryRouter><Landing /></MemoryRouter>);
const heading = (name: string | RegExp, level = 2) => screen.getByRole("heading", { level, name });

describe("landing page copy", () => {
    it("promises no deals, sub-domains, prices, plans, trials, adverts or menu colors", () => {
        renderLanding();
        const text = document.body.textContent ?? "";
        expect(text).not.toMatch(/deal|sub-?domain|pricing|\bfree\b|trial|subscri|\bplans?\b|advert|\bads?\b|sponsor|palette|\bcolors?\b/i);
        expect(text).not.toMatch(/[$€]\s?\d|\bETB\b|\bUSD\b|\bbirr\b/i);
    });

    it("greets in Amharic and has one main headline", () => {
        renderLanding();
        expect(screen.getByText("እንኳን ደህና መጡ").getAttribute("lang")).toBe("am");
        expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
        expect(heading(/^A warm welcome at\severy\stable\.$/, 1)).toBeTruthy();
    });

    it("describes the real features", () => {
        renderLanding();
        for (const name of [/^Two languages, one\smenu\./, "On your tables in three steps.", /^Answers before they\sask\.$/, /^Run out of tibs\? One\stap\.$/, "Good questions.", /^Your tables are\swaiting\.$/]) {
            expect(heading(name)).toBeTruthy();
        }
        expect(screen.getByText(/Print a table tent or an A5 sheet/)).toBeTruthy();
        expect(screen.getByText(/The menu reminds them to confirm with your staff/)).toBeTruthy();
        expect(screen.getByText(/Offer a dish or a whole category at a lower price/)).toBeTruthy();
        expect(screen.getByText(/A dish without an Amharic version is shown in English/)).toBeTruthy();
    });

    it("says that guests can't order or pay in the menu", () => {
        renderLanding();
        expect(screen.getByText("Can guests order or pay through the menu?")).toBeTruthy();
        expect(screen.getByText(/Your team takes the order as usual/)).toBeTruthy();
    });
});

describe("landing page links", () => {
    it("every Get started opens registration and every Log in opens sign-in", () => {
        renderLanding();
        expect(screen.getAllByRole("link", { name: "Get started" }).map((a) => a.getAttribute("href"))).toEqual(Array(3).fill("/auth/register"));
        expect(screen.getAllByRole("link", { name: "Log in" }).map((a) => a.getAttribute("href"))).toEqual(Array(2).fill("/auth/login"));
    });

    it("has no dead link: every section link has its section, and nothing else is linked", () => {
        renderLanding();
        const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
        for (const href of hrefs.filter((h) => h.startsWith("#"))) expect(document.getElementById(href.slice(1)), href).toBeTruthy();
        expect([...new Set(hrefs)].sort()).toEqual(["#features", "#how", "#questions", "/auth/login", "/auth/register"]);
    });

    it("offers no sample menu until one is approved", () => {
        renderLanding();
        expect(document.body.textContent).not.toMatch(/sample menu|not decided/i);
    });

    it("has labeled header and footer navigation", () => {
        renderLanding();
        for (const name of ["Main", "Footer"]) {
            expect(within(screen.getByRole("navigation", { name })).getByRole("link", { name: "How it works" })).toBeTruthy();
        }
    });
});

describe("landing page pictures", () => {
    it("describe themselves, keep their shape while loading, and wait until needed except the first", () => {
        renderLanding();
        const pictures = [...document.querySelectorAll("img")];
        expect(pictures).toHaveLength(7);
        for (const img of pictures) {
            expect(img.alt.length, img.src).toBeGreaterThan(10);
            expect(img.getAttribute("width") && img.getAttribute("height"), img.src).toBeTruthy();
        }
        expect(pictures.filter((img) => img.getAttribute("loading") !== "lazy")).toHaveLength(1);
        expect(pictures[0].getAttribute("loading")).not.toBe("lazy");
    });
});
