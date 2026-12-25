import QRCode from "react-qr-code";
import { tentNameSize } from "../../utils/printKit";

// AGF-S2-60: a small picture of what printKit.ts prints, in its proportions. Decoration: the button beside it says what it is.
type Props = { layout: "a5" | "tent"; name: string; logo: string | null; url: string; onLogoError: () => void };

export default function PrintPreview({ layout, name, logo, url, onLogoError }: Props) {
    const sheet = (
        <span className={`qr-sheet qr-${layout}`}>
            <span className={`qr-p ${layout === "tent" ? tentNameSize(name) : ""}`}>
                {logo && <img src={logo} alt="" onError={onLogoError} />}
                <b>{name}</b>
                <i>Scan to see our menu</i>
                <QRCode value={url} level="M" />
                <u>{url}</u>
            </span>
        </span>
    );
    return <span className="qr-stage" aria-hidden="true">{layout === "tent" ? <span className="qr-stand">{sheet}</span> : sheet}</span>;
}
