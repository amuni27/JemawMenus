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

export type Tone = 'good' | 'warn' | 'bad' | 'none';
export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`sa-pill sa-${tone}`}>{children}</span>;

export const Waiting = () => <p className="sa-mid">Loading…</p>;
export const Empty = ({ children, sub }: { children: ReactNode; sub?: string }) => <div className="sa-mid sa-empty"><Inbox aria-hidden="true" /><b>{children}</b>{sub && <p>{sub}</p>}</div>;
export const Failed = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <div className="sa-mid">
    <p role="alert" className="sa-err"><TriangleAlert aria-hidden="true" />{text}</p>
    <button type="button" className="sa-btn" aria-label={`Try again: ${text}`} onClick={onRetry}>Try again</button>
  </div>
);
