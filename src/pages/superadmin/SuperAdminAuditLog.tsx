import { Fragment } from 'react';
import { adminApi, type AdminAuditPage } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import { AdminTable, Empty, Failed, PageHead, Pager, Pill, Waiting } from './AdminParts';
import { statusWord } from './adminFormat';
import { actionWords } from './auditText';
import { useAdminList, type Loader } from './useAdminList';

// AGF E4-M1: read-only audit log, newest first, 25 per page. AGF-S2-54: the action in plain words, with its exact code below.

const SIZE = 25;
const load: Loader<AdminAuditPage> = (page) => adminApi.auditEvents(page, SIZE);
/** Lets a long code or address wrap after its separators instead of in the middle of a word; copying it gives the exact text */
const breakAfter = (mark: string, text: string) => text.split(mark).map((part, k) => <Fragment key={k}>{k > 0 && <>{mark}<wbr /></>}{part}</Fragment>);

export default function SuperAdminAuditLog() {
  const { data, error, page, go, retry } = useAdminList(load);
  return (
    <div className="sa-stack">
      <PageHead title="Audit log" lead="Important admin and owner actions, newest first." />
      <section className="sa-card" aria-label="Audit log entries">
        {error ? <Failed text={errorMessage(error, "Couldn't load the audit log.")} onRetry={retry} /> : !data ? <Waiting /> : data.items.length === 0 ? <Empty>No audit events yet.</Empty> : (
          <>
            <AdminTable label="Audit log" look="wide" title={1} cols={['Time', 'Action', 'Actor', 'Outcome', 'Detail']} rows={data.items.map((e) => ({ id: e.id, cells: [
              <span className="sa-money">{new Date(e.occurredAt).toLocaleString('en-US')}</span>, <>{actionWords(e.action)}<code className="sa-code">{breakAfter('_', e.action)}</code></>,
              <span className="sa-whole">{breakAfter('@', e.actorLabel)}</span>, <Pill tone={e.outcome === 'FAILURE' ? 'bad' : 'good'}>{statusWord(e.outcome)}</Pill>, <span className="sa-soft">{e.detail || '–'}</span>] }))} />
            <Pager page={page} size={SIZE} total={data.total} onGo={go} names={['Newer', 'Older']} />
          </>
        )}
      </section>
    </div>
  );
}
