import QRCode from "react-qr-code";
import { Link } from "react-router-dom";
import specials from "../../assets/landing/landing-specials.webp";
import english from "../../assets/landing/landing-english.webp";
import amharic from "../../assets/landing/landing-amharic.webp";
import dish from "../../assets/landing/landing-dish.webp";
import editor from "../../assets/landing/landing-editor.webp";
import editorPhone from "../../assets/landing/landing-editor-phone.webp";
import picks from "../../assets/landing/landing-picks.webp";
import "./landing.css";

// AGF-S2-47: the approved landing page, first version. Plans, the trial and the menu colors depend on settings the page
// can't read yet, and no public sample menu exists, so it mentions none of them. The pictures are real Agafari screens with
// sample data and dishes drawn for Agafari. Styles, fonts and pictures load only here, never in the guest menu's download.

const GREETING = "እንኳን ደህና መጡ";
const IN_AMHARIC_TOO = "በአማርኛም ጭምር።";
const AMHARIC = "አማርኛ";

// Bodoni Moda for headings; from Noto Serif Ethiopic only the letters used here
const FONTS = "https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400..600&display=swap";
const AMHARIC_FONT = "https://fonts.googleapis.com/css2?family=Noto+Serif+Ethiopic&display=swap&text="
    + encodeURIComponent([...new Set(GREETING + IN_AMHARIC_TOO + AMHARIC)].join(""));

const SECTIONS = [["#how", "How it works"], ["#features", "Features"], ["#questions", "Questions"]] as const;

const STEPS = [
    ["Write your menu", "Add categories, dishes, photos and prices. Preview the menu as a guest before you publish it."],
    ["Print your QR code", "Print a table tent or an A5 sheet with your restaurant's name and logo."],
    ["Welcome your guests", "They scan the code, and your menu opens in their phone's browser."],
];

const GUEST_ANSWERS = [
    ["What's in it?", "Dish pages can show ingredients, spice level and preparation time."],
    ["Can I eat this?", "Guests can hide dishes with allergens you've declared. The menu reminds them to confirm with your staff."],
    ["What's good today?", "Specials and chef's picks come first."],
    ["How do I order?", "Guests collect dishes in a list and show it to the waiter."],
];

const OWNER_TOOLS = [
    ["Back in stock", "Bring back one dish, or mark all of them available at once."],
    ["Specials", "Offer a dish or a whole category at a lower price, on the days and hours you choose."],
    ["Your order", "Drag categories and dishes into the order you want guests to see."],
    ["Menu views", "See how often your menu was opened, day by day."],
];

const QUESTIONS = [
    ["Do guests need to download an app?", "No. They scan the QR code and your menu opens in their phone's browser."],
    ["Do I need a new QR code when my menu changes?", "No. The same code always opens your current menu, so you can change dishes and prices without printing it again."],
    ["Can guests order or pay through the menu?", "No. Guests collect dishes in a list and show it to the waiter. Your team takes the order as usual."],
    ["Which languages can I use?", "English and Amharic. You write both versions, and guests choose their language at the top of the menu. A dish without an Amharic version is shown in English."],
];

function Phone({ src, alt, first = false, className = "" }: { src: string; alt: string; first?: boolean; className?: string }) {
    return (
        <div className={`lp-phone ${className}`}>
            <div className="lp-phone-screen">
                <div className="lp-phone-bar" aria-hidden="true">
                    <b>9:41</b>
                    <i />
                    <svg viewBox="0 0 58 14">
                        <path fill="currentColor" d="M0 9h3v5H0zM5 6h3v8H5zM10 3h3v11h-3zM15 0h3v14h-3zM33 3h17v8H33z" />
                        <rect x="31" y="1" width="21" height="12" rx="4" fill="none" stroke="currentColor" opacity=".45" />
                    </svg>
                </div>
                <img src={src} alt={alt} width={780} height={1580} {...(first ? {} : { loading: "lazy" as const })} />
            </div>
        </div>
    );
}

const Amharic = ({ children }: { children: string }) => <span className="lp-am" lang="am">{children}</span>;
const sectionLinks = SECTIONS.map(([href, text]) => <a key={href} href={href}>{text}</a>);

