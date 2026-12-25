import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, TriangleAlert } from 'lucide-react';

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
    The roles are written out because a table shown as cards loses its table meaning for screen readers. */
export function AdminTable({ label, cols, rows, look = '' }: { label: string; cols: string[]; rows: Row[]; look?: 'wide' | 'plain' | '' }) {
  return (
    <div className={look === 'plain' ? 'sa-tw sa-plain' : 'sa-tw'}>
      <table role="table" aria-label={label} className={look === 'wide' ? 'sa-rows sa-six' : 'sa-rows'}>
        <thead role="rowgroup"><tr role="row">{cols.map((c) => <th key={c} role="columnheader" scope="col">{c || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody role="rowgroup">
          {rows.map((r) => (
            <tr key={r.id} role="row" className={r.on ? 'sa-on' : undefined}>
              {cols.map((c, k) => <td key={c} role="cell" data-l={c} className={k === 0 ? 'sa-key' : c ? undefined : 'sa-do'}>{k === 0 ? r.cells[k] : <div>{r.cells[k]}</div>}</td>)}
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

/** Shown only when there is more than one page */
export function Pager({ page, size, total, onGo }: { page: number; size: number; total: number; onGo: (page: number) => void }) {
  if (total <= size) return null;
  return (
    <div className="sa-pager">
      <button type="button" className="sa-btn" disabled={page === 0} onClick={() => onGo(page - 1)}>Previous</button>
      <span role="status">{`${page * size + 1}–${Math.min(total, (page + 1) * size)} of ${total.toLocaleString('en-US')}`}</span>
      <button type="button" className="sa-btn" disabled={(page + 1) * size >= total} onClick={() => onGo(page + 1)}>Next</button>
    </div>
  );
}
