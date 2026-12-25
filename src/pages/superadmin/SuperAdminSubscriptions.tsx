import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminApi, type AdminBusinessPage, type PeriodEndReportPage } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import { dateTime, day, modelName, statusTone, statusWord } from './adminFormat';
import { AdminTable, Empty, Failed, PageHead, Pager, Pill, Tabs, Waiting } from './AdminParts';
import SubscriptionDetails from './SubscriptionDetails';
import { PAGE_SIZE, useAdminList, type Loader } from './useAdminList';

// AGF E4-M3: every restaurant with its subscription. AGF-S2-52: page buttons, one restaurant's details beside the list (in its
// place on smaller windows), and the manual subscriptions with a past or missing end date. The chosen list and the open
// restaurant are in the address (?list=end-dates&open=<id>), so the browser's Back button closes the details.

const restaurants = (query: string, grandfathered: boolean): Loader<AdminBusinessPage & { everything: boolean }> => (page) =>
  (grandfathered ? adminApi.businesses(query, page, PAGE_SIZE, true) : adminApi.businesses(query, page, PAGE_SIZE)).then((res) => ({ data: { ...res.data, everything: !query && !grandfathered } }));
const endDates: Loader<PeriodEndReportPage> = (page) => adminApi.periodEndReport(page, PAGE_SIZE);

export default function SuperAdminSubscriptions() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('open'), review = params.get('list') === 'end-dates';
  const [query, setQuery] = useState('');
  const [grandfatheredOnly, setGrandfatheredOnly] = useState(false);
  const all = useAdminList(restaurants('', false));
  const ends = useAdminList(endDates);
  const [total, setTotal] = useState<number>(); // of all restaurants, kept while a search shows fewer
  if (all.data?.everything && all.data.total !== total) setTotal(all.data.total);

  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => { if (!openId) { opener.current?.focus(); opener.current = null; } }, [openId]);

  const goTo = (list: boolean, open?: string) => setParams({ ...(list ? { list: 'end-dates' } : {}), ...(open ? { open } : {}) });
  const search = (only = grandfatheredOnly) => all.show(restaurants(query, only));
  const openButton = (id: string, name: string) => (
    <button type="button" className="sa-btn" aria-label={`Open ${name}`} onClick={(e) => { opener.current = e.currentTarget; goTo(review, id); }}>Open</button>
  );
  const pick = (cols: string[], cells: Record<string, React.ReactNode>) => cols.map((c) => cells[c]);

  const allCols = openId ? ['Restaurant', 'Subscription', ''] : ['Restaurant', 'Address', 'Registered', 'Subscription', ''];
  const endCols = ['Restaurant', 'Plan', 'End date', ''];
  const knownName = all.data?.items.find((b) => b.id === openId)?.name ?? ends.data?.items.find((e) => e.businessId === openId)?.businessName ?? undefined;

  return (
    <div className="sa-stack">
      <PageHead title="Subscriptions" lead="Manual records only: no payment is taken or verified here." />
      {!openId && <Tabs label="Lists" on={review ? 'ends' : 'all'} onChoose={(id) => goTo(id === 'ends')}
                        tabs={[{ id: 'all', name: 'All restaurants', count: total }, { id: 'ends', name: 'End dates to review', count: ends.data?.total }]} />}
      <div className={openId ? 'sa-two sa-has' : 'sa-two'}>
        <section className="sa-card sa-list" aria-label={review ? 'Subscriptions with end dates to review' : 'All restaurants'}>
          {review ? (
            <>
              <p className="sa-lead">Manual subscriptions whose end date is past or missing. Check them before period-end processing is switched on.</p>
              {ends.error ? <Failed text={errorMessage(ends.error, "Couldn't load the end dates.")} onRetry={ends.retry} /> : !ends.data ? <Waiting /> : ends.data.items.length === 0 ? <Empty>No end dates to review.</Empty> : (
                <>
                  <AdminTable label="End dates to review" look={openId ? 'plain' : ''} cols={endCols} rows={ends.data.items.map((e) => ({ id: e.subscriptionId, on: e.businessId === openId, cells: [
                    e.businessName, modelName(e.planCode), e.periodEnd ? <>{dateTime(e.periodEnd)} <Pill tone="bad">Past</Pill></> : <Pill tone="warn">Missing</Pill>, openButton(e.businessId, e.businessName ?? '')] }))} />
                  <Pager page={ends.page} size={PAGE_SIZE} total={ends.data.total} onGo={ends.go} />
                </>
              )}
            </>
          ) : (
            <>
              <form className="sa-filters" onSubmit={(e: FormEvent) => { e.preventDefault(); search(); }}>
                <label className="sa-field">Search restaurants<input value={query} onChange={(e) => setQuery(e.target.value)} /></label>
                <button type="submit" className="sa-btn">Search</button>
                <label className="sa-pick"><input type="checkbox" checked={grandfatheredOnly} onChange={(e) => { setGrandfatheredOnly(e.target.checked); search(e.target.checked); }} />Grandfathered only</label>
              </form>
              {all.error ? <Failed text={errorMessage(all.error, "Couldn't load the restaurants.")} onRetry={all.retry} /> : !all.data ? <Waiting /> : all.data.items.length === 0 ? <Empty>No restaurants found.</Empty> : (
                <>
                  <AdminTable label="Restaurants" look={openId ? 'plain' : ''} cols={allCols} rows={all.data.items.map((b) => ({ id: b.id, on: b.id === openId, cells: pick(allCols, {
                    Restaurant: b.name, Address: b.slug, Registered: day(b.createdAt), '': openButton(b.id, b.name),
                    Subscription: <>{b.subscriptionStatus ? <>{modelName(b.planCode)} <Pill tone={statusTone(b.subscriptionStatus)}>{statusWord(b.subscriptionStatus)}</Pill></> : 'No subscription'}{b.grandfathered && <> <Pill tone="none">Grandfathered</Pill></>}</> }) }))} />
                  <Pager page={all.page} size={PAGE_SIZE} total={all.data.total} onGo={all.go} />
                </>
              )}
            </>
          )}
        </section>
        {openId && <SubscriptionDetails key={openId} id={openId} knownName={knownName} back={review ? 'Back to end dates' : 'Back to restaurants'}
                                        onClose={() => goTo(review)} onChanged={() => { all.reload(); ends.reload(); }} />}
      </div>
    </div>
  );
}