export default function Landing() {
    return (
        <div className="lp">
            <link rel="stylesheet" href={FONTS} />
            <link rel="stylesheet" href={AMHARIC_FONT} />

            <header className="lp-top">
                <span className="lp-logo">AGAFARI</span>
                <nav aria-label="Main">{sectionLinks}</nav>
                <div className="lp-account">
                    <Link className="lp-link" to="/auth/login">Log in</Link>
                    <Link className="lp-button lp-button-small" to="/auth/register">Get started</Link>
                </div>
            </header>

            <main>
                <section className="lp-hero">
                    <div>
                        <p className="lp-greeting lp-am" lang="am">{GREETING}</p>
                        <h1>A warm welcome at&nbsp;every&nbsp;table.</h1>
                        <p className="lp-lead">
                            Agafari puts your restaurant's menu on your guests' phones. They scan, browse and choose. You keep it up to date from one place.
                        </p>
                        <Link className="lp-button" to="/auth/register">Get started</Link>
                    </div>
                    <div className="lp-stage">
                        <div className="lp-card" role="img" aria-label="Table card of Abol Café with a sample QR code">
                            <strong>Abol Café</strong>
                            <span>Scan to see our menu</span>
                            <QRCode value="Agafari sample" className="lp-qr" size={150} />
                        </div>
                        <Phone first src={specials} alt="Agafari guest menu showing today's specials" />
                    </div>
                </section>
                <div className="lp-facts">
                    <p>No app to download</p>
                    <p>In English and <Amharic>{AMHARIC}</Amharic></p>
                    <p>One QR code for your current menu</p>
                </div>

                <section className="lp-languages lp-wrap">
                    <div>
                        <h2>Two languages, one&nbsp;menu.</h2>
                        <p className="lp-too lp-am" lang="am">{IN_AMHARIC_TOO}</p>
                        <p className="lp-text">Write your dishes in English and Amharic. Guests switch with one tap, and the prices stay the same.</p>
                    </div>
                    <div className="lp-pair">
                        <Phone className="lp-wide-only" src={english} alt="Guest menu in English" />
                        <Phone src={amharic} alt="The same guest menu in Amharic" />
                    </div>
                </section>

                <section className="lp-how lp-wrap" id="how">
                    <h2>On your tables in three steps.</h2>
                    <ol>
                        {STEPS.map(([title, text], i) => (
                            <li key={title}><b aria-hidden="true">{i + 1}</b><h3>{title}</h3><p>{text}</p></li>
                        ))}
                    </ol>
                </section>

                <section className="lp-guests lp-wrap" id="features">
                    <Phone src={dish} alt="A dish page with picture, price, description and spice level" />
                    <div>
                        <h2>Answers before they&nbsp;ask.</h2>
                        <dl>{GUEST_ANSWERS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
                    </div>
                </section>

                <section className="lp-owners lp-wrap">
                    <div className="lp-split">
                        <h2>Run out of tibs? One&nbsp;tap.</h2>
                        <p className="lp-text">Mark a dish sold out between two orders, from your phone or computer. Everything else is in the same place.</p>
                    </div>
                    <div className="lp-editor lp-wide-only">
                        <img src={editor} alt="The Agafari menu editor with categories and dishes" width={2240} height={1480} loading="lazy" />
                    </div>
                    <Phone className="lp-narrow-only" src={editorPhone} alt="The Agafari menu editor on a phone" />
                    <div className="lp-tools">
                        {OWNER_TOOLS.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)}
                    </div>
                </section>

                <section className="lp-questions lp-wrap" id="questions">
                    <h2>Good questions.</h2>
                    <div>
                        {QUESTIONS.map(([q, a], i) => <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>)}
                    </div>
                </section>

                <section className="lp-end">
                    <div>
                        <h2>Your tables are&nbsp;waiting.</h2>
                        <p>Create your restaurant, add your first dishes and see your menu on your own phone.</p>
                        <Link className="lp-button lp-button-white" to="/auth/register">Get started</Link>
                    </div>
                    <div className="lp-end-phone"><Phone src={picks} alt="Guest menu showing the chef's picks" /></div>
                </section>
            </main>

            <footer className="lp-footer">
                <span className="lp-logo">AGAFARI</span>
                <nav aria-label="Footer">{sectionLinks}<Link to="/auth/login">Log in</Link></nav>
            </footer>
        </div>
    );
}
