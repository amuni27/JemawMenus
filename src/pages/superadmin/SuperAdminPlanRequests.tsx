import { useCallback, useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { adminApi, type PlanRequest } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import { dateTime, modelName } from './adminFormat';
import { AdminTable, Empty, Failed, PageHead, Pager, Pill, Tabs, Waiting } from './AdminParts';
import { daysOld, plural } from './overviewData';
import PlanRequestActions from './PlanRequestActions';
import { PAGE_SIZE, useAdminList } from './useAdminList';

// AGF E4-M4: owner plan requests. Fulfil records the manual subscription (no payment verified); Decline ends the request.
// Requests whose plan the current configuration no longer enables are flagged and can only be declined.
// AGF-S2-52: a tab per status, how long a request has waited, and page buttons.

type Status = PlanRequest['status'];
const STATUSES: { id: Status; name: string; none: string }[] = [
  { id: 'PENDING', name: 'Waiting', none: 'No pending plan requests.' }, { id: 'FULFILLED', name: 'Fulfilled', none: 'No fulfilled plan requests.' },
  { id: 'DECLINED', name: 'Declined', none: 'No declined plan requests.' }, { id: 'WITHDRAWN', name: 'Withdrawn', none: 'No withdrawn plan requests.' },
];

export default function SuperAdminPlanRequests() {
  const [status, setStatus] = useState<Status>('PENDING');
  const [counts, setCounts] = useState<Partial<Record<Status, number>>>({}); // a count that couldn't be loaded is left out
  const [error, setError] = useState('');

  const count = useCallback(() => Promise.allSettled(STATUSES.map((s) => adminApi.planRequests(s.id, 0, 1)))
    .then((all) => setCounts(Object.fromEntries(all.flatMap((r, k) => (r.status === 'fulfilled' ? [[STATUSES[k].id, r.value.data.total]] : []))))), []);
  useEffect(() => { void count(); }, [count]);

  return (
    <div className="sa-stack">
      <PageHead title="Plan requests" lead="Owner requests. Fulfilling records a manual subscription: no payment is taken or verified." />
      <Tabs label="Status" tabs={STATUSES.map((s) => ({ ...s, count: counts[s.id] }))} on={status} onChoose={(id) => { setError(''); setStatus(id as Status); }} />
      {error && <p role="alert" className="sa-note"><TriangleAlert aria-hidden="true" />{error}</p>}
      <section className="sa-card" aria-label={`${STATUSES.find((s) => s.id === status)!.name} requests`}>
        <Requests key={status} status={status} onSettled={(failure) => { setError(failure ? errorMessage(failure, "Couldn't save the change.") : ''); void count(); }} />
      </section>
    </div>
  );
}

const load = (status: Status) => async (page: number) => {
  const [list, config] = await Promise.all([adminApi.planRequests(status, page, PAGE_SIZE), status === 'PENDING' ? adminApi.monetizationConfig() : null]);
  return { data: { ...list.data, configVersion: config?.data.version ?? 0 } };
};

function Requests({ status, onSettled }: { status: Status; onSettled: (failure?: unknown) => void }) {
  const { data, error, page, go, reload, retry } = useAdminList(load(status));
  const { name, none } = STATUSES.find((s) => s.id === status)!;
  if (error) return <Failed text={errorMessage(error, "Couldn't load the plan requests.")} onRetry={retry} />;
  if (!data) return <Waiting />;
  if (data.items.length === 0) return <Empty>{none}</Empty>;
  const pager = <Pager page={page} size={PAGE_SIZE} total={data.total} onGo={go} />;
  if (status !== 'PENDING') {
    return <><AdminTable label={`${name} plan requests`} cols={['Restaurant', 'Plan', 'Requested', name]} rows={data.items.map((r) => ({ id: r.id, cells: [r.businessName, modelName(r.planCode), dateTime(r.requestedAt), dateTime(r.resolvedAt)] }))} />{pager}</>;
  }
  const waited = (r: PlanRequest) => { const n = daysOld(r.requestedAt); return n ? plural(n, 'day', 'days') : 'Since today'; };
  return (
    <>
      <AdminTable label="Plan requests" look="wide" cols={['Restaurant', 'Plan', 'Waiting for', 'Requested', 'Requested by', '']} rows={data.items.map((r) => ({ id: r.id, cells: [
        r.businessName, <>{modelName(r.planCode)} {r.outsideCurrentConfiguration && <Pill tone="none">Outside current configuration</Pill>}</>, <b>{waited(r)}</b>, dateTime(r.requestedAt), r.requestedBy,
        <PlanRequestActions request={r} restaurant={r.businessName ?? ''} configVersion={data.configVersion} onDone={(failure) => { onSettled(failure); reload(); }} />] }))} />
      {data.items.some((r) => r.outsideCurrentConfiguration) && <p className="sa-xs sa-gap">A request for a plan outside the current configuration can only be declined.</p>}
      {pager}
    </>
  );
}
