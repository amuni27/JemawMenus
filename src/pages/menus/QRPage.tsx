import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import QRCode from "react-qr-code";
import { Check, CircleAlert, CircleCheck, Copy, Download, ExternalLink, Image as Picture, LoaderCircle, PenTool, Printer, RotateCcw, TriangleAlert } from "lucide-react";
import menuApi from "../../api/menuApi";
import { useAuth } from "../../app/context/AuthContext";
import PrintPreview from "../../components/qr/PrintPreview";
import { menuStatus } from "../../utils/menuStatus";
import { a5SheetHtml, printableLogo, qrFileName, tableTentHtml, withQuietZone } from "../../utils/printKit";
import { publicMenuUrl } from "../../utils/publicMenuUrl";
import "../../components/qr/qrPage.css";

// AGF-S2-20, S2-60 (Concept B): the code with its address, then print and download. Every action says what happened. The page says
// only what it knows: a print page "opened", and "Menu coming soon" only when the menus confirm it.

function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

const svgFile = (svg: string) => new Blob([svg], { type: "image/svg+xml;charset=utf-8" });

async function pngFile(svg: string, size = 1024): Promise<Blob> {
    const url = URL.createObjectURL(svgFile(svg));
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("The QR drawing couldn't be read"));
            image.src = url;
        });
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not supported");
        ctx.fillStyle = "#ffffff"; // a PNG would otherwise be transparent
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        return await new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png"));
    } finally {
        URL.revokeObjectURL(url);
    }
}

type Said = { text: string; bad?: boolean; turn: number } | null;
const PRINTED = "The print page opened in a new window.";

/** Always present, so screen readers notice the new text; `turn` announces the same words again */
const Message = ({ said }: { said: Said }) => (
    <p role="status" className={`qr-said ${said?.bad ? "qr-bad" : ""}`}>
        {said && <span key={said.turn}>{said.bad ? <CircleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}{said.text}</span>}
    </p>
);

function Action({ title, text, preview, icon, end, busy, onClick }: { title: string; text: string; preview?: ReactNode; icon?: ReactNode; end: ReactNode; busy?: boolean; onClick: () => void }) {
    const id = useId();
    return (
        <li>
            <button type="button" className={preview ? "qr-act qr-see" : "qr-act"} aria-labelledby={`${id}t`} aria-describedby={`${id}d`} aria-disabled={busy || undefined} onClick={onClick}>
                {preview}
                <span className="qr-row">
                    {icon && <span className="qr-chip">{icon}</span>}
                    <span><b id={`${id}t`}>{title}</b><small id={`${id}d`}>{text}</small></span>
                    {busy ? <LoaderCircle className="qr-spin" aria-hidden="true" /> : end}
                </span>
            </button>
        </li>
    );
}

