import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, Inbox, TriangleAlert } from 'lucide-react';

// AGF-S2-51: the parts the redesigned portal pages share (approved design "Overview B+"); styles in admin.css

export function PageHead({ title, lead, children }: { title: string; lead: string; children?: ReactNode }) {
  return (
    <div className="sa-head">
      <div><p>Super Admin</p><h1>{title}</h1><p className="sa-lead">{lead}</p></div>
      {children && <div className="sa-acts">{children}</div>}
    </div>
  );
}

export function Card({ title, to, link, children }: { title: string; to?: string; link?: string; children: ReactNode }) {
  return (
    <section className="sa-card" aria-label={title}>
      <div className="sa-card-head"><h2>{title}</h2>{to && <Link className="sa-link" to={`/super-admin/${to}`}>{link}</Link>}</div>
      {children}
    </section>
  );
}

export type Tone = 'good' | 'info' | 'warn' | 'bad' | 'none';
export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`sa-pill sa-${tone}`}>{children}</span>;

export const Waiting = () => <p className="sa-mid">Loading…</p>;
export const Empty = ({ children, sub }: { children: ReactNode; sub?: string }) => <div className="sa-mid sa-empty"><Inbox aria-hidden="true" /><b>{children}</b>{sub && <p>{sub}</p>}</div>;
export const Failed = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className="sa-mid">
    <p role="alert" className="sa-err"><TriangleAlert aria-hidden="true" />{text}</p>
    <button type="button" className="sa-btn" aria-label={`Try again: ${text}`} onClick={onRetry}>Try again</button>
  </div>
);

/* AGF-S2-52: tables, tabs and page buttons */

type Row = { id: string; cells: ReactNode[]; on?: boolean };
/** The last column may have no name: it holds the row's buttons. A row becomes a card when its space is narrow ("plain" never does).
    `title` is the column that names the row.
    The roles are written out because a table shown as cards loses its table meaning for screen readers. */
export function AdminTable({ label, cols, rows, look = '', title = 0 }: { label: string; cols: string[]; rows: Row[]; look?: 'wide' | 'plain' | ''; title?: number }) {
  return (
    <div className={look === 'plain' ? 'sa-tw sa-plain' : 'sa-tw'}>
      <table role="table" aria-label={label} className={look === 'wide' ? 'sa-rows sa-six' : 'sa-rows'}>
        <thead role="rowgroup"><tr role="row">{cols.map((c) => <th key={c} role="columnheader" scope="col">{c || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody role="rowgroup">
          {rows.map((r) => (
            <tr key={r.id} data-id={r.id} role="row" className={r.on ? 'sa-on' : undefined}>
              {cols.map((c, k) => <td key={c} role="cell" data-l={c} className={k === title ? 'sa-key' : c ? undefined : 'sa-do'}>{k === title ? r.cells[k] : <div>{r.cells[k]}</div>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Tabs({ label, tabs, on, onChoose }: { label: string; tabs: { id: string; name: string; count?: number }[]; on: string; onChoose: (id: string) => void }) {
  return (
    <div className="sa-tabs" role="group" aria-label={label}>
      {tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === on} onClick={() => onChoose(t.id)}>{t.name}{t.count !== undefined && ` (${t.count.toLocaleString('en-US')})`}</button>)}
    </div>
  );
}

/** Shown only when there is more than one page, unless its buttons have their own names (then it says "Page 1 of 1") */
export function Pager({ page, size, total, onGo, names }: { page: number; size: number; total: number; onGo: (page: number) => void; names?: [string, string] }) {
  if (total <= size && !names) return null;
  return (
    <div className="sa-pager">
      <button type="button" className="sa-btn" disabled={page === 0} onClick={() => onGo(page - 1)}>{names?.[0] ?? 'Previous'}</button>
      <span role="status">{names ? `Page ${page + 1} of ${Math.max(1, Math.ceil(total / size))}` : `${page * size + 1}–${Math.min(total, (page + 1) * size)} of ${total.toLocaleString('en-US')}`}</span>
      <button type="button" className="sa-btn" disabled={(page + 1) * size >= total} onClick={() => onGo(page + 1)}>{names?.[1] ?? 'Next'}</button>
    </div>
  );
}

/* AGF-S2-53: messages, form fields and an ad's schedule */

export const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="sa-note"><TriangleAlert aria-hidden="true" />{children}</p>;
export const Done = ({ label, children }: { label?: string; children: ReactNode }) => <p role="status" aria-label={label} className="sa-note sa-done"><CircleCheck aria-hidden="true" />{children}</p>;

type Control = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string };
/** A label above its control, with an optional hint and error that screen readers hear with the control */
export function Field({ label, help, error, children }: { label: string; help?: string; error?: string; children: (control: Control) => ReactNode }) {
  const id = useId();
  const described = [help && `${id}h`, error && `${id}e`].filter(Boolean).join(' ');
  return (
    <div className="sa-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': described || undefined })}
      {help && <p id={`${id}h`} className="sa-help">{help}</p>}
      {error && <p id={`${id}e`} role="alert" className="sa-err">{error}</p>}
    </div>
  );
}

/** The times as entered, in the ad's own time zone. Start and end can have different offsets when clocks change in between. */
export function Schedule({ ad }: { ad: { startLocal: string; startOffset?: string; endLocal?: string; endOffset?: string; scheduleTimeZone: string } }) {
  const at = (local: string) => local.replace('T', ' ');
  const differ = ad.endLocal && ad.endOffset !== ad.startOffset;
  return (
    <>
      <p>Starts {at(ad.startLocal)}</p>
      <p>{ad.endLocal ? `Ends ${at(ad.endLocal)}` : 'No end'}</p>
      <p className="sa-xs">{ad.scheduleTimeZone}, UTC{ad.startOffset}{differ && ` at the start, UTC${ad.endOffset} at the end`}</p>
    </>
  );
}
