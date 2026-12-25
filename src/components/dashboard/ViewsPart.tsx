import { useState, type PointerEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Eye, Info, QrCode } from "lucide-react";
import type { MenuViewDay } from "../../api/menuViewsApi";
import { count, many, namedDay, niceScale, shortDay, type ViewStats } from "./dashboardData";
import { Bones, Box, Failed } from "./parts";

// AGF-S2-59 (replaces the S2-24 card): how often the guest menu was opened. Real daily totals only; today is marked as
// unfinished, every chart has its values as text, and the meaning of a view is always beside the numbers.

const TITLE = "Guest menu views per day";
const WEEKDAYS = "Average views by weekday";
const LABELS = ["Today so far", "Last 7 full days", "Last 30 days", "Busiest day"];

export default function ViewsPart({ stats, failed, fresh, qrPath, onRetry }: { stats: ViewStats | null; failed: boolean; fresh: boolean; qrPath: string; onRetry: () => void }) {
    if (failed) return <Box title="Guest menu views"><Failed title="Views couldn't be loaded" text="The rest of this page is not affected." onRetry={onRetry} /></Box>;
    if (!stats) return (
        <>
            <div className="db-kpis" aria-hidden="true">{LABELS.map((l) => <div key={l} className="db-s db-kpi"><span>{l}</span><Bones height={56} /></div>)}</div>
            <div className="db-wide">
                <Box title={TITLE}>
                    <p className="db-soft" role="status">Loading views…</p>
                    <div className="db-plot db-ghost" aria-hidden="true"><div className="db-bars">{Array.from({ length: 30 }, (_, i) => <span key={i}><b /></span>)}</div></div>
                </Box>
                <Box title={WEEKDAYS}><Bones height={200} /></Box>
            </div>
        </>
    );
    if (!stats.first) return (
        <Box title="Guest menu views">
            <div className="db-zero">
                <Eye aria-hidden="true" />
                <div>
                    <b>{fresh ? "Your statistics will appear here" : "No views yet"}</b>
                    <p>{fresh ? "Once guests open your menu, you will see the views of each day." : "The first one appears when someone opens your menu. Put the QR code where guests can see it."}</p>
                    <Link className="db-btn db-sm" to={qrPath}><QrCode aria-hidden="true" />View QR code</Link>
                </div>
            </div>
            {!fresh && <Meaning />}
        </Box>
    );
    return (
        <>
            <h3 className="db-sr">Guest menu views</h3>
            <Numbers stats={stats} />
            <Meaning />
            <div className="db-wide"><Chart stats={stats} /><Weekdays stats={stats} /></div>
        </>
    );
}

const Meaning = () => (
    <p className="db-mean"><Info aria-hidden="true" /><span>A view is one opening of your guest menu. Reloads and your own visits count too, so this is not the number of guests.</span></p>
);

function Numbers({ stats: { today, week, month, busiest } }: { stats: ViewStats }) {
    const card = (label: string, views: number | null, text: ReactNode, id?: string) => (
        <div className="db-s db-kpi">
            <dt>{label}</dt>
            <dd><strong data-testid={id}>{views === null ? "–" : <>{count(views)} <small>{views === 1 ? "view" : "views"}</small></>}</strong><span>{text}</span></dd>
        </div>
    );
    return (
        <dl className="db-kpis">
            {card(LABELS[0], today.views, "The day isn't over yet", "views-today")}
            {week ? card(LABELS[1], week.views, week.before === null ? `${shortDay(week.from)} to ${shortDay(week.to)}` : `7 days before: ${count(week.before)}`) : card(LABELS[1], null, "After 7 full days")}
            {card(LABELS[2], month.views, month.complete ? `${shortDay(month.from)} to today` : `Counted since ${shortDay(month.first!)}`)}
            {busiest ? card(LABELS[3], busiest.views, namedDay(busiest.date)) : card(LABELS[3], null, "No full day with views yet")}
        </dl>
    );
}

function Chart({ stats: { last30: days, first, today, busiest } }: { stats: ViewStats }) {
    const [picked, setPicked] = useState<number | null>(null);
    const ticks = niceScale(Math.max(...days.map((d) => d.views)));
    const top = ticks[ticks.length - 1];
    const last = days.length - 1;
    const pick = (e: PointerEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPicked(Math.max(0, Math.min(last, Math.floor(((e.clientX - r.left) / r.width) * days.length))));
    };
    const readout = (d: MenuViewDay, i: number) => <><b>{namedDay(d.date)}:</b> {many(d.views, "view")}{i === last ? " so far" : d.date < first! ? ", before the first view" : ""}</>;
    return (
        <Box title={TITLE} extra={<p>Last 30 days, number of views</p>}>
            <p className="db-read" data-testid="views-readout" aria-hidden="true">{picked === null ? "Point at or tap a bar to see its day." : readout(days[picked], picked)}</p>
            <figure className="db-fig">
                <div className="db-plot" style={{ "--ax": `${count(top).length * 8 + 12}px` } as React.CSSProperties} role="img"
                     aria-label={`Bar chart. ${TITLE}, ${shortDay(days[0].date)} to today. ${busiest ? `Most views: ${count(busiest.views)} on ${shortDay(busiest.date)}. ` : ""}Today so far: ${count(today.views)}. All values are in the table below.`}>
                    <div className="db-grid">{ticks.map((t) => <i key={t} style={{ bottom: `${(t / top) * 100}%` }}><u>{count(t)}</u></i>)}</div>
                    <div className="db-bars" onPointerMove={pick} onPointerDown={pick}>
                        {days.map((d, i) => <span key={d.date} className={picked === i ? "db-on" : undefined}><b className={i === last ? "db-now" : undefined} style={{ height: `${(d.views / top) * 100}%` }} /></span>)}
                    </div>
                    <div className="db-days">
                        {[0, 7, 14, 21].map((i) => <span key={i} style={{ left: `${((i + 0.5) / days.length) * 100}%` }}>{shortDay(days[i].date)}</span>)}
                        <span className="db-end">Today</span>
                    </div>
                </div>
                <figcaption className="db-keys"><span><i />Full day</span><span><i className="db-now" />Today so far</span></figcaption>
                <details className="db-tab">
                    <summary>Show as table</summary>
                    <div className="db-tw" tabIndex={0} role="region" aria-label="Views per day, table">
                        <table>
                            <thead><tr><th scope="col">Day</th><th scope="col">Views</th></tr></thead>
                            <tbody>{[...days].reverse().map((d, i) => <tr key={d.date}><th scope="row">{namedDay(d.date)}{i === 0 && " (so far)"}</th><td>{count(d.views)}</td></tr>)}</tbody>
                        </table>
                    </div>
                </details>
            </figure>
        </Box>
    );
}

function Weekdays({ stats: { weekdays, weekdaysFrom } }: { stats: ViewStats }) {
    if (!weekdays) return <Box title={WEEKDAYS}><p className="db-soft">Appears after four full weeks, about {shortDay(weekdaysFrom!)}. With fewer weeks, one unusual day would mislead you.</p></Box>;
    const max = Math.max(1, ...weekdays.rows.map((r) => r.average));
    return (
        <Box title={WEEKDAYS}>
            <table className="db-wk">
                <caption>Views per day, {shortDay(weekdays.from)} to {shortDay(weekdays.to)} ({weekdays.weeks} full weeks), rounded</caption>
                <tbody>{weekdays.rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td aria-hidden="true"><i style={{ width: `${(r.average / max) * 100}%` }} /></td><td>{count(r.average)}</td></tr>)}</tbody>
            </table>
        </Box>
    );
}