export default function QRPage() {
    const { business, loading, refresh } = useAuth();
    const id = business?.id;
    const name = business?.name ?? "Venue";
    const heading = useRef<HTMLHeadingElement>(null);
    const code = useRef<HTMLDivElement>(null); // around <QRCode>, whose ref typing doesn't fit; the previews have codes of their own
    const working = useRef(false);

    const [noMenu, setNoMenu] = useState(false);
    const [badLogo, setBadLogo] = useState<string | null>(null);
    const [link, setLink] = useState<Said>(null);
    const [print, setPrint] = useState<Said>(null);
    const [download, setDownload] = useState<Said>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!id) return;
        let alive = true;
        menuApi.listMenus().then(
            ({ data }: { data?: unknown }) => alive && setNoMenu(Array.isArray(data) && !data.some((m) => menuStatus(m) === "Live")),
            () => { /* unknown: nothing is claimed */ });
        return () => { alive = false; };
    }, [id]);

    const say = (set: typeof setLink, text: string, bad = false) => set((last) => ({ text, bad, turn: (last?.turn ?? 0) + 1 }));

    // AGF-S2-20 / D2: the configured guest menu address; null when the configuration is invalid (fail closed)
    const url = id ? publicMenuUrl(id) : null;
    const logo = printableLogo(business?.logoUrl);
    const shownLogo = logo === badLogo ? null : logo;
    const onLogoError = () => setBadLogo(logo);
    const drawing = () => {
        const svg = code.current?.querySelector("svg");
        if (!svg) throw new Error("No QR code on the page");
        return new XMLSerializer().serializeToString(svg);
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url!);
            say(setLink, "Link copied.");
        } catch {
            say(setLink, "Couldn't copy the link. Select it and copy it yourself.", true);
        }
    };
    const onPrint = (layout: "a5" | "tent") => {
        const input = { name, logoUrl: business?.logoUrl ?? null, url: url!, qrSvg: drawing() };
        const html = layout === "a5" ? a5SheetHtml(input) : tableTentHtml(input);
        const win = window.open("", "_blank", "width=900,height=700"); // straight from the click, or browsers block it
        if (!win) return say(setPrint, "Your browser blocked the print window. Allow pop-ups for this site, then try again.", true);
        win.document.open();
        win.document.write(html);
        win.document.close();
        say(setPrint, PRINTED);
    };
    const onSvg = () => {
        try {
            downloadBlob(svgFile(withQuietZone(drawing())), qrFileName(name, "svg"));
            say(setDownload, "File downloaded.");
        } catch {
            say(setDownload, "The file couldn't be created. Try again, or download the PNG.", true);
        }
    };
    const onPng = async () => {
        if (working.current) return;
        working.current = true;
        setBusy(true);
        setDownload(null);
        try {
            downloadBlob(await pngFile(withQuietZone(drawing())), qrFileName(name, "png"));
            say(setDownload, "Image downloaded.");
        } catch {
            say(setDownload, "The image couldn't be created. Try again, or download the SVG.", true);
        } finally {
            working.current = false;
            setBusy(false);
        }
    };
    const onRetry = () => {
        heading.current?.focus(); // the button disappears with its message
        void refresh();
    };

    const page = (content: ReactNode) => (
        <div className="qr-page">
            <div className="qr-head"><h2 ref={heading} tabIndex={-1}>QR Code</h2><p>Put it on tables, at the door or online. Guests scan it to open your menu.</p></div>
            {content}
        </div>
    );

    if (!id) return page(loading
        ? <><p role="status" className="qr-sr">Loading your QR code</p><div className="qr-two" aria-hidden="true"><div className="qr-s"><i className="qr-bone" /></div><div className="qr-stack"><div className="qr-s"><i className="qr-bone" /></div></div></div></>
        : <div role="alert" className="qr-note qr-red"><CircleAlert aria-hidden="true" /><div><b>Your restaurant couldn't be loaded</b>Check your connection and try again. Codes you already printed keep working.</div>
            <button type="button" className="qr-btn" onClick={onRetry}><RotateCcw aria-hidden="true" />Try again</button></div>);
    if (!url) return page(
        <div role="alert" className="qr-note qr-red"><CircleAlert aria-hidden="true" /><div><b>Your QR code can't be shown</b>The guest menu address isn't configured correctly. Contact support.</div></div>);

    const preview = (layout: "a5" | "tent") => <PrintPreview layout={layout} name={name} logo={shownLogo} url={url} onLogoError={onLogoError} />;
    return page(<>
        {noMenu && (
            <div className="qr-note"><TriangleAlert aria-hidden="true" /><div><b>Guests who scan now see “Menu coming soon”</b>No menu is both published and public. You can already print; the code won't change.</div>
                <Link className="qr-btn" to={`/${id}/admin/menus`}>Go to Menus</Link></div>
        )}
        <div className="qr-two">
            <section className="qr-s qr-card" aria-label="Your QR code">
                <div className="qr-who">
                    {shownLogo ? <img src={shownLogo} alt="" onError={onLogoError} /> : <span aria-hidden="true">{Array.from(name.trim() || "?")[0].toUpperCase()}</span>}
                    <div><h3>{name}</h3><p>This code opens your guest menu</p></div>
                </div>
                <div className="qr-code"><div ref={code} role="img" aria-label={`QR code that opens the guest menu of ${name}`}><QRCode value={url} level="M" aria-hidden="true" /></div></div>
                <div className="qr-address">
                    <p id="qr-address">Guest menu address<span className="qr-sr">, opens in a new tab</span></p>
                    <a className="qr-url" href={url} target="_blank" rel="noopener noreferrer" aria-describedby="qr-address">{url}</a>
                </div>
                <div>
                    <div className="qr-links">
                        <button type="button" className="qr-btn" onClick={copy}>{link && !link.bad ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}Copy link</button>
                        <a className="qr-btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open guest menu<span className="qr-sr"> (new tab)</span></a>
                    </div>
                    <Message said={link} />
                </div>
            </section>
            <div className="qr-stack">
                <section className="qr-s" aria-labelledby="qr-print">
                    <h3 id="qr-print">Print</h3>
                    <ul className="qr-acts">
                        <Action title="Print A5 sheet" text="A sign for the door, counter or wall" preview={preview("a5")} end={<Printer aria-hidden="true" />} onClick={() => onPrint("a5")} />
                        <Action title="Print table tent" text="On A4 landscape: fold along the line, stand it on the table" preview={preview("tent")} end={<Printer aria-hidden="true" />} onClick={() => onPrint("tent")} />
                    </ul>
                    <Message said={print} />
                </section>
                <section className="qr-s" aria-labelledby="qr-download">
                    <h3 id="qr-download">Download</h3>
                    <ul className="qr-acts qr-files">
                        <Action title="Download PNG" text={busy ? "Creating the image…" : "Image for WhatsApp, Telegram and social media"} icon={<Picture aria-hidden="true" />} end={<Download aria-hidden="true" />} busy={busy} onClick={onPng} />
                        <Action title="Download SVG" text="Stays sharp at any size, for designers and print shops" icon={<PenTool aria-hidden="true" />} end={<Download aria-hidden="true" />} onClick={onSvg} />
                    </ul>
                    <Message said={download} />
                </section>
            </div>
        </div>
        <section className="qr-s qr-tips" aria-labelledby="qr-tips">
            <h3 id="qr-tips">Tips</h3>
            <ul>
                <li><Check aria-hidden="true" /><b>Scan a printed code</b> with your phone before you print many.</li>
                <li><Check aria-hidden="true" /><b>Leave white space around the code.</b> Don't put it edge to edge on a dark or patterned background.</li>
                <li><Check aria-hidden="true" /><b>Print at 100%.</b> Choose A5 or A4 paper, and don't fit to page.</li>
                <li><Check aria-hidden="true" /><b>Changed your menu?</b> The code stays the same. You don't need to print again.</li>
            </ul>
        </section>
    </>);
}
