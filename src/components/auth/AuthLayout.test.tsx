// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AuthLayout from "./AuthLayout";

// AGF-S2-50: the Super Admin sign-in shows other table cards beside the phone; the owner's pages keep theirs.

afterEach(cleanup);
const cards = () => [...document.querySelectorAll(".au-card strong")].map((c) => c.textContent);

it("owner pages keep their one table card", () => {
    render(<MemoryRouter><AuthLayout><p>Form</p></AuthLayout></MemoryRouter>);
    expect(cards()).toEqual(["Abol Café"]);
    expect(document.querySelector(".au-stage")!.className).toBe("au-stage");
});

it("shows the given table cards, hidden from screen readers", () => {
    render(<MemoryRouter><AuthLayout cards={["Selam Kitchen", "Gonder House"]}><p>Form</p></AuthLayout></MemoryRouter>);
    expect(cards()).toEqual(["Selam Kitchen", "Gonder House"]);
    expect(document.querySelector(".au-stage")!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Form")).toBeTruthy();
});
