import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { adminApi, type BillingExceptionPage, type BillingExceptionSummary, type ExceptionState } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import { dateTime } from './adminFormat';
import { AdminTable, Card, Empty, Failed, Field, PageHead, Pager, Pill, Waiting } from './AdminParts';
import { codeLabel, money, NO_RESTAURANT, statusLabel, statusTone } from './exceptionText';
import { PAGE_SIZE, useAdminList, type Loader } from './useAdminList';

// AGF EX-F (register §91): billing exceptions that need a person. Unresolved by default, nearest deadline first; an exception
// without a restaurant (a platform exception) says so. The counts are kept apart (F-2). Nothing here moves money.

export default function SuperAdminExceptions() {
  const [state, setState] = useState<ExceptionState>('UNRESOLVED');
  const [summary, setSummary] = useState<BillingExceptionSummary | 'failed' | null>(null);
  const count = useCallback(() => adminApi.exceptionSummary().then((res) => setSummary(res.data), () => setSummary('failed')), []);
  useEffect(() => { void count(); }, [count, state]);
  const n = summary && summary !== 'failed' ? summary : null;

  return (
    <div className="sa-stack">
      <PageHead title="Exceptions" lead="Payments and checkouts that need a person. Resolving records what happened; nothing here moves money." />
      {n && n.overdue > 0 && <p className="sa-note"><TriangleAlert aria-hidden="true" /><span><b>{n.overdue === 1 ? '1 exception is overdue.' : `${n.overdue} exceptions are overdue.`}</b>{state === 'UNRESOLVED' && ' The nearest deadline is first in the list.'}</span></p>}

      <Card title={n ? `Unresolved: ${n.unresolved}` : 'Unresolved'}>
        {summary === 'failed' ? <Failed text="Couldn't load the counts." onRetry={() => { setSummary(null); void count(); }} /> : !n ? <Waiting /> : (
          <>
            <ul aria-label="Exception counts" className="sa-tiles">
              {([['Open', n.open, 'warn'], ['Escalated', n.escalated, 'bad'], ['Automatic handling', n.autoHandling, 'info'], ['Overdue', n.overdue, 'bad']] as const).map(([label, value, tone]) => (
                <li key={label}><Pill tone={tone}>{label}</Pill> <b>{value}</b></li>
              ))}
            </ul>
            <p className="sa-xs sa-gap">Open, escalated and automatic handling add up to the unresolved total. Open includes those in review. Overdue ones are also counted there.</p>
          </>
        )}
      </Card>

      <section className="sa-card" aria-label="List of exceptions">
        <div className="sa-filters">
          <Field label="Show">{(c) => (
            <select {...c} value={state} onChange={(e) => setState(e.target.value as ExceptionState)}>
              <option value="UNRESOLVED">Unresolved</option>
              <option value="RESOLVED">Resolved</option>
              <option value="ALL">All</option>
            </select>
          )}</Field>
        </div>
        <Rows key={state} state={state} />
      </section>
    </div>
  );
}

const load = (state: ExceptionState): Loader<BillingExceptionPage> => (page) => adminApi.exceptions(state, page, PAGE_SIZE);

function Rows({ state }: { state: ExceptionState }) {
  const { data, error, page, go, retry } = useAdminList(load(state));
  if (error) return <Failed text={errorMessage(error, "Couldn't load the exceptions.")} onRetry={retry} />;
  if (!data) return <Waiting />;
  if (data.items.length === 0) return <Empty>{state === 'UNRESOLVED' ? 'No exceptions to review.' : 'No exceptions.'}</Empty>;
  return (
    <>
      <AdminTable label="Exceptions" look="wide" cols={['Exception', 'Restaurant', 'Amount', 'Status', 'Due', 'Claimed by', '']} rows={data.items.map((e) => ({ id: e.id, cells: [
        codeLabel(e.code), e.businessId ? (e.businessName ?? e.businessId) : <b>{NO_RESTAURANT}</b>, <span className="sa-money">{money(e.amountMinor, e.currency)}</span>, <Pill tone={statusTone(e.status)}>{statusLabel(e.status)}</Pill>,
        <>{dateTime(e.dueAt) || '–'} {e.overdue && <Pill tone="bad">Overdue</Pill>}</>, e.claimedBy ?? '–',
        <Link className="sa-btn" to={`/super-admin/exceptions/${encodeURIComponent(e.id)}`} aria-label={`Open exception: ${codeLabel(e.code)}`}>Open</Link>] }))} />
      <Pager page={page} size={PAGE_SIZE} total={data.total} onGo={go} />
    </>
  );
}
