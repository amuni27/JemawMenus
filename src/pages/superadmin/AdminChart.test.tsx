// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Bars, Chart } from "./AdminChart";

// AGF-S2-51: a chart is one stop for the keyboard; the arrow keys read each value, and a table holds the same values.

const props = { title: "Restaurants over time", sub: "Per month, October to December 2026", summary: "Grew from 3 to 5.", cols: ["Month", "Restaurants"] as [string, string], one: "restaurant", many: "restaurants",
    values: [3, 1, 1200], short: ["Oct", "Nov", "Dec"], full: ["October 2026", "November 2026", "December 2026"] };
afterEach(cleanup);
const chart = () => screen.getByRole("img", { name: /Restaurants over time/ });
const said = () => screen.getByTestId("chart-value").textContent;

describe.each(["line", "columns"] as const)("%s chart", (type) => {
    it("reads each value with the arrow keys and stops at both ends", () => {
        render(<Chart type={type} {...props} />);
        expect(chart().getAttribute("aria-label")).toContain("Grew from 3 to 5.");
        expect(chart().getAttribute("tabindex")).toBe("0");
        fireEvent.keyDown(chart(), { key: "ArrowLeft" });
        expect(said()).toBe("December 2026: 1,200 restaurants");
        fireEvent.keyDown(chart(), { key: "ArrowLeft" });
        expect(said()).toBe("November 2026: 1 restaurant");
        fireEvent.keyDown(chart(), { key: "Home" });
        fireEvent.keyDown(chart(), { key: "ArrowLeft" });
        expect(said()).toBe("October 2026: 3 restaurants");
        fireEvent.keyDown(chart(), { key: "End" });
        fireEvent.keyDown(chart(), { key: "ArrowRight" });
        expect(said()).toBe("December 2026: 1,200 restaurants");
    });
    it("has a table with the same values", () => {
        render(<Chart type={type} {...props} />);
        expect(screen.getByText("Show as a table")).toBeTruthy();
        const rows = within(screen.getByRole("table", { name: /Restaurants over time/, hidden: true })).getAllByRole("row", { hidden: true }).map((r) => r.textContent);
        expect(rows).toEqual(["MonthRestaurants", "October 20263", "November 20261", "December 20261,200"]);
    });
    it("draws when every value is zero", () => {
        render(<Chart type={type} {...props} values={[0, 0, 0]} />);
        expect(chart().innerHTML).not.toContain("NaN");
    });
});

it("bars show each name with its number", () => {
    render(<Bars label="Restaurants by plan" rows={[{ name: "Model 1", sub: "trial", value: 6 }, { name: "No plan", value: 0, gray: true }]} />);
    expect(within(screen.getByRole("list", { name: "Restaurants by plan" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Model 1 trial6", "No plan0"]);
});
