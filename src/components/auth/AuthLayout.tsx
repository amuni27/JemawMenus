import type { ReactNode } from "react";
import QRCode from "react-qr-code";
import { Link } from "react-router-dom";
import picks from "../../assets/landing/landing-picks.webp";
import "./auth.css";

// AGF-S2-48: login, registration and the password and email pages share the landing page's look. Styles, fonts and pictures load
// only with these pages, never in the guest menu's download.

const FONT = "https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400..600&display=swap"; // same address as the landing page

interface AuthLayoutProps {
    children: ReactNode;
    /** Registration: heading and steps beside the form. The other pages show the guest menu there on larger screens. */
    aside?: ReactNode;
    /** Restaurant names on the table cards beside the phone; the second one needs a wide window. */
    cards?: string[];
}

export default function AuthLayout({ children, aside, cards = ["Abol Café"] }: AuthLayoutProps) {
    return (
        <div className="au">
            <link rel="stylesheet" href={FONT} />
            <header className="au-top">
                <Link className="au-logo" to="/" aria-label="Agafari, home page">AGAFARI</Link>
                <Link className="au-home" to="/">Back to home</Link>
            </header>
            {aside ? (
                <main className="au-page au-reg">
                    <div className="au-side"><div>{aside}</div></div>
                    <div className="au-fields">{children}</div>
                </main>
            ) : (
                <main className="au-page au-single">
                    <div className="au-form">{children}</div>
                    <div className={cards.length > 1 ? "au-stage au-pair" : "au-stage"} aria-hidden="true">
                        <div className="au-phone">
                            <div className="au-screen">
                                <div className="au-bar">
                                    <b>9:41</b>
                                    <i />
                                    <svg viewBox="0 0 58 14">
                                        <path fill="currentColor" d="M0 9h3v5H0zM5 6h3v8H5zM10 3h3v11h-3zM15 0h3v14h-3zM33 3h17v8H33z" />
                                        <rect x="31" y="1" width="21" height="12" rx="4" fill="none" stroke="currentColor" opacity=".45" />
                                    </svg>
                                </div>
                                <img src={picks} alt="" width={780} height={1580} loading="lazy" />
                            </div>
                        </div>
                        {cards.map((name, i) => (
                            <div className="au-card" key={name}>
                                <strong>{name}</strong>
                                <span>Scan to see our menu</span>
                                <QRCode value={i ? `Agafari sample ${i + 1}` : "Agafari sample"} className="au-qr" size={150} />
                            </div>
                        ))}
                    </div>
                </main>
            )}
        </div>
    );
}
