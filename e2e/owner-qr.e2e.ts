import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID } from "./support/owner";
import { tableTentHtml } from "../src/utils/printKit";

// AGF-S2-60 J57: the QR Code page in the approved design (Concept B), the downloaded files and the printed table tent, in a real
// browser. No answer is replaced. Browser zoom of 200% halves the window: 1440 × 900 becomes 720 × 450.

const PAGE = `/${BUSINESS_ID}/admin/qrcode`;
const SIZES = [[320, 640], [390, 844], [767, 900], [768, 1024], [939, 800], [1023, 768], [1024, 768], [1199, 800], [1200, 800], [1440, 900], [1920, 1080], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const ready = async (page: Page) => { await page.goto(PAGE); await expect(page.getByRole("button", { name: "Print A5 sheet" })).toBeVisible(); };

/** Dark (1) or light (0) at the middle of every module of a picture that is `modules` wide */
const modules = (page: Page, src: string, count: number) => page.evaluate(async ([from, n]) => {
    const img = new Image(); img.src = from; await img.decode();
    const c = document.createElement("canvas"); c.width = c.height = 1024; const x = c.getContext("2d")!;
    x.fillStyle = "#ff0000"; x.fillRect(0, 0, 1024, 1024); x.drawImage(img, 0, 0, 1024, 1024); // red shows through where nothing is drawn
    const at = (i: number) => Math.floor((i + 0.5) * 1024 / n);
    return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, col) => { const [r, g] = x.getImageData(at(col), at(row), 1, 1).data; return r > 128 && g > 128 ? 0 : r < 128 && g < 128 ? 1 : 9; }).join(""));
}, [src, count] as const);

test.describe("J57 QR code page", () => {
    test.use({ storageState: AUTH_FILE, viewport: { width: 1440, height: 900 } });

    test("fits every window and zoom, with a code that can be scanned", async ({ page }) => {
        await ready(page);
        await page.locator(".os-bar > span").evaluate((e) => { e.textContent = "Lalibela Traditional Restaurant & Coffee House"; }); // the longest name still has to fit a phone
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            const found = await page.evaluate(() => {
                const box = (e: Element) => e.getBoundingClientRect();
                const code = document.querySelector(".qr-code svg") as SVGSVGElement, k = box(code), card = box(code.closest(".qr-s")!);
                const out = Array.from(document.querySelectorAll(".qr-page :is(.qr-s, .qr-act, .qr-btn) *")).filter((e) => { const r = box(e), p = box(e.closest(".qr-act, .qr-btn, .qr-s")!); return r.width > 1 && !e.closest(".qr-sr, .qr-p, svg") && (r.left < p.left - 1 || r.right > p.right + 1); }).map((e) => e.textContent);
                const small = innerWidth < 768 ? Array.from(document.querySelectorAll(".qr-page :is(button, .qr-btn)")).filter((e) => box(e).height < 44).map((e) => e.textContent) : [];
                return { sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, out, small, wide: k.width >= 200, border: Math.min(k.left - card.left, card.right - k.right) >= 4 * k.width / code.viewBox.baseVal.width };
            });
            expect(found, `${width} × ${height}`).toEqual({ sideways: 0, out: [], small: [], wide: true, border: true });
        }
    });

    test("passes the accessibility check and works with the keyboard", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await ready(page);
        for (const width of [390, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            expect((await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
        }
        const copy = page.getByRole("button", { name: "Copy link" });
        await copy.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByText("Link copied.")).toBeVisible();
        const address = await page.getByRole("link", { name: /^Open guest menu/ }).getAttribute("href");
        expect(address).toMatch(new RegExp(`/${BUSINESS_ID}/menu$`));
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
        const next: string[] = [];
        for (let i = 0; i < 5; i++) { await page.keyboard.press("Tab"); next.push(await page.evaluate(() => { const e = document.activeElement!; return `${getComputedStyle(e).outlineStyle} ${document.getElementById(e.getAttribute("aria-labelledby") ?? "")?.textContent ?? e.childNodes[1].textContent}`; })); }
        expect(next).toEqual(["solid Open guest menu", "solid Print A5 sheet", "solid Print table tent", "solid Download PNG", "solid Download SVG"]);
    });

    test("downloads the code on the page, with a white border of four modules", async ({ page }) => {
        await ready(page);
        const shown = await page.locator(".qr-code svg").evaluate((e) => ({ src: `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(e))}`, n: (e as SVGSVGElement).viewBox.baseVal.width }));
        const light = "0".repeat(shown.n + 8);
        const wanted = [...Array(4).fill(light), ...(await modules(page, shown.src, shown.n)).map((row) => `0000${row}0000`), ...Array(4).fill(light)];
        expect(wanted.join("")).toMatch(/^[01]+$/);
        for (const [name, type] of [["Download PNG", "image/png"], ["Download SVG", "image/svg+xml"]]) {
            const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
            const bytes = readFileSync(await file.path());
            if (type === "image/png") expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1024, 1024]);
            expect(await modules(page, `data:${type};base64,${bytes.toString("base64")}`, shown.n + 8), name).toEqual(wanted);
        }
        await expect(page.getByText("File downloaded.")).toBeVisible();
    });

    test("prints the table tent on one sheet, folded in the middle, with any name and logo", async ({ page, baseURL }) => {
        await ready(page);
        const qrSvg = await page.locator(".qr-code svg").evaluate((e) => new XMLSerializer().serializeToString(e));
        const long = "Traditional Ethiopian Coffee House and Family Restaurant ".repeat(5);
        await page.emulateMedia({ media: "print" });
        for (const name of ["Abol Café", long.slice(0, 60), long.slice(0, 120), long.slice(0, 255), "አቦል ባህላዊ ምግብ ቤትና ቡና ቤት", "W".repeat(120), "W".repeat(255)]) for (const logo of [null, [400, 400], [900, 200], [200, 700]]) {
            // the script that opens the print dialog is left out; the logo is an empty box of the given shape
            const html = tableTentHtml({ name, url: `${baseURL}/${BUSINESS_ID}/menu`, qrSvg, logoUrl: logo && `${baseURL}/logo` }).replace(/<script>[\s\S]*?<\/script>/, "")
                .replace(/src="[^"]*\/logo"/g, logo ? `src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${logo[0]}" height="${logo[1]}"/>`)}"` : "");
            await page.setContent(html);
            await page.evaluate(() => Promise.all(Array.from(document.images).map((i) => i.decode())));
            const sheet = await page.evaluate(() => {
                const mm = 25.4 / 96, box = (e: Element) => e.getBoundingClientRect();
                const edge = Array.from(document.querySelectorAll(".panel")).flatMap((p) => Array.from(p.children).flatMap((c) => [box(c).top - box(p).top, box(p).bottom - box(c).bottom, box(c).left, box(p).right - box(c).right]));
                return { fold: Math.round(box(document.querySelector(".fold")!).top * mm), code: Math.round(box(document.querySelector(".qr svg")!).width * mm), edge: Math.min(...edge) * mm >= 4, logos: document.images.length };
            });
            expect(sheet, `${name.length} ${logo}`).toEqual({ fold: 105, code: 50, edge: true, logos: logo ? 2 : 0 });
            expect((await page.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g), `${name.length} ${logo}`).toHaveLength(1);
        }
    });
});
